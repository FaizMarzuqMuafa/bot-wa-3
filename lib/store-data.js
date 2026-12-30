// Penyimpanan data STORE per chat (grup atau PM): daftar item, template,
// info pembayaran/QRIS, template notifikasi, testimoni, dan order.
// Disimpan di sessions/store.json (terpisah dari settings.json) + gambar di
// data/store/. Penulisan ditunda (debounce) seperti lib/sessions.js.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'sessions');
const FILE = path.join(DIR, 'store.json');
const IMG_DIR = path.join(__dirname, '..', 'data', 'store');
fs.mkdirSync(DIR, { recursive: true });
fs.mkdirSync(IMG_DIR, { recursive: true });

// Template default (bisa diubah user lewat .setlist / .setproses / .setdone)
const TPL_LIST = '🛍️ *DAFTAR PRODUK*\n\n@items\n\n_Ketik nama produknya atau .getlist <key>_';
const TPL_PROSES = '✅ Pesanan *@item* (@nominal) sudah *DIPROSES*.\n🕒 @jam WIB • @tanggal\n👤 Admin: @admin\n\nTerima kasih kak @user 🙏';
const TPL_DONE = '🎉 Transaksi *@item* (@nominal) *SELESAI*.\n🕒 @jam WIB • @tanggal\n👤 Admin: @admin\n\nTerima kasih sudah order, @user 🙏';

function load() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return j && typeof j === 'object' ? j : { chats: {} };
  } catch {
    return { chats: {} };
  }
}

let data = load();
if (!data.chats) data.chats = {};
let timer = null;

function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 800);
}
function flush() {
  clearTimeout(timer);
  try { fs.writeFileSync(FILE, JSON.stringify(data, null, 2)); } catch {}
}

// Ambil (dan inisialisasi) data satu chat.
function chat(jid) {
  const key = String(jid || '');
  const c = (data.chats[key] ||= {});
  if (!c.items || typeof c.items !== 'object') c.items = {};
  if (typeof c.template !== 'string') c.template = '';
  if (typeof c.pay !== 'string') c.pay = '';
  if (typeof c.qris !== 'string') c.qris = '';
  if (typeof c.proses !== 'string') c.proses = '';
  if (typeof c.done !== 'string') c.done = '';
  if (!Array.isArray(c.testi)) c.testi = [];
  if (!c.testiInvites || typeof c.testiInvites !== 'object') c.testiInvites = {};
  if (!Array.isArray(c.orders)) c.orders = [];
  return c;
}

function all() { return data; }

// Cari key item (case-insensitive). Mengembalikan key asli atau null.
function findKey(c, input) {
  const q = String(input || '').trim().toLowerCase();
  if (!q) return null;
  for (const k of Object.keys(c.items || {})) {
    if (k.toLowerCase() === q) return k;
  }
  return null;
}

// Harga dari teks: "Rp25.000", "25k", "25rb", "1jt", "25000".
// Hanya dianggap harga kalau ada penanda mata uang ATAU angkanya >= 1000.
function parsePrice(text) {
  const s = String(text || '').toLowerCase();
  const m = s.match(/(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+)\s*(jt|juta|k|rb|ribu)?/);
  if (!m) return null;
  const hasCurrency = /(?:rp|jt|juta|\bk\b|rb|ribu)/.test(s);
  let digits = m[1];
  if (/[.,]\d{3}/.test(digits)) digits = digits.replace(/[.,]/g, '');
  else digits = digits.replace(',', '.');
  let v = parseFloat(digits);
  if (!Number.isFinite(v)) return null;
  const unit = m[2] || '';
  if (unit === 'k' || unit === 'rb' || unit === 'ribu') v *= 1000;
  if (unit === 'jt' || unit === 'juta') v *= 1000000;
  if (!hasCurrency && v < 1000) return null;
  return Math.round(v);
}

const fmtRp = (n) => 'Rp' + Number(n || 0).toLocaleString('id-ID');

// Isi template: ganti @item @nominal @jam @tanggal @user @admin (+ @items).
function render(template, vars = {}) {
  return String(template || '').replace(/@([a-z]+)/gi, (all, name) => {
    const key = String(name).toLowerCase();
    return Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key] ?? '') : all;
  });
}

let seq = 0;
function newId(prefix = 'ORD') {
  seq = (seq + 1) % 1296;
  return `${prefix}-${Date.now().toString(36).toUpperCase()}${seq.toString(36).toUpperCase().padStart(2, '0')}`;
}

module.exports = {
  IMG_DIR, chat, all, save, flush, findKey, parsePrice, fmtRp, render, newId,
  TPL_LIST, TPL_PROSES, TPL_DONE,
};