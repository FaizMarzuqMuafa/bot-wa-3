// Engine RPG: store persisten (sessions/rpg.json), profil pemain, derived stat,
// exp/stamina/HP, combat, quest harian, achievement, dan sistem dunia
// (raid boss, lottery, market, auction, trade, duel, guild).
// Dompet: wallet = uang dibawa (bisa dirampok), bank = simpanan AMAN.
const fs = require('node:fs');
const path = require('node:path');
const D = require('./rpg-data');

const DIR = path.join(__dirname, '..', 'sessions');
const FILE = path.join(DIR, 'rpg.json');
fs.mkdirSync(DIR, { recursive: true });

const EMPTY = () => ({
  players: {}, guilds: {}, clans: {}, listings: [], auctions: [], trades: {}, challenges: {},
  proposals: {}, nextId: 1,
  raid: null,
  lottery: { date: '', pool: 0, winner: null, tickets: {}, claimed: false },
});

let data = EMPTY();
try { const raw = JSON.parse(fs.readFileSync(FILE, 'utf8')); data = { ...EMPTY(), ...raw }; } catch {}
let timer = null;
function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 800);
}
function flush() {
  clearTimeout(timer);
  try { fs.writeFileSync(FILE, JSON.stringify(data, null, 2)); } catch {}
}

// ── util ────────────────────────────────────────────────────────────────────
const num = (j) => String(j || '').split('@')[0].split(':')[0];
const fmt = (n) => Math.floor(Number(n) || 0).toLocaleString('id-ID');
const rnd = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function todayWIB() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }); // YYYY-MM-DD
}
function nextId() { return data.nextId++ || (data.nextId = 2); }

function currentEvent() {
  const idx = Math.floor(Date.now() / 3600000) % D.EVENTS.length;
  return D.EVENTS[idx];
}
function eventMod(key) {
  const ev = currentEvent();
  return (ev.mod && ev.mod[key]) || 1;
}

// ── profil ──────────────────────────────────────────────────────────────────
function freshProfile(jid, name, fromJid) {
  return {
    jid, name: name || 'Petualang', lastFrom: fromJid || jid, createdAt: Date.now(),
    level: 1, exp: 0, gold: 500, bank: 0, debt: 0,
    hp: 100, stamina: 100, mana: 50, energy: 100, stamAt: Date.now(), hpAt: Date.now(),
    class: null, job: null, skillPoints: 0, skills: {},
    inventory: { bread: 2, potion_hp: 1, seed_wheat: 2 },
    loot: [],
    equipment: { weapon: null, armor: null, tool: null },
    upgrades: {}, buildings: [], houseName: null,
    pet: null, guild: null, clan: null, spouse: null, title: null,
    modes: {},
    rebirth: 0, gachaPity: 0, collection: {},
    farm: [], dungeon: null,
    stats: {}, achievements: {}, titles: [],
    cooldowns: {}, daily: {}, quests: { date: '', list: [] },
    arenaWins: 0, duelWins: 0, robbed: 0, robWins: 0,
    lastDaily: '', lastWeekly: '', lastMonthly: '', streak: 0,
    limitCount: 25,
    family: { harmony: 0, children: [], lastDating: 0, marriedAt: 0, parents: [] },
    tx: [],
  };
}
// Semua bentuk JID nomor yang sama (mis. 628xxx:15@s.whatsapp.net dan
// 628xxx@s.whatsapp.net) wajib menunjuk ke SATU profil RPG.
const digitsOf = (jid) => String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
function findPlayerKey(target) {
  if (!target) return null;
  const t = String(target);
  if (data.players[t]) return t;
  const n = digitsOf(t);
  if (!n) return null;
  const keys = Object.keys(data.players || {}).filter((k) => digitsOf(k) === n);
  if (!keys.length) return null;
  return keys.find((k) => !k.includes(':')) || keys[0];
}
function getPlayer(jid) {
  const key = findPlayerKey(jid);
  return key ? data.players[key] : null;
}
function ensurePlayer(jid, name, fromJid) {
  let key = findPlayerKey(jid);
  if (!key) {
    const dom = String(jid || '').split('@')[1] || 's.whatsapp.net';
    const n = digitsOf(jid);
    key = n && dom === 's.whatsapp.net' ? `${n}@s.whatsapp.net` : jid;
    data.players[key] = freshProfile(key, name, fromJid);
  }
  const p = data.players[key];
  if (p.mana === undefined) p.mana = 50;
  if (p.energy === undefined) p.energy = 100;
  if (!Array.isArray(p.loot)) p.loot = [];
  if (!p.modes || typeof p.modes !== 'object' || Array.isArray(p.modes)) p.modes = {};
  if (p.clan === undefined) p.clan = null;
  if (name) p.name = name;
  if (fromJid) p.lastFrom = fromJid;
  regen(p);
  return p;
}

