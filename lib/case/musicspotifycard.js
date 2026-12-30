// MUSIC SPOTIFY CARD — kartu now-playing jadi MP4.
// Alur wajib: (1) reply MP3 dengan .musicspotifycard Judul|Artis,
// (2) dalam 30 detik kirim foto cover — bot otomatis mendeteksi foto itu
// dan langsung merender. Lewat 30 detik sesi hangus; reply MP3 lagi ulang.
const config = require('../../config');
const { getMediaTarget, downloadMedia, numberOf } = require('../utils');
const mediaCache = require('../media-cache');
const ui = require('../ui');
const { renderMusicCard } = require('../musicspotifycard');

const prefix = config.prefix;
const SESSION_TTL_MS = 30000;
const VERBOSE = process.env.NERO_LOG_VERBOSE === '1' || !!config.consoleUi?.verbose;
const dbg = (...a) => { if (VERBOSE) console.log(...a); };
const cut = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const senderKeyOf = (ctx) => (ctx.msg?.key?.fromMe ? 'me' : numberOf(ctx.senderJid));
const senderKeyOfMsg = (msg) => (msg?.key?.fromMe ? 'me' : numberOf(msg?.key?.participant || msg?.key?.remoteJid || ''));

function quotedKind(message) {
  const k = mediaCache.kindOf(message);
  if (k) return k;
  const m = message || {};
  const doc = m.documentMessage;
  if (doc && /\.(mp3|m4a|ogg|wav|opus)$/i.test(doc.fileName || '')) return { kind: 'audio', message: m, mime: doc.mimetype || 'audio/mpeg' };
  if (doc && /\.(jpe?g|png|webp)$/i.test(doc.fileName || '')) return { kind: 'image', message: m, mime: doc.mimetype || 'image/jpeg' };
  return null;
}

function collectCandidates(ctx) {
  const key = senderKeyOf(ctx);
  const arr = mediaCache.get(ctx.from, key).slice();
  const seen = new Set(arr.map((i) => i.key?.id).filter(Boolean));
  const target = getMediaTarget(ctx.msg, ctx.from);
  if (target && target.message && target.message !== ctx.msg?.message) {
    const k = quotedKind(target.message);
    const id = target.key?.id;
    if (k && (!id || !seen.has(id))) {
      arr.push({ at: Date.now(), kind: k.kind, mime: k.mime, key: target.key, message: k.message, sender: key });
    }
  }
  arr.sort((a, b) => (a.at || 0) - (b.at || 0));
  return arr;
}

function pickMedia(items) {
  const images = items.filter((i) => i.kind === 'image');
  const audios = items.filter((i) => i.kind === 'audio');
  return {
    image: images.length ? images[images.length - 1] : null,
    audio: audios.length ? audios[audios.length - 1] : null,
    counts: { images: images.length, audios: audios.length },
  };
}

function helpText() {
  return [
    '🎵 *MUSIC SPOTIFY CARD*',
    '',
    `*1.* Balas (reply) MP3/audio dengan *${prefix}musicspotifycard Judul|Artis*`,
    '*2.* Dalam *30 detik*, kirim foto cover — otomatis terdeteksi & dirender.',
    'Lewat 30 detik sesi hangus; reply MP3 lagi untuk ulang.',
    '',
    'Gambar jadi cover + background blur, audio jadi soundtrack.',
    'Progress dan equalizer bergerak mengikuti audionya sampai habis.',
    '',
    'Tanpa judul/artis, bot memakai tag MP3 bila ada.',
    'Default: perangkat iPhone, volume 93%.',
  ].join('\n');
}

// ── Sesi menunggu foto (30 detik) ─────────────────────────────────────────────
const pending = new Map(); // key -> { audioItem, text, from, senderJid, chatKey, expiresAt, timer }
const sessionKey = (from, senderKey) => `${from}|${senderKey}`;

function dropSession(key, { notify = false } = {}) {
  const s = pending.get(key);
  if (!s) return false;
  pending.delete(key);
  if (s.timer) clearTimeout(s.timer);
  dbg(`[musiccard] sesi dihapus ${key} (notify=${notify})`);
  if (notify) {
    ui.send(s.sock, s.from, s.msg, '⏰ Sesi Music Spotify Card kedaluwarsa (30 detik tanpa foto).\nReply MP3 lagi untuk mulai ulang.')
      .catch(() => {});
  }
  return true;
}

