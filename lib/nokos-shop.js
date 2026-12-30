// Penyimpanan & ledger sistem pembeli Nokos (saldo user, pesanan, top-up QRIS,
// pemulihan pembelian ambigu). Dipisah dari sessions/nokos.json (pending tool
// owner). File: sessions/nokos-shop.json (mode 600).
//
// Semua perubahan saldo WAJIB lewat withUserLock() + credit()/debit() agar
// tidak terjadi double-spend / race saat banyak request bersamaan.
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', 'sessions');
const FILE = path.join(DIR, 'nokos-shop.json');
fs.mkdirSync(DIR, { recursive: true });

function emptyData() {
  return { users: {}, orders: {}, topups: {}, recoveries: {}, recentLedger: [] };
}

function load() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (!j || typeof j !== 'object') return emptyData();
    const d = { ...emptyData(), ...j };
    for (const k of ['users', 'orders', 'topups', 'recoveries']) {
      if (!d[k] || typeof d[k] !== 'object' || Array.isArray(d[k])) d[k] = {};
    }
    if (!Array.isArray(d.recentLedger)) d.recentLedger = [];
    return d;
  } catch {
    return emptyData();
  }
}

const data = load();
let timer = null;

function flush() {
  clearTimeout(timer);
  timer = null;
  try {
    fs.writeFileSync(FILE, JSON.stringify(data, null, 2), { mode: 0o600 });
    try { fs.chmodSync(FILE, 0o600); } catch {}
  } catch {}
}
function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 400);
  if (timer.unref) timer.unref();
}
process.on('exit', flush);

// ── Kunci per user (antrean serial) ────────────────────────────────────────
const locks = new Map();
function withUserLock(userKey, fn) {
  const key = String(userKey || '');
  const prev = locks.get(key) || Promise.resolve();
  const next = prev.then(fn, fn);
  const guard = next.catch(() => {});
  locks.set(key, guard);
  guard.finally(() => { if (locks.get(key) === guard) locks.delete(key); });
  return next;
}

// ── Identitas user ─────────────────────────────────────────────────────────
const userKeyOf = (jid) => String(jid || '').split(':')[0].trim().toLowerCase();
const numberFromKey = (key) => String(key || '').split('@')[0].split(':')[0];

function ensureUser(key, { jid, name } = {}) {
  const k = String(key || '');
  if (!k) return null;
  let u = data.users[k];
  if (!u) {
    u = data.users[k] = {
      key: k,
      number: numberFromKey(k),
      jid: jid || k,
      name: name || '',
      balance: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ledger: [],
    };
    save();
  }
  if (!Array.isArray(u.ledger)) u.ledger = [];
  if (jid && jid !== u.jid) u.jid = jid;
  if (name && name !== u.name) { u.name = String(name).slice(0, 60); save(); }
  if (typeof u.balance !== 'number' || !Number.isFinite(u.balance)) u.balance = 0;
  if (!u.number) u.number = numberFromKey(k);
  return u;
}

function getUser(key) {
  return data.users[String(key || '')] || null;
}
function allUsers() {
  return Object.values(data.users);
}