// Gabungkan dua profil milik nomor yang sama (hasil era `:device@s.whatsapp.net`).
function mergeProfiles(keep, dup) {
  if (!keep || !dup || keep === dup) return keep;
  keep.gold = (Number(keep.gold) || 0) + (Number(dup.gold) || 0);
  keep.bank = (Number(keep.bank) || 0) + (Number(dup.bank) || 0);
  keep.debt = Math.max(Number(keep.debt) || 0, Number(dup.debt) || 0);
  keep.exp = (Number(keep.exp) || 0) + Math.max(0, Number(dup.exp) || 0);
  let lv = Math.max(1, Number(keep.level) || 1);
  while (keep.exp >= expNeed(lv)) { keep.exp -= expNeed(lv); lv += 1; keep.skillPoints = (Number(keep.skillPoints) || 0) + 2; }
  if ((Number(dup.level) || 1) > lv) lv = Number(dup.level) || lv;
  keep.level = lv;
  keep.skillPoints = (Number(keep.skillPoints) || 0) + (Number(dup.skillPoints) || 0);
  keep.limitCount = Math.max(Number(keep.limitCount) || 0, Number(dup.limitCount) || 0);
  keep.hp = Math.max(Number(keep.hp) || 0, Number(dup.hp) || 0);
  keep.stamina = Math.max(Number(keep.stamina) || 0, Number(dup.stamina) || 0);
  keep.inventory ||= {};
  for (const [id, q] of Object.entries(dup.inventory || {})) {
    keep.inventory[id] = Math.min(99999, (Number(keep.inventory[id]) || 0) + (Number(q) || 0));
  }
  keep.skills ||= {};
  for (const [id, v] of Object.entries(dup.skills || {})) keep.skills[id] = Math.max(Number(keep.skills[id]) || 0, Number(v) || 0);
  keep.equipment ||= {};
  for (const [slot, it] of Object.entries(dup.equipment || {})) if (!keep.equipment[slot] && it) keep.equipment[slot] = it;
  keep.upgrades ||= {};
  for (const [id, v] of Object.entries(dup.upgrades || {})) keep.upgrades[id] = Math.max(Number(keep.upgrades[id]) || 0, Number(v) || 0);
  keep.buildings = [...new Set([...(keep.buildings || []), ...(dup.buildings || [])])];
  keep.achievements ||= {};
  for (const k of Object.keys(dup.achievements || {})) if (!keep.achievements[k]) keep.achievements[k] = dup.achievements[k];
  keep.titles = [...new Set([...(keep.titles || []), ...(dup.titles || [])])];
  keep.collection ||= {};
  for (const k of Object.keys(dup.collection || {})) if (!keep.collection[k]) keep.collection[k] = dup.collection[k];
  keep.stats ||= {};
  for (const [k, v] of Object.entries(dup.stats || {})) keep.stats[k] = (Number(keep.stats[k]) || 0) + (Number(v) || 0);
  for (const k of ['class', 'job', 'pet', 'guild', 'clan', 'spouse', 'title', 'houseName']) {
    if (!keep[k] && dup[k]) keep[k] = dup[k];
  }
  keep.modes ||= {};
  for (const [mode, src] of Object.entries(dup.modes || {})) {
    if (!src || typeof src !== 'object') continue;
    const dst = (keep.modes[mode] ||= {});
    for (const [k, v] of Object.entries(src)) {
      if (Array.isArray(v)) dst[k] = [...new Set([...(Array.isArray(dst[k]) ? dst[k] : []), ...v])];
      else if (v && typeof v === 'object') dst[k] = Array.isArray(dst[k]) || dst[k] && typeof dst[k] === 'object' ? dst[k] : v;
      else if (dst[k] === undefined) dst[k] = v;
      else if (typeof v === 'number' && typeof dst[k] === 'number' && /^(kill|act|win|mis|rep|poin)/i.test(k)) dst[k] += v;
    }
  }
  keep.loot = [...(Array.isArray(keep.loot) ? keep.loot : []), ...(Array.isArray(dup.loot) ? dup.loot : [])];
  if (!Array.isArray(keep.farm) || !keep.farm.length) keep.farm = dup.farm || keep.farm || [];
  if (!keep.dungeon && dup.dungeon) keep.dungeon = dup.dungeon;
  return keep;
}
function dedupePlayers() {
  const groups = new Map();
  for (const key of Object.keys(data.players || {})) {
    if (key.includes('@') && !/@s\.whatsapp\.net$/i.test(key) && !/@c\.us$/i.test(key)) continue;
    const n = digitsOf(key);
    if (!n) continue;
    if (!groups.has(n)) groups.set(n, []);
    groups.get(n).push(key);
  }
  let changed = false;
  for (const [n, keys] of groups) {
    if (keys.length <= 1) continue;
    const keepKey = keys.find((k) => k === `${n}@s.whatsapp.net`) || keys.find((k) => !k.includes(':')) || keys[0];
    const keep = data.players[keepKey];
    for (const k of keys) {
      if (k === keepKey) continue;
      mergeProfiles(keep, data.players[k]);
      delete data.players[k];
      changed = true;
    }
    console.log(`[RPG] profil ganda nomor ${n} digabung: ${keys.length} → 1 (${keepKey})`);
  }
  if (changed) save();
}

