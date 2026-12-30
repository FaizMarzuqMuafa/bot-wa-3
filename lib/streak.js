// STREAK API — pasangan "saling sapa" harian, KHUSUS GRUP.
//
// Alur:
//   1. .streak @teman        -> undangan, berlaku 15 menit
//   2. .streak terima        -> pasangan aktif, api mulai dari 0
//   3. tiap hari saling balas (reply) di grup -> api +1 (sekali per hari WIB)
//   4. 24 jam tanpa sapa     -> api padam
//   5. .streak kembalikan    -> hidupkan lagi SEKALI, streak mundur acak
//
// Warna api: 7 biru, 30 merah, 180 kuning, 365 putih, 1000 hitam.
// Capai warna baru = reward 50 ✦ x multiplier (sekali per pasangan per warna).
//
// Data disimpan di sessions/streak.json (terpisah dari settings.json),
// penulisan ditunda (debounce) seperti lib/sessions.js.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'sessions');
const FILE = path.join(DIR, 'streak.json');
fs.mkdirSync(DIR, { recursive: true });

const DAY_MS = 24 * 60 * 60 * 1000;
const INVITE_TTL = 15 * 60 * 1000; // undangan 15 menit
const WIB_OFFSET = 7 * 60 * 60 * 1000;

// ── Palet level api ─────────────────────────────────────────────────────────
const TIERS = [
  { key: 'orange', min: 0,    name: 'ORANGE', label: 'Api Oranye', color: '#FF7A18', color2: '#FFC46B', emoji: '🔥', mult: 0 },
  { key: 'blue',   min: 7,    name: 'BIRU',   label: 'Api Biru',   color: '#3AA0FF', color2: '#B8E4FF', emoji: '💙', mult: 1 },
  { key: 'red',    min: 30,   name: 'MERAH',  label: 'Api Merah',  color: '#FF3B30', color2: '#FFA29B', emoji: '❤️', mult: 2 },
  { key: 'yellow', min: 180,  name: 'KUNING', label: 'Api Kuning', color: '#FFD60A', color2: '#FFF6A8', emoji: '💛', mult: 3 },
  { key: 'white',  min: 365,  name: 'PUTIH',  label: 'Api Putih',  color: '#FFFFFF', color2: '#DDEBFF', emoji: '🤍', mult: 4 },
  { key: 'black',  min: 1000, name: 'HITAM',  label: 'Api Hitam',  color: '#101014', color2: '#5A5A68', emoji: '🖤', mult: 5 },
];
const REWARD_BASE = 50;
const rewardOf = (tier) => REWARD_BASE * Number((tier && tier.mult) || 0);

function tierOf(streak) {
  let t = TIERS[0];
  for (const x of TIERS) if (Number(streak) >= x.min) t = x;
  return t;
}
function nextTierOf(streak) {
  return TIERS.find((t) => t.min > Number(streak)) || null;
}

// ── Penyimpanan ─────────────────────────────────────────────────────────────
function load() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return j && typeof j === 'object' ? j : { groups: {}, invites: [] };
  } catch {
    return { groups: {}, invites: [] };
  }
}
let data = load();
if (!data.groups || typeof data.groups !== 'object') data.groups = {};
if (!Array.isArray(data.invites)) data.invites = [];
let timer = null;
function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 800);
}
function flush() {
  clearTimeout(timer);
  try { fs.writeFileSync(FILE, JSON.stringify(data, null, 2)); } catch {}
}

