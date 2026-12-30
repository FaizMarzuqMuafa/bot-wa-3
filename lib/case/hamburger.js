// .hamburger — reply 2 foto sekaligus → remove background keduanya → render video (template hamburger).
// Proses tanpa teks progres: cukup react ⏳ → kirim video hasil.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const config = require('../../config');
const mediaCache = require('../media-cache');
const { numberOf, downloadMedia } = require('../utils');

const P = () => config.prefix || '.';
const TEMPLATE_URL = 'https://www.capcut.com/tv2/ZStjkFy2B/';
const TEMPLATE_FALLBACK_ID = '7716533017569070357';
const busy = new Set();

const senderKeyOf = (ctx) => (ctx.msg?.key?.fromMe ? 'me' : numberOf(ctx.senderJid));

async function react(ctx, emoji) {
  try { await ctx.sock.sendMessage(ctx.from, { react: { text: emoji, key: ctx.msg.key } }); } catch {}
}

async function ambilDuaFoto(ctx) {
  const sender = senderKeyOf(ctx);
  const quotedId = ctx.contextInfo?.stanzaId || null;
  const list = mediaCache.collectImages(ctx.from, { sender, quotedId, limit: 2, maxAgeMs: 10 * 60 * 1000 });
  const out = [];
  const seen = new Set();
  for (const it of list) {
    if (out.length >= 2) break;
    try {
      const buf = await downloadMedia(ctx.sock, { key: it.key, message: it.message });
      if (buf && buf.length) { out.push(buf); if (it.id) seen.add(it.id); }
    } catch {}
  }
  const q = ctx.contextInfo?.quotedMessage;
  if (out.length < 2 && q) {
    const inner = q.imageMessage ? q : (q.documentMessage && /^image\//i.test(q.documentMessage.mimetype || '') ? q : null);
    if (inner && !seen.has(quotedId)) {
      try {
        const buf = await downloadMedia(ctx.sock, { key: { remoteJid: ctx.from, id: quotedId, participant: ctx.contextInfo?.participant, fromMe: false }, message: inner });
        if (buf && buf.length) out.push(buf);
      } catch {}
    }
  }
  return out.slice(0, 2);
}

async function hapusBackground(buf) {
  const { removeBackground } = require('@imgly/background-removal-node');
  const png = await sharp(buf).png().toBuffer();
  let blob;
  try {
    blob = await removeBackground(new Blob([png], { type: 'image/png' }));
  } catch {
    blob = await removeBackground(new Blob([await sharp(buf).png().toBuffer()], { type: 'image/png' }));
  }
  const out = Buffer.isBuffer(blob) ? blob : Buffer.from(await blob.arrayBuffer());
  if (!out.length) throw new Error('gagal hapus background');
  // pastikan PNG RGBA valid & ukuran wajar
  return sharp(out).png({ compressionLevel: 9 }).toBuffer();
}

module.exports = async (ctx) => {
  const { command, reply, sock, from, msg } = ctx;
  if (command !== 'hamburger') return false;
  const key = `${from}_${ctx.senderJid || ''}`;
  if (busy.has(key)) return reply('⏳ Proses hamburger sebelumnya masih berjalan. Tunggu selesai dulu ya.'), true;
  const fotos = await ambilDuaFoto(ctx);
  if (fotos.length < 2) {
    return reply(
      `🍔 *HAMBURGER*\\n\\n` +
      `Kirim/reply *2 foto* sekaligus (album atau 2 pesan), lalu balas dengan *${P()}hamburger*.\\n` +
      `Bot akan menghapus background keduanya lalu memprosesnya jadi video.`
    ), true;
  }
  busy.add(key);
  await react(ctx, '⏳');
  try {
    const [bg1, bg2] = await Promise.all([hapusBackground(fotos[0]), hapusBackground(fotos[1])]);
    const { renderHamburger } = require('../hamburger-render');
    const outDir = path.join(os.tmpdir(), 'nero-hamburger-out');
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, `hamburger-${Date.now()}.mp4`);
    let res;
    try {
      res = await renderHamburger({ photo1: bg1, photo2: bg2, output: outPath });
      const buf = fs.readFileSync(outPath);
      await sock.sendMessage(from, {
        video: buf,
        mimetype: 'video/mp4',
        fileName: 'hamburger.mp4',
        caption: '🍔 *Hamburger*',
      }, config.quotedReply ? { quoted: msg } : undefined);
    } finally {
      try { fs.rmSync(outPath, { force: true }); } catch {}
    }
    await react(ctx, '✅');
    return true;
  } catch (e) {
    console.error('[hamburger] gagal:', e?.code, e?.message || e);
    await react(ctx, '❌');
    await reply(`😕 Gagal memproses hamburger: ${String(e?.message || e).slice(0, 160)}`);
    return true;
  } finally {
    busy.delete(key);
  }
};

module.exports._test = { ambilDuaFoto, hapusBackground, TEMPLATE_URL, TEMPLATE_FALLBACK_ID };