function addLedger(u, entry) {
  const e = {
    id: entry.id || `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    at: Date.now(),
    type: String(entry.type || 'adjust'),
    amount: Math.round(Number(entry.amount) || 0),
    balanceAfter: u.balance,
    ref: String(entry.ref || ''),
    note: String(entry.note || '').slice(0, 160),
  };
  u.ledger.unshift(e);
  if (u.ledger.length > 200) u.ledger.length = 200;
  data.recentLedger.unshift({ ...e, userKey: u.key, number: u.number || numberFromKey(u.key), name: u.name || '' });
  if (data.recentLedger.length > 1000) data.recentLedger.length = 1000;
  u.updatedAt = Date.now();
  return e;
}

// Panggil di dalam withUserLock(userKey).
function credit(userKey, amount, { type = 'topup', note = '', ref = '' } = {}) {
  const amt = Math.round(Number(amount) || 0);
  if (!(amt > 0)) return null;
  const u = ensureUser(userKey);
  if (!u) return null;
  u.balance += amt;
  const tx = addLedger(u, { type, amount: amt, note, ref });
  flush();
  return { balance: u.balance, tx };
}

// Panggil di dalam withUserLock(userKey). Mengembalikan null bila saldo kurang.
function debit(userKey, amount, { type = 'purchase', note = '', ref = '' } = {}) {
  const amt = Math.round(Number(amount) || 0);
  if (!(amt > 0)) return null;
  const u = ensureUser(userKey);
  if (!u || u.balance < amt) return null;
  u.balance -= amt;
  const tx = addLedger(u, { type, amount: -amt, note, ref });
  flush();
  return { balance: u.balance, tx };
}

// ── Pesanan nomor (milik user bot) ─────────────────────────────────────────
function saveOrder(rec, { now = false } = {}) {
  if (!rec || !rec.id) return rec;
  data.orders[rec.id] = rec;
  if (now) flush(); else save();
  return rec;
}
function getOrder(id) {
  return data.orders[String(id || '')] || null;
}
function ordersOfUser(userKey) {
  const k = String(userKey || '');
  return Object.values(data.orders)
    .filter((o) => o && o.userKey === k)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}
function activeOrders() {
  return Object.values(data.orders).filter((o) => o && o.active !== false);
}
function allOrders() {
  return Object.values(data.orders).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

// ── Top-up QRIS ────────────────────────────────────────────────────────────
function saveTopup(rec, { now = false } = {}) {
  if (!rec || !rec.reference) return rec;
  data.topups[rec.reference] = rec;
  if (now) flush(); else save();
  return rec;
}
function getTopup(reference) {
  return data.topups[String(reference || '')] || null;
}
function activeTopupFor(userKey) {
  const k = String(userKey || '');
  return Object.values(data.topups).find((t) => t && t.userKey === k && t.active !== false && ['preparing', 'pending', 'requires_review'].includes(t.status)) || null;
}
function activeTopups() {
  return Object.values(data.topups).filter((t) => t && t.active !== false);
}
function allTopups() {
  return Object.values(data.topups).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

// ── Pemulihan pembelian ambigu (hold saldo, retry manual Idempotency-Key) ──
function saveRecovery(rec) {
  if (!rec || !rec.token) return rec;
  data.recoveries[rec.token] = rec;
  flush();
  return rec;
}
function getRecovery(token) {
  return data.recoveries[String(token || '')] || null;
}
function delRecovery(token) {
  const t = String(token || '');
  if (data.recoveries[t]) {
    delete data.recoveries[t];
    flush();
  }
}

// Ubah label transaksi yang referensinya cocok (mis. hold → purchase setelah
// pemulihan berhasil), supaya riwayat saldo user tidak membingungkan.
function reclassify(userKey, refFilter, patch = {}) {
  const key = String(userKey || '');
  const ref = String(refFilter || '');
  const u = data.users[key];
  if (!u) return false;
  let changed = false;
  const apply = (tx) => {
    if (!tx || tx.ref !== ref) return false;
    if (patch.type) tx.type = patch.type;
    if (patch.note) tx.note = patch.note;
    if (patch.ref) tx.ref = patch.ref;
    return true;
  };
  for (const tx of u.ledger || []) if (apply(tx)) changed = true;
  for (const tx of data.recentLedger) if (tx.userKey === key && apply(tx)) changed = true;
  if (changed) flush();
  return changed;
}

function newId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

module.exports = {
  data,
  save,
  flush,
  withUserLock,
  userKeyOf,
  numberFromKey,
  ensureUser,
  getUser,
  allUsers,
  reclassify,
  credit,
  debit,
  saveOrder,
  getOrder,
  ordersOfUser,
  activeOrders,
  allOrders,
  saveTopup,
  getTopup,
  activeTopupFor,
  activeTopups,
  allTopups,
  saveRecovery,
  getRecovery,
  delRecovery,
  newId,
};
