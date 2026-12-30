// Koleksi stiker untuk fitur reaksi stiker (.addstc / .rstc).
//
// Setiap pengguna punya koleksi sendiri (kunci = nomor pengirim), maks 50 stiker.
// Stiker disimpan sebagai file di data/stickers/ (WebP + Ogg kalau bersuara),
// sedangkan daftar-nya di sessions/sticker-store.json. Penulisan ditunda
// (debounce) seperti lib/store-data.js supaya tidak menulis file tiap pesan.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DIR = path.join(__dirname, '..', 'sessions');
const FILE = path.join(DIR, 'sticker-store.json');
const STC_DIR = path.join(__dirname, '..', 'data', 'stickers');
fs.mkdirSync(DIR, { recursive: true });
fs.mkdirSync(STC_DIR, { recursive: true });

const LIMIT = 50; // maksimal stiker per pengguna
const numberOf = (jid = '') => String(jid).split('@')[0].split(':')[0];

function load() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return j && typeof j === 'object' ? j : { users: {} };
  } catch {
    return { users: {} };
  }
}

let data = load();
if (!data.users || typeof data.users !== 'object') data.users = {};
let timer = null;

function flush() {
  clearTimeout(timer);
  timer = null;
  try { fs.writeFileSync(FILE, JSON.stringify(data, null, 2)); } catch {}
}
function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 800);
  if (timer.unref) timer.unref();
}
process.on('exit', flush);

function keyOf(senderJid) { return numberOf(senderJid); }

// Daftar entri milik satu pengguna (tanpa isi file).
function list(senderJid) {
  const arr = data.users[keyOf(senderJid)];
  return Array.isArray(arr) ? arr : [];
}
function count(senderJid) { return list(senderJid).length; }

function removeFiles(entry) {
  for (const f of [entry?.webp, entry?.audio]) {
    if (!f) continue;
    try { fs.unlinkSync(path.join(STC_DIR, f)); } catch {}
  }
}

// Simpan satu stiker. sticker = Buffer WebP, audio = Buffer Ogg (opsional).
function add(senderJid, { sticker, audio = null, animated = false, seconds = 0 }) {
  const k = keyOf(senderJid);
  const arr = (data.users[k] ||= []);
  if (arr.length >= LIMIT) throw new Error(`koleksi penuh (maks ${LIMIT} stiker)`);
  const id = crypto.randomBytes(6).toString('hex');
  const webpRel = `${id}.webp`;
  fs.writeFileSync(path.join(STC_DIR, webpRel), sticker);
  let audioRel = null;
  if (audio && audio.length) {
    audioRel = `${id}.ogg`;
    fs.writeFileSync(path.join(STC_DIR, audioRel), audio);
  }
  const entry = { id, webp: webpRel, audio: audioRel, animated: !!animated, seconds: Number(seconds) || 0, at: Date.now() };
  arr.push(entry);
  save();
  return { index: arr.length, total: arr.length, entry };
}

// Ambil entri ke-`index` (1-based) lengkap dengan isi file-nya.
function get(senderJid, index) {
  const arr = list(senderJid);
  const entry = arr[index - 1];
  if (!entry) return null;
  try {
    return {
      ...entry,
      sticker: fs.readFileSync(path.join(STC_DIR, entry.webp)),
      audioBuf: entry.audio ? fs.readFileSync(path.join(STC_DIR, entry.audio)) : null,
    };
  } catch {
    return null;
  }
}

function del(senderJid, index) {
  const k = keyOf(senderJid);
  const arr = list(senderJid);
  const entry = arr[index - 1];
  if (!entry) return null;
  removeFiles(entry);
  arr.splice(index - 1, 1);
  save();
  return entry;
}

function clear(senderJid) {
  const k = keyOf(senderJid);
  const arr = list(senderJid);
  for (const e of arr) removeFiles(e);
  const n = arr.length;
  data.users[k] = [];
  save();
  return n;
}

module.exports = { LIMIT, list, count, add, get, del, clear, keyOf };