// ── derived stat ────────────────────────────────────────────────────────────
function classOf(p) { return D.CLASSES[p.class] || { atk: 10, def: 5, hp: 100, stam: 100 }; }
function upgradeBonus(p, itemId) { return (p.upgrades && p.upgrades[itemId]) || 0; }
function maxStats(p) {
  const c = classOf(p);
  const sk = p.skills || {};
  const houseBonus = p.buildings.includes('mansion') ? 100 : p.buildings.includes('house') ? 50 : p.buildings.includes('hut') ? 20 : 0;
  const weapon = p.equipment.weapon ? D.ITEMS[p.equipment.weapon] : null;
  const armor = p.equipment.armor ? D.ITEMS[p.equipment.armor] : null;
  let atk = c.atk + (p.level - 1) * 1 + (sk.power || 0) * 2;
  if (p.class === 'warrior') atk += (sk.cleave || 0) * 4;
  if (p.class === 'mage') atk += (sk.fireball || 0) * 5;
  if (p.class === 'archer') atk += (sk.doubleshot || 0) * 4;
  if (p.class === 'titan') atk += (sk.titan_smash || 0) * 5;
  if (p.class === 'phoenix') atk += (sk.solar_flare || 0) * 5;
  if (p.class === 'vampire') atk += (sk.night_fang || 0) * 4;
  if (p.class === 'elf') atk += (sk.wind_shot || 0) * 4;
  if (weapon) atk += Math.round((weapon.atk || 0) * (1 + upgradeBonus(p, p.equipment.weapon) * 0.25));
  if (p.pet && p.pet.type === 'wolf') atk += 4;
  if (p.pet && p.pet.type === 'dragon') atk += 10;
  let def = c.def + Math.floor((p.level - 1) / 2);
  if (p.class === 'warrior') def += (sk.shieldwall || 0) * 3;
  if (p.class === 'golem') def += (sk.stone_skin || 0) * 4;
  if (armor) def += Math.round((armor.def || 0) * (1 + upgradeBonus(p, p.equipment.armor) * 0.25));
  const maxHp = c.hp + (p.level - 1) * 8 + (sk.vitality || 0) * 20;
  const maxStam = c.stam + (sk.stamina_up || 0) * 10 + houseBonus;
  let power = atk * 2 + def * 1.5 + maxHp / 5 + p.level * 3;
  return { maxHp, maxStam: Math.round(maxStam), atk: Math.round(atk), def: Math.round(def), power: Math.round(power) };
}

