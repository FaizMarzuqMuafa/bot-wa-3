// FITUR GRUP TAMBAHAN hasil port dari Hoshino AI (hanya fitur yang belum ada / beda fungsi).
// Kategori: moderasi, proteksi tambahan, absensi, aktivitas, giveaway, poll,
// notifikasi grup, autoreply/forward, sticker command, intro/rules, dsb.
const fs = require('node:fs');
const crypto = require('node:crypto');
const config = require('../../config');
const sessions = require('../sessions');
const store = require('../group-extra-store');
const { numberOf, getContext, getMediaTarget, hasMedia, downloadMedia, getJson } = require('../utils');
const ui = require('../ui');

const prefix = config.prefix;
const botName = config.botName || 'Nero-MD';

const COMMANDS = new Set([
  'antitoxic', 'addtoxic', 'deltoxic', 'listtoxic', 'antidana', 'antikudeta',
  'addantilink', 'delantilink', 'listantilink', 'antimedia', 'antiswgc',
  'automedia', 'autosticker', 'groupadmin', 'gakpeduli', 'banchat',
  'warn', 'listwarn', 'resetwarn',
  'absen', 'mulaiabsen', 'cekabsen', 'hapusabsen',
  'del', 'kickall', 'delppgc', 'slowmode', 'poll', 'giveaway', 'acc',
  'tagadmin', 'tagmember', 'tagsider', 'spamtag', 'mampir',
  'topchat', 'topaktif', 'groupsummary', 'cekonline', 'sider', 'settop',
  'resettopchat', 'resettopaktif', 'resetsider',
  'notifclosegroup', 'notifopengroup', 'notifpromote', 'notifdemote', 'notifgantitag', 'notifsholat',
  'addcmdsticker', 'delstickercmd', 'autoreply', 'autoforward', 'autosambutowner',
  'intro', 'setintro', 'resetintro', 'rulesgrup', 'setrulesgrup', 'resetrulesgrup',
  'resetwelcome', 'resetgoodbye', 'cekidgc', 'upswgc', 'upswgcv2', 'idr',
  'clearchat', 'closetime', 'opentime',
]);

const q = (ctx) => (config.quotedReply ? { quoted: ctx.msg } : undefined);
const cleanId = (j) => String(j || '').split('@')[0].split(':')[0];

function guard(ctx, { botAdmin = false, owner = false } = {}) {
  if (!ctx.isGroup) return '😕 Perintah ini hanya bisa dipakai di grup.';
  if (owner && !ctx.isOwner) return '😕 Perintah ini khusus owner bot.';
  if (!owner && !ctx.isOwner && !ctx.isSelfAdminGc) return '😕 Khusus *admin grup*.';
  if (botAdmin && !ctx.isBotAdminGc) return '😕 *Bot harus dijadikan admin* grup dulu untuk aksi ini.';
  return null;
}
function targetJid(ctx) {
  if (ctx.mentioned && ctx.mentioned.length) return ctx.mentioned[0];
  const ci = ctx.contextInfo || {};
  if (ci.participant) return ci.participant;
  const num = String(ctx.text || '').split(/\s+/).map((x) => x.replace(/[^0-9]/g, '')).find((x) => x.length >= 8 && x.length <= 16);
  return num ? `${num}@s.whatsapp.net` : null;
}
function participants(ctx) {
  const gm = (ctx.msg && ctx.groupMeta) || null;
  return ((ctx.groupMeta && ctx.groupMeta.participants) || []).map((p) => {
    if (typeof p === 'string') return p;
    return p.id || p.jid || p.phoneNumber || p.lid || '';
  }).filter(Boolean);
}
function participantObj(ctx, jid) {
  const list = (ctx.groupMeta && ctx.groupMeta.participants) || [];
  const n = cleanId(jid);
  return list.find((p) => {
    if (!p) return false;
    if (typeof p === 'string') return cleanId(p) === n;
    return [p.id, p.jid, p.phoneNumber, p.lid].filter(Boolean).some((x) => cleanId(x) === n);
  }) || null;
}
function isAdminJid(ctx, jid) {
  const p = participantObj(ctx, jid);
  return !!(p && p.admin);
}
async function sendMention(ctx, text, jids) {
  return ctx.sock.sendMessage(ctx.from, { text, mentions: [...new Set(jids.filter(Boolean))] }, q(ctx)).catch(() => {});
}
function fmtNum(n) { return Number(n || 0).toLocaleString('id-ID'); }
function parseDuration(str) {
  if (!str) return null;
  const re = /(\d+)\s*(y|mo|w|d|h|m|s)/gi;
  const unit = { y: 31536000000, mo: 2592000000, w: 604800000, d: 86400000, h: 3600000, m: 60000, s: 1000 };
  let total = 0, matched = false, m;
  while ((m = re.exec(String(str))) !== null) { matched = true; total += parseInt(m[1], 10) * unit[m[2].toLowerCase()]; }
  return matched ? total : null;
}
function humanDur(ms) {
  const units = [['hari', 86400000], ['jam', 3600000], ['menit', 60000], ['detik', 1000]];
  for (const [l, u] of units) if (ms >= u) return `${Math.round(ms / u)} ${l}`;
  return `${Math.max(0, Math.round(ms / 1000))} detik`;
}
function ensureGroupObj(from) { return sessions.getGroup(from); }
function parseBoolArg(t, key, g, label) {
  const val = key === 'on' ? true : key === 'off' ? false : !!g[t];
  g[t] = val;
  sessions.saveSettings();
  return val;
}

// ── pola deteksi ─────────────────────────────────────────────────────────────
const DEFAULT_TOXIC_WORDS = ['anjing', 'bangsat', 'goblok', 'tolol', 'kontol', 'memek', 'ngentot', 'babi', 'jancok', 'bajingan'];
function isToxicText(g, text) {
  const t = String(text || '').toLowerCase();
  if (!t) return null;
  const words = [...DEFAULT_TOXIC_WORDS, ...(Array.isArray(g.toxicWords) ? g.toxicWords : [])];
  for (const w of words) {
    if (!w) continue;
    const esc = String(w).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^a-z0-9])${esc}($|[^a-z0-9])`, 'i').test(t)) return w;
  }
  return null;
}
function isDanaScam(text) {
  if (!text || typeof text !== 'string') return false;
  const clean = text.replace(/[*_~`]/g, '').toLowerCase();
  const kw = [/dana kaget/, /bagi[- ]?bagi saldo/, /saldo gratis/, /claim dana/, /klaim dana/];
  const tr = [/klik di sini/, /klaim sekarang/, /baru saja dapat/, /buruan ambil/, /klik link/];
  return (kw.some((r) => r.test(clean)) || tr.some((r) => r.test(clean))) && /(https?:\/\/[^\s]+)/i.test(text);
}
function isGroupStatusMsg(msg) {
  const seen = new Set();
  const queue = [msg && msg.message].filter(Boolean);
  while (queue.length) {
    const m = queue.shift();
    if (!m || typeof m !== 'object' || seen.has(m)) continue;
    seen.add(m);
    if (m.groupStatusMessageV2 || m.groupStatusMessage) return true;
    for (const k of ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'documentWithCaptionMessage', 'editedMessage']) {
      if (m[k] && m[k].message) queue.push(m[k].message);
    }
  }
  return false;
}
function mediaType(msg) {
  const m = msg.message || {};
  if (m.imageMessage) return 'image';
  if (m.videoMessage) return 'video';
  if (m.stickerMessage) return 'sticker';
  return null;
}

// ── sticker -> command ───────────────────────────────────────────────────────
function stickerHashOf(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.fileSha256) return Buffer.isBuffer(m.fileSha256) ? m.fileSha256.toString('base64') : String(m.fileSha256);
  if (m.mediaKey) return Buffer.isBuffer(m.mediaKey) ? m.mediaKey.toString('base64') : String(m.mediaKey);
  return null;
}
function quotedStickerHash(ctx) {
  const ci = ctx.contextInfo || {};
  const qm = ci.quotedMessage || {};
  const sm = qm.stickerMessage || (qm.documentWithCaptionMessage && qm.documentWithCaptionMessage.message && qm.documentWithCaptionMessage.message.stickerMessage);
  return stickerHashOf(sm);
}
async function matchStickerCommand(msg, from) {
  const map = store.getStickerCmds(from);
  if (!map || !Object.keys(map).length) return null;
  const raw = msg.message || {};
  const sm = raw.stickerMessage;
  if (!sm) return null;
  const h = stickerHashOf(sm);
  if (!h) return null;
  return map[h] || null;
}

// ── util mention/tampilan ────────────────────────────────────────────────────
function nameOf(ctx, jid) {
  const p = participantObj(ctx, jid);
  return (p && (p.notify || p.name)) || cleanId(jid);
}
function activitySort(groupId, mode = 'all') {
  const a = store.getActivity(groupId);
  const src = mode === 'daily' ? a.daily.counts : a.counts;
  return Object.entries(src || {}).map(([jid, v]) => ({ jid, n: Number(v.n) || 0, name: v.name || '', last: (a.counts[jid] && a.counts[jid].last) || 0 }))
    .sort((x, y) => y.n - x.n);
}
function siderList(ctx, g) {
  const since = Number(g.siderSince || 0) || 0;
  const a = store.getActivity(ctx.from);
  const botIds = new Set([ctx.sock.user?.id, ctx.sock.user?.lid, ctx.sock.user?.phoneNumber].filter(Boolean).map(cleanId));
  return participants(ctx).filter((j) => {
    const n = cleanId(j);
    if (botIds.has(n)) return false;
    const rec = a.counts[j] || a.counts[Object.keys(a.counts).find((k) => cleanId(k) === n)];
    return !rec || !rec.last || rec.last < since;
  });
}

// ── giveaway ─────────────────────────────────────────────────────────────────
const giveawayTimers = new Map();
async function endGiveaway(sock, groupId, { reroll = false, forcedBy = null } = {}) {
  const gv = store.getGiveaway(groupId);
  if (!gv) return null;
  const parts = [...new Set(gv.participants || [])];
  if (!parts.length) {
    store.setGiveaway(groupId, null);
    await safeSend(sock, groupId, `🎁 *GIVEAWAY SELESAI*\n\nHadiah: *${gv.prize}*\nSayangnya tidak ada peserta. Giveaway ditutup.`);
    return { winners: [] };
  }
  const count = Math.max(1, Math.min(Number(gv.winners) || 1, parts.length));
  const shuffled = [...parts].sort(() => Math.random() - 0.5);
  const winners = shuffled.slice(0, count);
  gv.winnersList = winners;
  gv.ended = true;
  gv.endedAt = Date.now();
  store.setGiveaway(groupId, gv);
  const mentions = winners;
  await safeSend(sock, groupId, `🎉 *GIVEAWAY SELESAI* 🎉\n\n🎁 Hadiah: *${gv.prize}*\n👥 Peserta: ${parts.length}\n🏆 Pemenang: ${winners.map((j) => '@' + cleanId(j)).join(', ')}\n\n${reroll ? '_Reroll pemenang._' : `_Diposting oleh ${forcedBy ? '@' + cleanId(forcedBy) : 'admin'}_`}`, mentions);
  return { winners };
}
async function safeSend(sock, to, text, mentions = []) {
  try { return await sock.sendMessage(to, { text, mentions }, undefined); } catch {}
}
const activeTimers = new Map(); // groupId -> {closeAt, openAt}

