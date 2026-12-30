// REAKSI STIKER — kirim stiker sebagai "reaksi" ke sebuah pesan.
//
//  .addstc           balas (reply) sebuah stiker -> simpan ke koleksi (maks 50)
//  .addstc list      lihat koleksi
//  .addstc del <no>  hapus satu stiker
//  .addstc clear     kosongkan koleksi
//  .rstc <no>        balas pesan yang mau direaksi -> stiker #no dikirim sebagai reaksi
//  .rstc             pakai stiker terakhir yang disimpan
//
// Cara kerja reaksi stiker (hasil reverse engineering komunitas): stiker biasa
// yang ditempelkan ke pesan induk lewat MessageContextInfo.messageAssociation
// dengan associationType 11 (STICKER_ANNOTATION) — mekanisme yang sama dipakai
// album. Stiker bersuara (field 134) juga didukung sebagai reaksi.
const config = require('../../config');
const { downloadMedia, numberOf } = require('../utils');
const mediaCache = require('../media-cache');
const store = require('../sticker-store');
const { sendStickerReaction, stickerAudio } = require('../sound-sticker');

const prefix = config.prefix;

function unwrap(m) {
  try {
    const B = globalThis.__BAILEYS__;
    if (m && B?.normalizeMessageContent) return B.normalizeMessageContent(m) || m;
  } catch {}
  return m || {};
}

// ── cari stiker dari ctx ────────────────────────────────────────────────────
function stickerOf(m) {
  if (!m) return null;
  if (m.stickerMessage) return m.stickerMessage;
  if (m.lottieStickerMessage?.message?.stickerMessage) return m.lottieStickerMessage.message.stickerMessage;
  return null;
}

function findSticker(ctx) {
  const ci = ctx.contextInfo || {};
  // 1) stiker yang dibalas
  const quoted = ci.quotedMessage ? unwrap(ci.quotedMessage) : null;
  const q = stickerOf(quoted);
  if (q) return { sticker: q, key: { remoteJid: ctx.from, id: ci.stanzaId, participant: ci.participant, fromMe: false }, message: { stickerMessage: q } };
  // 2) stiker di pesan ini sendiri (jarang: stiker + perintah tak bisa satu pesan)
  const own = unwrap(ctx.msg?.message || {});
  const o = stickerOf(own);
  if (o) return { sticker: o, key: ctx.msg.key, message: { stickerMessage: o } };
  // 3) stiker WebP terakhir di chat ini (biar tidak wajib reply)
  const last = mediaCache.get(ctx.from).filter((i) => i.mime === 'image/webp' && stickerOf(unwrap(i.message || {})));
  const it = last[last.length - 1];
  if (it) {
    const s = stickerOf(unwrap(it.message || {}));
    if (s) return { sticker: s, key: it.key, message: { stickerMessage: s } };
  }
  return null;
}

async function downloadSticker(sock, found) {
  const buf = await downloadMedia(sock, { key: found.key, message: { stickerMessage: found.sticker } });
  if (!buf?.length) throw new Error('stiker kosong');
  return buf;
}

async function downloadStickerAudio(sock, found) {
  const audio = stickerAudio(found.sticker);
  if (!audio) return null;
  try {
    const buf = await downloadMedia(sock, { key: found.key, message: { audioMessage: audio } });
    return { buf, seconds: Number(audio.seconds) || 0 };
  } catch (e) {
    console.log(`[stcreact] audio stiker gagal diunduh: ${e?.message || e}`);
    return null;
  }
}

