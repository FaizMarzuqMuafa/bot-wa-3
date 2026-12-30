// SA (dulu .stickeraudio) — stiker bersuara dengan 1 audio tersimpan.
//
// Alur:
//   1. Reply sebuah AUDIO (1 audio saja) dengan perintah .sa  -> audio disimpan.
//   2. Buat stikernya: REPLY foto yang mau dipakai (tanpa command juga bisa,
//      asal foto itu di-reply), atau kirim foto dengan caption .sa, atau
//      reply foto dengan .sa. Bisa satuan atau beberapa sekaligus (antre).
//   3. Mau ganti audio? Reply AUDIO lain dengan .sa lagi -> audio diganti.
//   4. .sa batal / .sa reset -> hapus audio tersimpan.
// PENTING: foto polos tanpa command & tanpa reply TIDAK diproses — hook
// wajib melihat quoted/reply dulu, bukan cuma "pernah .sa" dalam 12 jam.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const config = require('../../config');
const { getMediaTarget, getContext, getText, downloadMedia, numberOf } = require('../utils');
const { sendSoundSticker, imageToStickerWebp, mergeToOpus } = require('../sound-sticker');

const prefix = config.prefix;
const MAX_SEC = 30;
const AUDIO_TTL = 12 * 60 * 60 * 1000; // audio tersimpan 12 jam (diperpanjang tiap dipakai)

const TMP_ROOT = path.join(os.tmpdir(), 'nero-sa');
fs.mkdirSync(TMP_ROOT, { recursive: true });

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const senderKeyOf = (msg, senderJid) => (msg?.key?.fromMe ? 'me' : numberOf(senderJid || ''));
const sessKey = (from, msg, senderJid) => `${from}|${senderKeyOf(msg, senderJid)}`;

// key -> { audioBuf, mime, at, opus, durationMs, pending: Promise, active: boolean }
const AUDIO_SESS = new Map();

function getAudioSess(key) {
  const s = AUDIO_SESS.get(key);
  if (!s) return null;
  if (Date.now() - s.at > AUDIO_TTL) { AUDIO_SESS.delete(key); return null; }
  return s;
}

function setAudioSess(key, { audioBuf, mime }) {
  const old = AUDIO_SESS.get(key);
  const s = {
    audioBuf,
    mime: mime || 'audio/mpeg',
    at: Date.now(),
    opus: null,
    durationMs: 0,
    pending: (old && old.pending) || Promise.resolve(),
    active: true,
  };
  AUDIO_SESS.set(key, s);
  return s;
}

function clearAudioSess(key) {
  const s = AUDIO_SESS.get(key);
  if (s) AUDIO_SESS.delete(key);
  return !!s;
}