// ── notif sholat ─────────────────────────────────────────────────────────────
const prayerCache = new Map();
async function resolveCityId(q) {
  const key = String(q || '').toLowerCase().trim();
  if (!key) return null;
  if (prayerCache.has('city:' + key)) return prayerCache.get('city:' + key);
  const j = await getJson('https://api.myquran.com/v2/sholat/kota/semua');
  if (!j || !j.status) throw new Error('daftar kota tidak tersedia');
  const norm = (s) => String(s || '').toLowerCase().replace(/kab\.?|kabupaten|kota|administrasi/g, ' ').replace(/[^a-z0-9]/g, '');
  const list = j.data || [];
  const found = list.find((c) => norm(c.lokasi) === norm(key)) || list.find((c) => norm(c.lokasi).startsWith(norm(key))) || list.find((c) => norm(c.lokasi).includes(norm(key)));
  if (!found) throw new Error(`Kota *${q}* tidak ditemukan.`);
  const res = { id: found.id, lokasi: found.lokasi };
  prayerCache.set('city:' + key, res);
  return res;
}
async function fetchPrayerTimes(cityId) {
  const d = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const [y, m, day] = d.split('-');
  const key = `sched:${cityId}:${d}`;
  if (prayerCache.has(key)) return prayerCache.get(key);
  const j = await getJson(`https://api.myquran.com/v2/sholat/jadwal/${cityId}/${y}/${m}/${day}`);
  if (!j || !j.status) throw new Error('jadwal sholat tidak tersedia');
  prayerCache.set(key, j.data);
  return j.data;
}
const PRAYERS = [['imsak', 'Imsak'], ['subuh', 'Subuh'], ['dzuhur', 'Dzuhur'], ['ashar', 'Ashar'], ['maghrib', 'Maghrib'], ['isya', 'Isya']];
let lastSock = null;
let tickRunning = false;
async function timerTick() {
  if (tickRunning) return;
  const sock = lastSock || globalThis.__NERO_SOCK__ || null;
  tickRunning = true;
  try {
    const settings = sessions.getSettings();
    const groups = settings.groups || {};
    const now = Date.now();
    for (const [gid, g] of Object.entries(groups)) {
      if (!g || typeof g !== 'object') continue;
      if (g.closeAt && g.closeAt <= now && sock) {
        delete g.closeAt; sessions.saveSettings();
        try { await sock.groupSettingUpdate(gid, 'announcement'); } catch {}
        await safeSend(sock, gid, `🔒 *GRUP DITUTUP OTOMATIS*\n\nWaktu habis — grup ditutup sesuai timer.${g.closeBy ? `\n_Oleh @${cleanId(g.closeBy)}_` : ''}`, g.closeBy ? [g.closeBy] : []);
      }
      if (g.openAt && g.openAt <= now && sock) {
        delete g.openAt; sessions.saveSettings();
        try { await sock.groupSettingUpdate(gid, 'not_announcement'); } catch {}
        await safeSend(sock, gid, `🔓 *GRUP DIBUKA OTOMATIS*\n\nWaktu habis — grup dibuka sesuai timer.${g.openBy ? `\n_Oleh @${cleanId(g.openBy)}_` : ''}`, g.openBy ? [g.openBy] : []);
      }
      if (g.notifSholat && g.notifSholat.on && g.notifSholat.cityId && sock) {
        try {
          const sched = await fetchPrayerTimes(g.notifSholat.cityId);
          const j = sched.jadwal || {};
          const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
          const nowHM = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).format(new Date());
          g.notifSholat.lastSent ||= {};
          for (const [key, label] of PRAYERS) {
            const t = String(j[key] || '').slice(0, 5);
            if (t && t === nowHM && g.notifSholat.lastSent[key] !== today) {
              g.notifSholat.lastSent[key] = today;
              sessions.saveSettings();
              await safeSend(sock, gid, `🕌 *WAKTU ${label.toUpperCase()}* — ${sched.lokasi || g.notifSholat.city || ''}\n\n${t} WIB • ${today}\n_Semoga ibadah kita diterima._`);
            }
          }
        } catch {}
      }
      if (g.timerAt && sock) {
        // cadangan format lama
      }
    }
    // giveaway expiry
    for (const [gid, gv] of Object.entries(store.raw().giveaways || {})) {
      if (gv && !gv.ended && gv.endsAt && gv.endsAt <= now && sock) {
        store.setGiveaway(gid, gv);
        await endGiveaway(sock, gid);
      }
    }
  } catch {}
  finally { tickRunning = false; }
}
setInterval(timerTick, 20000).unref?.();

// ── hook pesan grup (dipanggil handler.js) ───────────────────────────────────
async function onGroupMessage({ sock, msg, from, senderJid, isOwner, isSelfAdminGc, isBotAdminGc, text, isCommand, name, groupMeta }) {
  if (!from || !from.endsWith('@g.us')) return null;
  if (sock) lastSock = sock;
  globalThis.__NERO_SOCK__ = sock;
  const g = sessions.getGroup(from);
  const isPriv = isOwner || isSelfAdminGc;
  const fromMe = !!msg.key?.fromMe;
  if (!fromMe) store.bumpActivity(from, senderJid, name || '', { command: !!isCommand });

  if (g.gakpeduli && !isOwner) return { block: true };
  if (g.groupadmin && !isPriv) return { block: true };

  if (!isPriv && !fromMe && text && Array.isArray(g.antilinkDomains) && g.antilinkDomains.length) {
    const urls = String(text).match(/https?:\/\/[^\s]+|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s]*)?/gi) || [];
    const hit = urls.find((u) => {
      try {
        const host = new URL(u.includes('://') ? u : `https://${u}`).hostname.replace(/^www\./, '').toLowerCase();
        return g.antilinkDomains.some((d) => host === d || host.endsWith('.' + d));
      } catch { return false; }
    });
    if (hit) {
      if (isBotAdminGc) await sock.sendMessage(from, { delete: msg.key }).catch(() => {});
      if (Number(g.antilinkMode) === 3) await sock.groupParticipantsUpdate(from, [senderJid], 'remove').catch(() => {});
      await safeSend(sock, from, `🔗 @${cleanId(senderJid)} link dari domain *${hit.replace(/^https?:\/\//, '').split('/')[0]}* diblokir${isBotAdminGc ? ' & dihapus' : ''}.`, [senderJid]);
      return { block: true };
    }
  }

  if (!isCommand && !fromMe) {
    const sc = await matchStickerCommand(msg, from);
    if (sc) return { text: `${prefix}${sc}` };
  }

  if (g.slowmode && g.slowmode.on && !isPriv && !(g.slowmode.mode === 'onlycommand' && !isCommand)) {
    const delay = Math.max(5, Number(g.slowmode.delay) || 10) * 1000;
    g.slowmode.last ||= {};
    const last = g.slowmode.last[senderJid] || 0;
    const now = Date.now();
    if (now - last < delay) {
      if (isBotAdminGc) await sock.sendMessage(from, { delete: msg.key }).catch(() => {});
      return { block: true };
    }
    g.slowmode.last[senderJid] = now;
    if (Object.keys(g.slowmode.last).length > 500) {
      for (const k of Object.keys(g.slowmode.last)) if (now - g.slowmode.last[k] > delay * 4) delete g.slowmode.last[k];
    }
  }

  if (!isPriv && !fromMe && !isCommand) {
    if (g.antitoxic && text) {
      const bad = isToxicText(g, text);
      if (bad) {
        if (isBotAdminGc) await sock.sendMessage(from, { delete: msg.key }).catch(() => {});
        g.toxicWarns ||= {};
        const count = (g.toxicWarns[senderJid] || 0) + 1;
        const max = Math.max(1, Number(g.toxicMaxWarn) || 3);
        const method = g.toxicMethod || 'delete';
        let kicked = false;
        if (method === 'kick' && count >= max && isBotAdminGc) {
          await sock.groupParticipantsUpdate(from, [senderJid], 'remove').catch(() => {});
          delete g.toxicWarns[senderJid];
          kicked = true;
        } else g.toxicWarns[senderJid] = count;
        sessions.saveSettings();
        await safeSend(sock, from, kicked
          ? `🚫 @${cleanId(senderJid)} dikeluarkan setelah ${max}x berkata kasar/toxik.`
          : `🚫 @${cleanId(senderJid)} jangan berkata kasar/toxik (${count}/${max})${isBotAdminGc ? ' — pesan dihapus.' : '.'}`, [senderJid]);
        return { block: true };
      }
    }
    if (g.antidana && text && isDanaScam(text)) {
      if (isBotAdminGc) await sock.sendMessage(from, { delete: msg.key }).catch(() => {});
      if ((g.antidanaMethod || 'delete') === 'kick' && isBotAdminGc) {
        await sock.groupParticipantsUpdate(from, [senderJid], 'remove').catch(() => {});
        await safeSend(sock, from, `🚫 @${cleanId(senderJid)} dikeluarkan (link scam DANA).`, [senderJid]);
      } else {
        await safeSend(sock, from, `🛡️ @${cleanId(senderJid)} jangan kirim link scam DANA! Pesan dihapus.`, [senderJid]);
      }
      return { block: true };
    }
    if (g.antiswgc && isGroupStatusMsg(msg)) {
      if (isBotAdminGc) {
        const key = { remoteJid: from, fromMe: false, id: msg.key.id, participant: msg.key.participant || senderJid };
        await sock.sendMessage(from, { delete: key }).catch(() => {});
      }
      const warns = (g.antiswgcWarns ||= {});
      const count = (warns[senderJid] || 0) + 1;
      const limit = Math.max(1, Number(g.antiswgcLimit) || 3);
      let kicked = false;
      if (g.antiswgcWarn && count >= limit && isBotAdminGc) {
        await sock.groupParticipantsUpdate(from, [senderJid], 'remove').catch(() => {});
        delete warns[senderJid]; kicked = true;
      } else if (g.antiswgcWarn) warns[senderJid] = count;
      sessions.saveSettings();
      await safeSend(sock, from, kicked
        ? `🚫 @${cleanId(senderJid)} dikeluarkan setelah ${limit}x posting story grup.`
        : `🚫 @${cleanId(senderJid)} dilarang posting story grup di sini${g.antiswgcWarn ? ` (warn ${count}/${limit})` : ''}.`, [senderJid]);
      return { block: true };
    }
  }

  if (!isCommand && !fromMe) {
    const kind = mediaType(msg);
    if (g.autosticker && (kind === 'image' || kind === 'video')) {
      try {
        const m = msg.message || {};
        const vinfo = m.videoMessage;
        if (kind === 'video' && Number(vinfo?.seconds || 0) > 10) return null;
        const buf = await downloadMedia(sock, msg);
        if (!buf || buf.length > 10 * 1024 * 1024) return null;
        const { Sticker, StickerTypes } = require('wa-sticker-formatter');
        const s = new Sticker(buf, { pack: botName, author: config.ownerName || 'Nero MD', type: StickerTypes.FULL, quality: 80 });
        const out = await s.toBuffer();
        await sock.sendMessage(from, { sticker: out }, q({ msg })).catch(() => {});
      } catch {}
      return { block: true };
    }
    if (g.automedia && kind === 'sticker') {
      try {
        const sm = msg.message?.stickerMessage;
        if (sm && sm.isAnimated) return null;
        const buf = await downloadMedia(sock, msg);
        if (!buf) return null;
        const sharp = require('sharp');
        const png = await sharp(buf).png().toBuffer();
        await sock.sendMessage(from, { image: png }, q({ msg })).catch(() => {});
      } catch {}
      return { block: true };
    }
    if (g.autoReplyOn && text) {
      const replies = store.getCustomReplies(from);
      const low = String(text).toLowerCase().trim();
      for (const [trigger, answer] of Object.entries(replies)) {
        if (!trigger || !answer) continue;
        if (low.includes(trigger)) {
          await sock.sendMessage(from, { text: String(answer).replace(/\{name\}/gi, name || 'kak').replace(/\{group\}/gi, (groupMeta && groupMeta.subject) || 'grup') }, q({ msg })).catch(() => {});
          return { block: true };
        }
      }
    }
    if (g.autoForward && g.autoForward.on && g.autoForward.target) {
      try { await sock.sendMessage(g.autoForward.target, { forward: msg }); } catch {}
    }
  }

  if (isOwner && !fromMe && !isCommand && g.autoSambutOwner && g.autoSambutOwner.on) {
    const cdMs = Math.max(1, Number(g.autoSambutOwner.cooldownMin) || 60) * 60000;
    if (Date.now() - Number(g.autoSambutOwner.lastAt || 0) >= cdMs) {
      g.autoSambutOwner.lastAt = Date.now();
      sessions.saveSettings();
      const txt = (g.autoSambutOwner.text || '🌟 *Ownerku dateng~!*\n\nHalo @{owner}, selamat datang di *{group}* ya kak Owner~ ✨')
        .replace(/\{owner\}/gi, cleanId(senderJid) === cleanId(sock.user?.id) ? '@Owner' : cleanId(senderJid))
        .replace(/\{group\}/gi, (groupMeta && groupMeta.subject) || 'grup');
      await safeSend(sock, from, txt.startsWith('@') || /@\d/.test(txt) ? txt : `@${cleanId(senderJid)} ${txt}`, [senderJid]);
    }
  }
  return null;
}

