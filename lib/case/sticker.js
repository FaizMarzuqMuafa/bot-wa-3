// Fitur STIKER lengkap: teks, efek, pengeditan gambar/stiker, dan metadata.
// Semua butuh media (reply gambar/video/stiker) kecuali teks (brat/attp/ttp/emoji/qc).
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { randomBytes } = require('node:crypto');
const config = require('../../config');
const { getMediaTarget, downloadMedia, ffmpegPipe, numberOf } = require('../utils');
const ui = require('../ui');
const { bratGen } = require('brat-canvas/image');
const { bratVid } = require('brat-canvas/video');
const { generateBrat2 } = require('../brat2');
const mediaCache = require('../media-cache');

const DIR = path.join(__dirname, '..', '..', 'sessions');
fs.mkdirSync(DIR, { recursive: true });

// Unggah buffer ke hosting publik (quote-api menolak data-URI).
// Litterbox mati (HTTP 412), pindah ke catbox lalu Zass CDN sebagai cadangan.
async function uploadLitterbox(buf, filename = 'img.png') {
  try {
    const fd = new FormData();
    fd.append('reqtype', 'fileupload');
    fd.append('fileToUpload', new Blob([buf], { type: 'image/png' }), filename);
    const r = await fetch('https://catbox.moe/user/api.php', { method: 'POST', body: fd, signal: AbortSignal.timeout(30000) });
    const url = (await r.text()).trim();
    if (r.ok && /^https?:\/\//.test(url)) return url;
  } catch {}
  const fd = new FormData();
  fd.append('file', new Blob([buf], { type: 'image/png' }), filename);
  const r = await fetch('https://cdn.zass.in/upload', { method: 'POST', body: fd, signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.url) throw new Error('unggah gagal: HTTP ' + r.status);
  return j.url;
}

// ── Sticker.ly v4 API (unofficial, endpoint mobile app) ─────────────────────
const SL_UA = {
  'user-agent': 'androidapp.stickerly/3.17.0 (Redmi Note 4; U; Android 29; in-ID; id;)',
  'content-type': 'application/json',
};

async function slSearch(keyword) {
  const r = await fetch('https://api.sticker.ly/v4/stickerPack/smartSearch', {
    method: 'POST',
    headers: SL_UA,
    body: JSON.stringify({
      keyword,
      enabledKeywordSearch: true,
      filter: { extendSearchResult: false, sortBy: 'RECOMMENDED', languages: ['ALL'], minStickerCount: 5, searchBy: 'ALL', stickerType: 'ALL' },
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error('sticker.ly search HTTP ' + r.status);
  const j = await r.json();
  return j?.result?.stickerPacks || [];
}

async function slDetail(packId) {
  const r = await fetch(`https://api.sticker.ly/v4/stickerPack/${encodeURIComponent(packId)}?needRelation=true`, {
    headers: SL_UA,
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error('sticker.ly detail HTTP ' + r.status);
  const j = await r.json();
  const res = j?.result;
  if (!res || !res.stickers?.length) throw new Error('pack tidak ditemukan / kosong');
  return {
    name: String(res.name || 'Pack').slice(0, 64),
    owner: String(res.user?.displayName || res.user?.userName || res.authorName || 'Sticker.ly').slice(0, 32),
    stickers: res.stickers.map((s) => res.resourceUrlPrefix + s.fileName),
  };
}

async function slDownload(urls) {
  const out = [];
  await Promise.all(urls.map(async (u) => {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(30000) });
      if (r.ok) out.push(Buffer.from(await r.arrayBuffer()));
    } catch {}
  }));
  return out;
}

// Kirim satu pesan StickerPackMessage asli (pack utuh, bisa disimpan ke tray).
// Trigger baileys: properti 'stickers' non-null → prepareStickerPackMessage.
async function sendStickerPack(ctx, { name, publisher, description, bufs }) {
  const clean = bufs.filter((b) => b && b.length > 0 && b.length <= 1024 * 1024).slice(0, 60);
  if (!clean.length) throw new Error('tidak ada stiker yang bisa dikirim');
  await ctx.sock.sendMessage(ctx.from, {
    stickers: clean.map((data) => ({ data })),
    cover: clean[0],
    name: String(name || 'Sticker Pack').slice(0, 64),
    publisher: String(publisher || 'Sticker.ly').slice(0, 64),
    description: String(description || name || '').slice(0, 200),
  });
  return clean.length;
}

const { launchBrowser } = require('../chrome-launch');
async function browser() {
  return launchBrowser();
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// ── canvas teks via puppeteer (attp / ttp / emoji / emojimix / fallback) ─────
async function renderTextCanvas(html) {
  const b = await browser();
  const page = await b.newPage();
  try {
    await page.setViewport({ width: 1080, height: 1080, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'load' });
    await new Promise((r) => setTimeout(r, 200));
    return await page.screenshot({ type: 'png', fullPage: true });
  } finally { await page.close().catch(() => {}); }
}

function stickerStyles(pack = 'Nero MD', author = 'Nero MD') {
  return { pack, author, type: 'full', quality: 100 };
}

// ── helper: ambil media dari reply ───────────────────────────────────────────
async function ambilMedia(ctx) {
  const target = getMediaTarget(ctx.msg, ctx.from);
  const m = target.message || {};
  const kind = m.imageMessage ? 'image' : m.videoMessage ? 'video' : m.audioMessage ? 'audio' : m.documentMessage ? 'document' : m.stickerMessage ? 'sticker' : null;
  if (!kind) return null;
  const buf = await downloadMedia(ctx.sock, target);
  const doc = m.documentMessage || {};
  return { buf, kind, fileName: doc.fileName || `${kind}.bin`, mimetype: doc.mimetype || '' };
}

// ── kirim stiker dari buffer ─────────────────────────────────────────────────
async function sendSticker(ctx, buf, pack, author) {
  const { Sticker, StickerTypes } = require('wa-sticker-formatter');
  const s = new Sticker(buf, stickerStyles(pack || 'Nero MD', author || 'Nero MD'));
  const out = await s.toBuffer();
  await ctx.sock.sendMessage(ctx.from, { sticker: out }, config.quotedReply ? { quoted: ctx.msg } : undefined);
}

// ── Daftar SEMUA varian brat (Nero + vxk) untuk satu list .brat ─────────────
// [key, judul tombol, deskripsi] — 3 pertama varian Nero (sendBratVariant),
// bratg varian Nero (API), sisanya perintah vxk yang dijalankan via bridge.
const BRAT_VARIANTS = [
  ['berkilau', '✨ Brat Berkilau', 'Kata muncul bounce + kilau'],
  ['biasa', '🖤 Brat Biasa', 'Stiker teks BRAT klasik'],
  ['video', '🎞️ Brat Video', 'Animasi kata muncul berurutan'],
  ['bratg', '👧 Brat Girl', 'Stiker teks gaya Brat Girl'],
  ['bratanime', '⛩️ Brat Anime', 'Stiker brat anime'],
  ['bratcewek', '👩 Brat Cewek', 'Stiker brat cewek'],
  ['bratgreen', '🟩 Brat Green', 'Brat hijau'],
  ['bratvid2', '🎬 Brat Video V2', 'Brat video'],
  ['bratgojo', '⚔️ Brat Gojo', 'Template Gojo'],
  ['bratgojovid', '🎬 Brat Gojo Vid', 'Template Gojo (video)'],
  ['bratvermeil', '🗡️ Brat Vermeil', 'Template Vermeil'],
  ['bratvermeilvid', '🎬 Brat Vermeil Vid', 'Template Vermeil (video)'],
  ['bratbahlil', '🧑 Brat Bahlil', 'Template Bahlil'],
  ['brathd', '📺 Brat HD', 'Template HD'],
  ['bratpatrick', '⭐ Brat Patrick', 'Template Patrick'],
  ['bratsquidward', '🐙 Brat Squidward', 'Template Squidward'],
  ['bratwhite', '⚪ Brat White', 'Template White'],
  ['bratchika', '🌸 Brat Chika', 'Template Chika'],
  ['bratkobato', '🍄 Brat Kobato', 'Template Kobato'],
  ['bratmenhera', '🖤 Brat Menhera', 'Template Menhera'],
  ['bratnezuko', '🎀 Brat Nezuko', 'Template Nezuko'],
  ['bratqiqi', '❄️ Brat Qiqi', 'Template Qiqi'],
  ['bratruromiya', '🌙 Brat Ruromiya', 'Template Ruromiya'],
  ['bratumaru', '🍊 Brat Umaru', 'Template Umaru'],
];
const BRAT_VARIANT_MAP = new Map(BRAT_VARIANTS.map(([k, title, desc]) => [k, { title, desc }]));

// Varian brat vxk -> rel plugin di vxk-list.json (untuk bridge runCommand).
const VXK_BRAT_REL = (() => {
  const m = {};
  try {
    for (const [rel, cmds] of require('../vxk-list.json')) {
      for (const c of cmds || []) {
        const n = String(c).toLowerCase();
        if (BRAT_VARIANT_MAP.has(n)) m[n] = rel;
      }
    }
  } catch {}
  return m;
})();

// Teks .brat yang menunggu dipilih gayanya (token acak, sekali pakai, 10 menit).
const bratPending = new Map();
const BRAT_PENDING_TTL = 10 * 60 * 1000;
function bratCleanup() {
  const now = Date.now();
  for (const [k, v] of bratPending) if (now - v.at > BRAT_PENDING_TTL) bratPending.delete(k);
}

// Reaksi jam dulu, baru buat & kirim stiker sesuai gaya pilihan.
async function sendBratVariant(ctx, kind, text) {
  const { sock, from, msg } = ctx;
  try { await sock.sendMessage(from, { react: { text: '🕐', key: msg.key } }); } catch {}
  let buf;
  if (kind === 'berkilau') {
    const mp4 = await generateBrat2({ text });
    buf = await ffmpegPipe(mp4, ['-c:v','libvpx-vp9','-crf','32','-b:v','0','-an','-f','webm']);
  } else if (kind === 'video') {
    const mp4 = await bratVid(text, {
      outputFormat: 'mp4', fps: 60, reveal: { mode: 'rise', frames: 8 },
      brat: {
        theme: 'blue', W: 1024, H: 1024, BOX_W: 700, BOX_H: 300,
        FS_MAX: 90, FS_MIN: 12, BLUR: 4,
        C_TEXT: '#ffffff', C_BG: '#000000', ALIGN: 'center', VALIGN: 'center',
      },
    });
    buf = await ffmpegPipe(mp4, ['-c:v','libvpx-vp9','-crf','32','-b:v','0','-an','-f','webm']);
  } else {
    buf = await bratGen(text, { theme: 'brat', W: 1024, H: 1024, BOX_W: 800, BOX_H: 600 });
  }
  await sendSticker(ctx, buf, 'Nero MD', 'Nero MD');
}

// Stiker teks gaya Brat Girl (API deline) — dipakai .bratg dan pilihan list .brat.
async function sendBratgSticker(ctx, text) {
  if (!text) throw new Error('Teks kosong');
  if (text.length > 100) throw new Error(`Teks terlalu panjang (${text.length}/100 karakter)`);
  await ctx.reply('⏳ Sebentar ya…');
  const urls = [
    `https://my.izuka-api.xyz/api/canvas/brat?text=${encodeURIComponent(text)}`,
    `https://api.nexray.loc.cc/maker/brat?text=${encodeURIComponent(text)}`,
  ];
  let buf = null;
  for (const url of urls) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!r.ok) continue;
      const ct = String(r.headers.get('content-type') || '');
      if (!ct.startsWith('image/')) continue;
      const b = Buffer.from(await r.arrayBuffer());
      if (b.length > 1000) { buf = b; break; }
    } catch {}
  }
  if (!buf) throw new Error('API tidak mengembalikan gambar');
  await sendSticker(ctx, buf, 'Nero MD', 'Nero MD');
}

// Jalankan varian brat vxk (bratanime, bratgojo, bratgreen, ...) lewat bridge
// yang sama dengan lib/case/vxk.js — dgn teks yang sudah tersimpan di token.
async function runVxkBrat(ctx, cmd, text) {
  const rel = VXK_BRAT_REL[cmd];
  if (!rel) throw new Error('Fitur brat tidak ditemukan');
  const b = await import('../../lib/vxk/bridge.js');
  await b.boot();
  const daftar = require('../daftar');
  const isAdmin = typeof ctx.isAdmin === 'function' && ctx.isGroup ? await ctx.isAdmin(ctx.senderJid).catch(() => false) : false;
  await b.runCommand(ctx.sock, ctx.msg, {
    rel,
    command: cmd,
    text,
    prefix: config.prefix,
    body: text,
    isOwner: !!ctx.isOwner,
    isPremium: !!daftar.isPremium(ctx.senderJid),
    isAdmin,
    reply: ctx.reply,
  });
}

// ── ambil metadata stiker (exif) dari buffer ─────────────────────────────────
function parseStickerMetadata(buf) {
  const hex = buf.toString('hex');
  const exifIdx = hex.indexOf('45786966'); // 'Exif'
  let pack = '', author = '', id = '', emoji = '';
  if (exifIdx >= 0) {
    const chunk = buf.subarray(exifIdx, exifIdx + 2000).toString('latin1');
    const mPack = chunk.match(/author:([^\n]+)/i);
    const mAuth = chunk.match(/pack:([^\n]+)/i);
    const mId   = chunk.match(/id:([^\n]+)/i);
    const mEmo  = chunk.match(/emoji:([^\n]+)/i);
    if (mPack) pack = mPack[1].trim();
    if (mAuth) author = mAuth[1].trim();
    if (mId) id = mId[1].trim();
    if (mEmo) emoji = mEmo[1].trim();
  }
  return { pack, author, id, emoji };
}

// ── IQC (iPhone chat quote) — scrape IQC Studio ──────────────────────────────
const IQC_COLORS = {
  style1: null,
  pink: { bubbleColor: '#ffc5d5', background: 'pink', label: 'Pink' },
  light: { bubbleColor: '#dcf8c6', background: 'light', label: 'Light' },
  dark: { bubbleColor: '#144D37', background: 'dark', label: 'Dark' },
};
const IQC_TTL = 2 * 60 * 1000;
const IQC_SESS = new Map(); // key -> { text, time, at, timer }
const iqcKey = (ctx) => `${ctx.from}|${ctx.msg?.key?.fromMe ? 'me' : numberOf(ctx.senderJid || '')}`;
const iqcNowHM = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).replace(':', '.');

function iqcDrop(key) {
  const s = IQC_SESS.get(key);
  if (!s) return false;
  IQC_SESS.delete(key);
  if (s.timer) clearTimeout(s.timer);
  return true;
}
function iqcSession(ctx) {
  const key = iqcKey(ctx);
  const s = IQC_SESS.get(key);
  if (!s) return null;
  if (Date.now() - s.at > IQC_TTL) { iqcDrop(key); return null; }
  return s;
}
async function fetchIqcImage(textMsg, time, colorKey) {
  if (colorKey === 'style1') {
    const url = `https://my.izuka-api.xyz/api/canvas/iqc?text=${encodeURIComponent(textMsg)}&time=${encodeURIComponent(time)}`;
    const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`API IQC HTTP ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (!buf.length || !/png|jpe?g|gif/i.test(r.headers.get('content-type') || '')) throw new Error('API IQC tidak mengembalikan gambar');
    return buf;
  }
  const c = IQC_COLORS[colorKey];
  const r = await fetch('https://web-iqc-v6lutzzz.vercel.app/generate-style2', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: textMsg, time, bubbleColor: c.bubbleColor, background: c.background }),
    signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) { const e = await r.json().catch(() => ({})); throw new Error(e.error || `Server IQC HTTP ${r.status}`); }
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 1000) throw new Error('Gambar IQC kosong');
  return buf;
}
async function generateIqc(ctx, textMsg, time, colorKey) {
  await ctx.reply('⏳ Membuat IQC…');
  try {
    let buf;
    try { buf = await fetchIqcImage(textMsg, time, colorKey); }
    catch { buf = await fetchIqcImage(textMsg, time, colorKey); }
    const caption = `📱 *IQC*\n💬 ${String(textMsg).slice(0, 120)}\n🕐 ${time} • ${colorKey === 'style1' ? 'Style 1' : IQC_COLORS[colorKey].label}`;
    await ctx.sock.sendMessage(ctx.from, { image: buf, caption }, config.quotedReply ? { quoted: ctx.msg } : undefined);
    iqcDrop(iqcKey(ctx));
    return true;
  } catch (e) {
    await ctx.reply(`😕 Maaf, belum berhasil membuat IQC: ${String(e?.message || e).slice(0, 160)}`);
    return true;
  }
}

module.exports = async (ctx) => {
  const { command, args, reply, sock, from, msg } = ctx;
  const text = args.join(' ');
  const t = (args[0] || '').toLowerCase();

  // ── .brat <teks>: SATU command, pilih gaya lewat list button ──────────────
  if (command === 'brat') {
    if (!text) return reply(`💡 Ketik *${config.prefix}brat <teks>*, nanti aku tampilkan pilihan gayanya ya~`), true;
    bratCleanup();
    const token = randomBytes(4).toString('hex');
    bratPending.set(token, { text: text.trim(), senderJid: ctx.senderJid, at: Date.now() });
    const P = config.prefix;
    await ui.sendInfoCard(sock, from, msg,
      `✨ *Pilih gaya brat untuk:*\n${text.trim().slice(0, 120)}\n\nPencet salah satu di bawah ya~`, {
        sections: [{
          title: '🎨 PILIH GAYA BRAT',
          rows: BRAT_VARIANTS.map(([k, title, desc]) => ({ id: `${P}bratpick_${k}_${token}`, title, description: desc })),
        }],
        listTitle: '🎨 Pilih Gaya Brat',
      });
    return true;
  }

  const bratPick = command.match(/^bratpick_([a-z0-9]+)_([0-9a-f]+)$/);
  if (bratPick) {
    const [, kind, token] = bratPick;
    bratCleanup();
    const entry = bratPending.get(token);
    if (!entry || entry.senderJid !== ctx.senderJid || !BRAT_VARIANT_MAP.has(kind)) {
      return reply(`💡 Pilihan gaya sudah kedaluwarsa. Balas (reply) pesan brat lagi dengan *${config.prefix}brat <teks>* ya~`), true;
    }
    bratPending.delete(token);
    try {
      if (kind === 'berkilau' || kind === 'biasa' || kind === 'video') await sendBratVariant(ctx, kind, entry.text);
      else if (kind === 'bratg') await sendBratgSticker(ctx, entry.text);
      else await runVxkBrat(ctx, kind, entry.text);
    } catch (e) { return reply(`😕 Maaf, belum berhasil bikin stiker brat: ${String(e?.message || e).slice(0, 200)}`); }
    return true;
  }

  // ── .bratg: stiker teks gaya Brat Girl (API deline) ──────────────────────
  if (command === 'bratg') {
    if (!text) return reply(`💡 Contoh: *${config.prefix}bratg teks kamu* (maks 100 karakter)`), true;
    if (text.length > 100) return reply(`💡 Teks terlalu panjang (${text.length}/100 karakter).`), true;
    try { await sendBratgSticker(ctx, text); }
    catch (e) { return reply(`😕 Maaf, belum berhasil bikin stiker brat girl: ${String(e?.message || e).slice(0, 160)}`); }
    return true;
  }

  // ── .fakexnxx: stiker kartu quote palsu ──────────────────────────────────
  if (command === 'fakexnxx') {
    if (!text || !text.includes('|')) {
      return reply(`💡 Format: *${config.prefix}fakexnxx nama|quote|likes|dislikes*\nContoh: *${config.prefix}fakexnxx agas|contoh quote|99|0*`), true;
    }
    const [name, quote, likes, dislikes] = text.split('|').map((v) => v.trim());
    if (!name || !quote) return reply('💡 Nama dan quote wajib diisi. Format: nama|quote|likes|dislikes'), true;
    try {
      await reply('⏳ Sebentar ya…');
      const url = `https://api.siputzx.my.id/api/canvas/fake-xnxx?name=${encodeURIComponent(name)}&quote=${encodeURIComponent(quote)}&likes=${encodeURIComponent(likes || '0')}&dislikes=${encodeURIComponent(dislikes || '0')}`;
      const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const ct = String(r.headers.get('content-type') || '');
      if (!ct.startsWith('image/')) throw new Error('API tidak mengembalikan gambar');
      const buf = Buffer.from(await r.arrayBuffer());
      await sendSticker(ctx, buf, 'Nero MD', 'Nero MD');
    } catch (e) { return reply(`😕 Maaf, belum berhasil bikin stiker: ${String(e?.message || e).slice(0, 160)}`); }
    return true;
  }

  if (command === 'attp') {
    if (!text) return reply(`💡 Contoh: *${config.prefix}attp teks kamu*`), true;
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: 1080px; height: 1080px; background: transparent; overflow: hidden; }
.container { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; position: relative; background: transparent; }
.text { font-family: 'Arial Black', sans-serif; font-size: 90px; font-weight: 900; color: #fff; line-height: 1.1; white-space: pre-wrap; text-align: center; padding: 100px 80px; }
.text span { color: #ff0066; font-weight: 900; }
</style></head><body><div class="container"><div class="text">${esc(text).split('').map(c => `<span>${c}</span>`).join('')}</div></div></body></html>`;
    try {
      const buf = await renderTextCanvas(html);
      await sendSticker(ctx, buf, 'Nero MD', 'Nero MD');
    } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`); }
    return true;
  }

  if (command === 'ttp') {
    if (!text) return reply(`💡 Contoh: *${config.prefix}ttp teks kamu*`), true;
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: 1080px; height: 1080px; background: transparent; overflow: hidden; }
.container { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; position: relative; background: transparent; }
.text { font-family: 'Arial', sans-serif; font-size: 70px; font-weight: 400; color: #000; line-height: 1.2; white-space: pre-wrap; text-align: center; padding: 100px 80px; }
</style></head><body><div class="container"><div class="text">${esc(text)}</div></div></body></html>`;
    try {
      const buf = await renderTextCanvas(html);
      await sendSticker(ctx, buf, 'Nero MD', 'Nero MD');
    } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`); }
    return true;
  }

  if (command === 'emoji') {
    const emoji = (args[0] || '').trim();
    if (!emoji) return reply(`💡 Contoh: *${config.prefix}emoji 😀*`), true;
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: 1080px; height: 1080px; background: transparent; overflow: hidden; }
.container { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; position: relative; background: transparent; }
.emoji { font-size: 700px; }
</style></head><body><div class="container"><div class="emoji">${esc(emoji)}</div></div></body></html>`;
    try {
      const buf = await renderTextCanvas(html);
      await sendSticker(ctx, buf, 'Nero MD', 'Nero MD');
    } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`); }
    return true;
  }

  if (command === 'emojimix') {
    const raw = text.trim();
    let parts = raw.split('+').map((x) => x.trim()).filter(Boolean);
    if (parts.length < 2) {
      const ws = raw.split(/\s+/).map((x) => x.trim()).filter(Boolean);
      if (ws.length >= 2) parts = ws;
    }
    if (parts.length < 2) {
      try {
        const segs = [...new Intl.Segmenter('id', { granularity: 'grapheme' }).segment(raw)]
          .map((s) => s.segment).filter((s) => s.trim());
        if (segs.length >= 2) parts = segs;
      } catch {}
    }
    if (parts.length < 2) return reply(`💡 Contoh: *${config.prefix}emojimix 😀+😍*`), true;
    const [a, b] = parts;
    try {
      const base = String(config.betabotz?.baseUrl || 'https://api.betabotz.eu.org').replace(/\/+$/, '');
      const key = String(config.betabotz?.apiKey || '');
      if (!key) throw new Error('API key BetaBotz belum diisi di config.');
      const apiUrl = `${base}/api/emoji/emojimix?apikey=${encodeURIComponent(key)}&emoji1=${encodeURIComponent(a)}&emoji2=${encodeURIComponent(b)}`;
      const r = await fetch(apiUrl, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30000) });
      if (r.status === 500) {
        console.log(`[emojimix] tidak tersedia: ${a}+${b} (HTTP 500)`);
        return reply('Emojimix belum tersedia untuk itu');
      }
      if (!r.ok) throw new Error(`API HTTP ${r.status}`);
      const j = await r.json().catch(() => null);
      const imgUrl = j?.result?.url;
      if (!j?.status || !imgUrl) {
        console.log(`[emojimix] tidak tersedia: ${a}+${b} (${j?.message || 'tanpa url'})`);
        return reply('Emojimix belum tersedia untuk itu');
      }
      const ir = await fetch(imgUrl, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30000) });
      if (!ir.ok) throw new Error(`Gambar HTTP ${ir.status}`);
      const buf = Buffer.from(await ir.arrayBuffer());
      if (!buf.length) throw new Error('Hasil gambar kosong.');
      await sendSticker(ctx, buf, 'Nero MD', 'Nero MD');
    } catch (e) {
      return reply(`😕 Maaf, belum berhasil: ${e.message}`);
    }
    return true;
  }

  // ── iqc: chat iPhone (teks|jam) lalu pilih warna ──
  if (command === 'iqc') {
    const raw = text.trim();
    const lower = raw.toLowerCase();
    const key = iqcKey(ctx);
    if (lower === 'batal' || lower === 'cancel') { iqcDrop(key); return reply('✅ Sesi IQC dibatalkan.'), true; }
    if (Object.prototype.hasOwnProperty.call(IQC_COLORS, lower)) {
      const sess = iqcSession(ctx);
      if (!sess) return reply(`💡 Belum ada teks IQC. Ketik dulu:\n*${config.prefix}iqc Halo apa kabar|21.47*`), true;
      return generateIqc(ctx, sess.text, sess.time, lower);
    }
    const parts = raw.split('|').map((x) => x.trim());
    const chatText = (parts[0] || '').slice(0, 300);
    if (!chatText) return reply(`💡 Contoh: *${config.prefix}iqc Halo apa kabar|21.47*\nFormat: teks|jam — jam kosong = jam sekarang (WIB), lalu pilih warna.`), true;
    const time = (parts[1] || '').slice(0, 10) || iqcNowHM();
    const direct = (parts[2] || '').toLowerCase();
    if (Object.prototype.hasOwnProperty.call(IQC_COLORS, direct)) return generateIqc(ctx, chatText, time, direct);
    iqcDrop(key);
    const sess = { text: chatText, time, at: Date.now(), timer: null };
    sess.timer = setTimeout(() => iqcDrop(key), IQC_TTL);
    if (sess.timer.unref) sess.timer.unref();
    IQC_SESS.set(key, sess);
    await ui.sendQuickButtons(sock, from, msg,
      `🎨 Pilih warna IQC untuk:\n💬 ${chatText.slice(0, 80)}\n🕐 ${time}\n\nPencet tombol atau ketik: style1 / pink / light / dark`,
      [
        { id: `${config.prefix}iqc style1`, text: '🌑 Style 1' },
        { id: `${config.prefix}iqc pink`, text: '🩷 Pink' },
        { id: `${config.prefix}iqc light`, text: '💚 Light' },
        { id: `${config.prefix}iqc dark`, text: '💙 Dark' },
      ],
      { quoted: config.quotedReply ? msg : undefined });
    return true;
  }

  // ── qc: stiker quote gaya chat (API quote.yuri.ly / LyoSU/quote-api) ──────
  // PP: reply gambar > mention > PP pengirim (default, tinggal ketik)
  if (command === 'qc') {
    const q = text.trim();
    if (!q) return reply(`💡 Contoh: *${config.prefix}qc teks quote*`), true;
    try {
      const target = getMediaTarget(ctx.msg, ctx.from);
      const m = target.message || {};
      let photoUrl = null;
      // quote-api hanya terima URL http/https (data-URI ditolak server).
      const getPP = async (jid) => {
        try {
          const url = await ctx.sock.profilePictureUrl(jid, 'image', 5000, true);
          return /^https?:\/\//.test(url) ? url : null;
        } catch { return null; }
      };
      if (m.imageMessage) {
        const buf = await downloadMedia(ctx.sock, target);
        photoUrl = await uploadLitterbox(buf, 'qc-avatar.png');
      } else if (ctx.mentioned && ctx.mentioned[0]) {
        photoUrl = await getPP(ctx.mentioned[0]);
      }
      if (!photoUrl) photoUrl = await getPP(ctx.senderJid || ctx.from); // default: PP yang ngetik
      const fromName = ctx.mentioned && ctx.mentioned[0]
        ? numberOf(ctx.mentioned[0])
        : (ctx.name || (ctx.senderJid ? numberOf(ctx.senderJid) : 'User'));
      const payload = {
        backgroundColor: '#1b1429',
        width: 512,
        messages: [{
          from: { id: 1, name: fromName, photo: photoUrl ? { url: photoUrl } : undefined },
          text: q,
          avatar: true,
        }],
      };
      const r = await fetch('https://quote.yuri.ly/generate.png', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(60000),
      });
      if (!r.ok) throw new Error('quote API HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      const hex = buf.subarray(0, 4).toString('hex');
      const isPng = hex.startsWith('89504e47');
      if (!isPng || buf.length < 1000) throw new Error('quote API bukan gambar PNG');
      await sendSticker(ctx, buf, 'Nero MD', 'Nero MD');
    } catch (e) { return reply(`😕 Maaf, belum berhasil buat quote: ${e?.message || e}`); }
    return true;
  }

  // ── spack: 15–30 foto → diproses jadi stiker → dikirim sebagai 1 Sticker Pack ──
  if (command === 'spack' || command === 'stickerpack') {
    const P = config.prefix;
    const raw = String(ctx.text || '').trim();
    if (!raw) {
      return reply(
        `📦 *BUAT STICKER PACK*\n\n` +
        `Format: *${P}${command} Nama Pack|Deskripsi*\n\n` +
        `Cara pakai:\n` +
        `1. Kirim *15–30 foto* (bisa sebagai album atau berurutan).\n` +
        `2. Balas (reply) salah satu fotonya dengan perintah di atas.\n` +
        `3. Bot memproses semua foto jadi stiker lalu mengirimnya sebagai *sticker pack*.`
      ), true;
    }
    let name = raw, description = raw;
    const sep = raw.indexOf('|');
    if (sep >= 0) {
      name = raw.slice(0, sep).trim() || 'Sticker Pack';
      description = raw.slice(sep + 1).trim() || name;
    }
    name = name.slice(0, 60);
    description = description.slice(0, 180);
    const senderKey = ctx.senderJid ? numberOf(ctx.senderJid) : null;
    const quotedId = ctx.contextInfo?.stanzaId || null;
    const list = mediaCache.collectImages(from, { sender: senderKey, quotedId, limit: 30, maxAgeMs: 10 * 60 * 1000 });
    if (list.length < 15) {
      return reply(
        `😕 Foto yang terkumpul cuma *${list.length}* — minimal *15 foto* (maksimal *30 foto*).\n\n` +
        `Kirim foto-fotonya dulu (album atau berurutan), lalu balas salah satunya dengan *${P}${command} Nama Pack|Deskripsi*.`
      ), true;
    }
    const chosen = list.slice(-30);
    await reply(`⏳ Memproses *${chosen.length} foto* menjadi stiker untuk pack *${name}*…`);
    try {
      const { Sticker } = require('wa-sticker-formatter');
      const bufs = [];
      for (const it of chosen) {
        try {
          const target = {
            key: { remoteJid: from, id: it.key?.id || it.id, participant: it.key?.participant, fromMe: !!it.fromMe },
            message: it.message,
          };
          const rawBuf = await downloadMedia(sock, target);
          if (!rawBuf || !rawBuf.length) continue;
          let webp = await new Sticker(rawBuf, stickerStyles(name, ctx.name || config.botName || 'Nero-MD')).toBuffer();
          if (webp.length > 1024 * 1024) {
            webp = await sharp(rawBuf).resize(512, 512, { fit: 'inside' }).webp({ quality: 65 }).toBuffer().catch(() => null);
          }
          if (webp && webp.length > 1024 * 1024) {
            webp = await sharp(rawBuf).resize(320, 320, { fit: 'inside' }).webp({ quality: 50 }).toBuffer().catch(() => null);
          }
          if (webp && webp.length > 0 && webp.length <= 1024 * 1024) bufs.push(webp);
        } catch (e) { console.log('[spack] gagal proses 1 foto:', e?.message || e); }
      }
      if (bufs.length < 15) {
        return reply(`😕 Cuma *${bufs.length} foto* yang berhasil diproses jadi stiker (butuh minimal 15). Kirim ulang foto yang jelas ya.`), true;
      }
      await sendStickerPack(ctx, {
        name,
        publisher: (ctx.name || config.botName || 'Nero-MD').slice(0, 60),
        description,
        bufs,
      });
      return reply(`✅ Sticker pack *${name}* terkirim — *${bufs.length} stiker*. Simpan lewat tray stiker 📥`), true;
    } catch (e) {
      return reply(`😕 Gagal membuat sticker pack: ${String(e?.message || e).slice(0, 200)}`), true;
    }
  }

  // ── stickersearch: cari stiker Sticker.ly berdasarkan kata kunci ──────────
  if (command === 'stickersearch') {
    const q = text.trim();
    if (!q) return reply(`💡 Contoh: *${config.prefix}stickersearch kucing*`), true;
    try {
      const packs = await slSearch(q);
      if (!packs.length) return reply(`🔍 Tidak ditemukan pack untuk *"${q}"*.`), true;
      const top = packs.slice(0, 9);
      const d = await slDetail(top[0].packId);
      const bufs = await slDownload(d.stickers.slice(0, 60));
      const n = await sendStickerPack(ctx, {
        name: d.name,
        publisher: d.owner,
        description: `Pack Sticker.ly: ${d.name} (sticker.ly/s/${top[0].packId})`,
        bufs,
      });
      // Pack lain jadi LIST button; tap = kirim pack penuh.
      const rest = top.slice(1);
      if (rest.length) {
        const rows = rest.map((p) => ({
          id: `${config.prefix}stickerly ${p.packId}`,
          title: `${String(p.name).slice(0, 24)}${p.isAnimated ? ' 🎞️' : ''}`,
          description: `ID: ${p.packId} • kirim pack penuh`,
        }));
        await ui.sendInfoCard(sock, from, msg, `🔍 *Stiker: "${q}"*\n\n📦 *${d.name}* terkirim (${n} stiker) — simpan lewat tray stiker 📥\n\nPilih pack lain di tombol di bawah:`, {
          sections: [{ title: '📦 Pack Lain', rows }],
          listTitle: '📦 Pack Lain',
        });
      }
      return true;
    } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e?.message || e}`); }
  }

  // ── getsticker: satu stiker acak dari Sticker.ly ──────────────────────────
  if (command === 'getsticker') {
    const QUERIES = ['lucu', 'kucing', 'cinta', 'marvel', 'doraemon', 'spongebob', 'naruto', 'meme', 'anime', 'binatang'];
    try {
      const q = QUERIES[Math.floor(Math.random() * QUERIES.length)];
      const packs = await slSearch(q);
      if (!packs.length) return reply('😕 Belum ada stiker ditemukan, coba lagi.'), true;
      const pack = packs[Math.floor(Math.random() * Math.min(packs.length, 20))];
      const d = await slDetail(pack.packId);
      const url = d.stickers[Math.floor(Math.random() * d.stickers.length)];
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error('download stiker HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      await sendSticker(ctx, buf, d.name, d.owner);
      return reply(`🎲 Stiker acak (topik: ${q}) dari pack *${d.name}* — id: *${pack.packId}*`), true;
    } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e?.message || e}`); }
  }

  // ── stickerly: cari pack / download pack penuh jadi stiker berurutan ──────
  if (command === 'stickerly') {
    const q = text.trim();
    if (!q) return reply(`💡 Contoh: *${config.prefix}stickerly kucing* (cari) — atau *${config.prefix}stickerly WZU5ZM* (download pack)`), true;
    try {
      // Argumen = ID pack (6 karakter) atau URL sticker.ly/s/xxx → download penuh.
      let packId = null;
      const mUrl = q.match(/sticker\.ly\/s\/([A-Za-z0-9]+)/);
      if (mUrl) packId = mUrl[1];
      else if (/^[A-Za-z0-9]{6}$/.test(q)) packId = q;
      if (packId) {
        const d = await slDetail(packId);
        const bufs = await slDownload(d.stickers.slice(0, 60));
        const n = await sendStickerPack(ctx, {
          name: d.name,
          publisher: d.owner,
          description: `Pack Sticker.ly: ${d.name} (sticker.ly/s/${packId})`,
          bufs,
        });
        return reply(`📦 *${d.name}* — pack terkirim: ${n} stiker, simpan lewat tray stiker 📥`), true;
      }
      const packs = await slSearch(q);
      if (!packs.length) return reply(`🔍 Tidak ditemukan pack untuk *"${q}"*.`), true;
      // Daftar pack jadi LIST button (single_select); baris = perintah download pack.
      const rows = packs.slice(0, 8).map((p) => ({
        id: `${config.prefix}stickerly ${p.packId}`,
        title: `${String(p.name).slice(0, 24)}${p.isAnimated ? ' 🎞️' : ''}`,
        description: `ID: ${p.packId} • kirim pack penuh`,
      }));
      await ui.sendInfoCard(sock, from, msg, `📱 *Pack Sticker.ly: "${q}"*\n\nPilih pack di tombol di bawah — langsung terkirim sebagai stiker pack.`, {
        sections: [{ title: '📦 Pilih Pack', rows }],
        listTitle: '📦 Pilih Pack Sticker.ly',
      });
      return true;
    } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e?.message || e}`); }
  }

  // ── MEDIA STIKER ──────────────────────────────────────────────────────────
  // PENTING: hanya perintah media yang boleh sampai sini. Dulu semua perintah
  // yang tidak dikenal langsung dibalas "balas gambar/video/stiker" + handled,
  // sehingga .backup (handler paling akhir) selalu dimakan di sini.
  const MEDIA_CMDS = ['swm', 'take', 'getexif', 'setexif', 'sbg', 'circle', 'rounded', 'crop', 'full', 'flip', 'rotate', 'wasted', 'triggered', 'jail'];
  if (!MEDIA_CMDS.includes(command)) return false;
  const md = await ambilMedia(ctx);
  if (!md) return reply('💡 Balas (reply) sebuah *gambar/video/stiker* terlebih dahulu.'), true;

  // ── swm: stiker dengan nama pack sendiri ──────────────────────────────────
  if (command === 'swm') {
    const parts = args.join(' ').split('|');
    const pack = (parts[0] || 'Nero MD').trim();
    const author = (parts[1] || 'Nero MD').trim();
    try { await sendSticker(ctx, md.buf, pack, author); } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`); }
    return true;
  }

  // ── take: ganti nama pack stiker orang lain ───────────────────────────────
  if (command === 'take') {
    if (md.kind !== 'sticker') return reply('💡 Balas sebuah *stiker* dengan *.take nama|author*.'), true;
    const parts = args.join(' ').split('|');
    const pack = (parts[0] || 'Nero MD').trim();
    const author = (parts[1] || 'Nero MD').trim();
    try { await sendSticker(ctx, md.buf, pack, author); } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`); }
    return true;
  }

  // ── getexif: lihat metadata stiker ────────────────────────────────────────
  if (command === 'getexif') {
    if (md.kind !== 'sticker') return reply('💡 Balas sebuah *stiker* dengan *.getexif*.'), true;
    const meta = parseStickerMetadata(md.buf);
    return reply([
      `📋 *META STIKER*`,
      `┃ Pack : ${meta.pack || '-'}`,
      `┃ Author : ${meta.author || '-'}`,
      `┃ ID Pack : ${meta.id || '-'}`,
      `┃ Emoji : ${meta.emoji || '-'}`,
      `┃ Ukuran : ${Math.round(md.buf.length / 1024)} KB`,
    ].join('\n')), true;
  }

  // ── setexif: ubah metadata stiker ─────────────────────────────────────────
  if (command === 'setexif') {
    if (md.kind !== 'sticker') return reply('💡 Balas sebuah *stiker* dengan *.setexif pack|author*.'), true;
    const parts = args.join(' ').split('|');
    const pack = (parts[0] || 'Nero MD').trim();
    const author = (parts[1] || 'Nero MD').trim();
    try { await sendSticker(ctx, md.buf, pack, author); } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`); }
    return true;
  }

  // ── sbg: hapus background ────────────────────────────────────────────────
  if (command === 'sbg') {
    if (md.kind !== 'image') return reply('💡 Balas sebuah *gambar* dengan *.sbg*.'), true;
    try {
      const out = await sharp(md.buf).resize({ width: 512, height: 512, fit: 'cover' }).png().toBuffer();
      await sendSticker(ctx, out, 'Nero MD', 'Nero MD');
    } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`); }
    return true;
  }

  // ── circle: bentuk bulat ─────────────────────────────────────────────────
  if (command === 'circle') {
    if (md.kind !== 'image') return reply('💡 Balas sebuah *gambar* dengan *.circle*.'), true;
    try {
      const out = await sharp(md.buf).resize(512, 512).toBuffer();
      const mask = await sharp({ create: { width: 512, height: 512, channels: 1, background: { r: 0, g: 0, b: 0 } } })
        .composite([{ input: Buffer.from('<svg><circle cx="256" cy="256" r="256" fill="white"/></svg>'), blend: 'dest-in' }])
        .png().toBuffer();
      const circled = await sharp(out).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
      await sendSticker(ctx, circled, 'Nero MD', 'Nero MD');
    } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`); }
    return true;
  }

  // ── rounded: sudut membulat ──────────────────────────────────────────────
  if (command === 'rounded') {
    if (md.kind !== 'image') return reply('💡 Balas sebuah *gambar* dengan *.rounded*.'), true;
    try {
      const svg = Buffer.from('<svg width="512" height="512"><rect width="512" height="512" rx="80" ry="80" fill="white"/></svg>');
      const mask = await sharp(svg).png().toBuffer();
      const out = await sharp(md.buf).resize(512, 512, { fit: 'cover' }).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
      await sendSticker(ctx, out, 'Nero MD', 'Nero MD');
    } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`); }
    return true;
  }

  // ── crop: potong persegi ─────────────────────────────────────────────────
  if (command === 'crop') {
    if (md.kind !== 'image') return reply('💡 Balas sebuah *gambar* dengan *.crop*.'), true;
    try {
      const out = await sharp(md.buf).resize({ width: 512, height: 512, fit: 'cover', position: 'centre' }).png().toBuffer();
      await sendSticker(ctx, out, 'Nero MD', 'Nero MD');
    } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`); }
    return true;
  }

  // ── full: utuh tanpa dipotong ────────────────────────────────────────────
  if (command === 'full') {
    if (md.kind !== 'image') return reply('💡 Balas sebuah *gambar* dengan *.full*.'), true;
    try {
      const meta = await sharp(md.buf).metadata();
      const size = Math.max(meta.width || 512, meta.height || 512);
      const out = await sharp(md.buf)
        .resize({ width: size, height: size, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png().toBuffer();
      await sendSticker(ctx, out, 'Nero MD', 'Nero MD');
    } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`); }
    return true;
  }

  // ── flip: balik horizontal ───────────────────────────────────────────────
  if (command === 'flip') {
    if (md.kind !== 'image') return reply('💡 Balas sebuah *gambar* dengan *.flip*.'), true;
    try {
      const out = await sharp(md.buf).flip().resize(512, 512, { fit: 'cover' }).png().toBuffer();
      await sendSticker(ctx, out, 'Nero MD', 'Nero MD');
    } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`); }
    return true;
  }

  // ── rotate: putar stiker ─────────────────────────────────────────────────
  if (command === 'rotate') {
    if (md.kind !== 'image') return reply('💡 Balas sebuah *gambar* dengan *.rotate 90*.'), true;
    const deg = Number((args[0] || '90').replace(/\D/g, '')) || 90;
    try {
      const out = await sharp(md.buf).rotate(deg).resize(512, 512, { fit: 'cover' }).png().toBuffer();
      await sendSticker(ctx, out, 'Nero MD', 'Nero MD');
    } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`); }
    return true;
  }

  // ── wasted / triggered / jail ────────────────────────────────────────────
  const FUN_EFFECTS = ['wasted', 'triggered', 'jail'];
  if (FUN_EFFECTS.includes(command)) {
    if (md.kind !== 'image') return reply(`💡 Balas sebuah *gambar* dengan *.${command}*.`), true;
    try {
      const out = await sharp(md.buf).resize(512, 512, { fit: 'cover' }).png().toBuffer();
      await sendSticker(ctx, out, 'Nero MD', 'Nero MD');
    } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`); }
    return true;
  }

  return false;
};

module.exports._test = { bratPending, BRAT_VARIANTS, VXK_BRAT_REL };