// Kategori CANVAS: generator gambar dari KyzzNekoo API (https://api.kyzznekoo.my.id).
// Semua 16 endpoint canvas dipakai; 2 di antaranya (quoteimg, fakecall) saat
// pengecekan masih error di sisi penyedia, jadi balasannya dibuat jelas.
// Sumber gambar (parameter `url`) diambil berurutan: URL di argumen ->
// gambar yang dikirim/dibalas (di-upload ke CDN API) -> foto profil pengirim
// (di-upload ulang) -> avatar netral. Dengan begini API selalu menerima URL
// publik yang benar-benar bisa di-fetch.
const config = require('../../config');
const ui = require('../ui');
const { getMediaTarget, downloadMedia, getBuffer, numberOf } = require('../utils');

const prefix = config.prefix;
const API = config.canvas?.baseUrl || 'https://api.kyzznekoo.my.id';
const KEY = config.canvas?.apiKey || '';
const AUTH = () => ({ 'X-apikey': KEY });
const TIMEOUT = 60000;

// Cache foto profil -> URL CDN per pengirim (biar tidak upload ulang terus).
const ppCache = new Map();

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cut = (s, n = 300) => { s = clean(s); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; };
const parts = (s) => String(s || '').split('|').map((x) => clean(x));
const firstUrl = (text) => (String(text || '').match(/https?:\/\/\S+/i) || [])[0] || '';
// Waktu WIB (UTC+7) tanpa bergantung format locale.
const wib = () => new Date(Date.now() + 7 * 60 * 60 * 1000);
const today = () => {
  const d = wib();
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}-${mm}-${d.getUTCFullYear()}`;
};
const nowHM = () => {
  const d = wib();
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

function sniff(buf) {
  if (!buf || buf.length < 4) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { mime: 'image/png', ext: 'png' };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.subarray(0, 3).toString() === 'GIF') return { mime: 'image/gif', ext: 'gif' };
  if (buf.subarray(8, 12).toString() === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return { mime: 'image/jpeg', ext: 'jpg' };
}

// Baca respons canvas: kalau gambar valid -> Buffer, kalau JSON error -> throw pesan asli.
async function readImage(r) {
  const ct = String(r.headers.get('content-type') || '');
  if (/^image\//i.test(ct)) {
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 200) return buf;
  }
  let j = null;
  try { j = JSON.parse(await r.text()); } catch {}
  const msg = j?.data?.message || j?.message || `HTTP ${r.status}`;
  throw new Error(msg);
}

async function apiGet(path, params = {}) {
  const u = new URL(API + path);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') u.searchParams.set(k, String(v).trim());
  }
  const r = await fetch(u, { headers: AUTH(), signal: AbortSignal.timeout(TIMEOUT) });
  return readImage(r);
}

async function apiPostJson(path, body = {}) {
  const r = await fetch(API + path, {
    method: 'POST',
    headers: { ...AUTH(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  return readImage(r);
}

async function apiPostFile(path, buf) {
  const { mime, ext } = sniff(buf);
  const fd = new FormData();
  fd.append('file', new Blob([buf], { type: mime }), `image.${ext}`);
  const r = await fetch(API + path, { method: 'POST', headers: AUTH(), body: fd, signal: AbortSignal.timeout(TIMEOUT) });
  return readImage(r);
}

// Upload buffer ke CDN API -> URL publik (dipakai untuk gambar reply / foto profil).
async function uploadCdn(buf) {
  const { mime, ext } = sniff(buf);
  const fd = new FormData();
  fd.append('file', new Blob([buf], { type: mime }), `image.${ext}`);
  const r = await fetch(`${API}/api/upload/cdn`, { method: 'POST', headers: AUTH(), body: fd, signal: AbortSignal.timeout(TIMEOUT) });
  let j = null;
  try { j = await r.json(); } catch {}
  const url = j?.data?.url;
  if (!url) throw new Error(j?.data?.message || `upload HTTP ${r.status}`);
  return url;
}

// Gambar yang dikirim bersama perintah atau yang dibalas.
async function mediaBuffer(ctx) {
  const target = getMediaTarget(ctx.msg, ctx.from);
  const m = target.message || {};
  const isImg = m.imageMessage || m.stickerMessage || (m.documentMessage && /^image\//i.test(m.documentMessage.mimetype || ''));
  if (!isImg) return null;
  try { return await downloadMedia(ctx.sock, target); } catch { return null; }
}

// Foto profil pengirim -> URL CDN (di-cache 1 jam). Null kalau tidak ada.
async function senderAvatarUrl(ctx) {
  const key = String(ctx.senderJid || '');
  const hit = ppCache.get(key);
  if (hit && Date.now() - hit.at < 60 * 60 * 1000) return hit.url;
  try {
    const pp = await ctx.sock.profilePictureUrl(ctx.senderJid, 'image');
    if (!pp) return null;
    const buf = await getBuffer(pp);
    if (!buf || buf.length < 100) return null;
    const url = await uploadCdn(buf);
    ppCache.set(key, { url, at: Date.now() });
    return url;
  } catch { return null; }
}

// URL gambar untuk parameter `url` canvas.
async function imageUrl(ctx) {
  const fromText = firstUrl(ctx.text);
  if (fromText) return fromText;
  const mb = await mediaBuffer(ctx);
  if (mb) return uploadCdn(mb);
  const av = await senderAvatarUrl(ctx);
  if (av) return av;
  return `https://i.pravatar.cc/512?u=${encodeURIComponent(numberOf(ctx.senderJid) || 'nero')}`;
}