function run(cmd, args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args);
    let err = '';
    const t = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} reject(new Error('ffmpeg timeout')); }, timeoutMs);
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    p.on('error', (e) => { clearTimeout(t); reject(e); });
    p.on('close', (code) => {
      clearTimeout(t);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg (${code}): ${err.split('\n').filter(Boolean).slice(-2).join(' ')}`));
    });
  });
}

function unwrapMessage(m) {
  try {
    const B = globalThis.__BAILEYS__;
    if (m && B?.normalizeMessageContent) return B.normalizeMessageContent(m) || m;
  } catch {}
  return m || {};
}

// Media dari pesan ini sendiri atau yang dibalas.
function mediaOf(msg, from) {
  const own = unwrapMessage(msg?.message || {});
  const quoted = getMediaTarget(msg, from);
  const candidates = [
    { target: { key: msg.key, message: own }, m: own },
    { target: { ...quoted, message: unwrapMessage(quoted.message || {}) }, m: unwrapMessage(quoted.message || {}) },
  ];
  for (const { target, m } of candidates) {
    const isImg = !!(m.imageMessage || (m.documentMessage && /^image\//i.test(m.documentMessage.mimetype || '')));
    const isAudio = !!(m.audioMessage || (m.documentMessage && /^audio\//i.test(m.documentMessage.mimetype || '')));
    if (isImg) return { target, kind: 'image', message: m, mime: m.imageMessage?.mimetype || m.documentMessage?.mimetype || 'image/jpeg' };
    if (isAudio) return { target, kind: 'audio', message: m, mime: m.audioMessage?.mimetype || m.documentMessage?.mimetype || 'audio/mpeg' };
  }
  return null;
}

function extFor(mime, kind) {
  if (/ogg|opus/i.test(mime)) return 'ogg';
  if (/mpeg|mp3/i.test(mime)) return 'mp3';
  if (/mp4|m4a|aac/i.test(mime)) return 'm4a';
  if (/wav/i.test(mime)) return 'wav';
  if (kind === 'image') {
    if (/png/i.test(mime)) return 'png';
    if (/webp/i.test(mime)) return 'webp';
    return 'jpg';
  }
  return 'bin';
}

async function renderPtv({ image, imgMime, audioBuf, audioMime }) {
  const dir = fs.mkdtempSync(path.join(TMP_ROOT, 'job-'));
  try {
    const imgPath = path.join(dir, `image.${extFor(imgMime, 'image')}`);
    fs.writeFileSync(imgPath, image);
    const audPath = path.join(dir, `audio.${extFor(audioMime, 'audio')}`);
    fs.writeFileSync(audPath, audioBuf);
    const out = path.join(dir, 'out.mp4');
    const args = [
      '-y', '-loglevel', 'error', '-loop', '1', '-framerate', '25', '-i', imgPath, '-i', audPath,
      '-map', '0:v', '-map', '1:a',
      '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-pix_fmt', 'yuv420p', '-r', '25',
      '-c:a', 'aac', '-b:a', '96k', '-ac', '1', '-ar', '44100',
      '-shortest', '-t', String(MAX_SEC), '-movflags', '+faststart', out,
    ];
    await run('ffmpeg', args);
    const mp4 = fs.readFileSync(out);
    if (!mp4.length) throw new Error('hasil video kosong');
    return mp4;
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}

async function ensureOpus(sess) {
  if (sess.opus) return sess;
  const { buf, durationMs } = await mergeToOpus([{ buf: sess.audioBuf, mime: sess.mime }], false, MAX_SEC);
  sess.opus = buf;
  sess.durationMs = durationMs || 0;
  sess.audioBuf = null; // ganti raw dengan opus ter-cache
  return sess;
}

async function processPhoto(ctx, sess, media) {
  const { sock, from, msg } = ctx;
  const photoMsg = msg;
  try { await sock.sendMessage(from, { react: { text: '🎧', key: photoMsg.key } }); } catch {}
  try {
    const image = await downloadMedia(sock, media.target);
    if (!Buffer.isBuffer(image) || !image.length) throw new Error('foto kosong / gagal diunduh');
    let sent = false;
    if (config.soundSticker !== false) {
      try {
        await ensureOpus(sess);
        const sticker = await imageToStickerWebp(image);
        const id = await sendSoundSticker(sock, from, {
          sticker, audio: sess.opus, durationMs: sess.durationMs,
          quoted: config.quotedReply && photoMsg ? photoMsg : undefined,
        });
        console.log(`[sa] sound sticker terkirim id=${id} (${(sticker.length / 1024).toFixed(0)}KB, ${sess.durationMs}ms)`);
        sent = true;
      } catch (e) {
        console.log(`[sa] sound sticker gagal (${e?.message || e}) — fallback video note`);
      }
    }
    if (!sent) {
      const mp4 = await renderPtv({ image, imgMime: media.mime, audioBuf: sess.opus || sess.audioBuf, audioMime: sess.opus ? 'audio/ogg' : sess.mime });
      await sock.sendMessage(from, { video: mp4, ptv: true }, config.quotedReply && photoMsg ? { quoted: photoMsg } : undefined);
    }
    sess.at = Date.now();
  } catch (e) {
    console.log(`[sa] foto gagal diproses: ${e?.message || e}`);
    try { await sock.sendMessage(from, { text: `😕 Maaf, foto belum berhasil dijadikan stiker bersuara: ${clean(e?.message || e).slice(0, 180)}` }, config.quotedReply && photoMsg ? { quoted: photoMsg } : undefined); } catch {}
  }
}

function enqueuePhoto(ctx, sess, media) {
  sess.active = true;
  sess.pending = (sess.pending || Promise.resolve())
    .then(() => processPhoto(ctx, sess, media))
    .catch((e) => console.log(`[sa] antrean foto gagal: ${e?.message || e}`));
  return true;
}

function usageText(hasAudio = false) {
  const lines = [
    '🎧 *SA — STIKER BERSUARA*',
    '',
    'Cara pakai:',
    `1. *Reply AUDIO* (1 audio saja) dengan *${prefix}sa* → audio disimpan.`,
    `2. *Reply FOTO* yang mau dipakai (reply saja, tanpa command juga bisa) → jadi stiker bersuara. Bisa juga *${prefix}sa* sambil reply foto / caption foto.`,
    `3. Mau ganti audio? Reply audio baru dengan *${prefix}sa* lagi.`,
    '',
    `• Hapus audio tersimpan: *${prefix}sa batal*`,
    '• Foto polos tanpa command & tanpa reply tidak diproses.',
  ];
  if (hasAudio) lines.push('', '✅ Audio sa sedang tersimpan. Reply foto sekarang untuk membuat stiker.');
  return lines.join('\n');
}

async function command(ctx) {
  const { sock, from, msg, senderJid, reply } = ctx;
  const key = sessKey(from, msg, senderJid);
  const arg = clean(ctx.text).toLowerCase();
  if (arg === 'batal' || arg === 'cancel' || arg === 'reset' || arg === 'hapus') {
    const had = clearAudioSess(key);
    return reply(had ? '✅ Audio sa dihapus. Reply audio baru dengan *' + prefix + 'sa* kapan saja.' : '💡 Belum ada audio sa yang tersimpan.'), true;
  }

  const media = mediaOf(msg, from);
  if (media && media.kind === 'audio') {
    try {
      const audioBuf = await downloadMedia(sock, media.target);
      if (!Buffer.isBuffer(audioBuf) || !audioBuf.length) throw new Error('audio kosong / gagal diunduh');
      const had = !!getAudioSess(key);
      setAudioSess(key, { audioBuf, mime: media.mime });
      await reply([
        had ? '✅ *Audio sa diganti!*' : '✅ *Audio sa tersimpan!*',
        '',
        `Sekarang *reply FOTO* yang mau dipakai (bisa satuan atau beberapa sekaligus) — jadi stiker bersuara.`,
        '',
        `• Ganti audio lagi: reply audio baru dengan *${prefix}sa*`,
        `• Hapus: *${prefix}sa batal*`,
        '• Foto polos tanpa reply tidak diproses.',
      ].join('\n'));
    } catch (e) {
      await reply(`😕 Maaf, audio belum berhasil disimpan: ${clean(e?.message || e).slice(0, 200)}`);
    }
    return true;
  }

  // .sa sambil reply foto: kalau audio sudah tersimpan, langsung proses fotonya.
  if (media && media.kind === 'image') {
    const sess = getAudioSess(key);
    if (!sess) return reply(`💡 Belum ada audio sa. Reply AUDIO dulu dengan *${prefix}sa*, baru reply foto ini dengan *${prefix}sa*.`), true;
    enqueuePhoto(ctx, sess, media);
    return true;
  }

  const sess = getAudioSess(key);
  return reply(usageText(!!sess)), true;
}

module.exports = async (ctx) => {
  if (ctx.command === 'sa') return command(ctx);
  return false;
};

function isImageContent(m) {
  return !!(m?.imageMessage || (m?.documentMessage && /^image\//i.test(m.documentMessage.mimetype || '')));
}
function imageMimeOf(m) {
  return m?.imageMessage?.mimetype || m?.documentMessage?.mimetype || 'image/jpeg';
}
function contextInfoOf(msg, ownMsg) {
  return ownMsg?.extendedTextMessage?.contextInfo
    || ownMsg?.imageMessage?.contextInfo
    || ownMsg?.videoMessage?.contextInfo
    || ownMsg?.documentMessage?.contextInfo
    || getContext(msg)
    || {};
}

// Hook pesan masuk tanpa prefix. SYARAT WAJIB: pesan ini REPLY sesuatu
// (ada quotedMessage). Foto polos tanpa command & tanpa reply selalu
// dilewati — tidak peduli audio sa masih tersimpan. Kalau syarat reply
// terpenuhi: foto baru yang dikirim sebagai reply diproses apa adanya;
// kalau tidak (mis. balas teks ke foto), foto yang di-reply itu diproses.
async function mediaHook({ sock, msg, from, senderJid }) {
  if (String(from || '').endsWith('@newsletter') || from === 'status@broadcast') return false;
  if (String(getText(msg) || '').startsWith(prefix)) return false; // urusan command()
  const ownMsg = unwrapMessage(msg?.message || {});
  const ctxInfo = contextInfoOf(msg, ownMsg);
  const quotedRaw = ctxInfo?.quotedMessage;
  if (!quotedRaw) return false; // foto/teks polos: jangan disentuh

  const key = sessKey(from, msg, senderJid);
  const sess = getAudioSess(key);
  if (!sess) return false;
  // jangan rebut foto sesi Music Spotify Card
  try {
    const mc = require('./musicspotifycard');
    if (mc._test?.sessions?.has(key)) return false;
  } catch {}
  const ctx = { sock, from, senderJid, msg };

  // 1) Foto BARU dikirim sambil me-reply -> foto baru itu yang diproses.
  if (isImageContent(ownMsg)) {
    enqueuePhoto(ctx, sess, {
      target: { key: msg.key, message: ownMsg },
      kind: 'image',
      mime: imageMimeOf(ownMsg),
    });
    return true;
  }

  // 2) Balasan (teks/dll) ke sebuah foto -> foto yang di-reply diproses.
  const quoted = unwrapMessage(quotedRaw);
  if (isImageContent(quoted)) {
    enqueuePhoto(ctx, sess, {
      target: {
        key: { remoteJid: from, id: ctxInfo.stanzaId, participant: ctxInfo.participant, fromMe: false },
        message: quoted,
      },
      kind: 'image',
      mime: imageMimeOf(quoted),
    });
    return true;
  }
  return false;
}

module.exports.mediaHook = mediaHook;
module.exports._test = { AUDIO_SESS, getAudioSess, setAudioSess, clearAudioSess, sessKey, mediaOf };