// ── Identitas ───────────────────────────────────────────────────────────────
const numOf = (jid) => String(jid || '').split('@')[0].split(':')[0];
function sameJid(a, b) {
  if (!a || !b) return false;
  if (String(a) === String(b)) return true;
  return numOf(a) === numOf(b);
}
function pairKey(a, b) {
  return [numOf(a), numOf(b)].sort().join('~');
}
function groupOf(group, create = false) {
  let g = data.groups[String(group)];
  if (!g && create) g = data.groups[String(group)] = { pairs: {} };
  if (g && (!g.pairs || typeof g.pairs !== 'object')) g.pairs = {};
  return g || null;
}
function findPair(group, a, b) {
  const g = groupOf(group);
  if (!g) return null;
  const key = pairKey(a, b);
  const direct = g.pairs[key];
  if (direct) return direct;
  // Fallback: bentuk JID bisa beda (PN vs LID / sufiks device)
  for (const p of Object.values(g.pairs)) {
    if ((sameJid(p.a, a) && sameJid(p.b, b)) || (sameJid(p.a, b) && sameJid(p.b, a))) return p;
  }
  return null;
}
function pairsOf(group, jid) {
  const g = groupOf(group);
  if (!g) return [];
  return Object.values(g.pairs).filter((p) => sameJid(p.a, jid) || sameJid(p.b, jid));
}
function otherOf(pair, jid) {
  return sameJid(pair.a, jid) ? pair.b : pair.a;
}

