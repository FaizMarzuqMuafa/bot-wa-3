// Data SEWA BOT per grup: masa aktif, owner grup, pause, ban grup, min member,
// lockjoin, command nonaktif per grup, dan riwayat kejadian.
// Disimpan di sessions/sewa.json (penulisan ditunda/debounce seperti store-data).
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', 'sessions');
const FILE = path.join(DIR, 'sewa.json');
fs.mkdirSync(DIR, { recursive: true });

const numberOf = (jid = '') => String(jid).split('@')[0].split(':')[0];

function load() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (j && typeof j === 'object') {
      if (!j.rentals || typeof j.rentals !== 'object') j.rentals = {};
      if (!Array.isArray(j.history)) j.history = [];
      return j;
    }
  } catch {}
  return { rentals: {}, history: [], mode: undefined };
}

let data = load();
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

// ── record sewa ─────────────────────────────────────────────────────────────
function get(chat) {
  return chat ? data.rentals[String(chat)] || null : null;
}
function set(chat, rec) {
  data.rentals[String(chat)] = rec;
  save();
  return rec;
}
function remove(chat) {
  const rec = get(chat);
  if (rec) delete data.rentals[String(chat)];
  save();
  return rec;
}
function all() {
  return Object.values(data.rentals).sort((a, b) => (a.expiresAt || Infinity) - (b.expiresAt || Infinity));
}

// Apakah `jid` cocok dengan salah satu identitas owner grup?
function isOwnerOf(rec, jid) {
  if (!rec || !jid) return false;
  const n = numberOf(jid);
  if (!n) return false;
  const ids = [rec.ownerJid, ...(rec.ownerIds || [])];
  return ids.some((x) => numberOf(x) === n);
}

// ── riwayat ─────────────────────────────────────────────────────────────────
function addHistory(type, chat, actorNumber, detail) {
  data.history.push({ at: Date.now(), type, chat: String(chat || ''), actor: String(actorNumber || ''), detail: String(detail || '') });
  if (data.history.length > 500) data.history = data.history.slice(-500);
  save();
}
function history(chat, limit = 30) {
  const list = chat ? data.history.filter((h) => h.chat === String(chat)) : data.history;
  return list.slice(-limit);
}

// Mode penegakan sewa (override runtime; undefined = ikut config.sewaMode).
function getMode(fallback) {
  return typeof data.mode === 'boolean' ? data.mode : !!fallback;
}
function setMode(on) {
  data.mode = !!on;
  save();
}

module.exports = { get, set, remove, all, isOwnerOf, addHistory, history, flush, save, numberOf, getMode, setMode };