// ── HANDLER PERINTAH ─────────────────────────────────────────────────────────
const kickallPending = new Map();

module.exports = async (ctx) => {
  const { command, args, reply, from, msg, sock, text } = ctx;
  if (!COMMANDS.has(command)) return false;
  const SUB = (args[0] || '').toLowerCase();
  const g = sessions.getGroup(from);
  const REST = String(text || '').trim();

  switch (command) {
    // ── PROTEKSI TAMBAHAN ───────────────────────────────────────────────────
    case 'antitoxic': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (!SUB || SUB === 'status') return reply(`🧪 *ANTI TOXIC*: ${g.antitoxic ? 'AKTIF' : 'NONAKTIF'}\nMetode: ${g.toxicMethod || 'delete'} • Max warn: ${g.toxicMaxWarn || 3}\nKata custom: ${(g.toxicWords || []).length}\n\n• ${prefix}antitoxic on/off\n• ${prefix}antitoxic metode kick/delete\n• ${prefix}antitoxic warn <1-10>\n• ${prefix}addtoxic <kata> • ${prefix}deltoxic <kata> • ${prefix}listtoxic`), true;
      if (SUB === 'on' || SUB === 'off') {
        g.antitoxic = SUB === 'on'; sessions.saveSettings();
        return reply(`${g.antitoxic ? '✅' : '🚫'} Anti toxic ${g.antitoxic ? 'diaktifkan' : 'dimatikan'}.`), true;
      }
      if (SUB === 'metode' || SUB === 'method' || SUB === 'mode') {
        const m2 = (args[1] || '').toLowerCase();
        if (!['kick', 'delete'].includes(m2)) return reply(`💡 Format: ${prefix}antitoxic metode kick/delete`), true;
        g.toxicMethod = m2; sessions.saveSettings();
        return reply(`✅ Metode anti toxic: *${m2}*.`), true;
      }
      if (SUB === 'warn' || SUB === 'max') {
        const n = parseInt(args[1], 10);
        if (!n || n < 1 || n > 10) return reply(`💡 Format: ${prefix}antitoxic warn <1-10>`), true;
        g.toxicMaxWarn = n; sessions.saveSettings();
        return reply(`✅ Batas warn anti toxic: *${n}x*.`), true;
      }
      if (SUB === 'reset') { g.toxicWarns = {}; sessions.saveSettings(); return reply('✅ Warn anti toxic direset.'), true; }
      return reply(`💡 Pilihan: on/off/metode/warn/reset`), true;
    }
    case 'addtoxic': {
      const err = guard(ctx); if (err) return reply(err), true;
      const word = args.join(' ').toLowerCase().trim();
      if (!word) return reply(`💡 Format: ${prefix}addtoxic <kata>`), true;
      g.toxicWords ||= [];
      if (g.toxicWords.includes(word)) return reply(`💡 Kata *${word}* sudah ada di daftar.`), true;
      g.toxicWords.push(word); sessions.saveSettings();
      return reply(`✅ *${word}* ditambahkan ke daftar toxic (${g.toxicWords.length} kata).`), true;
    }
    case 'deltoxic': {
      const err = guard(ctx); if (err) return reply(err), true;
      const word = args.join(' ').toLowerCase().trim();
      if (!word) return reply(`💡 Format: ${prefix}deltoxic <kata>`), true;
      g.toxicWords = (g.toxicWords || []).filter((w) => w !== word);
      sessions.saveSettings();
      return reply(`🗑️ *${word}* dihapus dari daftar toxic.`), true;
    }
    case 'listtoxic': {
      const custom = g.toxicWords || [];
      return reply(`🧪 *DAFTAR KATA TOXIC*\n\nDefault: ${DEFAULT_TOXIC_WORDS.join(', ')}\nCustom (${custom.length}): ${custom.join(', ') || '-'}`), true;
    }
    case 'antidana': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (!SUB || SUB === 'status') return reply(`🛡️ *ANTI SCAM DANA*: ${g.antidana ? 'AKTIF' : 'NONAKTIF'}\nMetode: ${g.antidanaMethod || 'delete'}\n\n• ${prefix}antidana on/off\n• ${prefix}antidana metode kick/delete`), true;
      if (SUB === 'on' || SUB === 'off') { g.antidana = SUB === 'on'; sessions.saveSettings(); return reply(`${g.antidana ? '✅' : '🚫'} Anti scam DANA ${g.antidana ? 'diaktifkan' : 'dimatikan'}.`), true; }
      if (SUB === 'metode' || SUB === 'mode') {
        const m2 = (args[1] || '').toLowerCase();
        if (!['kick', 'delete'].includes(m2)) return reply(`💡 Format: ${prefix}antidana metode kick/delete`), true;
        g.antidanaMethod = m2; sessions.saveSettings();
        return reply(`✅ Metode anti DANA: *${m2}*.`), true;
      }
      return reply('💡 Pilihan: on/off/metode'), true;
    }
    case 'antikudeta': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (!SUB) return reply(`🛡️ *ANTI KUDETA*: ${g.antikudeta ? 'ON' : 'OFF'}\n\n• ${prefix}antikudeta on/off`), true;
      if (SUB === 'on' || SUB === 'off') {
        g.antikudeta = SUB === 'on'; sessions.saveSettings();
        return reply(`${g.antikudeta ? '🛡️ Anti kudeta ON — admin yang di-demote massal akan dipulihkan.' : '⚠️ Anti kudeta OFF.'}`), true;
      }
      return reply('💡 Pilihan: on/off'), true;
    }
    case 'addantilink':
    case 'delantilink':
    case 'listantilink': {
      const err = guard(ctx); if (err) return reply(err), true;
      g.antilinkDomains ||= [];
      if (command === 'listantilink') {
        return reply(`🔗 *DOMAIN DIBLOKIR* (${g.antilinkDomains.length})\n\n${g.antilinkDomains.length ? g.antilinkDomains.map((d, i) => `${i + 1}. ${d}`).join('\n') : '-'}\n\nTambah: ${prefix}addantilink <domain>\nHapus: ${prefix}delantilink <domain>`), true;
      }
      let raw = args.join(' ').trim().toLowerCase();
      if (!raw) return reply(`💡 Format: ${prefix}${command} <domain/link>`), true;
      let host = raw;
      try { host = new URL(raw.includes('://') ? raw : `https://${raw}`).hostname; } catch { host = raw.replace(/^https?:\/\//, '').split('/')[0]; }
      host = host.replace(/^www\./, '').replace(/^\.+|\.+$/g, '');
      if (!host || !host.includes('.')) return reply('💡 Domain tidak valid.'), true;
      if (command === 'addantilink') {
        if (!g.antilinkDomains.includes(host)) g.antilinkDomains.push(host);
        sessions.saveSettings();
        return reply(`✅ *${host}* ditambahkan ke blacklist link (${g.antilinkDomains.length} domain).`), true;
      }
      const before = g.antilinkDomains.length;
      g.antilinkDomains = g.antilinkDomains.filter((d) => d !== host && !host.endsWith('.' + d));
      sessions.saveSettings();
      return reply(g.antilinkDomains.length < before ? `🗑️ *${host}* dihapus dari blacklist.` : `💡 *${host}* tidak ada di daftar.`), true;
    }
    case 'antimedia': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (!SUB) return reply(`🖼️ *ANTI MEDIA*: ${g.antimedia ? 'AKTIF' : 'NONAKTIF'} (gambar/video/audio/dokumen/stiker)\n\n• ${prefix}antimedia on/off`), true;
      if (SUB === 'on' || SUB === 'off') {
        const v = SUB === 'on';
        g.antimedia = v;
        for (const k of ['antiimage', 'antivideo', 'antiaudio', 'antidocument', 'antisticker']) g[k] = v;
        sessions.saveSettings();
        return reply(`${v ? '✅' : '🚫'} Anti media ${v ? 'diaktifkan (semua media diblokir)' : 'dimatikan'}.`), true;
      }
      return reply('💡 Pilihan: on/off'), true;
    }
    case 'antiswgc': {
      const err = guard(ctx, { botAdmin: SUB === 'on' }); if (err) return reply(err), true;
      if (!SUB) return reply(`📢 *ANTISWGC*: ${g.antiswgc ? 'AKTIF' : 'NONAKTIF'}\nWarn: ${g.antiswgcWarn ? 'ON' : 'OFF'} • Limit: ${g.antiswgcLimit || 3}x\n\n• ${prefix}antiswgc on/off\n• ${prefix}antiswgc warn on/off\n• ${prefix}antiswgc limit <1-10>\n• ${prefix}antiswgc reset`), true;
      if (SUB === 'on' || SUB === 'off') { g.antiswgc = SUB === 'on'; sessions.saveSettings(); return reply(`${g.antiswgc ? '✅ Anti story grup aktif.' : '🚫 Anti story grup nonaktif.'}`), true; }
      if (SUB === 'warn') {
        const a = (args[1] || '').toLowerCase();
        if (!['on', 'off'].includes(a)) return reply(`💡 Format: ${prefix}antiswgc warn on/off`), true;
        g.antiswgcWarn = a === 'on'; sessions.saveSettings();
        return reply(`✅ Warn antiswgc ${a.toUpperCase()}.`), true;
      }
      if (SUB === 'limit') {
        const n = parseInt(args[1], 10);
        if (!n || n < 1 || n > 10) return reply(`💡 Limit 1-10. Contoh: ${prefix}antiswgc limit 3`), true;
        g.antiswgcLimit = n; sessions.saveSettings();
        return reply(`✅ Limit warn antiswgc: *${n}x*.`), true;
      }
      if (SUB === 'reset') { g.antiswgcWarns = {}; sessions.saveSettings(); return reply('✅ Warn antiswgc direset.'), true; }
      return reply('💡 Pilihan: on/off/warn/limit/reset'), true;
    }
    case 'automedia': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (!['on', 'off'].includes(SUB)) return reply(`🎬 *AUTOMEDIA*: ${g.automedia ? 'AKTIF' : 'NONAKTIF'}\nStiker akan otomatis dikirim jadi gambar.\n\n• ${prefix}automedia on/off`), true;
      g.automedia = SUB === 'on'; sessions.saveSettings();
      return reply(`${g.automedia ? '✅' : '🚫'} Automedia ${g.automedia ? 'diaktifkan' : 'dinonaktifkan'}.`), true;
    }
    case 'autosticker': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (!['on', 'off'].includes(SUB)) return reply(`🖼️ *AUTOSTICKER*: ${g.autosticker ? 'AKTIF' : 'NONAKTIF'}\nGambar/video akan otomatis dikirim jadi stiker.\n\n• ${prefix}autosticker on/off`), true;
      g.autosticker = SUB === 'on'; sessions.saveSettings();
      return reply(`${g.autosticker ? '✅' : '🚫'} Autosticker ${g.autosticker ? 'diaktifkan' : 'dinonaktifkan'}.`), true;
    }
    case 'groupadmin': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (!['on', 'off'].includes(SUB)) return reply(`🛡️ *GROUP ADMIN*: ${g.groupadmin ? 'AKTIF' : 'NONAKTIF'}\nSaat aktif, bot hanya merespon admin grup.\n\n• ${prefix}groupadmin on/off`), true;
      g.groupadmin = SUB === 'on'; sessions.saveSettings();
      return reply(`${g.groupadmin ? '✅' : '🚫'} Mode hanya-admin ${g.groupadmin ? 'diaktifkan' : 'dimatikan'}.`), true;
    }
    case 'gakpeduli': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (!['on', 'off'].includes(SUB)) return reply(`🤐 *GAK PEDULI*: ${g.gakpeduli ? 'AKTIF' : 'NONAKTIF'}\nBot diam total di grup ini (kecuali owner).\n\n• ${prefix}gakpeduli on/off`), true;
      g.gakpeduli = SUB === 'on'; sessions.saveSettings();
      return reply(`${g.gakpeduli ? '✅ Bot akan diam di grup ini.' : '🚫 Bot aktif merespon lagi.'}`), true;
    }
    case 'banchat': {
      const err = guard(ctx, { owner: true }); if (err) return reply(err), true;
      if (!SUB) return reply(`🚫 *BAN CHAT* grup ini: ${sessions.isBlacklisted(null, from) ? 'AKTIF (dibanned)' : 'TIDAK'}\n\n• ${prefix}banchat on — ban grup ini\n• ${prefix}banchat off — buka ban`), true;
      if (SUB === 'on') { sessions.addBlacklist(from, { type: 'group', reason: 'banchat owner' }); return reply('🚫 Grup ini dibanned — bot tidak akan merespon.'), true; }
      if (SUB === 'off') { sessions.removeBlacklist(from); return reply('✅ Ban grup ini dicabut.'), true; }
      return reply('💡 Pilihan: on/off'), true;
    }

    // ── WARNING & ABSENSI ────────────────────────────────────────────────────
    case 'warn': {
      const err = guard(ctx); if (err) return reply(err), true;
      g.memberWarns ||= {};
      g.warnMax ||= 3; g.warnAction ||= 'kick';
      if (!SUB || SUB === 'help') {
        return reply(`⚠️ *SISTEM WARNING GRUP*\nMax: ${g.warnMax} • Aksi: ${g.warnAction}\n\n• ${prefix}warn @user <alasan>\n• ${prefix}warn max <1-20>\n• ${prefix}warn action kick/ignore\n• ${prefix}warn stats\n• ${prefix}listwarn [@user]\n• ${prefix}resetwarn @user [jumlah]`), true;
      }
      if (SUB === 'max') {
        const n = parseInt(args[1], 10);
        if (!n || n < 1 || n > 20) return reply(`💡 Format: ${prefix}warn max <1-20>`), true;
        g.warnMax = n; sessions.saveSettings();
        return reply(`✅ Max warning diubah ke *${n}x*.`), true;
      }
      if (SUB === 'action') {
        const a = (args[1] || '').toLowerCase();
        if (!['kick', 'ignore'].includes(a)) return reply(`💡 Format: ${prefix}warn action kick/ignore`), true;
        g.warnAction = a; sessions.saveSettings();
        return reply(`✅ Aksi saat mencapai batas: *${a}*.`), true;
      }
      if (SUB === 'stats') {
        const rows = Object.entries(g.memberWarns).map(([jid, list]) => [jid, (list || []).filter((w) => !w.expireAt || w.expireAt > Date.now()).length]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
        if (!rows.length) return reply('📊 Belum ada member dengan warning aktif.'), true;
        return reply(`📊 *WARN STATS*\n\n${rows.map(([jid, n], i) => `${i + 1}. @${cleanId(jid)} — ${n}/${g.warnMax}`).join('\n')}`, rows.map(([jid]) => jid)), true;
      }
      const target = targetJid(ctx);
      if (!target) return reply(`💡 Tag/reply member: ${prefix}warn @user <alasan>`), true;
      const reason = args.filter((a) => !a.startsWith('@') && !(target && a.includes(cleanId(target)))).join(' ') || 'Tanpa alasan';
      const now = Date.now();
      const list = (g.memberWarns[target] || []).filter((w) => !w.expireAt || w.expireAt > now);
      list.push({ reason, at: now, by: ctx.senderJid });
      const max = g.warnMax || 3;
      let kicked = false;
      if (list.length >= max && g.warnAction === 'kick' && ctx.isBotAdminGc) {
        await sock.groupParticipantsUpdate(from, [target], 'remove').catch(() => {});
        delete g.memberWarns[target]; kicked = true;
      } else g.memberWarns[target] = list;
      sessions.saveSettings();
      return reply(kicked
        ? `🚫 @${cleanId(target)} mencapai ${max}/${max} warning dan dikeluarkan.\nAlasan terakhir: ${reason}`
        : `⚠️ @${cleanId(target)} mendapat warning (${list.length}/${max})\nAlasan: ${reason}`, [target]), true;
    }
    case 'listwarn': {
      g.memberWarns ||= {};
      const now = Date.now();
      const target = targetJid(ctx);
      const entries = target ? [[target, g.memberWarns[target] || []]] : Object.entries(g.memberWarns);
      const lines = [];
      const mentions = [];
      for (const [jid, raw] of entries) {
        const list = (raw || []).filter((w) => !w.expireAt || w.expireAt > now);
        if (!list.length) continue;
        mentions.push(jid);
        lines.push(`• @${cleanId(jid)} (${list.length}/${g.warnMax || 3})`);
        for (const w of list.slice(-5)) lines.push(`   - ${w.reason} • ${new Date(w.at).toLocaleDateString('id-ID')}`);
      }
      if (!lines.length) return reply(target ? `✅ @${cleanId(target)} tidak punya warning.` : '✅ Belum ada warning aktif di grup ini.'), true;
      return reply(`⚠️ *DAFTAR WARNING*\n\n${lines.join('\n')}`, mentions), true;
    }
    case 'resetwarn': {
      const err = guard(ctx); if (err) return reply(err), true;
      g.memberWarns ||= {};
      const target = targetJid(ctx);
      if (!target) return reply(`💡 Format: ${prefix}resetwarn @user [jumlah]`), true;
      const n = parseInt(args.find((a) => /^\d+$/.test(a)), 10);
      const list = g.memberWarns[target] || [];
      if (!list.length) return reply(`💡 @${cleanId(target)} tidak punya warning.`), true;
      if (n && n > 0) {
        const left = list.slice(0, Math.max(0, list.length - n));
        if (left.length) g.memberWarns[target] = left; else delete g.memberWarns[target];
      } else delete g.memberWarns[target];
      sessions.saveSettings();
      return reply(`✅ Warning @${cleanId(target)} direset${n ? ` (-${n})` : ' semua'}.`, [target]), true;
    }
    case 'mulaiabsen': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (g.absen && g.absen.active) return reply(`💡 Sesi absen sudah aktif: *${g.absen.title}*\nTutup dulu: ${prefix}hapusabsen`), true;
      const title = args.join(' ').trim() || 'Absensi';
      g.absen = { active: true, title, by: ctx.senderJid, startedAt: Date.now(), participants: {} };
      sessions.saveSettings();
      return reply(`📋 *SESI ABSEN DIMULAI*\n\nJudul: *${title}*\n\`\`\`\n${prefix}absen — tandai hadir\n${prefix}cekabsen — lihat peserta\n${prefix}hapusabsen — tutup sesi\n\`\`\``), true;
    }
    case 'absen': {
      if (!g.absen || !g.absen.active) return reply(`💡 Belum ada sesi absen. Admin bisa mulai dengan ${prefix}mulaiabsen <judul>`), true;
      const jid = ctx.senderJid;
      g.absen.participants ||= {};
      if (g.absen.participants[jid]) return reply(`✅ Kamu sudah absen di sesi *${g.absen.title}*.`), true;
      g.absen.participants[jid] = { name: ctx.name || cleanId(jid), at: Date.now() };
      sessions.saveSettings();
      const n = Object.keys(g.absen.participants).length;
      return reply(`✅ @${cleanId(jid)} tercatat hadir di *${g.absen.title}* (${n} peserta).`, [jid]), true;
    }
    case 'cekabsen': {
      if (!g.absen || !g.absen.active) return reply('💡 Tidak ada sesi absen aktif.'), true;
      const entries = Object.entries(g.absen.participants || {});
      return reply(`📋 *ABSEN: ${g.absen.title}*\nPeserta: ${entries.length}\n\n${entries.length ? entries.map(([jid, v], i) => `${i + 1}. @${cleanId(jid)} — ${v.name}`).join('\n') : '-'}`, entries.map(([jid]) => jid)), true;
    }
    case 'hapusabsen': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (!g.absen || !g.absen.active) return reply('💡 Tidak ada sesi absen aktif.'), true;
      const n = Object.keys(g.absen.participants || {}).length;
      const title = g.absen.title;
      g.absen = null; sessions.saveSettings();
      return reply(`🗑️ Sesi absen *${title}* ditutup. Total hadir: *${n}* peserta.`), true;
    }

    // ── MODERASI & UTILITAS GRUP ────────────────────────────────────────────
    case 'del': case 'delete': case 'hapus': {
      const err = guard(ctx); if (err) return reply(err), true;
      const ci = ctx.contextInfo || {};
      if (!ci.quotedMessage || !ci.stanzaId) return reply(`💡 Balas (reply) pesan yang mau dihapus dengan ${prefix}${command}`), true;
      try {
        await sock.sendMessage(from, { delete: { remoteJid: from, fromMe: false, id: ci.stanzaId, participant: ci.participant || ctx.senderJid } });
        return true;
      } catch (e) { return reply(`😕 Gagal hapus pesan: ${e?.message || e}`), true; }
    }
    case 'kickall': {
      const err = guard(ctx, { owner: true, botAdmin: true }); if (err) return reply(err), true;
      if (SUB === 'cancel' || SUB === 'batal') { kickallPending.delete(from); return reply('✅ Kickall dibatalkan.'), true; }
      if (SUB === 'confirm') {
        const p = kickallPending.get(from);
        if (!p || Date.now() - p.at > 120000) return reply('💡 Sesi kickall kadaluarsa. Mulai ulang dengan .kickall'), true;
        const botIds = new Set([sock.user?.id, sock.user?.lid, sock.user?.phoneNumber].filter(Boolean).map(cleanId));
        const targets = [];
        for (const jid of participants(ctx)) {
          const n = cleanId(jid);
          if (botIds.has(n)) continue;
          if (isAdminJid(ctx, jid)) continue;
          targets.push(jid);
        }
        kickallPending.delete(from);
        if (!targets.length) return reply('💡 Tidak ada member non-admin untuk dikeluarkan.'), true;
        try {
          await sock.groupParticipantsUpdate(from, targets, 'remove');
          return reply(`✅ *KICKALL SELESAI*\n\n${targets.length} member non-admin dikeluarkan.`), true;
        } catch (e) { return reply(`😕 Gagal kickall: ${e?.message || e}`), true; }
      }
      kickallPending.set(from, { by: ctx.senderJid, at: Date.now() });
      await ui.sendQuickButtons(sock, from, msg, `⚠️ *KICKALL*\n\nSemua member non-admin akan dikeluarkan dari grup ini.\nYakin?`, [
        { id: `${prefix}kickall confirm`, text: '✅ Ya, kick semua' },
        { id: `${prefix}kickall cancel`, text: '❌ Batal' },
      ], { footer: `Owner: ${ctx.name || cleanId(ctx.senderJid)}` });
      return true;
    }
    case 'delppgc': {
      const err = guard(ctx, { botAdmin: true }); if (err) return reply(err), true;
      try {
        if (typeof sock.removeProfilePicture === 'function') await sock.removeProfilePicture(from);
        else if (typeof sock.updateProfilePicture === 'function') await sock.updateProfilePicture(from, { delete: true });
        else throw new Error('Library tidak mendukung hapus foto profil');
        return reply('✅ Foto profil grup dihapus.'), true;
      } catch (e) { return reply(`😕 Gagal hapus foto grup: ${e?.message || e}`), true; }
    }
    case 'slowmode': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (!SUB || SUB === 'status') return reply(`🐌 *SLOWMODE*: ${g.slowmode?.on ? 'AKTIF' : 'NONAKTIF'}\nMode: ${g.slowmode?.mode || '-'} • Delay: ${g.slowmode?.delay || 0} detik\n\n• ${prefix}slowmode on <detik>\n• ${prefix}slowmode onlycommand <detik>\n• ${prefix}slowmode off`), true;
      if (SUB === 'off') { g.slowmode = { on: false, mode: 'off', delay: 0, last: {} }; sessions.saveSettings(); return reply('✅ Slowmode dimatikan.'), true; }
      if (SUB === 'on' || SUB === 'onlycommand') {
        const delay = parseInt(args[1], 10);
        if (!delay || delay < 5 || delay > 600) return reply(`💡 Delay 5–600 detik. Contoh: ${prefix}slowmode on 10`), true;
        g.slowmode = { on: true, mode: SUB, delay, last: {} }; sessions.saveSettings();
        return reply(`✅ Slowmode *${SUB}* aktif — delay *${delay} detik*.`), true;
      }
      return reply('💡 Pilihan: on/onlycommand/off'), true;
    }
    case 'poll': {
      if (!ctx.isGroup) return reply('😕 Khusus grup.'), true;
      let raw = REST.trim();
      let multi = false;
      if (/^multi\s*\|/i.test(raw)) { multi = true; raw = raw.replace(/^multi\s*\|\s*/i, ''); }
      const parts = raw.split('|');
      if (parts.length < 2) return reply(`💡 Format: ${prefix}poll Pertanyaan | opsi1, opsi2\nMulti pilihan: ${prefix}poll multi | Pertanyaan | opsi1, opsi2, opsi3`), true;
      let question, optRaw;
      if (multi) { question = parts[1].trim(); optRaw = parts.slice(2).join(','); }
      else { question = parts[0].trim(); optRaw = parts.slice(1).join(','); }
      const values = optRaw.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12);
      if (!question || values.length < 2) return reply('💡 Pertanyaan dan minimal 2 opsi wajib diisi.'), true;
      try {
        await sock.sendMessage(from, { poll: { name: question, values, selectableCount: multi ? Math.min(values.length, 12) : 1 } }, q(ctx));
        return true;
      } catch (e) { return reply(`😕 Gagal membuat poll: ${e?.message || e}`), true; }
    }
    case 'giveaway': {
      const cur = store.getGiveaway(from);
      if (!SUB || SUB === 'list' || SUB === 'status') {
        if (!cur) return reply(`🎁 Belum ada giveaway aktif.\n\n• ${prefix}giveaway start <durasi> <jumlah> <hadiah>\n• ${prefix}giveaway join\n• ${prefix}giveaway end / reroll / delete`), true;
        const left = Math.max(0, (cur.endsAt || 0) - Date.now());
        const parts = [...new Set(cur.participants || [])];
        return reply(`🎁 *GIVEAWAY ${cur.ended ? '(SELESAI)' : 'AKTIF'}*\n\nHadiah: *${cur.prize}*\nPemenang: ${cur.winners || 1}\nPeserta: ${parts.length}\n${cur.ended ? `Pemenang: ${(cur.winnersList || []).map((j) => '@' + cleanId(j)).join(', ') || '-'}` : `Sisa waktu: ${humanDur(left)}`}\n\n• ${prefix}giveaway join\n• ${prefix}giveaway end${cur.ended ? `\n• ${prefix}giveaway reroll` : ''}`, cur.winnersList || []), true;
      }
      if (SUB === 'start' || SUB === 'mulai') {
        const err = guard(ctx); if (err) return reply(err), true;
        if (cur && !cur.ended) return reply(`💡 Masih ada giveaway aktif: *${cur.prize}*. Akhiri dulu: ${prefix}giveaway end`), true;
        const dur = parseDuration(args[1]) || 60000;
        const winners = Math.max(1, parseInt(args[2], 10) || 1);
        const prize = args.slice(3).join(' ').trim() || args.slice(2).join(' ').trim() || 'Hadiah menarik';
        const gv = { chatId: from, host: ctx.senderJid, prize, winners, endsAt: Date.now() + dur, participants: [], ended: false, createdAt: Date.now() };
        store.setGiveaway(from, gv);
        const timer = setTimeout(() => endGiveaway(sock, from).catch(() => {}), Math.max(1000, dur));
        timer.unref?.();
        giveawayTimers.set(from, timer);
        return reply(`🎉 *GIVEAWAY DIMULAI!* 🎉\n\n🎁 Hadiah: *${prize}*\n🏆 Pemenang: ${winners}\n⏰ Durasi: ${humanDur(dur)}\n\nIkut dengan: *${prefix}giveaway join*`), true;
      }
      if (SUB === 'join' || SUB === 'ikut') {
        if (!cur || cur.ended) return reply('💡 Tidak ada giveaway aktif yang bisa diikuti.'), true;
        if (Number(cur.endsAt || 0) <= Date.now()) { await endGiveaway(sock, from); return reply('💡 Giveaway sudah selesai.'), true; }
        cur.participants ||= [];
        if (cur.participants.some((j) => cleanId(j) === cleanId(ctx.senderJid))) return reply('✅ Kamu sudah ikut giveaway ini.'), true;
        cur.participants.push(ctx.senderJid);
        store.setGiveaway(from, cur);
        return reply(`✅ @${cleanId(ctx.senderJid)} berhasil ikut giveaway *${cur.prize}* (${cur.participants.length} peserta).`, [ctx.senderJid]), true;
      }
      if (SUB === 'end' || SUB === 'selesai' || SUB === 'stop') {
        const err = guard(ctx); if (err) return reply(err), true;
        if (!cur) return reply('💡 Tidak ada giveaway.'), true;
        await endGiveaway(sock, from, { forcedBy: ctx.senderJid });
        return true;
      }
      if (SUB === 'reroll') {
        const err = guard(ctx); if (err) return reply(err), true;
        if (!cur || !(cur.participants || []).length) return reply('💡 Tidak ada peserta untuk reroll.'), true;
        cur.ended = false;
        store.setGiveaway(from, cur);
        await endGiveaway(sock, from, { reroll: true });
        return true;
      }
      if (SUB === 'delete' || SUB === 'hapus' || SUB === 'cancel') {
        const err = guard(ctx); if (err) return reply(err), true;
        const t = giveawayTimers.get(from); if (t) clearTimeout(t);
        store.setGiveaway(from, null);
        return reply('🗑️ Giveaway dihapus.'), true;
      }
      return reply(`💡 Pilihan: start <durasi> <jumlah> <hadiah> | join | end | reroll | delete`), true;
    }
    case 'acc': {
      const err = guard(ctx, { botAdmin: true }); if (err) return reply(err), true;
      if (typeof sock.groupRequestParticipantsList !== 'function') return reply('😕 Library tidak mendukung daftar permintaan join.'), true;
      if (!SUB || SUB === 'list') {
        const reqs = await sock.groupRequestParticipantsList(from).catch(() => []);
        if (!reqs || !reqs.length) return reply('📭 Tidak ada permintaan bergabung yang tertunda.'), true;
        const jids = reqs.map((r) => typeof r === 'string' ? r : (r.jid || r.id || r.participant || r.phoneNumber)).filter(Boolean);
        return reply(`📥 *PERMINTAAN GABUNG* (${jids.length})\n\n${jids.map((j, i) => `${i + 1}. @${cleanId(j)}`).join('\n')}\n\n• ${prefix}acc approve <nomor|all>\n• ${prefix}acc reject <nomor|all>`, jids), true;
      }
      if (SUB === 'approve' || SUB === 'reject') {
        const reqs = await sock.groupRequestParticipantsList(from).catch(() => []);
        const jids = (reqs || []).map((r) => typeof r === 'string' ? r : (r.jid || r.id || r.participant || r.phoneNumber)).filter(Boolean);
        if (!jids.length) return reply('📭 Tidak ada permintaan tertunda.'), true;
        const sel = String(args[1] || '').toLowerCase();
        let target;
        if (sel === 'all') target = jids;
        else {
          const idx = parseInt(sel, 10) - 1;
          if (!(idx >= 0 && idx < jids.length)) return reply(`💡 Pilih nomor 1-${jids.length} atau all.`), true;
          target = [jids[idx]];
        }
        try {
          await sock.groupRequestParticipantsUpdate(from, target, SUB === 'approve' ? 'approve' : 'reject');
          return reply(`${SUB === 'approve' ? '✅ Disetujui' : '🚫 Ditolak'}: ${target.map((j) => '@' + cleanId(j)).join(', ')}`, target), true;
        } catch (e) { return reply(`😕 Gagal: ${e?.message || e}`), true; }
      }
      return reply(`💡 Format: ${prefix}acc list|approve|reject [nomor|all]`), true;
    }
    case 'tagadmin': {
      if (!ctx.isGroup) return reply('😕 Khusus grup.'), true;
      const botIds = new Set([sock.user?.id, sock.user?.lid, sock.user?.phoneNumber].filter(Boolean).map(cleanId));
      const jids = participants(ctx).filter((j) => isAdminJid(ctx, j) && !botIds.has(cleanId(j)));
      if (!jids.length) return reply('💡 Tidak ada admin untuk di-tag.'), true;
      const txt = (REST.replace(/^tagadmin\s*/i, '') || 'Panggil admin').trim();
      return sendMention(ctx, `${txt}\n\n${jids.map((j) => '@' + cleanId(j)).join(' ')}`, jids), true;
    }

    case 'tagmember': {
      if (!ctx.isGroup) return reply('😕 Khusus grup.'), true;
      const botIds = new Set([sock.user?.id, sock.user?.lid, sock.user?.phoneNumber, ctx.senderJid].filter(Boolean).map(cleanId));
      const jids = participants(ctx).filter((j) => !isAdminJid(ctx, j) && !botIds.has(cleanId(j)));
      if (!jids.length) return reply('💡 Tidak ada member untuk di-tag.'), true;
      const txt = (REST.replace(/^tagmember\s*/i, '') || 'Panggilan member').trim();
      return sendMention(ctx, `${txt}\n\n${jids.map((j) => '@' + cleanId(j)).join(' ')}`, jids), true;
    }
    case 'spamtag': {
      const err = guard(ctx); if (err) return reply(err), true;
      const target = targetJid(ctx);
      if (!target) return reply(`💡 Format: ${prefix}spamtag @user [jumlah] [teks]`), true;
      const nums = String(ctx.text || '').match(/\b(\d{1,3})\b/);
      const count = Math.max(1, Math.min(30, nums ? parseInt(nums[1], 10) : 5));
      const msgTxt = args.slice(1).filter((a) => !/^\d+$/.test(a) && !a.includes('@')).join(' ') || 'Hai!';
      const line = `${msgTxt} @${cleanId(target)}`;
      return sendMention(ctx, Array(count).fill(line).join('\n'), [target]), true;
    }
    case 'mampir': {
      const err = guard(ctx); if (err) return reply(err), true;
      const jids = participants(ctx);
      const txt = (REST.replace(/^mampir\s*/i, '') || 'Mampir yuk ke VT baru!').trim();
      await sendMention(ctx, `🌸 *MAMPIR YUK!* 🌸\n\n${txt}\n\n${jids.map((j) => '@' + cleanId(j)).join(' ')}`, jids);
      return true;
    }

    // ── AKTIVITAS & LEADERBOARD ─────────────────────────────────────────────
    case 'topchat': {
      const limit = Math.max(1, Math.min(30, parseInt(args[0], 10) || 10));
      const rows = activitySort(from, 'daily').slice(0, limit).filter((r) => r.n > 0);
      if (!rows.length) return reply('📊 Belum ada data chat hari ini.'), true;
      const medal = ['👑', '🥈', '🥉'];
      const lines = rows.map((r, i) => `${medal[i] || (i + 1) + '.'} @${cleanId(r.jid)} — *${fmtNum(r.n)}* pesan${r.name ? ` (${r.name})` : ''}`);
      return reply(`📊 *TOP CHAT HARI INI*\n\n${lines.join('\n')}`, rows.map((r) => r.jid)), true;
    }
    case 'topaktif': {
      const limit = Math.max(1, Math.min(30, parseInt(args[0], 10) || 10));
      const rows = activitySort(from, 'all').slice(0, limit).filter((r) => r.n > 0);
      if (!rows.length) return reply('📊 Belum ada data aktivitas.'), true;
      const medal = ['👑', '🥈', '🥉'];
      const lines = rows.map((r, i) => `${medal[i] || (i + 1) + '.'} @${cleanId(r.jid)} — *${fmtNum(r.n)}* aktivitas${r.name ? ` (${r.name})` : ''}`);
      return reply(`🏆 *TOP AKTIF GRUP*\n\n${lines.join('\n')}`, rows.map((r) => r.jid)), true;
    }
    case 'groupsummary': {
      const a = store.getActivity(from);
      const daily = a.daily.counts || {};
      const total = Object.values(daily).reduce((s, v) => s + (Number(v.n) || 0), 0);
      const activeUsers = Object.keys(daily).filter((j) => (daily[j]?.n || 0) > 0);
      if (!total) return reply('📊 Belum ada aktivitas tercatat hari ini.'), true;
      const top = Object.entries(daily).map(([jid, v]) => ({ jid, n: Number(v.n) || 0 })).sort((x, y) => y.n - x.n).slice(0, 5);
      const lines = top.map((u, i) => `${['👑', '🥈', '🥉'][i] || (i + 1) + '.'} @${cleanId(u.jid)} — *${fmtNum(u.n)}* pesan`);
      return reply(`📊 *GROUP SUMMARY (HARI INI)*\n\n╭┈┈⬡「 📈 Ringkasan 」\n┃ 💬 Total pesan: *${fmtNum(total)}*\n┃ 👥 User aktif: *${activeUsers.length}*\n╰┈┈┈┈┈┈┈┈⬡\n\n🏆 *Top user aktif:*\n${lines.join('\n')}`, top.map((u) => u.jid)), true;
    }
    case 'cekonline': {
      const a = store.getActivity(from);
      const now = Date.now();
      const rows = Object.entries(a.counts || {}).filter(([, v]) => v.last && now - v.last <= 5 * 60 * 1000).sort((x, y) => y[1].last - x[1].last);
      if (!rows.length) return reply('👀 Tidak ada member yang aktif dalam 5 menit terakhir.'), true;
      return reply(`🟢 *MEMBER AKTIF (5 MENIT TERAKHIR)*\n\n${rows.map(([jid, v], i) => `${i + 1}. @${cleanId(jid)} — ${Math.max(0, Math.round((now - v.last) / 60000))} menit lalu`).join('\n')}`, rows.map(([jid]) => jid)), true;
    }
    case 'resetsider': {
      const err = guard(ctx); if (err) return reply(err), true;
      g.siderSince = Date.now(); sessions.saveSettings();
      return reply('✅ Periode sider direset — mulai sekarang yang tidak aktif akan terdeteksi.'), true;
    }
    case 'sider': {
      if (!g.siderSince) return reply(`💡 Periode sider belum dimulai. Admin: ${prefix}resetsider`), true;
      const list = siderList(ctx, g);
      const dur = humanDur(Date.now() - g.siderSince);
      if (!list.length) return reply(`✅ Tidak ada sider dalam periode ${dur}.`), true;
      return reply(`😴 *SIDER* (periode ${dur})\n\n${list.map((j, i) => `${i + 1}. @${cleanId(j)} — ${nameOf(ctx, j)}`).join('\n')}\n\nTotal: ${list.length} member`, list), true;
    }
    case 'tagsider': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (!g.siderSince) return reply(`💡 Periode sider belum dimulai. ${prefix}resetsider`), true;
      const list = siderList(ctx, g);
      if (!list.length) return reply('✅ Tidak ada sider untuk di-tag.'), true;
      const txt = (REST.replace(/^tagsider\s*/i, '') || 'Ayo aktif lagi di grup!').trim();
      await sendMention(ctx, `📣 *PANGGILAN SIDER*\n\n${txt}\n\n${list.map((j) => '@' + cleanId(j)).join(' ')}`, list);
      return true;
    }
    case 'settop': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (!['1', '2'].includes(SUB)) return reply(`💡 Format: ${prefix}settop 1/2 (sekarang: ${g.topVariant || '1'})`), true;
      g.topVariant = SUB; sessions.saveSettings();
      return reply(`✅ Varian tampilan top diubah ke *${SUB}*.`), true;
    }
    case 'resettopchat': {
      const err = guard(ctx); if (err) return reply(err), true;
      store.resetActivity(from, 'daily');
      return reply('✅ Statistik chat harian direset.'), true;
    }
    case 'resettopaktif': {
      const err = guard(ctx); if (err) return reply(err), true;
      store.resetActivity(from, 'counts');
      return reply('✅ Statistik aktivitas grup direset.'), true;
    }

    // ── NOTIFIKASI GRUP ─────────────────────────────────────────────────────
    case 'notifclosegroup': case 'notifopengroup': case 'notifpromote': case 'notifdemote': case 'notifgantitag': {
      const err = guard(ctx); if (err) return reply(err), true;
      const map = { notifclosegroup: 'notifClose', notifopengroup: 'notifOpen', notifpromote: 'notifPromote', notifdemote: 'notifDemote', notifgantitag: 'notifGantitag' };
      const key = map[command];
      if (!['on', 'off'].includes(SUB)) return reply(`⚙️ *${command.toUpperCase()}*: ${g[key] ? 'AKTIF' : 'NONAKTIF'}\n\n• ${prefix}${command} on/off`), true;
      g[key] = SUB === 'on'; sessions.saveSettings();
      return reply(`${g[key] ? '✅' : '🚫'} ${command} ${g[key] ? 'diaktifkan' : 'dimatikan'}.`), true;
    }
    case 'notifsholat': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (!SUB) {
        const cur = g.notifSholat || {};
        return reply(`🕌 *NOTIF SHOLAT*: ${cur.on ? 'AKTIF' : 'NONAKTIF'}${cur.city ? ` • ${cur.city}` : ''}\n\n• ${prefix}notifsholat on <kota>\n• ${prefix}notifsholat off`), true;
      }
      if (SUB === 'off') { g.notifSholat = { ...(g.notifSholat || {}), on: false }; sessions.saveSettings(); return reply('🚫 Notif sholat dimatikan.'), true; }
      if (SUB === 'on') {
        const cityQ = args.slice(1).join(' ').trim() || g.notifSholat?.city || 'Jakarta';
        try {
          const city = await resolveCityId(cityQ);
          const sched = await fetchPrayerTimes(city.id);
          g.notifSholat = { on: true, city: city.lokasi, cityId: city.id, lastSent: {} };
          sessions.saveSettings();
          return reply(`✅ Notif sholat aktif untuk *${city.lokasi}*.\nJadwal: Subuh ${sched.jadwal?.subuh || '-'}, Dzuhur ${sched.jadwal?.dzuhur || '-'}, Ashar ${sched.jadwal?.ashar || '-'}, Maghrib ${sched.jadwal?.maghrib || '-'}, Isya ${sched.jadwal?.isya || '-'}`), true;
        } catch (e) { return reply(`😕 ${e?.message || e}`), true; }
      }
      return reply('💡 Format: notifsholat on <kota> / off'), true;
    }

    // ── STICKER -> COMMAND & AUTO ───────────────────────────────────────────
    case 'addcmdsticker': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (!SUB) {
        const map = store.getStickerCmds(from);
        const keys = Object.keys(map);
        return reply(`🖼️ *STICKER COMMAND* (${keys.length})\n\n${keys.length ? keys.map((h, i) => `${i + 1}. ${map[h]}`).join('\n') : '-'}\n\n• ${prefix}addcmdsticker <command> (reply stiker)\n• ${prefix}delstickercmd <command>`), true;
      }
      const hash = quotedStickerHash(ctx);
      if (!hash) {
        const raw = msg.message || {};
        if (raw.stickerMessage) {
          const cmd0 = SUB.replace(/^\./, '').toLowerCase();
          store.setStickerCmd(from, stickerHashOf(raw.stickerMessage), cmd0);
          return reply(`✅ Sticker dijadikan shortcut command *${prefix}${cmd0}*.`), true;
        }
        return reply(`💡 Balas (reply) sebuah stiker dengan ${prefix}addcmdsticker <command>`), true;
      }
      const cmd = SUB.replace(/^\./, '').toLowerCase();
      store.setStickerCmd(from, hash, cmd);
      return reply(`✅ Sticker tersimpan → menjalankan *${prefix}${cmd}*.`), true;
    }
    case 'delstickercmd': {
      const err = guard(ctx); if (err) return reply(err), true;
      const key = SUB ? SUB.replace(/^\./, '').toLowerCase() : quotedStickerHash(ctx);
      if (!key) return reply(`💡 Format: ${prefix}delstickercmd <command> (atau reply stiker)`), true;
      return reply(store.delStickerCmd(from, key) ? `🗑️ Sticker command *${key}* dihapus.` : `💡 Sticker command *${key}* tidak ditemukan.`), true;
    }
    case 'autoreply': {
      const obj = store.getCustomReplies(from);
      if (!SUB || SUB === 'status') return reply(`🤖 *AUTOREPLY*: ${g.autoReplyOn ? 'AKTIF' : 'NONAKTIF'}\nTrigger: ${Object.keys(obj).length}\n\n• ${prefix}autoreply on/off\n• ${prefix}autoreply add trigger | balasan\n• ${prefix}autoreply del <trigger>\n• ${prefix}autoreply list`), true;
      const err = guard(ctx); if (err) return reply(err), true;
      if (SUB === 'on' || SUB === 'off') { g.autoReplyOn = SUB === 'on'; sessions.saveSettings(); return reply(`${g.autoReplyOn ? '✅' : '🚫'} Autoreply ${g.autoReplyOn ? 'diaktifkan' : 'dimatikan'}.`), true; }
      if (SUB === 'list') {
        const keys = Object.keys(obj);
        return reply(`🤖 *AUTOREPLY LIST* (${keys.length})\n\n${keys.length ? keys.map((k, i) => `${i + 1}. ${k} → ${obj[k]}`).join('\n') : '-'}\n\nPakai {name} untuk nama, {group} untuk nama grup.`), true;
      }
      if (SUB === 'add' || SUB === 'set') {
        const body = args.slice(1).join(' ');
        const idx = body.indexOf('|');
        if (idx < 1) return reply(`💡 Format: ${prefix}autoreply add trigger | balasan`), true;
        const trigger = body.slice(0, idx).trim().toLowerCase();
        const answer = body.slice(idx + 1).trim();
        if (!trigger || !answer) return reply('💡 Trigger dan balasan tidak boleh kosong.'), true;
        obj[trigger] = answer; store.saveSoon();
        return reply(`✅ Autoreply *${trigger}* disimpan.`), true;
      }
      if (SUB === 'del' || SUB === 'delete' || SUB === 'hapus') {
        const trigger = args.slice(1).join(' ').toLowerCase().trim();
        if (!trigger || !obj[trigger]) return reply(`💡 Trigger tidak ditemukan. Lihat ${prefix}autoreply list`), true;
        delete obj[trigger]; store.saveSoon();
        return reply(`🗑️ Autoreply *${trigger}* dihapus.`), true;
      }
      return reply(`💡 Pilihan: on/off/add/del/list`), true;
    }
    case 'autoforward': {
      const err = guard(ctx); if (err) return reply(err), true;
      g.autoForward ||= { on: false, target: null };
      if (!SUB || SUB === 'status') return reply(`📤 *AUTOFORWARD*: ${g.autoForward.on ? 'AKTIF' : 'NONAKTIF'}\nTarget: ${g.autoForward.target || '-'}\n\n• ${prefix}autoforward set <nomor/jid>\n• ${prefix}autoforward on/off`), true;
      if (SUB === 'set') {
        let t = (args[1] || '').trim();
        if (!t) return reply(`💡 Format: ${prefix}autoforward set 628xxxx`), true;
        if (/^\d{8,16}$/.test(t)) t = `${t}@s.whatsapp.net`;
        if (!t.includes('@')) return reply('💡 Target tidak valid.'), true;
        g.autoForward.target = t; sessions.saveSettings();
        return reply(`✅ Target autoforward: *${t}*`), true;
      }
      if (SUB === 'on' || SUB === 'off') {
        if (SUB === 'on' && !g.autoForward.target) return reply(`💡 Set target dulu: ${prefix}autoforward set <nomor>`), true;
        g.autoForward.on = SUB === 'on'; sessions.saveSettings();
        return reply(`${g.autoForward.on ? '✅' : '🚫'} Autoforward ${g.autoForward.on ? 'diaktifkan' : 'dimatikan'}.`), true;
      }
      return reply(`💡 Pilihan: set/on/off`), true;
    }
    case 'autosambutowner': {
      const err = guard(ctx, { owner: true }); if (err) return reply(err), true;
      g.autoSambutOwner ||= { on: false, text: '🌟 *Ownerku dateng~!*\n\nHalo @{owner}, selamat datang di *{group}* ya kak Owner~ ✨', cooldownMin: 60, lastAt: 0 };
      if (!SUB) return reply(`👑 *AUTO SAMBUT OWNER*: ${g.autoSambutOwner.on ? 'AKTIF' : 'NONAKTIF'}\nCooldown: ${g.autoSambutOwner.cooldownMin} menit\nTeks: ${g.autoSambutOwner.text}\n\n• ${prefix}autosambutowner on/off\n• ${prefix}autosambutowner setteks <teks>\n• ${prefix}autosambutowner resetteks\n• ${prefix}autosambutowner setwaktu <menit>\n• ${prefix}autosambutowner cekteks`), true;
      if (SUB === 'on' || SUB === 'off') { g.autoSambutOwner.on = SUB === 'on'; sessions.saveSettings(); return reply(`${g.autoSambutOwner.on ? '✅' : '🚫'} Auto sambut owner ${g.autoSambutOwner.on ? 'diaktifkan' : 'dimatikan'}.`), true; }
      if (SUB === 'setteks') { const t = args.slice(1).join(' ').trim(); if (!t) return reply('💡 Teks kosong.'), true; g.autoSambutOwner.text = t.slice(0, 1000); sessions.saveSettings(); return reply('✅ Teks sambutan owner disimpan.'), true; }
      if (SUB === 'resetteks') { g.autoSambutOwner.text = '🌟 *Ownerku dateng~!*\n\nHalo @{owner}, selamat datang di *{group}* ya kak Owner~ ✨'; sessions.saveSettings(); return reply('✅ Teks sambutan owner direset.'), true; }
      if (SUB === 'setwaktu') { const n = parseInt(args[1], 10); if (!n || n < 1) return reply('💡 Format: setwaktu <menit>'), true; g.autoSambutOwner.cooldownMin = n; sessions.saveSettings(); return reply(`✅ Cooldown: ${n} menit.`), true; }
      if (SUB === 'cekteks') return reply(`📝 ${g.autoSambutOwner.text}`), true;
      return reply('💡 Pilihan: on/off/setteks/resetteks/setwaktu/cekteks'), true;
    }

    // ── INTRO, RULES, RESET WELCOME ──────────────────────────────────────────
    case 'intro': {
      const DEFAULT_INTRO = `Halo @user 👋\n\nKenalan dulu yuk!\n- Nama :\n- Umur :\n- Asal :\n- Hobi :\n\nSemoga betah di @group (${'@count'} member)\n\n_Bot: @botname_`;
      const raw = g.introText || DEFAULT_INTRO;
      const txt = parseIntroPlaceholders(raw, ctx, g);
      return reply(txt), true;
    }
    case 'setintro': {
      const err = guard(ctx); if (err) return reply(err), true;
      const t = args.join(' ').trim();
      if (!t) return reply(`💡 Format: ${prefix}setintro <teks>\nPlaceholder: @user @group @count @date @time @desc @botname`), true;
      g.introText = t.slice(0, 1500); sessions.saveSettings();
      return reply('✅ Pesan intro grup disimpan. Lihat dengan ' + prefix + 'intro'), true;
    }
    case 'resetintro': {
      const err = guard(ctx); if (err) return reply(err), true;
      g.introText = ''; sessions.saveSettings();
      return reply('✅ Pesan intro direset ke default.'), true;
    }
    case 'rulesgrup': {
      const t = g.rulesText || 'Belum ada aturan grup. Admin bisa set dengan ' + prefix + 'setrulesgrup <teks>';
      return reply(`📜 *ATURAN GRUP*\n\n${t}`), true;
    }
    case 'setrulesgrup': {
      const err = guard(ctx); if (err) return reply(err), true;
      const t = args.join(' ').trim();
      if (!t) return reply(`💡 Format: ${prefix}setrulesgrup <teks aturan>`), true;
      g.rulesText = t.slice(0, 3000); sessions.saveSettings();
      return reply('✅ Aturan grup disimpan. Lihat dengan ' + prefix + 'rulesgrup'), true;
    }
    case 'resetrulesgrup': {
      const err = guard(ctx); if (err) return reply(err), true;
      g.rulesText = ''; sessions.saveSettings();
      return reply('✅ Aturan grup direset.'), true;
    }
    case 'resetwelcome': {
      const err = guard(ctx); if (err) return reply(err), true;
      g.welcomeText = ''; sessions.saveSettings();
      return reply('✅ Teks welcome direset ke default.'), true;
    }
    case 'resetgoodbye': {
      const err = guard(ctx); if (err) return reply(err), true;
      g.goodbyeText = ''; sessions.saveSettings();
      return reply('✅ Teks goodbye direset ke default.'), true;
    }

    // ── UTILITAS GRUP ────────────────────────────────────────────────────────
    case 'cekidgc': {
      if (!ctx.isGroup) return reply('😕 Khusus grup.'), true;
      const raw = args.join(' ').trim();
      const code = (raw.match(/chat\.whatsapp\.com\/([A-Za-z0-9]+)/) || [])[1] || raw;
      if (code && !/^[0-9-]+@g\.us$/.test(code)) {
        if (typeof sock.groupGetInviteInfo !== 'function') return reply('😕 Library tidak mendukung cek link undangan.'), true;
        try {
          const info = await sock.groupGetInviteInfo(code);
          return reply(`🆔 *ID GRUP DARI LINK*\n\nID: *${info.id}*\nNama: ${info.subject || '-'}\nAnggota: ${info.size || '-'}`), true;
        } catch (e) { return reply(`😕 Gagal cek link: ${e?.message || e}`), true; }
      }
      return reply(`🆔 *ID GRUP INI*\n\n*${from}*`), true;
    }
    case 'upswgc':
    case 'upswgcv2': {
      const err = guard(ctx, { botAdmin: false }); if (err) return reply(err), true;
      const B = globalThis.__BAILEYS__ || {};
      if (typeof B.generateWAMessageContent !== 'function' || typeof B.generateWAMessageFromContent !== 'function') return reply('😕 Baileys belum siap untuk posting status grup.'), true;
      try {
        const target = getMediaTarget(msg, from);
        let content = null;
        const cap = args.join(' ').trim();
        if (hasMedia(target.message || {})) {
          const kind = hasMedia(target.message || {});
          const buf = await downloadMedia(sock, target);
          if (kind === 'image') content = { image: buf, caption: cap };
          else if (kind === 'video') content = { video: buf, caption: cap };
          else return reply('💡 Hanya gambar/video yang didukung untuk status grup.'), true;
        } else if (cap) {
          content = { text: cap, font: 0, backgroundColor: command === 'upswgcv2' ? '#ff4da6' : '#128C7E' };
        } else {
          return reply(`💡 Cara pakai:\n• ${prefix}${command} teks\n• Reply/kirim gambar/video + caption ${prefix}${command} <teks>`), true;
        }
        const inside = await B.generateWAMessageContent(content, { upload: sock.waUploadToServer });
        const secret = crypto.randomBytes(32);
        const full = B.generateWAMessageFromContent(from, {
          messageContextInfo: { messageSecret: secret },
          groupStatusMessageV2: { message: { ...inside, messageContextInfo: { messageSecret: secret } } },
        }, { userJid: sock.user?.id });
        await sock.relayMessage(from, full.message, { messageId: full.key.id });
        return reply(`✅ Status grup berhasil diposting (${command === 'upswgcv2' ? 'v2' : 'v1'}).`), true;
      } catch (e) { return reply(`😕 Gagal posting status grup: ${e?.message || e}`), true; }
    }
    case 'idr': {
      if (!ctx.isGroup) return reply('😕 Khusus grup.'), true;
      const id = String(args[0] || '').trim();
      const pass = args.slice(1).join(' ').trim().slice(0, 24);
      if (!/^\d{4,12}$/.test(id)) return reply(`🎮 *ID ROOM ML*\n\n💡 Format: ${prefix}idr <id room> [password]\nContoh: ${prefix}idr 968859 mabar`), true;
      const body = `🎮 *ID ROOM MOBILE LEGENDS* ⚔️\n\n╭┈┈⬡「 Room dari ${ctx.name || 'player'} 」\n┊ 🆔 ID Room : *${id}*\n┊ 🔑 Password : *${pass || '-'}*\n┊ 👥 Grup : ${(ctx.groupMeta && ctx.groupMeta.subject) || 'Grup'}\n╰┈┈┈┈┈┈┈┈⬡\n\nAyo gabung mabar!`;
      const jids = participants(ctx);
      const mkBtn = (label, value) => ({ name: 'cta_copy', buttonParamsJson: JSON.stringify({ display_text: label, id: crypto.randomBytes(4).toString('hex'), copy_code: value }) });
      const B = globalThis.__BAILEYS__ || {};
      try {
        if (typeof B.generateWAMessageFromContent === 'function') {
          const buttons = [mkBtn('🆔 Salin ID Room', id)];
          if (pass) { buttons.push(mkBtn('🔑 Salin Password', pass)); buttons.push(mkBtn('📋 Salin Semua', `ID Room: ${id}\nPassword: ${pass}`)); }
          const full = B.generateWAMessageFromContent(from, {
            interactiveMessage: {
              header: { title: '🎮 ID ROOM ML', hasMediaAttachment: false },
              body: { text: body },
              footer: { text: `© ${botName}` },
              nativeFlowMessage: { buttons },
              contextInfo: { mentionedJid: jids },
            },
          }, { userJid: sock.user?.id, quoted: msg });
          await sock.relayMessage(from, full.message, { messageId: full.key.id });
        } else await sendMention(ctx, body, jids);
        return true;
      } catch (e) {
        await sendMention(ctx, body, jids);
        return true;
      }
    }
    case 'clearchat': {
      const err = guard(ctx); if (err) return reply(err), true;
      if (typeof sock.chatModify !== 'function') return reply('😕 Library tidak mendukung bersihkan chat.'), true;
      try {
        try {
          await sock.chatModify({ delete: true, lastMessages: [{ key: msg.key, messageTimestamp: msg.messageTimestamp || Math.floor(Date.now() / 1000) }] }, from);
        } catch {
          await sock.chatModify({ clear: { messages: [{ id: msg.key.id, fromMe: msg.key.fromMe, timestamp: Math.floor(Date.now() / 1000) }] } }, from);
        }
        return reply('✅ Chat grup dibersihkan.'), true;
      } catch (e) { return reply(`😕 Gagal bersihkan chat: ${e?.message || e}`), true; }
    }
    case 'closetime':
    case 'opentime': {
      const err = guard(ctx, { botAdmin: true }); if (err) return reply(err), true;
      const isClose = command === 'closetime';
      const field = isClose ? 'closeAt' : 'openAt';
      const byField = isClose ? 'closeBy' : 'openBy';
      if (SUB === 'cancel' || SUB === 'batal') { delete g[field]; delete g[byField]; sessions.saveSettings(); return reply(`✅ Timer ${isClose ? 'tutup' : 'buka'} grup dibatalkan.`), true; }
      if (!SUB || SUB === 'status' || SUB === 'cek' || SUB === 'sisa') {
        const at = Number(g[field] || 0);
        if (!at) return reply(`⏰ Tidak ada timer ${isClose ? 'tutup' : 'buka'} aktif.\nContoh: ${prefix}${command} 10m`), true;
        return reply(`⏰ Timer ${isClose ? 'tutup' : 'buka'} grup: ${at > Date.now() ? humanDur(at - Date.now()) + ' lagi' : 'sudah lewat'}\nDibuat oleh @${cleanId(g[byField] || '')}`, g[byField] ? [g[byField]] : []), true;
      }
      const ms = parseDuration(SUB);
      if (!ms || ms < 1000) return reply(`💡 Format: ${prefix}${command} <waktu>\nContoh: ${prefix}${command} 10m / 2h / 1d\nStatus: ${prefix}${command} status • Batal: ${prefix}${command} cancel`), true;
      g[field] = Date.now() + ms;
      g[byField] = ctx.senderJid;
      sessions.saveSettings();
      return reply(`⏰ Grup akan otomatis ${isClose ? 'ditutup' : 'dibuka'} dalam *${humanDur(ms)}*.`), true;
    }
  }
  return false;
};