// ── .addstc ─────────────────────────────────────────────────────────────────
async function addStc(ctx) {
  const { reply } = ctx;
  const t = String(ctx.text || '').trim().toLowerCase();
  const arr = store.list(ctx.senderJid);

  if (t === 'list' || t === 'daftar') {
    if (!arr.length) return reply(`📭 Koleksi stiker kosong.\n\nBalas sebuah stiker lalu ketik *${prefix}addstc*.`), true;
    const lines = arr.map((e, i) => `┃ ${String(i + 1).padStart(2, '0')}. ${e.audio ? '🔊' : '🖼️'} ${new Date(e.at).toLocaleDateString('id-ID')}`).join('\n');
    return reply(`🗂️ *KOLEKSI STIKER* (${arr.length}/${store.LIMIT})\n\n${lines}\n\nBalas pesan lalu *${prefix}rstc <no>* untuk reaksi.`), true;
  }
  if (/^(del|hapus)\b/.test(t)) {
    const n = parseInt(t.replace(/^(del|hapus)/, '').trim(), 10);
    if (!n || !arr[n - 1]) return reply(`💡 Nomor tidak valid. Lihat *${prefix}addstc list*.`), true;
    store.del(ctx.senderJid, n);
    return reply(`🗑️ Stiker #${n} dihapus. Sisa: ${store.count(ctx.senderJid)}/${store.LIMIT}.`), true;
  }
  if (t === 'clear' || t === 'reset') {
    const n = store.clear(ctx.senderJid);
    return reply(`🗑️ ${n} stiker dihapus dari koleksi.`), true;
  }

  const found = findSticker(ctx);
  if (!found) {
    return reply([
      '💡 *STIKER TIDAK DITEMUKAN*',
      '',
      `Balas (reply) sebuah stiker lalu ketik *${prefix}addstc*.`,
      'Stiker bersuara (audio) juga bisa disimpan.',
      '',
      `• lihat koleksi: *${prefix}addstc list*`,
      `• reaksi: balas pesan lalu *${prefix}rstc <no>*`,
    ].join('\n')), true;
  }

  try {
    const sticker = await downloadSticker(ctx.sock, found);
    const audio = await downloadStickerAudio(ctx.sock, found);
    const { index, total } = store.add(ctx.senderJid, {
      sticker,
      audio: audio?.buf || null,
      animated: !!found.sticker.isAnimated,
      seconds: audio?.seconds || 0,
    });
    console.log(`[stcreact] simpan stiker #${index} user=${numberOf(ctx.senderJid)} audio=${audio ? 'ya' : 'tidak'} (${sticker.length}B)`);
    return reply([
      `✅ *Stiker tersimpan* (#${index})${audio ? ' 🔊 bersuara' : ''}`,
      `📦 Koleksi: ${total}/${store.LIMIT}`,
      '',
      `Balas pesan yang mau direaksi, lalu ketik *${prefix}rstc ${index}*`,
    ].join('\n')), true;
  } catch (e) {
    return reply(`😕 Maaf, belum berhasil menyimpan stiker: ${e?.message || e}`), true;
  }
}

// ── .rstc ───────────────────────────────────────────────────────────────────
function botNumbers(sock) {
  return new Set([sock.user?.id, sock.user?.lid, sock.user?.phoneNumber].filter(Boolean).map(numberOf));
}

function parentKeyOf(ctx, ci, forceFromMe) {
  const participant = ci.participant || undefined;
  const isSelf = participant ? botNumbers(ctx.sock).has(numberOf(participant)) : false;
  const key = {
    remoteJid: ctx.from,
    id: ci.stanzaId,
    fromMe: forceFromMe === true ? true : isSelf,
  };
  if (participant) key.participant = participant;
  return key;
}