function getSession(key) {
  const s = pending.get(key);
  if (!s) return null;
  if (Date.now() > s.expiresAt) {
    dropSession(key, { notify: true });
    return null;
  }
  return s;
}

function startSession(ctx, audioItem) {
  const key = sessionKey(ctx.from, senderKeyOf(ctx));
  dropSession(key);
  const session = {
    audioItem,
    text: String(ctx.text || '').trim(),
    from: ctx.from,
    senderJid: ctx.senderJid,
    sock: ctx.sock,
    msg: ctx.msg,
    chatKey: key,
    expiresAt: Date.now() + SESSION_TTL_MS,
    timer: null,
  };
  session.timer = setTimeout(() => dropSession(key, { notify: true }), SESSION_TTL_MS);
  if (session.timer.unref) session.timer.unref();
  pending.set(key, session);
  dbg(`[musiccard] sesi dimulai ${key} (chat ${ctx.from})`);
  return session;
}

// ── Render (dipakai jalur command-reply-foto maupun foto otomatis) ───────────
let queue = Promise.resolve();
function enqueue(fn) {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
}
const busyUsers = new Set();

async function downloadItem(sock, item) {
  return downloadMedia(sock, { key: item.key, message: item.message });
}

// Render dalam background; mengembalikan 'busy' bila user sedang dirender.
async function runCard({ sock, from, senderJid, quoteMsg, audioItem, imageItem, text }) {
  const busyKey = String(senderJid || '');
  if (busyUsers.has(busyKey)) return 'busy';
  busyUsers.add(busyKey);
  const t0 = Date.now();
  (async () => {
    try {
      const [coverBuf, audioBuf] = await Promise.all([downloadItem(sock, imageItem), downloadItem(sock, audioItem)]);
      const result = await enqueue(() => renderMusicCard({
        audioBuf, coverBuf, text,
        log: (m) => dbg(`[musiccard] ${m}`),
      }));
      if (result.buffer.length > 64 * 1024 * 1024) throw new Error('Hasil video lebih dari 64 MB. Coba audio yang lebih pendek.');
      const dur = Math.max(0, Number(result.info?.duration) || 0);
      const caption = [
        '🎵 *MUSIC SPOTIFY CARD*',
        `🎶 ${cut(result.opts.title, 80)} — ${cut(result.opts.artist, 60)}`,
        `⏱️ ${dur.toFixed(1)} detik • 720×1280 • volume ${Math.round((result.opts.volume || 0) * 100)}%`,
        `⚙️ ${Math.round((Date.now() - t0) / 1000)} dtk render`,
      ].join('\n');
      await sock.sendMessage(from, { video: result.buffer, mimetype: 'video/mp4', caption },
        config.quotedReply && quoteMsg ? { quoted: quoteMsg } : undefined);
      console.log(`[musiccard] selesai ${result.buffer.length} byte dalam ${Math.round((Date.now() - t0) / 1000)} dtk`);
    } catch (e) {
      console.log(`[musiccard] gagal: ${e?.message || e}`);
      try { await ui.send(sock, from, quoteMsg, `😕 Maaf, belum berhasil membuat Music Spotify Card: ${cut(e?.message || e, 200)}`); } catch {}
    } finally {
      busyUsers.delete(busyKey);
    }
  })().catch(() => {});
  return 'started';
}

// Dipanggil handler untuk pesan biasa (bukan command): bila ada sesi aktif dan
// pesan ini foto dari pengirim yang sama, langsung render (tidak di-await lama
// di pemanggil — cukup trigger background). Return true bila foto dikonsumsi.
async function onImageMessage({ sock, msg, from, senderJid }) {
  const kind = quotedKind(msg?.message);
  if (!kind || kind.kind !== 'image') return false;
  const key = sessionKey(from, senderKeyOfMsg(msg));
  const session = getSession(key);
  if (!session) {
    dbg(`[musiccard] foto masuk tapi tidak ada sesi aktif (${key})`);
    return false;
  }
  if (busyUsers.has(String(senderJid || ''))) return false; // sesi tetap menunggu s.d. hangus
  dbg(`[musiccard] foto terdeteksi untuk sesi ${key}, mulai render`);
  try { await sock.sendMessage(from, { react: { text: '🗻', key: msg.key } }); } catch {}
  dropSession(key);
  const imageItem = { key: msg.key, message: kind.message };
  await runCard({
    sock, from, senderJid, quoteMsg: msg,
    audioItem: session.audioItem, imageItem, text: session.text,
  });
  return true;
}