function parseIntroPlaceholders(raw, ctx, g) {
  const meta = ctx.groupMeta || {};
  const d = new Date().toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).format(new Date());
  return String(raw || '')
    .replace(/@user/gi, '@' + cleanId(ctx.senderJid))
    .replace(/@group/gi, meta.subject || 'Grup')
    .replace(/@count/gi, String((meta.participants || []).length || 0))
    .replace(/@date/gi, d)
    .replace(/@time/gi, time)
    .replace(/@desc/gi, meta.desc || '-')
    .replace(/@botname/gi, botName);
}

// ── EVENT GRUP: anti kudeta + notif promote/demote + buka/tutup ──────────────
async function onParticipantUpdate(sock, upd) {
  try {
    const { id, participants, action, author } = upd || {};
    if (!id || !participants) return;
    lastSock = sock; globalThis.__NERO_SOCK__ = sock;
    const g = sessions.getGroup(id);
    const gm = await sock.groupMetadata(id).catch(() => null);
    const names = (jid) => { const p = (gm?.participants || []).find((x) => [x.id, x.jid, x.phoneNumber, x.lid].filter(Boolean).some((v) => cleanId(v) === cleanId(jid))); return (p && (p.notify || p.name)) || cleanId(jid); };
    if (action === 'demote' && g.antikudeta) {
      const targets = participants.map((p) => typeof p === 'string' ? p : (p.id || p.jid || p.phoneNumber || p.lid)).filter(Boolean);
      const actor = author || upd.author || upd.actor;
      const actorIsOwner = actor && (sessions.getOwners().some((o) => cleanId(o) === cleanId(actor)) || cleanId(actor) === cleanId(sock.user?.id));
      const shouldRevert = actor ? !actorIsOwner : targets.length >= 2;
      if (shouldRevert && targets.length && typeof sock.groupParticipantsUpdate === 'function') {
        await sock.groupParticipantsUpdate(id, targets, 'promote').catch(() => {});
        await safeSend(sock, id, `🛡️ *ANTI KUDETA*\n\nBot memulihkan admin: ${targets.map((j) => '@' + cleanId(j)).join(', ')}`, targets);
      }
    }
    if (action === 'promote' && g.notifPromote) {
      const targets = participants.map((p) => typeof p === 'string' ? p : (p.id || p.jid || p.phoneNumber || p.lid)).filter(Boolean);
      if (targets.length) await safeSend(sock, id, `👑 *PROMOTE ADMIN*\n\n${targets.map((j) => `@${cleanId(j)} (${names(j)})`).join(', ')} sekarang admin grup.`, targets);
    }
    if (action === 'demote' && g.notifDemote) {
      const targets = participants.map((p) => typeof p === 'string' ? p : (p.id || p.jid || p.phoneNumber || p.lid)).filter(Boolean);
      if (targets.length) await safeSend(sock, id, `⚠️ *DEMOTE ADMIN*\n\n${targets.map((j) => `@${cleanId(j)} (${names(j)})`).join(', ')} tidak lagi admin.`, targets);
    }
  } catch {}
}
async function onGroupsUpdate(sock, updates) {
  try {
    lastSock = sock; globalThis.__NERO_SOCK__ = sock;
    for (const u of updates || []) {
      const id = u?.id || u?.jid;
      if (!id) continue;
      const g = sessions.getGroup(id);
      if (u.announce === true && g.notifClose) await safeSend(sock, id, '🔒 *GRUP DITUTUP* — sekarang hanya admin yang bisa mengirim pesan.');
      if (u.announce === false && g.notifOpen) await safeSend(sock, id, '🔓 *GRUP DIBUKA* — semua anggota bisa mengirim pesan.');
    }
  } catch {}
}

module.exports.handler = module.exports;
module.exports.COMMANDS = COMMANDS;
module.exports.onGroupMessage = onGroupMessage;
module.exports.onParticipantUpdate = onParticipantUpdate;
module.exports.onGroupsUpdate = onGroupsUpdate;
module.exports._test = { isDanaScam, isToxicText, parseDuration, humanDur, stickerHashOf, parseIntroPlaceholders };