// ── Waktu ───────────────────────────────────────────────────────────────────
const wibDay = (ms = Date.now()) => new Date(ms + WIB_OFFSET).toISOString().slice(0, 10);
function clockLeft(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}j ${m}m`;
}
function timeLeftOf(pair, now = Date.now()) {
  if (!pair || !pair.lastGreetAt) return '0j 0m';
  return clockLeft(pair.lastGreetAt + DAY_MS - now);
}

// Api padam bila 24 jam tanpa sapa (dicek malas setiap ada interaksi).
function ensurePair(pair, now = Date.now()) {
  if (!pair) return pair;
  if (!pair.dead && Number(pair.streak) > 0 && pair.lastGreetAt && now - pair.lastGreetAt >= DAY_MS) {
    pair.dead = true;
    pair.deadAt = pair.lastGreetAt + DAY_MS;
    pair.deadNotified = false;
    pair.updatedAt = now;
    save();
  }
  return pair;
}

function newPair(a, b, names = {}, now = Date.now()) {
  return {
    a: String(a), b: String(b),
    nameA: names.aName || '', nameB: names.bName || '',
    streak: 0, best: 0,
    startedAt: now, acceptedAt: now,
    lastGreetAt: now, lastDay: null,
    dead: false, deadAt: 0, deadNotified: false,
    restored: false, rewarded: [],
    updatedAt: now,
  };
}

// Pasangan sudah ada & api masih menyala?
function isActive(group, a, b) {
  const p = findPair(group, a, b);
  if (!p) return null;
  ensurePair(p);
  return p.dead ? null : p;
}

// Mulai (atau mulai ulang setelah padam). best/restored/rewarded tetap disimpan.
function startPair(group, a, b, names = {}, now = Date.now()) {
  const g = groupOf(group, true);
  const key = pairKey(a, b);
  let p = g.pairs[key];
  if (!p) {
    p = g.pairs[key] = newPair(a, b, names, now);
  } else {
    p.a = String(a); p.b = String(b);
    if (names.aName) p.nameA = names.aName;
    if (names.bName) p.nameB = names.bName;
    p.streak = 0;
    p.dead = false; p.deadAt = 0; p.deadNotified = false;
    p.lastGreetAt = now; p.lastDay = null;
    p.acceptedAt = now; p.updatedAt = now;
  }
  save();
  return p;
}

// Sapa harian. Return null (bukan pasangan) atau
// { pair, counted, tier, reward } / { pair, dead:true } / { pair, sameDay:true }.
function greet(group, senderJid, senderName, otherJid, now = Date.now()) {
  const pair = findPair(group, senderJid, otherJid);
  if (!pair) return null;
  ensurePair(pair, now);
  if (pair.dead) return { pair, dead: true };

  if (senderName) {
    if (sameJid(pair.a, senderJid)) pair.nameA = senderName;
    else pair.nameB = senderName;
  }
  const day = wibDay(now);
  if (pair.lastDay === day) {
    // Sudah sapa hari ini: cukup segarkan api, angka tidak nambah.
    pair.lastGreetAt = now;
    pair.updatedAt = now;
    save();
    return { pair, counted: false, sameDay: true };
  }

  pair.streak = (Number(pair.streak) || 0) + 1;
  pair.best = Math.max(Number(pair.best) || 0, pair.streak);
  pair.lastDay = day;
  pair.lastGreetAt = now;
  pair.deadNotified = false;
  pair.updatedAt = now;

  const tier = tierOf(pair.streak);
  let reward = 0;
  if (tier.mult > 0 && !pair.rewarded.includes(tier.key)) {
    pair.rewarded.push(tier.key);
    reward = rewardOf(tier);
  }
  save();
  return { pair, counted: true, tier, reward, day };
}

// Hidupkan api yang padam: SEKALI per pasangan, streak mundur acak (30–70%).
function restore(group, jid, now = Date.now()) {
  const list = pairsOf(group, jid);
  if (!list.length) return { error: 'none' };
  for (const p of list) ensurePair(p, now);
  const dead = list.filter((p) => p.dead);
  if (!dead.length) return { error: 'alive', pair: list.sort((x, y) => y.streak - x.streak)[0] };
  const pair = dead.sort((x, y) => y.streak - x.streak)[0];
  if (pair.restored) return { error: 'used', pair };
  if (Number(pair.streak) < 2) return { error: 'low', pair };

  const old = pair.streak;
  const factor = 0.3 + Math.random() * 0.4; // 30%–70% dari streak lama
  const next = Math.max(1, Math.min(old - 1, Math.floor(old * factor)));
  pair.streak = next;
  pair.dead = false;
  pair.deadAt = 0;
  pair.deadNotified = false;
  pair.restored = true;
  pair.lastGreetAt = now;
  pair.lastDay = wibDay(now); // sapa berikutnya besok, bukan hari ini
  pair.updatedAt = now;
  save();
  return { pair, old, next };
}

// ── Undangan (.streak @teman -> .streak terima, 15 menit) ───────────────────
// Undangan kedaluwarsa disimpan 24 jam lagi supaya bot bisa memberi tahu
// "undangan sudah lewat 15 menit" saat penerima mengetik .streak terima.
const INVITE_KEEP = 24 * 60 * 60 * 1000;
function pruneInvites(now = Date.now()) {
  const before = data.invites.length;
  data.invites = data.invites.filter((i) => Number(i.expiresAt) > now - INVITE_KEEP);
  if (data.invites.length !== before) save();
}
function addInvite(group, from, to, fromName = '') {
  pruneInvites();
  data.invites = data.invites.filter(
    (i) => !(String(i.group) === String(group) && sameJid(i.from, from) && sameJid(i.to, to)),
  );
  const now = Date.now();
  const inv = {
    group: String(group), from: String(from), to: String(to),
    fromName: fromName || '', at: now, expiresAt: now + INVITE_TTL,
  };
  data.invites.push(inv);
  save();
  return inv;
}
function inviteFor(group, to) {
  pruneInvites();
  const list = data.invites.filter(
    (i) => String(i.group) === String(group) && sameJid(i.to, to) && Number(i.expiresAt) > Date.now(),
  );
  return list.length ? list[list.length - 1] : null;
}
function expiredInviteFor(group, to) {
  const now = Date.now();
  const list = data.invites.filter(
    (i) => String(i.group) === String(group) && sameJid(i.to, to) && Number(i.expiresAt) <= now,
  );
  return list.length ? list[list.length - 1] : null;
}
function removeInvite(inv) {
  if (!inv) return;
  data.invites = data.invites.filter((i) => i !== inv);
  save();
}

module.exports = {
  DAY_MS, INVITE_TTL, TIERS, REWARD_BASE,
  tierOf, nextTierOf, rewardOf,
  wibDay, clockLeft, timeLeftOf,
  sameJid, numOf, findPair, pairsOf, otherOf,
  ensurePair, startPair, isActive, greet, restore,
  addInvite, inviteFor, expiredInviteFor, removeInvite, pruneInvites,
  save, flush,
};