function regen(p) {
  const ms = maxStats(p);
  const now = Date.now();
  const stamRate = 6000 / eventMod('regen');
  const addS = Math.floor((now - (p.stamAt || now)) / stamRate);
  if (addS > 0) { p.stamina = Math.min(ms.maxStam, p.stamina + addS); p.stamAt = now; }
  const addH = Math.floor((now - (p.hpAt || now)) / 30000);
  if (addH > 0 && p.hp < ms.maxHp) { p.hp = Math.min(ms.maxHp, p.hp + addH); p.hpAt = now; }
  p.hp = Math.max(0, Math.min(p.hp, ms.maxHp));
  p.stamina = Math.max(0, Math.min(p.stamina, ms.maxStam));
  return ms;
}

// ── exp / level ─────────────────────────────────────────────────────────────
function expNeed(level) { return Math.floor(100 * Math.pow(level, 1.35)); }
function expMultiplier(p) {
  let m = 1 + (p.rebirth || 0) * 0.1;
  m *= eventMod('exp');
  if (p.job === 'adventurer') m *= 1.25;
  if (p.pet && (p.pet.type === 'owl' || p.pet.type === 'dragon')) m *= 1.1;
  return m;
}
function addExp(p, n) {
  const gained = Math.round(n * expMultiplier(p));
  p.exp += gained;
  let leveled = 0;
  while (p.exp >= expNeed(p.level)) {
    p.exp -= expNeed(p.level);
    p.level += 1; leveled += 1;
    p.skillPoints = (p.skillPoints || 0) + 2;
    const ms = maxStats(p);
    p.hp = ms.maxHp; p.stamina = ms.maxStam; p.stamAt = Date.now();
  }
  if (leveled) checkAchievements(p);
  return { gained, leveled };
}

// ── item & gold ─────────────────────────────────────────────────────────────
const countItem = (p, id) => (p.inventory && p.inventory[id]) || 0;
function addItem(p, id, qty = 1) {
  p.inventory[id] = Math.min(99999, (p.inventory[id] || 0) + qty);
  if (id === 'diamond') checkAchievements(p);
}
function removeItem(p, id, qty = 1) {
  if (countItem(p, id) < qty) return false;
  p.inventory[id] -= qty;
  if (p.inventory[id] <= 0) delete p.inventory[id];
  return true;
}
function earnGold(p, n) {
  const amt = Math.round(n * eventMod('gold'));
  p.gold += amt;
  if (amt > 0) { bump(p, 'earn', amt); logTx(p, 'credit', amt, 'Pendapatan'); }
  checkAchievements(p);
  return amt;
}
function logTx(p, type, amount, desc = '') {
  if (!Array.isArray(p.tx)) p.tx = [];
  const n = Math.round(Number(amount) || 0);
  if (!n) return;
  p.tx.push({ type: type === 'debit' ? 'debit' : 'credit', amount: Math.abs(n), desc: String(desc || '').slice(0, 120), at: Date.now() });
  if (p.tx.length > 40) p.tx = p.tx.slice(-40);
}
function spendStamina(p, n) {
  regen(p);
  if (p.stamina < n) return false;
  p.stamina -= n; p.stamAt = Date.now();
  return true;
}
function hurt(p, dmg) {
  p.hp = Math.max(0, p.hp - dmg); p.hpAt = Date.now();
  return p.hp;
}
function heal(p, amt) {
  const ms = regen(p);
  p.hp = Math.min(ms.maxHp, p.hp + amt);
  return p.hp;
}