module.exports = async (ctx) => {
  if (String(ctx.command || '').toLowerCase() !== 'musicspotifycard') return false;
  const raw = String(ctx.text || '').trim();
  if (/^(help|bantuan|contoh|\?)$/i.test(raw)) {
    await ctx.reply(helpText());
    return true;
  }
  const key = sessionKey(ctx.from, senderKeyOf(ctx));
  const target = getMediaTarget(ctx.msg, ctx.from);
  const isQuoted = target.message && target.message !== ctx.msg?.message;
  const qkind = isQuoted ? quotedKind(target.message) : null;

  // 1) Reply MP3 -> mulai sesi tunggu foto 30 detik.
  if (qkind?.kind === 'audio') {
    const session = startSession(ctx, { key: target.key, message: qkind.message });
    // Toleransi urutan: foto yang baru saja dikirim (<=30 dtk, ada di cache)
    // langsung dipakai tanpa menunggu foto berikutnya.
    const cached = pickMedia(collectCandidates(ctx));
    if (cached.image && cached.image.at && Date.now() - cached.image.at <= SESSION_TTL_MS) {
      dropSession(sessionKey(ctx.from, senderKeyOf(ctx)));
      const started = await runCard({
        sock: ctx.sock, from: ctx.from, senderJid: ctx.senderJid, quoteMsg: ctx.msg,
        audioItem: { key: target.key, message: qkind.message },
        imageItem: cached.image, text: raw,
      });
      if (started === 'started') await ctx.reply('⏳ *MUSIC SPOTIFY CARD* — merender kartu mengikuti durasi audio…');
      else await ctx.reply('⏳ Kamu masih punya render Music Spotify Card yang berjalan. Tunggu selesai dulu ya.');
      return true;
    }
    await ctx.reply('🎵 Audio diterima. Sekarang kirim *foto cover* dalam *30 detik* — otomatis kebaca.\nLewat 30 detik sesi hangus, reply MP3 lagi ya.');
    return true;
  }

  // 2) Reply foto saat sesi aktif -> render sekarang.
  const ownKind = !isQuoted ? quotedKind(ctx.msg?.message) : null;
  const imageItem = qkind?.kind === 'image'
    ? { key: target.key, message: qkind.message }
    : (ownKind?.kind === 'image' ? { key: ctx.msg.key, message: ownKind.message } : null);
  if (imageItem) {
    const session = getSession(key);
    if (!session) {
      await ctx.reply(`💡 Reply MP3 dulu dengan *${prefix}musicspotifycard Judul|Artis*, baru kirim foto covernya (30 detik).`);
      return true;
    }
    dropSession(key);
    const started = await runCard({
      sock: ctx.sock, from: ctx.from, senderJid: ctx.senderJid, quoteMsg: ctx.msg,
      audioItem: session.audioItem, imageItem, text: session.text || raw,
    });
    if (started === 'busy') await ctx.reply('⏳ Kamu masih punya render Music Spotify Card yang berjalan. Tunggu selesai dulu ya.');
    else await ctx.reply('⏳ *MUSIC SPOTIFY CARD* — merender kartu mengikuti durasi audio…');
    return true;
  }

  // 3) Tanpa media: bila sesi masih aktif, ingatkan kirim foto.
  const session = getSession(key);
  if (session) {
    const left = Math.max(1, Math.round((session.expiresAt - Date.now()) / 1000));
    await ctx.reply(`🎵 Sesi aktif — kirim *foto cover* sekarang (sisa ${left} detik), otomatis kebaca.`);
    return true;
  }

  await ctx.reply(`💡 Wajib reply MP3 dulu ya.\n\n${helpText()}`);
  return true;
};

module.exports._test = { collectCandidates, pickMedia, helpText, sessions: pending, onImageMessage };
module.exports.onImageMessage = onImageMessage;