// Buffer gambar untuk endpoint multipart.
async function imageBuffer(ctx) {
  const fromText = firstUrl(ctx.text);
  if (fromText) return getBuffer(fromText);
  const mb = await mediaBuffer(ctx);
  if (mb) return mb;
  const av = await senderAvatarUrl(ctx);
  if (av) return getBuffer(av);
  return getBuffer(`https://i.pravatar.cc/512?u=${encodeURIComponent(numberOf(ctx.senderJid) || 'nero')}`);
}

// Kirim hasil canvas sebagai foto. Gambar raksasa (mis. fakedana 14 MB)
// dikecilkan dulu supaya cepat terkirim dan tidak kena batas media WhatsApp.
async function sendImage(ctx, buf, caption) {
  let out = buf;
  let mime = sniff(buf).mime;
  if (buf.length > 5 * 1024 * 1024) {
    try {
      const sharp = require('sharp');
      out = await sharp(buf).resize({ width: 1400, withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
      mime = 'image/jpeg';
    } catch { out = buf; }
  }
  const text = `${caption}\n\n_${config.footer}_`;
  return ctx.sock.sendMessage(
    ctx.from,
    { image: out, mimetype: mime, caption: text },
    config.quotedReply ? { quoted: ctx.msg } : undefined,
  );
}

// Keterangan tambahan untuk endpoint yang terbukti rusak di sisi penyedia.
function explain(cmd, msg) {
  if (cmd === 'quoteimg' && /404/i.test(msg)) return `${msg} — endpoint Quote Image sedang error di server penyedia.`;
  if (cmd === 'fakecall' && /remote source/i.test(msg)) return `${msg} — endpoint Fake Call sedang error di server penyedia.`;
  if (/401|403|unauthorized|invalid.*(?:api|key)|api.?key.*(?:invalid|required|missing)/i.test(msg)) {
    return `${msg} — endpoint canvas ini butuh API key valid: isi *config.canvas.apiKey* dengan key penyedia canvas kamu (di build public memang dikosongkan).`;
  }
  return msg;
}

// ── Render lokal (fallback) untuk 2 endpoint yang rusak di sisi penyedia ─────
// quoteimg & fakecall tetap bisa dipakai walau API-nya error: digambar sendiri
// dengan sharp + SVG memakai foto/URL yang sama.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function wrapText(text, perLine) {
  const lines = [];
  let cur = '';
  for (const w of String(text || '').split(/\s+/).filter(Boolean)) {
    if (!cur) cur = w;
    else if ((`${cur} ${w}`).length <= perLine) cur += ` ${w}`;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

async function renderQuoteLocal(ctx, { text, author, size }) {
  const sharp = require('sharp');
  const [W, H] = (size === '9:16' || size === '19:16')
    ? [1080, 1920]
    : size === '16:9' ? [1920, 1080] : [1080, 1080];
  const src = await imageBuffer(ctx);
  const bg = await sharp(src).resize({ width: W, height: H, fit: 'cover' }).blur(24).modulate({ brightness: 0.42 }).toBuffer();
  let fs = 52;
  let lines = wrapText(text, 28);
  if (lines.length > 6) { fs = 42; lines = wrapText(text, 34); }
  if (lines.length > 9) { fs = 34; lines = wrapText(text, 44); }
  const lh = Math.round(fs * 1.45);
  const total = lines.length * lh + 130;
  const startY = Math.round(H / 2 - total / 2 + fs);
  const body = lines.map((l, i) => `<text x="50%" y="${startY + i * lh}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="${fs}" fill="#ffffff">${esc(l)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect width="100%" height="100%" fill="rgba(0,0,0,0.35)"/>
    <text x="50%" y="${startY - lh - 20}" text-anchor="middle" font-family="DejaVu Serif, serif" font-size="${Math.round(fs * 2.2)}" fill="rgba(255,255,255,0.28)">&#8220;</text>
    ${body}
    <text x="50%" y="${startY + lines.length * lh + 44}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="${Math.round(fs * 0.62)}" fill="rgba(255,255,255,0.82)">&#8212; ${esc(author)}</text>
    <text x="${W - 44}" y="${H - 36}" text-anchor="end" font-family="DejaVu Sans, sans-serif" font-size="24" fill="rgba(255,255,255,0.5)">${esc(config.botName)}</text>
  </svg>`;
  return sharp(bg).composite([{ input: Buffer.from(svg) }]).png().toBuffer();
}

const PHONE_PATH = 'M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z';

async function renderCallLocal(ctx, { name, duration }) {
  const sharp = require('sharp');
  const W = 1080;
  const H = 1920;
  const src = await imageBuffer(ctx);
  const bg = await sharp(src).resize({ width: W, height: H, fit: 'cover' }).blur(30).modulate({ brightness: 0.3 }).toBuffer();
  const size = 320;
  const mask = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`);
  const avatar = await sharp(src)
    .resize(size, size, { fit: 'cover' })
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer();
  const avatarTop = 470;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <text x="50%" y="250" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="42" fill="rgba(255,255,255,0.8)">WhatsApp</text>
    <text x="50%" y="${avatarTop + size + 120}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="66" fill="#ffffff">${esc(name)}</text>
    <text x="50%" y="${avatarTop + size + 192}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="38" fill="rgba(255,255,255,0.75)">Panggilan suara &#8226; ${esc(duration)}</text>
    <circle cx="${W / 2 - 190}" cy="1560" r="92" fill="#ff3b30"/>
    <g transform="translate(${W / 2 - 190 - 48}, ${1560 - 48}) scale(4)" fill="#ffffff">
      <path transform="rotate(135 12 12)" d="${PHONE_PATH}"/>
    </g>
    <circle cx="${W / 2 + 190}" cy="1560" r="92" fill="#25d366"/>
    <g transform="translate(${W / 2 + 190 - 48}, ${1560 - 48}) scale(4)" fill="#ffffff">
      <path d="${PHONE_PATH}"/>
    </g>
    <text x="${W / 2 - 190}" y="1710" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="28" fill="rgba(255,255,255,0.7)">Tolak</text>
    <text x="${W / 2 + 190}" y="1710" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="28" fill="rgba(255,255,255,0.7)">Angkat</text>
  </svg>`;
  return sharp(bg)
    .composite([
      { input: avatar, left: Math.round(W / 2 - size / 2), top: avatarTop },
      { input: Buffer.from(svg) },
    ])
    .png()
    .toBuffer();
}

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const ML_RANKS = ['imo', 'glory', 'mawi', 'honor', 'legend', 'epic', 'gm'];

const tokens = (s) => String(s || '').trim().split(/\s+/).filter(Boolean);
const isDur = (s) => /^\d{1,3}([:.]\d{1,2}){1,2}$/.test(String(s || ''));

// "Nama | Rank" atau "Nama Rank" (token terakhir = rank valid).
function nameAndRank(text, ranks) {
  const pp = parts(text);
  if (pp.length > 1) return { name: pp[0], rank: (pp[1] || '').toLowerCase() };
  const t = tokens(text);
  const last = (t[t.length - 1] || '').toLowerCase();
  if (t.length > 1 && ranks.includes(last)) return { name: t.slice(0, -1).join(' '), rank: last };
  return { name: clean(text), rank: '' };
}

// "Nama | Durasi" atau "Nama 00:30" (token terakhir = durasi).
function nameAndDuration(text) {
  const pp = parts(text);
  if (pp.length > 1) return { name: pp[0], dur: pp[1] || '00:30' };
  const t = tokens(text);
  if (t.length > 1 && isDur(t[t.length - 1])) return { name: t.slice(0, -1).join(' '), dur: t[t.length - 1] };
  return { name: clean(text), dur: '00:30' };
}

module.exports = async (ctx) => {
  const { command, reply } = ctx;
  const p = parts(ctx.text);
  const text = clean(ctx.text);
  const say = (t) => reply(`💡 ${t}`);

  try {
    switch (command) {
      // ── Efek foto ──────────────────────────────────────────────────────────
      case 'wastedimg': {
        const buf = await imageBuffer(ctx);
        if (!buf) return say(`Kirim/balas gambar, atau tempel URL-nya.\nContoh: *${prefix}wastedimg https://contoh.com/foto.jpg*`), true;
        await reply('⏳ Membuat efek WASTED…');
        const out = await apiPostFile('/api/canvas/wasted', buf);
        await sendImage(ctx, out, '🖼️ *CANVAS — WASTED*');
        return true;
      }

      // ── Kartu identitas ────────────────────────────────────────────────────
      case 'ektp': {
        const nama = clean(p[0]);
        if (!nama) return say(`Contoh: *${prefix}ektp ${ctx.name || 'Gavisa'} | Bogor, 01-01-2000 | Jl. Contoh No. 1*\nUrutan: nama | ttl | alamat | pekerjaan (opsional).`), true;
        const ttl = p[1] || 'Bogor, 01-01-2000';
        const alamat = p[2] || 'Jl. Contoh No. 1';
        const pekerjaan = p[3] || 'PELAJAR';
        const pas = await imageUrl(ctx);
        await reply('⏳ Membuat E-KTP…');
        const out = await apiGet('/api/canvas/ektp', {
          provinsi: 'Jawa Barat', kota: 'Kabupaten Bogor', nik: '3201010101010001',
          nama: cut(nama, 40), ttl, jenis_kelamin: 'LAKI-LAKI', golongan_darah: 'O',
          alamat, rt_rw: '001/002', kel_desa: 'Cibinong', kecamatan: 'Cibinong',
          agama: 'Islam', status: 'BELUM KAWIN', pekerjaan, kewarganegaraan: 'WNI',
          masa_berlaku: 'SEUMUR HIDUP', terbuat: today(), pas_photo: pas,
        });
        await sendImage(ctx, out, `🪪 *CANVAS — E-KTP*\n👤 ${cut(nama, 40)}`);
        return true;
      }

      // ── Sosial media palsu ────────────────────────────────────────────────
      case 'igcard': {
        const username = clean(p[0]);
        if (!username) return say(`Contoh: *${prefix}igcard ${ctx.name || 'neromd'} | ${ctx.name || 'Nero MD'}*\nUrutan: username | nama tampilan (opsional).`), true;
        const nama = clean(p[1]) || username;
        const img = await imageUrl(ctx);
        await reply('⏳ Membuat kartu profil Instagram…');
        const out = await apiPostJson('/api/canvas/v2/instagram', { img, profile: img, username: cut(username, 30), name: cut(nama, 40) });
        await sendImage(ctx, out, `📸 *CANVAS — INSTAGRAM*\n👤 ${cut(nama, 40)} (@${cut(username, 30)})`);
        return true;
      }
      case 'fakeig': {
        const nama = clean(p[0]);
        if (!nama) return say(`Contoh: *${prefix}fakeig ${ctx.name || 'Gavisa'} | Halo dunia*\nUrutan: nama | teks postingan (opsional).`), true;
        const teks = p[1] || `Halo dari bot ${config.botName}`;
        const url = await imageUrl(ctx);
        await reply('⏳ Membuat post Instagram palsu…');
        const out = await apiPostJson('/api/canvas/instagram', { url, name: cut(nama, 40), text: cut(teks, 300) });
        await sendImage(ctx, out, `📸 *CANVAS — FAKE INSTAGRAM*\n👤 ${cut(nama, 40)}\n💬 ${cut(teks, 80)}`);
        return true;
      }
      case 'fakech': {
        const nama = clean(p[0]);
        if (!nama) return say(`Contoh: *${prefix}fakech ${ctx.name || 'Nero'} Channel | 1.000 | 12:30*\nUrutan: nama | pengikut | jam (opsional).`), true;
        const pengikut = p[1] || '1.000';
        const jam = p[2] || nowHM();
        const url = await imageUrl(ctx);
        await reply('⏳ Membuat kartu channel…');
        const out = await apiGet('/api/canvas/ch', { url, nama: cut(nama, 40), pengikut, jam });
        await sendImage(ctx, out, `📢 *CANVAS — FAKE CHANNEL*\n📛 ${cut(nama, 40)}\n👥 ${pengikut} pengikut`);
        return true;
      }

      // ── Saldo dompet palsu ────────────────────────────────────────────────
      case 'fakegopay': {
        const saldo = p[0] || '1000000';
        const koin = p[1] || '500';
        const terpakai = p[2] || '250000';
        const bulan = p[3] || MONTHS[wib().getUTCMonth()];
        for (const [label, val] of [['saldo', saldo], ['koin', koin], ['terpakai', terpakai]]) {
          if (!/^\d+$/.test(val)) return say(`Parameter ${label} harus angka.\nContoh: *${prefix}fakegopay 1000000 | 500 | 250000 | Desember*`), true;
        }
        await reply('⏳ Membuat kartu GoPay…');
        const out = await apiGet('/api/canvas/gopay', { saldo, koin, terpakai, bulan });
        await sendImage(ctx, out, `💳 *CANVAS — FAKE GOPAY*\n💰 Saldo: ${saldo}\n🪙 Koin: ${koin}\n📉 Terpakai: ${terpakai}\n📅 ${bulan}`);
        return true;
      }
      case 'fakeovo': {
        const amouth = p[0] || '100000';
        if (!/^\d+$/.test(amouth)) return say(`Jumlah harus angka.\nContoh: *${prefix}fakeovo 100000*`), true;
        await reply('⏳ Membuat kartu OVO…');
        const out = await apiGet('/api/canvas/ovo', { amouth });
        await sendImage(ctx, out, `💳 *CANVAS — FAKE OVO*\n💰 Saldo: ${amouth}`);
        return true;
      }
      case 'fakedana': {
        const saldo = p[0] || 'Rp1.000.000';
        await reply('⏳ Membuat kartu DANA…');
        const out = await apiGet('/api/canvas/fakedana', { saldo });
        await sendImage(ctx, out, `💳 *CANVAS — FAKE DANA*\n💰 Saldo: ${saldo}`);
        return true;
      }

      // ── Kartu game ─────────────────────────────────────────────────────────
      case 'fakeff': {
        const username = clean(p[0]);
        if (!username) return say(`Nama belum diisi.\nContoh: *${prefix}fakeff ${ctx.name || 'Gavisa'}*`), true;
        await reply('⏳ Membuat kartu Free Fire…');
        const out = await apiGet('/api/canvas/fakeff', { username: cut(username, 30) });
        await sendImage(ctx, out, `🎮 *CANVAS — FREE FIRE*\n👤 ${cut(username, 30)}`);
        return true;
      }
      case 'fakeml': {
        const { name: username, rank: r } = nameAndRank(ctx.text, ML_RANKS);
        if (!username) return say(`Nama belum diisi.\nContoh: *${prefix}fakeml ${ctx.name || 'Gavisa'} legend*`), true;
        const rank = (r || 'gm').toLowerCase();
        if (!ML_RANKS.includes(rank)) {
          return say(`Rank tidak valid. Pilihan: ${ML_RANKS.join(', ')}\nContoh: *${prefix}fakeml ${username} legend*`), true;
        }
        const avatar = await imageUrl(ctx);
        await reply('⏳ Membuat kartu Mobile Legends…');
        const out = await apiGet('/api/canvas/fakeml', { avatar, username: cut(username, 30), rank, border: '5' });
        await sendImage(ctx, out, `🎮 *CANVAS — MOBILE LEGENDS*\n👤 ${cut(username, 30)}\n🏅 ${rank.toUpperCase()}`);
        return true;
      }

      // ── Kartu meme / lucu-lucuan ───────────────────────────────────────────
      case 'petrick': {
        const nama = clean(p[0]);
        if (!nama) return say(`Contoh: *${prefix}petrick ${ctx.name || 'Gavisa'} | Tetap semangat*\nUrutan: nama | teks (opsional).`), true;
        const teks = p[1] || 'Tetap semangat dan terus berkarya.';
        await reply('⏳ Membuat kartu Petrick…');
        const out = await apiPostJson('/api/canvas/petrick', { name: cut(nama, 40), text: cut(teks, 300) });
        await sendImage(ctx, out, `🐟 *CANVAS — PETRICK*\n👤 ${cut(nama, 40)}\n💬 ${cut(teks, 80)}`);
        return true;
      }
      case 'fakewafat': {
        const nama = clean(p[0]);
        if (!nama) return say(`Contoh: *${prefix}fakewafat ${ctx.name || 'Gavisa'} | 01-01-2000 | 16-12-2026*\nUrutan: nama | lahir | wafat (opsional).`), true;
        const lahir = p[1] || '01-01-2000';
        const wafat = p[2] || today();
        const url = await imageUrl(ctx);
        await reply('⏳ Membuat kartu…');
        const out = await apiGet('/api/canvas/fakewafat', { url, nama: cut(nama, 40), lahir, wafat });
        await sendImage(ctx, out, `🪦 *CANVAS — FAKE WAFAT*\n👤 ${cut(nama, 40)}\n📅 ${lahir} — ${wafat}`);
        return true;
      }
      case 'fakeafinitas': {
        const url = await imageUrl(ctx);
        await reply('⏳ Membuat kartu afinitas…');
        const out = await apiGet('/api/canvas/fakeafinitas', { url });
        await sendImage(ctx, out, '🖼️ *CANVAS — FAKE AFINITAS*');
        return true;
      }
      case 'stktolol': {
        const nama = clean(p[0]);
        if (!nama) return say(`Nama belum diisi.\nContoh: *${prefix}stktolol ${ctx.name || 'Gavisa'}*`), true;
        await reply('⏳ Membuat kartu…');
        const out = await apiGet('/api/canvas/stktolol', { name: cut(nama, 40) });
        await sendImage(ctx, out, `😆 *CANVAS — STK TOLOL*\n👤 ${cut(nama, 40)}`);
        return true;
      }

      // ── Kutipan & panggilan palsu ──────────────────────────────────────────
      case 'quoteimg': {
        const teks = clean(p[0]);
        if (!teks) return say(`Teks belum diisi.\nContoh: *${prefix}quoteimg Tetap semangat | ${ctx.name || 'Nero'} | 1:1*`), true;
        const author = p[1] || clean(ctx.name) || 'Nero';
        const size = p[2] || '1:1';
        const url = await imageUrl(ctx);
        await reply('⏳ Membuat gambar kutipan…');
        let out;
        try {
          out = await apiGet('/api/canvas/quoteimg', { url, text: cut(teks, 300), author: cut(author, 30), size });
        } catch (e) {
          console.log(`[canvas] quoteimg API gagal (${e.message}) — render lokal`);
          out = await renderQuoteLocal(ctx, { text: cut(teks, 300), author: cut(author, 30), size });
        }
        await sendImage(ctx, out, `💬 *CANVAS — QUOTE IMAGE*\n✍️ ${cut(author, 30)}`);
        return true;
      }
      case 'fakecall': {
        const { name: nama, dur } = nameAndDuration(ctx.text);
        if (!nama) return say(`Nama belum diisi.\nContoh: *${prefix}fakecall ${ctx.name || 'Gavisa'} | 00:30*`), true;
        const url = await imageUrl(ctx);
        await reply('⏳ Membuat kartu panggilan…');
        let out;
        try {
          out = await apiGet('/api/canvas/v2/fakecall', { url, name: cut(nama, 40), duration: dur });
        } catch (e) {
          console.log(`[canvas] fakecall API gagal (${e.message}) — render lokal`);
          out = await renderCallLocal(ctx, { name: cut(nama, 40), duration: dur });
        }
        await sendImage(ctx, out, `📞 *CANVAS — FAKE CALL*\n👤 ${cut(nama, 40)}\n⏱ ${dur}`);
        return true;
      }

      // Menu cepat kategori canvas.
      case 'canvasmenu': {
        const { section } = require('../menu');
        return reply(section('canvas', prefix)), true;
      }

      default:
        return false;
    }
  } catch (e) {
    const msg = explain(command, e?.message || String(e));
    console.log(`[canvas] ${command} gagal: ${msg}`);
    await reply(`😕 Maaf, belum berhasil membuat gambar: ${msg}`);
    return true;
  }
};