// ── quest & achievement ─────────────────────────────────────────────────────
function ensureQuests(p) {
  const t = todayWIB();
  if (p.quests.date !== t) {
    const pool = [...D.QUEST_TEMPLATES].sort(() => Math.random() - 0.5).slice(0, 3);
    p.quests = {
      date: t,
      list: pool.map((q) => {
        const scale = 1 + Math.floor(p.level / 5);
        return { key: q.key, text: q.text.replace('{n}', String(q.target)), target: q.target, prog: 0, gold: q.gold * scale, exp: q.exp * scale, claimed: false };
      }),
    };
  }
  return p.quests;
}
function bump(p, event, n = 1) {
  p.stats[event] = (p.stats[event] || 0) + n;
  const q = ensureQuests(p);
  for (const item of q.list) {
    if (item.key === event && !item.claimed) item.prog = Math.min(item.target, item.prog + n);
  }
}
function checkAchievements(p) {
  const total = (p.gold || 0) + (p.bank || 0);
  const conds = {
    first_steps: true,
    rich_10k: total >= 10000, rich_100k: total >= 100000,
    level_10: p.level >= 10, level_25: p.level >= 25, level_50: p.level >= 50,
    diamonds_10: (p.stats.diamonds_seen || 0) >= 10,
    cook_10: (p.stats.cook || 0) >= 10, harvest_25: (p.stats.harvest || 0) >= 25,
    slayer_50: (p.stats.win || 0) >= 50, duelist_10: (p.duelWins || 0) + (p.arenaWins || 0) >= 10,
    married: !!p.spouse, pet_owner: !!p.pet, rebirth_1: (p.rebirth || 0) >= 1,
    gacha_5: Object.keys(p.collection || {}).length >= 5, guild_leader: !!p.guildLeader,
  };
  for (const [id, ok] of Object.entries(conds)) {
    if (ok && !p.achievements[id]) {
      p.achievements[id] = Date.now();
      const t = D.ACHIEVEMENTS[id] && D.ACHIEVEMENTS[id].title;
      if (t && !p.titles.includes(t)) p.titles.push(t);
    }
  }
}
function diamondsSeen(p, n) { p.stats.diamonds_seen = (p.stats.diamonds_seen || 0) + n; checkAchievements(p); }

// ── combat ──────────────────────────────────────────────────────────────────
function monsterForFloor(floor) {
  const base = D.MONSTERS[(floor - 1) % D.MONSTERS.length];
  const tier = Math.floor((floor - 1) / D.MONSTERS.length) + (base.boss ? 1 : 0);
  const scale = 1 + (floor - 1) * 0.18 + tier * 0.5;
  return { ...base, floor, hp: Math.round(base.hp * scale), atk: Math.round(base.atk * scale) };
}
function fightMonster(p, mon) {
  const ms = maxStats(p);
  let php = p.hp; let mhp = mon.hp;
  const rounds = [];
  let guard = 0;
  while (php > 0 && mhp > 0 && guard++ < 30) {
    const pdmg = Math.max(1, Math.round(ms.atk * (0.8 + Math.random() * 0.5) - mon.atk * 0.1));
    mhp -= pdmg;
    if (mhp <= 0) break;
    const mdmg = Math.max(0, Math.round(mon.atk * (0.7 + Math.random() * 0.6) - ms.def * 0.5));
    php -= mdmg;
  }
  p.hp = Math.max(0, php); p.hpAt = Date.now();
  const win = mhp <= 0 && php > 0;
  return { win, rounds, playerHpLeft: p.hp };
}
function playerVsPlayer(a, b) {
  const sa = maxStats(a); const sb = maxStats(b);
  const score = (s) => s.power * (0.7 + Math.random() * 0.6) + rnd(0, 30);
  return score(sa) >= score(sb);
}

