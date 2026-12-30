// Penyimpanan data di folder sessions/:
//  - sessions/auth/      : login WhatsApp bot (dibuat oleh Baileys, jangan diedit)
//  - sessions/users.json : data tiap pengguna yang pernah chat ke bot
//  - sessions/settings.json : mode bot dan pengaturan per grup
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'sessions');
const USERS_FILE = path.join(DIR, 'users.json');
const SETTINGS_FILE = path.join(DIR, 'settings.json');
fs.mkdirSync(DIR, { recursive: true });

function load(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

let users = load(USERS_FILE, {});
let settings = load(SETTINGS_FILE, { mode: 'self', groups: {} });
let timer = null;

// Tulis ke disk sedikit tertunda supaya tidak menulis tiap pesan
function save() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
  }, 1000);
}

// Tulis sekarang juga (sebelum restart/exit) agar tidak hilang karena debounce.
function flushSaves() {
  clearTimeout(timer);
  try { fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2)); } catch {}
  try { fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2)); } catch {}
}

// ── OWNER MENU: daftar owner efektif (settings.owners menang atas config.js) ──
function getOwners() {
  const cfg = (() => { try { return require('../config').owners || []; } catch { return []; } })();
  const list = Array.isArray(settings.owners) && settings.owners.length ? settings.owners : cfg;
  return list.map((x) => String(x).replace(/\D/g, '')).filter(Boolean);
}
function setOwners(list) {
  settings.owners = [...new Set(list.map((x) => String(x).replace(/\D/g, '')).filter(Boolean))];
  save();
}

// ── BAN USER: [{ jid, num }] — cocok bila jid sama persis atau nomornya sama ──
function getBanned() {
  if (!Array.isArray(settings.banned)) settings.banned = [];
  return settings.banned;
}
function isBanned(jid) {
  const num = String(jid || '').split('@')[0].split(':')[0];
  return getBanned().some((b) => b.jid === jid || (b.num && b.num === num && !String(jid).endsWith('@lid')));
}

// ── COMMAND NONAKTIF (offcommand): nama kanonik huruf kecil ──
function getDisabledCmds() {
  if (!Array.isArray(settings.disabledCmds)) settings.disabledCmds = [];
  return settings.disabledCmds;
}

// ── OVERRIDE CONFIG (.setconfig): diterapkan ke objek config saat boot ──
const CONFIG_OVERRIDE_KEYS = ['botName', 'botShort', 'ownerName', 'prefix', 'footer', 'previewTitle', 'previewDescription', 'previewUrl'];
function applyConfigOverrides() {
  const ov = settings.configOverrides || {};
  try {
    const cfg = require('../config');
    for (const k of CONFIG_OVERRIDE_KEYS) {
      if (typeof ov[k] === 'string' && ov[k]) cfg[k] = ov[k];
    }
  } catch {}
}
applyConfigOverrides();

function touchUser(jid, name, command) {
  const u = (users[jid] ||= { name: '', firstSeen: Date.now(), count: 0 });
  if (name) u.name = name;
  u.lastSeen = Date.now();
  u.count += 1;
  if (command) u.lastCmd = command;
  save();
  return u;
}

function getGroup(jid) {
  const g = (settings.groups[jid] ||= {});
  if (g.antilink === undefined) g.antilink = false;
  if (g.antilinkMode === undefined) g.antilinkMode = 0;
  if (g.warnings === undefined) g.warnings = {};
  if (g.welcome === undefined) g.welcome = false;
  if (g.goodbye === undefined) g.goodbye = false;
  if (g.welcomeText === undefined) g.welcomeText = '';
  if (g.goodbyeText === undefined) g.goodbyeText = '';
  const FLAGS = [
    'antisticker', 'antistickerjomok', 'antibot', 'antivirtex', 'antiaudio',
    'antidocument', 'antiimage', 'antivideo', 'antinfsw', 'antitagall',
    'antispam', 'antibahasakasar', 'antikabur', 'antiedit', 'antiapus',
    'autoacc', 'antitagsw',
  ];
  for (const f of FLAGS) if (g[f] === undefined) g[f] = false;
  if (g.openTime === undefined) g.openTime = null;
  if (g.closeTime === undefined) g.closeTime = null;
  return g;
}

function getSettings() {
  return settings;
}

function saveSettings() {
  save();
}

function allUserJids() {
  return Object.keys(users);
}

function allUserJids() {
  return Object.keys(users);
}

function countUsers() {
  return Object.keys(users).length;
}

function getUser(jid) {
  return users[jid];
}

// ── ONLY GROUP: mode hanya grup; PM user non-owner diblokir otomatis ────────
function isOnlyGroup() {
  return settings.onlyGroup === true;
}
function setOnlyGroup(v) {
  settings.onlyGroup = !!v;
  save();
}

// ── BLACKLIST sementara/permanen user & grup ─────────────────────────────────
function activeBlacklists() {
  if (!Array.isArray(settings.blacklists)) settings.blacklists = [];
  const now = Date.now();
  const before = settings.blacklists.length;
  settings.blacklists = settings.blacklists.filter((b) => !b.expiresAt || b.expiresAt > now);
  if (settings.blacklists.length !== before) save();
  return settings.blacklists;
}
function addBlacklist(targetJid, { type = 'user', reason = 'Tanpa alasan', durationMs = 0 } = {}) {
  const list = activeBlacklists();
  const jid = String(targetJid || '').trim();
  if (!jid) return false;
  const existing = list.find((b) => b.targetJid === jid);
  const entry = {
    targetJid: jid,
    num: type === 'user' ? jid.split('@')[0].split(':')[0] : '',
    type,
    reason: String(reason || 'Tanpa alasan').slice(0, 160),
    createdAt: Date.now(),
    expiresAt: durationMs > 0 ? Date.now() + durationMs : 0,
  };
  if (existing) Object.assign(existing, entry);
  else list.push(entry);
  save();
  return true;
}
function removeBlacklist(targetJid) {
  const list = activeBlacklists();
  const before = list.length;
  settings.blacklists = list.filter((b) => b.targetJid !== targetJid && b.num !== String(targetJid).replace(/\D/g, ''));
  if (settings.blacklists.length === before) return false;
  save();
  return true;
}
function isBlacklisted(jid, chatJid) {
  if (!jid && !chatJid) return false;
  const list = activeBlacklists();
  const check = (target) => {
    if (!target) return false;
    const s = String(target);
    if (list.some((b) => b.targetJid === s)) return true;
    if (s.endsWith('@lid')) return false;
    const n = s.split('@')[0].split(':')[0];
    return list.some((b) => b.type === 'user' && b.num && b.num === n);
  };
  return check(jid) || check(chatJid);
}

module.exports = {
  touchUser, getGroup, getSettings, saveSettings, flushSaves, countUsers, getUser, users: () => users,
  getOwners, setOwners, getBanned, isBanned, getDisabledCmds, CONFIG_OVERRIDE_KEYS,
  isOnlyGroup, setOnlyGroup, activeBlacklists, addBlacklist, removeBlacklist, isBlacklisted,
};
