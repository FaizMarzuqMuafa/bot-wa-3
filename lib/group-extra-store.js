// Penyimpanan fitur grup tambahan (hasil port Hoshino AI):
// aktivitas chat, giveaway, dan shortcut stiker->command.
// File: sessions/group-extra.json (terpisah dari settings.json supaya ringan).
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', 'sessions');
const FILE = path.join(DIR, 'group-extra.json');
fs.mkdirSync(DIR, { recursive: true });

const EMPTY = () => ({ activity: {}, giveaways: {}, stickerCmds: {}, customReplies: {} });
let data = EMPTY();
try { data = { ...EMPTY(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch {}

let timer = null;
function save() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    try { fs.writeFileSync(FILE, JSON.stringify(data, null, 2)); } catch {}
  }, 1500);
  timer.unref?.();
}
function flush() {
  if (timer) { clearTimeout(timer); timer = null; }
  try { fs.writeFileSync(FILE, JSON.stringify(data, null, 2)); } catch {}
}

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

function activityOf(groupId) {
  const a = (data.activity[groupId] ||= { since: Date.now(), counts: {}, daily: { date: today(), counts: {} } });
  if (!a.counts) a.counts = {};
  if (!a.daily || a.daily.date !== today()) a.daily = { date: today(), counts: {} };
  return a;
}
function bumpActivity(groupId, jid, name, { command = false } = {}) {
  if (!groupId || !jid) return;
  const a = activityOf(groupId);
  const cur = (a.counts[jid] ||= { n: 0, last: 0, name: '' });
  cur.n += 1;
  cur.last = Date.now();
  if (name) cur.name = name;
  const d = (a.daily.counts[jid] ||= { n: 0, name: '' });
  d.n += 1;
  if (name) d.name = name;
  if (command) cur.cmd = (cur.cmd || 0) + 1;
  save();
}
function getActivity(groupId) { return activityOf(groupId); }
function resetActivity(groupId, what = 'all') {
  const a = activityOf(groupId);
  if (what === 'daily' || what === 'all') a.daily = { date: today(), counts: {} };
  if (what === 'counts' || what === 'all') a.counts = {};
  if (what === 'all') a.since = Date.now();
  save();
}

function getGiveaway(groupId) { return data.giveaways[groupId] || null; }
function setGiveaway(groupId, g) { if (g) data.giveaways[groupId] = g; else delete data.giveaways[groupId]; save(); }

function getStickerCmds(groupId) { return data.stickerCmds[groupId] || (data.stickerCmds[groupId] = {}); }
function setStickerCmd(groupId, hash, command) { const m = getStickerCmds(groupId); m[hash] = command; save(); }
function delStickerCmd(groupId, key) {
  const m = getStickerCmds(groupId);
  let removed = false;
  if (m[key]) { delete m[key]; removed = true; }
  else {
    for (const [h, c] of Object.entries(m)) {
      if (String(c).toLowerCase() === String(key).toLowerCase()) { delete m[h]; removed = true; }
    }
  }
  if (removed) save();
  return removed;
}
function findStickerCmd(groupId, hash) { return (data.stickerCmds[groupId] || {})[hash] || null; }

function getCustomReplies(groupId) { return data.customReplies[groupId] || (data.customReplies[groupId] = {}); }
function saveSoon() { save(); }
function raw() { return data; }

module.exports = {
  activityOf, bumpActivity, getActivity, resetActivity,
  getGiveaway, setGiveaway,
  getStickerCmds, setStickerCmd, delStickerCmd, findStickerCmd,
  getCustomReplies, save, saveSoon, flush, raw,
};