// ── raid boss global ────────────────────────────────────────────────────────
function getRaid(forceNew) {
  const now = Date.now();
  if (!data.raid || forceNew || (data.raid.hp <= 0 && now > (data.raid.endsAt || 0))) {
    const totalPlayers = Math.max(1, Object.keys(data.players).length);
    const idx = Math.floor(now / 3600000) % D.RAID_BOSSES.length;
    const base = D.RAID_BOSSES[idx];
    const maxHp = Math.round(base.baseHp * Math.min(4, 1 + totalPlayers * 0.04));
    data.raid = { name: base.name, emoji: base.emoji, hp: maxHp, maxHp, startedAt: now, endsAt: now + 3600e3, kills: 0, hits: {} };
    save();
  }
  return data.raid;
}

// ── lottery harian ──────────────────────────────────────────────────────────
function getLottery() {
  const t = todayWIB();
  if (data.lottery.date !== t) {
    data.lottery = { date: t, pool: 0, winner: rnd(0, 999), tickets: {}, claimed: false };
    save();
  }
  return data.lottery;
}

// ── rebirth / reset ─────────────────────────────────────────────────────────
function doRebirth(p) {
  const bonus = { rebirth: (p.rebirth || 0) + 1 };
  const keep = {
    jid: p.jid, name: p.name, lastFrom: p.lastFrom, createdAt: p.createdAt,
    achievements: p.achievements, titles: p.titles, stats: p.stats,
    guild: p.guild, spouse: p.spouse, pet: p.pet, buildings: p.buildings,
    rebirth: bonus.rebirth, collection: p.collection, job: p.job,
  };
  const fresh = freshProfile(p.jid, p.name, p.lastFrom);
  Object.assign(p, fresh, keep);
  p.createdAt = keep.createdAt;
  checkAchievements(p);
  save();
  return p;
}
function hardReset(jid) {
  const key = findPlayerKey(jid);
  if (key) delete data.players[key];
  save();
}
dedupePlayers();

// Ringkasan sub-mode yang tersimpan di SATU profil (sessions/rpg.json).
const MODE_LABELS = {
  koboy: ['🤠', 'Koboy'], ninja: ['🥷', 'Ninja'], tycoon: ['💼', 'Tycoon'],
  zombie: ['🧟', 'Zombie'], bajaklaut: ['🏴‍☠️', 'Bajaklaut'], mafiakota: ['🕶️', 'Mafia'],
  kampus: ['🎓', 'Kampus'], esport: ['🎮', 'Esport'],
};
function modeSummary(p) {
  const modes = p && p.modes ? p.modes : {};
  const parts = [];
  for (const [key, [emoji, label]] of Object.entries(MODE_LABELS)) {
    const m = modes[key];
    if (!m || typeof m !== 'object') continue;
    parts.push(`${emoji}${label}${m.role ? ` (${m.role})` : ''}`);
  }
  if (p && p.guild) parts.push(`🛡️${p.guild}`);
  if (p && p.clan) parts.push(`🏯${(data.clans && data.clans[p.clan] && data.clans[p.clan].name) || p.clan}`);
  return parts.length ? parts.join(' • ') : 'Belum ada sub-mode aktif';
}

module.exports = {
  data, save, flush, num, fmt, rnd, pick, todayWIB, nextId, currentEvent, eventMod,
  MODE_LABELS, modeSummary,
  getPlayer, ensurePlayer, findPlayerKey, maxStats, regen, expNeed, addExp,
  countItem, addItem, removeItem, earnGold, logTx, spendStamina, hurt, heal,
  ensureQuests, bump, checkAchievements, diamondsSeen,
  monsterForFloor, fightMonster, playerVsPlayer, getRaid, getLottery,
  doRebirth, hardReset, freshProfile,
};