// Ubah argumen jadi daftar nomor stiker. Didukung:
//   1 2 3        -> tiga stiker berbeda
//   1,2,3        -> sama (koma = pemisah)
//   1-4          -> rentang
//   3x5 / 3*5    -> stiker #3 dikirim 5 kali
//   all          -> semua stiker di koleksi
function parseIndices(words, total) {
  const out = [];
  for (const w of words) {
    if (w === 'all') { for (let i = 1; i <= total; i++) out.push(i); continue; }
    if (w === 'me') continue;
    let m = /^(\d+)-(\d+)$/.exec(w);
    if (m) {
      let a = +m[1], b = +m[2];
      if (a > b) [a, b] = [b, a];
      for (let i = a; i <= b; i++) out.push(i);
      continue;
    }
    m = /^(\d+)[x*#](\d+)$/.exec(w);
    if (m) {
      const base = +m[1], times = Math.max(1, +m[2]);
      for (let i = 0; i < times; i++) out.push(base);
      continue;
    }
    m = /^(\d+)$/.exec(w);
    if (m) out.push(+m[1]);
  }
  return out;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rstc(ctx) {
  const { reply } = ctx;
  const ci = ctx.contextInfo || {};
  const arr = store.list(ctx.senderJid);
  const words = String(ctx.text || '').trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
  const forceFromMe = words.includes('me');
  const MAX_BATCH = store.LIMIT; // sekali kirim boleh banyak (sebatas isi koleksi)

  if (words.includes('list')) {
    if (!arr.length) return reply(`📭 Koleksi stiker masih kosong.\n\nBalas sebuah stiker lalu ketik *${prefix}addstc*.`), true;
    return reply(`🗂️ Koleksi: ${arr.length}/${store.LIMIT}. Balas pesan lalu *${prefix}rstc <no>* (1–${arr.length}).`), true;
  }
  if (!arr.length) return reply(`📭 Koleksi stiker masih kosong.\n\nBalas sebuah stiker lalu ketik *${prefix}addstc*.`), true;
  if (!ci.stanzaId) {
    return reply(`💡 Balas (reply) *pesan yang mau direaksi*, lalu ketik *${prefix}rstc${words.length ? ' ' + words.join(' ') : ''}*.`), true;
  }

  // Sekali kirim bisa BANYAK stiker. Tanpa nomor -> stiker terakhir.
  let indices = parseIndices(words, arr.length);
  if (!indices.length) indices = [arr.length];
  const clamped = indices.length > MAX_BATCH;
  if (clamped) indices = indices.slice(0, MAX_BATCH);
  const valid = indices.filter((i) => i >= 1 && i <= arr.length);
  if (!valid.length) {
    return reply(`😕 Nomor tidak ada. Pakai *${prefix}addstc list* (1–${arr.length}).`), true;
  }

  const parentKey = parentKeyOf(ctx, ci, forceFromMe);
  const unique = [...new Set(valid)];
  let sent = 0, failed = 0;
  for (let n = 0; n < valid.length; n++) {
    const index = valid[n];
    const entry = store.get(ctx.senderJid, index);
    if (!entry) { failed++; continue; }
    try {
      await sendStickerReaction(ctx.sock, ctx.from, {
        sticker: entry.sticker,
        audio: entry.audioBuf,
        isAnimated: entry.animated,
        seconds: entry.seconds,
        parentKey,
      });
      sent++;
    } catch (e) {
      failed++;
      console.log(`[stcreact] reaksi #${index} gagal (${e?.message || e}) — fallback stiker biasa`);
      try { await ctx.sock.sendMessage(ctx.from, { sticker: entry.sticker }, config.quotedReply ? { quoted: ctx.msg } : undefined); } catch {}
    }
    if (n < valid.length - 1) await sleep(valid.length > 10 ? 450 : 300); // jeda antar-stiker
  }
  console.log(`[stcreact] reaksi parent=${ci.stanzaId} terkirim=${sent} gagal=${failed} nomor=[${valid.join(',')}]${forceFromMe ? ' (me)' : ''}`);

  if (!sent && !failed) return reply('😕 Belum ada reaksi yang terkirim.'), true;
  if (valid.length > 1 || clamped || failed) {
    return reply([
      `✅ Reaksi stiker: ${sent}/${valid.length} terkirim${failed ? `, ${failed} gagal (dikirim stiker biasa)` : ''}.`,
      valid.length > 1 ? `🎯 #${unique.join(', #')}${clamped ? ` (dibatasi ${MAX_BATCH} sekali kirim)` : ''}` : '',
    ].filter(Boolean).join('\n')), true;
  }
  return true;
}

// Reaksi stiker ke PESAN PEMICU perintah (dipakai .menu) memakai stiker #index
// milik pengirim. Gagal/diam-diam lewat kalau koleksi kosong — tidak boleh
// mengganggu perintah utamanya.
async function reactOwnSticker(ctx, index = 1) {
  try {
    if (!ctx?.msg?.key?.id) return false;
    const entry = store.get(ctx.senderJid, index);
    if (!entry) return false;
    const parentKey = { remoteJid: ctx.from, id: ctx.msg.key.id, fromMe: !!ctx.msg.key.fromMe };
    if (ctx.msg.key.participant) parentKey.participant = ctx.msg.key.participant;
    await sendStickerReaction(ctx.sock, ctx.from, {
      sticker: entry.sticker,
      audio: entry.audioBuf,
      isAnimated: entry.animated,
      seconds: entry.seconds,
      parentKey,
    });
    console.log(`[stcreact] reaksi '${ctx.command}' ke pesan pemicu ${ctx.msg.key.id} (stiker #${index})`);
    return true;
  } catch (e) {
    console.log(`[stcreact] reaksi '${ctx?.command}' gagal: ${e?.message || e}`);
    return false;
  }
}

module.exports = async (ctx) => {
  if (ctx.command === 'addstc') return addStc(ctx);
  if (ctx.command === 'rstc') return rstc(ctx);
  return false;
};
module.exports.reactOwnSticker = reactOwnSticker;
