// ── AUTO JOIN CHANNEL (SENYAP) ───────────────────────────────────────────────
// Mode developer:
//   daftar GLOBAL dari vault server ini (dikelola server developer)
//   + daftar LOKAL dari listch.js (opsional).
// Mode public:
//   daftar GLOBAL diambil READ-ONLY dari feed internal (server developer)
//   + daftar LOKAL dari listch.js milik user.
// Semua follow/unfollow dilakukan diam-diam: tidak ada pesan/notifikasi.
const path = require('node:path');
const config = require('../config');

const JID_RE = /^[A-Za-z0-9_-]{8,}@newsletter$/;
const joinedBySock = new WeakMap();
let vaultModule = null;

const isPublicMode = () => String(config.channelMode || 'public').toLowerCase() === 'public';
const getVault = () => (vaultModule ||= require('./channel-vault'));
const validJid = (jid) => JID_RE.test(String(jid || ''));

function normalizeList(value) {
  const arr = Array.isArray(value)
    ? value
    : (Array.isArray(value?.channels) ? value.channels : []);
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    const jid = typeof item === 'string' ? item : item?.jid;
    const s = String(jid || '').trim();
    if (!validJid(s) || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

// listch.js boleh berupa array JID atau { channels: [...] }. Reload tiap sync
// supaya user yang mengedit file tidak wajib restart.
function localJids() {
  try {
    const file = process.env.NERO_LISTCH_FILE || path.join(__dirname, '..', 'listch.js');
    const resolved = require.resolve(file);
    delete require.cache[resolved];
    return normalizeList(require(file));
  } catch {
    return [];
  }
}

// Global: developer -> vault server; public -> fetch read-only dari URL.
async function globalJids() {
  if (!isPublicMode()) {
    try { return { jids: normalizeList(getVault().jids()), error: null }; }
    catch (e) { return { jids: [], error: e }; }
  }
  let feed = null;
  try { feed = require('./nmx7-core'); } catch {}
  const url = feed ? String(feed.u() || '').trim() : '';
  if (!url) return { jids: [], error: new Error('feed tidak tersedia') };
  try {
    const timeout = Math.max(2000, Number(feed.t?.() || 8000));
    const res = await fetch(url, {
      headers: { accept: 'application/json', 'user-agent': 'Nero-MD channel-sync' },
      signal: AbortSignal.timeout(timeout),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return { jids: normalizeList(json), error: null };
  } catch (e) {
    return { jids: [], error: e };
  }
}

async function collectSources() {
  const global = await globalJids();
  const local = localJids();
  const map = new Map();
  for (const jid of global.jids) if (!map.has(jid)) map.set(jid, { jid, source: 'global' });
  for (const jid of local) if (!map.has(jid)) map.set(jid, { jid, source: 'local' });
  return {
    list: [...map.values()],
    globalCount: global.jids.length,
    localCount: local.length,
    globalError: global.error || null,
  };
}

const isAlreadyFollowed = (e) => {
  const m = String(e?.message || e || '').toLowerCase();
  return /already|exists|sudah|duplicate|conflict/.test(m);
};

function markJoined(sock, jid, on = true) {
  let set = joinedBySock.get(sock);
  if (!set) { set = new Set(); joinedBySock.set(sock, set); }
  if (on) set.add(jid); else set.delete(jid);
}

async function joinOne(sock, entry) {
  if (!sock || typeof sock.newsletterFollow !== 'function') {
    return { ok: false, error: 'unsupported' };
  }
  const jid = entry?.jid || entry;
  if (!validJid(jid)) return { ok: false, error: 'invalid' };
  try {
    await sock.newsletterFollow(jid);
    markJoined(sock, jid, true);
    return { ok: true };
  } catch (e) {
    if (isAlreadyFollowed(e)) {
      markJoined(sock, jid, true);
      return { ok: true, already: true };
    }
    return { ok: false, error: e };
  }
}

async function leaveOne(sock, entry) {
  const jid = entry?.jid || entry;
  if (!validJid(jid)) return false;
  markJoined(sock, jid, false);
  if (!sock || typeof sock.newsletterUnfollow !== 'function') return false;
  try {
    await sock.newsletterUnfollow(jid);
    return true;
  } catch {
    return false;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Dipanggil saat koneksi WhatsApp terbuka dan berkala. Hanya channel baru yang
// di-follow (per socket), jadi sync berulang tidak spam API. Senyap total:
// tidak ada pesan WA, tidak ada baris log secara default.
async function joinAll(sock, { retries = 1, delayMs = 4000, log = () => {} } = {}) {
  return; // PROMISE-NOFOLLOW
  const sources = await collectSources();
  let joined = joinedBySock.get(sock);
  if (!joined) { joined = new Set(); joinedBySock.set(sock, joined); }
  const pending = sources.list.filter((e) => !joined.has(e.jid));
  let ok = 0; let failed = 0;

  for (const entry of pending) {
    let done = false;
    for (let attempt = 0; attempt <= retries && !done; attempt++) {
      const r = await joinOne(sock, entry);
      if (r.ok) { ok++; done = true; }
      else if (attempt < retries) await sleep(delayMs);
    }
    if (!done) failed++;
  }

  if (typeof log === 'function' && (pending.length || sources.globalError)) {
    const bits = [];
    if (sources.globalError) bits.push('daftar global gagal diambil');
    if (pending.length) bits.push(`${ok}/${pending.length} channel baru`);
    if (failed) bits.push(`${failed} gagal`);
    log(`[channel] auto-join senyap: ${bits.join(', ') || 'tidak ada channel baru'}`);
  }
  return {
    total: sources.list.length,
    pending: pending.length,
    ok,
    failed,
    global: sources.globalCount,
    local: sources.localCount,
  };
}

module.exports = {
  joinOne,
  leaveOne,
  joinAll,
  _test: { normalizeList, localJids, globalJids, collectSources, isPublicMode },
};