// SEWA BOT — sewa per grup oleh owner bot, owner grup = admin pilihan di grup itu.
//
// Model aman:
//  - Hanya owner bot yang bisa mengaktifkan/memperpanjang/mengakhiri sewa.
//  - Owner grup (admin yang dipilih lewat tombol interaktif saat .addsewa)
//    hanya berkuasa DI GRUP SEWANYA (tidak bisa di PM): status/laporan grupnya,
//    ban anggota di grup itu, min-member, lock-join, off/on command per grup.
//  - Masa habis: database grup dibackup dulu (zip) -> dikirim ke owner grup ->
//    data grup dibersihkan -> bot keluar grup (bisa diatur config).
//  - Pengingat ke owner grup pada H-3 hari, H-1 hari, H-1 jam.
//  - Penegakan (grup tak tersewa diabaikan) hanya bila sewaMode aktif
//    (config.sewaMode / .sewamode on). Tanpa itu, gerbang per-record tetap
//    berlaku untuk grup yang punya record (pause/expired/ban grup/min-member).
const fs = require('node:fs');
const path = require('node:path');
const config = require('../../config');
const sessions = require('../sessions');
const store = require('../sewa-data');
const storeData = require('../store-data');
const rpg = require('../rpg');
const mediaCache = require('../media-cache');
const voCache = require('../vo-cache');
const ui = require('../ui');
const { ALIASES } = require('../menu');
const { numberOf, downloadMedia, getMediaTarget } = require('../utils');

const prefix = config.prefix;
const SEWA_CMDS = new Set([
  'sewa', 'sewamode', 'addsewa', 'perpanjang', 'setexpired', 'delsewa',
  'listsewa', 'sewaexpired', 'pausesewa', 'pindahsewa', 'cari', 'statussewa',
  'laporan', 'riwayat', 'ban', 'unban', 'setminmember', 'lockjoin',
  'backupsewa', 'restore', 'broadcastsewa',
]);
// Perintah yang tetap boleh jalan saat paused/expired/minmember (untuk yang berhak).
const BYPASS_CMDS = new Set([
  'statussewa', 'sewa', 'laporan', 'riwayat', 'backupsewa', 'restore',
  'offcommand', 'oncommand', 'setminmember', 'lockjoin', 'ban', 'unban',
  'addsewa', 'perpanjang', 'setexpired', 'delsewa', 'pausesewa', 'pindahsewa',
  'listsewa', 'sewaexpired', 'sewamode', 'cari', 'broadcastsewa',
]);
const DAY = 86400000, HOUR = 3600000;

// ── util ────────────────────────────────────────────────────────────────────
const fmtDate = (ts) => ts ? new Date(ts).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
function fmtDur(ms) {
  if (ms == null || !Number.isFinite(ms)) return 'permanen';
  if (ms <= 0) return 'habis';
  const d = Math.floor(ms / DAY), h = Math.floor((ms % DAY) / HOUR), m = Math.floor((ms % HOUR) / 60000);
  if (d) return `${d} hari ${h} jam`;
  if (h) return `${h} jam ${m} menit`;
  return `${m} menit`;
}
function parseDur(s) {
  const t = String(s || '').trim().toLowerCase();
  if (!t) return null;
  if (/^(perm|permanent|permanen|selamanya)$/.test(t)) return Infinity;
  let m = /^(\d+)\s*(d|hari)$/.exec(t); if (m) return (+m[1]) * DAY;
  m = /^(\d+)\s*(h|jam)$/.exec(t); if (m) return (+m[1]) * HOUR;
  m = /^(\d+)\s*(mnt|menit|m)$/.exec(t); if (m) return (+m[1]) * 60000;
  m = /^\d+$/.test(t) ? [t, t] : null; if (m) return (+t) * DAY; // angka polos = hari
  return null;
}
function parseDateInput(s) {
  const t = String(s || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return new Date(`${m[1]}-${m[2]}-${m[3]}T23:59:59+07:00`).getTime();
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], 23, 59, 59).getTime();
  return null;
}
const pidOf = (p) => {
  if (!p) return '';
  if (typeof p === 'string') return p;
  return p.id || p.jid || p.lid || p.pn || p.phoneNumber || '';
};
function participantIds(p) {
  if (!p) return [];
  if (typeof p === 'string') return [p];
  return [p.id, p.jid, p.lid, p.pn, p.phoneNumber].filter(Boolean).map(String);
}
const isAdminPart = (p) => !!(p && typeof p === 'object' && p.admin);
function botNumbers(sock) {
  return new Set([sock?.user?.id, sock?.user?.lid, sock?.user?.phoneNumber].filter(Boolean).map(numberOf));
}
function isBotPart(sock, p) {
  const bn = botNumbers(sock);
  return participantIds(p).some((x) => bn.has(numberOf(x)));
}
function isGroupOwner(ctx, rec) {
  return !!(ctx?.isGroup && rec && store.isOwnerOf(rec, ctx.senderJid));
}
// Kirim teks (dengan mention bila diminta) — ctx.reply tidak mendukung mentions.
async function say(ctx, text, mentions) {
  if (mentions && mentions.length) {
    try {
      await ctx.sock.sendMessage(ctx.from, { text, mentions }, config.quotedReply ? { quoted: ctx.msg } : undefined);
      return true;
    } catch {}
  }
  return ctx.reply(text);
}

function statusOf(rec) {
  if (!rec) return 'none';
  if (rec.status === 'expired') return 'expired';
  if (rec.status === 'paused') return 'paused';
  if (rec.expiresAt && Date.now() > rec.expiresAt) return 'expired';
  return 'active';
}
const statusIcon = (s) => ({ active: '🟢 Aktif', paused: '⏸️ Pause', expired: '⛔ Habis', none: '⚪ Belum disewa' }[s] || s);
function remainingText(rec) {
  const s = statusOf(rec);
  if (s === 'active') return rec.expiresAt ? fmtDur(rec.expiresAt - Date.now()) : 'permanen';
  if (s === 'paused') return rec.remainingMs == null ? 'permanen (pause)' : fmtDur(rec.remainingMs) + ' (pause)';
  return 'habis';
}

// Pemberitahuan gerbang tidak spam: maks 1x per 30 menit per chat+jenis.
const NOTICE_AT = new Map();
function notice(chat, kind, text) {
  const k = `${chat}|${kind}`;
  const now = Date.now();
  if (now - (NOTICE_AT.get(k) || 0) < 30 * 60000) return null;
  NOTICE_AT.set(k, now);
  return text;
}

// ── gerbang (dipanggil handler sebelum dispatch) ────────────────────────────
let lastSock = null;
const ENDING = new Set();
function gateFor(o) {
  const out = { blocked: false, notice: null, isGroupOwner: false, record: null };
  if (o.sock) lastSock = o.sock;
  const modeOn = store.getMode(config.sewaMode);
  const rec = o.isGroup ? store.get(o.from) : null;
  out.record = rec;
  out.isGroupOwner = !!(rec && store.isOwnerOf(rec, o.senderJid));
  if (!o.isGroup) return out;
  if (!rec) {
    if (modeOn && !o.isOwner && !['sewa', 'statussewa'].includes(o.command)) {
      out.blocked = true;
      out.notice = notice(o.from, 'unrented', `🤖 Bot belum aktif di grup ini.\nPemilik grup: hubungi owner bot (${prefix}sewa untuk info).`);
    }
    return out;
  }
  if (o.isOwner) return out; // owner bot selalu lolos
  const senderNum = numberOf(o.senderJid);
  if (!out.isGroupOwner && (rec.banned || []).some((b) => numberOf(b.jid || b.number) === senderNum)) {
    out.blocked = true; // ban grup: diam total untuk yang bersangkutan
    return out;
  }
  if (!out.isGroupOwner && (rec.disabledCmds || []).includes(o.command)) {
    out.blocked = true; // offcommand khusus grup ini
    return out;
  }
  const st = statusOf(rec);
  const bypass = BYPASS_CMDS.has(o.command);
  if (st === 'expired') {
    if (rec.status === 'active') finalizeEnd(o.sock, o.from, 'expired').catch(() => {});
    if (!bypass) {
      out.blocked = true;
      out.notice = notice(o.from, 'expired', '⛔ Masa sewa bot di grup ini sudah habis. Hubungi owner bot untuk perpanjang.');
    }
    return out;
  }
  if (st === 'paused' && !bypass) {
    out.blocked = true;
    out.notice = notice(o.from, 'paused', '⏸️ Bot sedang di-pause di grup ini. Hubungi owner grup/owner bot.');
    return out;
  }
  if (st === 'active' && rec.minMember > 0 && o.groupMeta && Array.isArray(o.groupMeta.participants) && o.groupMeta.participants.length < rec.minMember && !bypass) {
    out.blocked = true;
    out.notice = notice(o.from, 'minmember', `👥 Bot hanya aktif bila member grup minimal ${rec.minMember}.`);
  }
  return out;
}

// ── kumpul & hapus data satu grup ───────────────────────────────────────────
function collectGroupData(chat) {
  const settings = sessions.getSettings();
  const groupSettings = settings.groups && settings.groups[chat] ? JSON.parse(JSON.stringify(settings.groups[chat])) : null;
  const storeChat = (() => { try { return JSON.parse(JSON.stringify(storeData.chat(chat))); } catch { return null; } })();
  const rpgPlayers = {};
  try {
    for (const [k, p] of Object.entries(rpg.data.players || {})) {
      if (p && String(p.lastFrom || '') === String(chat)) rpgPlayers[k] = JSON.parse(JSON.stringify(p));
    }
  } catch {}
  const storeFiles = [];
  try {
    const walk = (v) => {
      if (typeof v === 'string' && /\.(png|jpe?g|webp|gif)$/i.test(v)) {
        try { if (fs.existsSync(path.join(storeData.IMG_DIR, v))) storeFiles.push(v); } catch {}
      } else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x);
    };
    if (storeChat) walk(storeChat);
  } catch {}
  return { groupSettings, storeChat, rpgPlayers, storeFiles };
}

function wipeGroupData(chat, collected) {
  try {
    const settings = sessions.getSettings();
    if (settings.groups && settings.groups[chat]) { delete settings.groups[chat]; sessions.saveSettings(); }
  } catch {}
  try {
    const all = storeData.all();
    if (all.chats && all.chats[chat]) { delete all.chats[chat]; storeData.save(); }
  } catch {}
  try {
    for (const f of collected?.storeFiles || []) { try { fs.unlinkSync(path.join(storeData.IMG_DIR, f)); } catch {} }
  } catch {}
  try {
    let removed = 0;
    for (const k of Object.keys(rpg.data.players || {})) {
      if (String(rpg.data.players[k]?.lastFrom || '') === String(chat)) { delete rpg.data.players[k]; removed++; }
    }
    // guild milik pemain yang terhapus dibersihkan seadanya
    for (const [gid, g] of Object.entries(rpg.data.guilds || {})) {
      if (g && g.leader && !rpg.data.players[g.leader]) { delete rpg.data.guilds[gid]; }
    }
    if (removed) rpg.save();
  } catch {}
  try { mediaCache.forgetChat(chat); } catch {}
  try { voCache.purgeChat && voCache.purgeChat(chat); } catch {}
}

async function zipBuffer(files) {
  const { ZipArchive } = await import('archiver');
  return new Promise((resolve, reject) => {
    const a = new ZipArchive({ zlib: { level: 9 } });
    const chunks = [];
    a.on('data', (c) => chunks.push(c));
    a.on('end', () => resolve(Buffer.concat(chunks)));
    a.on('error', reject);
    for (const [name, content] of files) a.append(content, { name });
    a.finalize();
  });
}

async function buildBackupZip(chat, rec) {
  const collected = collectGroupData(chat);
  const payload = {
    app: `${config.botName} sewa-backup`, version: 1, chat,
    groupName: rec?.groupName || '', ownerJid: rec?.ownerJid || '',
    exportedAt: new Date().toISOString(),
    sewaRecord: rec,
    groupSettings: collected.groupSettings,
    storeChat: collected.storeChat,
    rpgPlayers: collected.rpgPlayers,
  };
  const readme = [
    `Backup data grup ${rec?.groupName || chat} (${config.botName} sewabot)`,
    `Dieskpor: ${payload.exportedAt}`,
    '',
    'Isi: sewa-data.json (record sewa, pengaturan grup, data store/toko, pemain RPG grup ini).',
    `File gambar store yang terhapus bersama data: ${collected.storeFiles.join(', ') || '(tidak ada)'}`,
    '',
    `Kembalikan dengan: balas file zip ini lalu ketik ${prefix}restore (di grup asal / oleh owner bot).`,
  ].join('\n');
  const buf = await zipBuffer([
    ['sewa-data.json', JSON.stringify(payload, null, 2)],
    ['README.txt', readme],
  ]);
  return { buf, collected };
}

// Akhiri sewa: backup -> kirim ke owner grup -> bersihkan data -> keluar grup.
async function finalizeEnd(sock, chat, reason = 'expired', opts = {}) {
  const rec = store.get(chat);
  if (!rec || ENDING.has(chat)) return false;
  ENDING.add(chat);
  try {
    const leave = opts.leave !== undefined ? opts.leave : config.sewaLeaveOnExpire !== false;
    const sendBackup = opts.sendBackup !== false;
    let collected = null;
    if (sendBackup) {
      try {
        const { buf, collected: col } = await buildBackupZip(chat, rec);
        collected = col;
        const dests = [rec.ownerJid, ...sessions.getOwners().map((n) => `${n}@s.whatsapp.net`)].filter(Boolean);
        let sentTo = '';
        for (const d of dests) {
          try {
            await sock.sendMessage(d, {
              document: buf, fileName: `backup-sewa-${String(rec.groupName || chat).replace(/[^\w.-]+/g, '_').slice(0, 40)}.zip`,
              mimetype: 'application/zip',
              caption: [`📦 *Backup data grup ${rec.groupName || chat}*`, `Masa sewa berakhir (${reason}).`, 'Data grup sudah dibersihkan dari bot.', `Pulihkan kapan saja: balas file ini dengan ${prefix}restore`].join('\n'),
            });
            sentTo = d;
            break;
          } catch {}
        }
        console.log(`[sewa] backup ${reason} chat=${chat} terkirim ke ${sentTo || '(tidak ada yang menerima)'}`);
      } catch (e) {
        console.log(`[sewa] backup ${reason} chat=${chat} gagal: ${e?.message || e}`);
      }
    }
    if (!collected) collected = collectGroupData(chat);
    wipeGroupData(chat, collected);
    rec.status = 'expired';
    rec.endedAt = Date.now();
    rec.endReason = reason;
    rec.wiped = true;
    rec.remainingMs = 0;
    store.set(chat, rec);
    store.addHistory('end-' + reason, chat, '', rec.groupName || '');
    if (leave) {
      try { await sock.groupLeave(chat); } catch (e) { console.log(`[sewa] keluar grup gagal ${chat}: ${e?.message || e}`); }
    }
    return true;
  } finally {
    ENDING.delete(chat);
  }
}

// ── checker berkala: pengingat + kadaluarsa ─────────────────────────────────
async function tick(sock) {
  const s = sock || lastSock;
  if (!s) return;
  lastSock = s;
  const now = Date.now();
  for (const rec of store.all()) {
    try {
      if (rec.status === 'paused') continue;
      if (statusOf(rec) === 'expired') {
        if (rec.status === 'active') await finalizeEnd(s, rec.chat, 'expired');
        continue;
      }
      if (!rec.expiresAt) continue;
      const left = rec.expiresAt - now;
      if (left <= 0) { await finalizeEnd(s, rec.chat, 'expired'); continue; }
      const marks = [[3 * DAY, 'd3', '3 hari'], [DAY, 'd1', '1 hari'], [HOUR, 'h1', '1 jam']];
      for (const [ms, key, label] of marks) {
        if (left <= ms && !(rec.reminded && rec.reminded[key])) {
          rec.reminded = rec.reminded || {};
          rec.reminded[key] = now;
          store.set(rec.chat, rec);
          const mentions = rec.ownerJid ? [rec.ownerJid] : [];
          await s.sendMessage(rec.chat, {
            text: `⏳ *Pengingat sewa bot*\nMasa sewa grup ini berakhir dalam *${label}* (${fmtDate(rec.expiresAt)}).\nOwner grup: @${numberOf(rec.ownerJid)}\nHubungi owner bot untuk perpanjang sebelum bot keluar & data grup dibersihkan.`,
            mentions,
          }).catch(() => {});
          store.addHistory('remind-' + key, rec.chat, numberOf(rec.ownerJid), label);
          console.log(`[sewa] reminder ${key} chat=${rec.chat}`);
        }
      }
    } catch (e) {
      console.log(`[sewa] tick gagal chat=${rec?.chat}: ${e?.message || e}`);
    }
  }
}

// ── lockjoin: tendang member baru saat aktif ────────────────────────────────
async function checkLockjoin(sock, groupJid, action, participants) {
  try {
    if (action !== 'add') return;
    const rec = store.get(groupJid);
    if (!rec || !rec.lockjoin) return;
    const exempt = new Set([
      ...participantIds({ id: rec.ownerJid, ...(rec.ownerIds || []).length ? { lid: rec.ownerIds[0] } : {} }).map(numberOf),
      ...(rec.ownerIds || []).map(numberOf),
      ...sessions.getOwners().map(String),
      ...botNumbers(sock),
    ]);
    for (const p of participants || []) {
      const ids = participantIds(p);
      if (!ids.length || ids.some((x) => exempt.has(numberOf(x)))) continue;
      try { await sock.groupParticipantsUpdate(groupJid, [ids[0]], 'remove'); } catch {}
    }
  } catch {}
}

// ── pilih owner grup dari admin ─────────────────────────────────────────────
async function adminCandidates(sock, chat) {
  const meta = await sock.groupMetadata(chat);
  const bn = botNumbers(sock);
  const parts = (meta.participants || []).filter(isAdminPart).filter((p) => !participantIds(p).some((x) => bn.has(numberOf(x))));
  return { meta, parts };
}

async function sendOwnerPicker(ctx, { targetChat, durMs, durRaw, price, moveFromChat = '' }) {
  const { sock, reply } = ctx;
  let meta, parts;
  try { ({ meta, parts } = await adminCandidates(sock, targetChat)); }
  catch (e) { return reply(`😕 Maaf, belum berhasil membaca admin grup: ${e?.message || e}`), true; }
  if (!parts.length) {
    return reply(`💡 Tidak ada admin lain di grup ini (selain bot).\nJadikan 1 member sebagai admin dulu, lalu ulangi *${prefix}addsewa ${durRaw || ''}*.`), true;
  }
  const groupName = meta.subject || String(targetChat).split('@')[0];
  if (parts.length === 1 && !moveFromChat) {
    // hanya satu admin lain: langsung pakai, tidak perlu tombol
    return createRental(ctx, { chat: targetChat, groupName, ownerPart: parts[0], durMs, price });
  }
  const priceArg = price ? ` harga=${price}` : '';
  const rowIdFor = (p) => {
    const num = numberOf(pidOf(p));
    return moveFromChat
      ? `${prefix}pindahsewa ${moveFromChat} ${targetChat} ${num}`
      : `${prefix}addsewa ${num} ${durRaw || ''}${priceArg}`.trim();
  };
  const sections = [{
    title: '👑 Admin Grup',
    rows: parts.map((p) => ({
      id: rowIdFor(p),
      title: `+${numberOf(pidOf(p))}`,
      description: `Jadikan owner grup • admin ${p.admin || ''}`,
    })),
  }];
  const quoted = targetChat === ctx.from ? ctx.msg : undefined;
  await ui.sendInfoCard(sock, targetChat, ctx.msg, [
    `👑 *PILIH OWNER GRUP*`,
    `Grup: *${groupName}*`,
    durMs === Infinity ? 'Durasi: permanen' : `Durasi: ${fmtDur(durMs)}`,
    '',
    'Tap satu admin di bawah untuk menjadikannya owner grup ini.',
    'Owner grup hanya berkuasa di grup ini (tidak bisa di PM).',
    `Tanpa tombol: balas dengan *${prefix}${moveFromChat ? 'pindahsewa' : 'addsewa'} <nomor> …*`,
  ].join('\n'), { sections, listTitle: '👑 Pilih Owner Grup', quoted, footer: config.footer });
  return true;
}

async function createRental(ctx, { chat, groupName, ownerPart, durMs, price }) {
  const now = Date.now();
  const rec = {
    chat, groupName: groupName || '',
    ownerJid: pidOf(ownerPart),
    ownerIds: participantIds(ownerPart),
    ownerNumber: numberOf(pidOf(ownerPart)),
    startedAt: now,
    expiresAt: durMs === Infinity ? null : now + durMs,
    status: 'active', pausedAt: null, remainingMs: null,
    price: Number(price) || 0,
    minMember: 0, lockjoin: false, banned: [], disabledCmds: [],
    reminded: {}, wiped: false, endedAt: null, endReason: '',
    createdBy: numberOf(ctx.senderJid),
  };
  store.set(chat, rec);
  store.addHistory('add', chat, rec.createdBy, `${rec.groupName} owner=+${rec.ownerNumber} dur=${durMs === Infinity ? 'perm' : Math.round(durMs / 3600000) + 'h'}`);
  const mention = rec.ownerJid;
  return say(ctx, [
    `✅ *SEWA BOT AKTIF*`,
    `Grup: *${rec.groupName || chat}*`,
    `Owner grup: @${rec.ownerNumber}`,
    `Masa: ${durMs === Infinity ? 'permanen' : 'berakhir ' + fmtDate(rec.expiresAt)}`,
    price ? `Harga tercatat: Rp${Number(price).toLocaleString('id-ID')}` : '',
    '',
    `Owner grup ini sekarang bisa memakai fitur owner-grup di sini saja.`,
  ].filter(Boolean).join('\n'), mention ? [mention] : undefined), true;
}

// ── perintah ────────────────────────────────────────────────────────────────
function ownerOnly(ctx) {
  return ctx.isOwner && (!ctx.isGroup || true);
}

async function cmdSewa(ctx) {
  const { reply } = ctx;
  const rec = ctx.isGroup ? store.get(ctx.from) : null;
  const lines = [`💎 *SEWA BOT ${config.botName}*`, ''];
  if (rec) {
    lines.push(`Grup ini: *${rec.groupName || ''}* — ${statusIcon(statusOf(rec))}`, `Sisa: ${remainingText(rec)}`, `Berakhir: ${fmtDate(rec.expiresAt)}`, '');
  }
  lines.push('Harga:', ...(config.sewaPrices || []).map((p) => `• ${p}`), '');
  lines.push(`Cara sewa: owner bot mengetik *${prefix}addsewa <durasi>* di grup, contoh *${prefix}addsewa 30d* atau *${prefix}addsewa 365d*.`);
  lines.push('Durasi: 30d / 365d / 12h / perm (permanen).');
  lines.push(`Status: *${prefix}statussewa*`);
  return reply(lines.join('\n')), true;
}

async function cmdAddsewa(ctx) {
  const { reply, args } = ctx;
  if (!ctx.isOwner) return reply('🔒 Khusus owner bot.'), true;
  if (!ctx.isGroup) return reply(`💡 Ketik *${prefix}addsewa* di dalam grup yang mau disewa, contoh: *${prefix}addsewa 30d*`), true;
  let durMs = null, durRaw = '', ownerNum = '', price = 0;
  for (const a of args) {
    const t = String(a);
    if (/^harga=/i.test(t)) { price = parseInt(t.slice(6).replace(/[^\d]/g, ''), 10) || 0; continue; }
    if (/^\d{6,15}$/.test(t)) { ownerNum = t; continue; }
    const d = parseDur(t);
    if (d != null && durMs == null) { durMs = d; durRaw = t.toLowerCase(); }
  }
  if (durMs == null) return reply(`💡 Format: *${prefix}addsewa <durasi> [nomorOwner] [harga=50000]*\nContoh: *${prefix}addsewa 30d* atau *${prefix}addsewa 365d*`), true;
  const existing = store.get(ctx.from);
  if (existing && statusOf(existing) !== 'expired') {
    return reply(`💡 Grup ini sudah disewa (${statusIcon(statusOf(existing))}, sisa ${remainingText(existing)}).\nPerpanjang: *${prefix}perpanjang ${durRaw}*`), true;
  }
  let meta, parts;
  try { ({ meta, parts } = await adminCandidates(ctx.sock, ctx.from)); }
  catch (e) { return reply(`😕 Maaf, belum berhasil membaca admin grup: ${e?.message || e}`), true; }
  const groupName = meta.subject || '';
  if (ownerNum) {
    const part = parts.find((p) => participantIds(p).some((x) => numberOf(x) === ownerNum));
    if (!part) return reply(`💡 Nomor +${ownerNum} bukan admin di grup ini.\nAdmin yang bisa dipilih:\n${parts.map((p) => '• +' + numberOf(pidOf(p))).join('\n') || '(tidak ada)'}`), true;
    return createRental(ctx, { chat: ctx.from, groupName, ownerPart: part, durMs, price });
  }
  return sendOwnerPicker(ctx, { targetChat: ctx.from, durMs, durRaw, price });
}

function resolveTargetChat(ctx, args, needGroupArgInPM = true) {
  const chatArg = (args || []).find((a) => /@g\.us$/.test(String(a)));
  if (chatArg) return String(chatArg);
  if (ctx.isGroup) return ctx.from;
  return needGroupArgInPM ? '' : ctx.from;
}

async function cmdPerpanjang(ctx) {
  const { reply, args } = ctx;
  if (!ctx.isOwner) return reply('🔒 Khusus owner bot.'), true;
  const chat = resolveTargetChat(ctx, args);
  if (!chat) return reply(`💡 Di PM sertakan JID grup: *${prefix}perpanjang <jid@g.us> <durasi>*`), true;
  const rec = store.get(chat);
  if (!rec) return reply('💡 Grup itu belum pernah disewa. Aktifkan dulu dengan *' + prefix + 'addsewa* di grupnya.'), true;
  const durTok = args.find((a) => parseDur(a) != null);
  const durMs = durTok ? parseDur(durTok) : 30 * DAY;
  const now = Date.now();
  if (durMs === Infinity || rec.expiresAt == null) rec.expiresAt = null;
  else {
    const base = rec.status === 'paused' && rec.remainingMs != null
      ? now + rec.remainingMs
      : Math.max(now, rec.expiresAt || now);
    rec.expiresAt = base + durMs;
  }
  if (rec.status === 'expired') rec.wiped = rec.wiped; // data lama sudah dibersihkan saat habis
  rec.status = 'active';
  rec.remainingMs = null;
  rec.pausedAt = null;
  rec.reminded = {};
  rec.endedAt = null; rec.endReason = '';
  store.set(chat, rec);
  store.addHistory('extend', chat, numberOf(ctx.senderJid), durTok || '30d');
  const note = rec.expiresAt && rec.expiresAt < now ? '' : '';
  return reply(`✅ *Sewa diperpanjang*\nGrup: *${rec.groupName || chat}*\nBerakhir: ${fmtDate(rec.expiresAt)}${rec.wiped ? '\n💡 Catatan: data grup lama sudah dibersihkan saat masa lalu habis.' : note}`), true;
}

async function cmdSetexpired(ctx) {
  const { reply, args } = ctx;
  if (!ctx.isOwner) return reply('🔒 Khusus owner bot.'), true;
  const chat = resolveTargetChat(ctx, args);
  if (!chat) return reply(`💡 Di PM sertakan JID grup: *${prefix}setexpired <jid@g.us> <30d|2026-12-31|perm>*`), true;
  const rec = store.get(chat);
  if (!rec) return reply('💡 Grup itu belum punya record sewa.'), true;
  const tok = args.find((a) => parseDur(a) != null || parseDateInput(a) != null);
  if (!tok) return reply(`💡 Format: *${prefix}setexpired <30d|12h|2026-12-31|perm>*`), true;
  const d = parseDur(tok);
  const exp = d === Infinity ? null : d != null ? Date.now() + d : parseDateInput(tok);
  if (exp != null && exp <= Date.now()) return reply('💡 Tanggal sudah lewat.'), true;
  rec.expiresAt = exp;
  rec.status = rec.status === 'paused' ? 'paused' : 'active';
  rec.remainingMs = rec.status === 'paused' ? (exp == null ? null : Math.max(0, exp - Date.now())) : null;
  rec.reminded = {};
  store.set(chat, rec);
  store.addHistory('setexpired', chat, numberOf(ctx.senderJid), tok);
  return reply(`✅ Masa sewa diatur ulang.\nGrup: *${rec.groupName || chat}*\nBerakhir: ${fmtDate(rec.expiresAt)}`), true;
}

async function cmdDelsewa(ctx) {
  const { reply, args } = ctx;
  if (!ctx.isOwner) return reply('🔒 Khusus owner bot.'), true;
  const paksa = args.some((a) => /^paksa$/i.test(a));
  const chat = resolveTargetChat(ctx, args);
  if (!chat) return reply(`💡 Di PM sertakan JID grup: *${prefix}delsewa <jid@g.us>*`), true;
  const rec = store.get(chat);
  if (!rec) return reply('💡 Grup itu tidak punya record sewa.'), true;
  if (paksa) {
    const collected = collectGroupData(chat);
    wipeGroupData(chat, collected);
    store.remove(chat);
    store.addHistory('del-force', chat, numberOf(ctx.senderJid), rec.groupName || '');
    return reply(`🗑️ Sewa *${rec.groupName || chat}* dihapus paksa (tanpa backup, data grup dibersihkan).`), true;
  }
  await reply(`📦 Mengakhiri sewa *${rec.groupName || chat}*…\nBackup dikirim ke owner grup, data dibersihkan${config.sewaLeaveOnExpire !== false ? ', lalu bot keluar grup' : ''}.`);
  await finalizeEnd(ctx.sock, chat, 'manual');
  return true;
}

async function cmdPausesewa(ctx) {
  const { reply, args } = ctx;
  if (!ctx.isOwner) return reply('🔒 Khusus owner bot.'), true;
  const chat = resolveTargetChat(ctx, args);
  if (!chat) return reply(`💡 Di PM sertakan JID grup: *${prefix}pausesewa <jid@g.us>*`), true;
  const rec = store.get(chat);
  if (!rec) return reply('💡 Grup itu belum disewa.'), true;
  const now = Date.now();
  if (rec.status === 'paused') {
    rec.expiresAt = rec.remainingMs == null ? null : now + rec.remainingMs;
    rec.remainingMs = null;
    rec.pausedAt = null;
    rec.status = 'active';
    store.addHistory('resume', chat, numberOf(ctx.senderJid), '');
    store.set(chat, rec);
    return reply(`▶️ Sewa *${rec.groupName || chat}* dilanjutkan.\nBerakhir: ${fmtDate(rec.expiresAt)}`), true;
  }
  rec.remainingMs = rec.expiresAt == null ? null : Math.max(0, rec.expiresAt - now);
  rec.pausedAt = now;
  rec.status = 'paused';
  store.addHistory('pause', chat, numberOf(ctx.senderJid), '');
  store.set(chat, rec);
  return reply(`⏸️ Sewa *${rec.groupName || chat}* di-pause (sisa ${rec.remainingMs == null ? 'permanen' : fmtDur(rec.remainingMs)} disimpan).`), true;
}

async function cmdPindahsewa(ctx) {
  const { reply, args } = ctx;
  if (!ctx.isOwner) return reply('🔒 Khusus owner bot.'), true;
  const chats = args.filter((a) => /@g\.us$/.test(String(a))).map(String);
  let oldChat, newChat, ownerNum = '';
  if (chats.length >= 2) { [oldChat, newChat] = chats; }
  else if (chats.length === 1 && ctx.isGroup) { oldChat = ctx.from; newChat = chats[0]; }
  else if (ctx.isGroup && args.length && !chats.length) return reply(`💡 Format: *${prefix}pindahsewa <jidGrupBaru@g.us> [nomorOwnerBaru]*`), true;
  else return reply(`💡 Format: *${prefix}pindahsewa <jidLama@g.us> <jidBaru@g.us> [nomorOwnerBaru]*`), true;
  ownerNum = (args.find((a) => /^\d{6,15}$/.test(String(a))) || '');
  const rec = store.get(oldChat);
  if (!rec) return reply('💡 Record sewa grup asal tidak ditemukan.'), true;
  if (store.get(newChat)) return reply('💡 Grup tujuan sudah punya record sewa. Hapus/perpanjang dulu di sana.'), true;
  let meta, parts;
  try { ({ meta, parts } = await adminCandidates(ctx.sock, newChat)); }
  catch (e) { return reply(`😕 Maaf, belum berhasil membaca admin grup tujuan: ${e?.message || e}`), true; }
  let ownerPart = null;
  if (ownerNum) ownerPart = parts.find((p) => participantIds(p).some((x) => numberOf(x) === ownerNum)) || null;
  if (!ownerPart) ownerPart = parts.find((p) => participantIds(p).some((x) => numberOf(x) === numberOf(rec.ownerJid))) || null;
  if (!ownerPart) {
    if (!parts.length) return reply('💡 Tidak ada admin di grup tujuan (selain bot).'), true;
    return sendOwnerPicker(ctx, { targetChat: newChat, durMs: 0, durRaw: '', price: rec.price, moveFromChat: oldChat });
  }
  // backup + bersihkan grup asal, lalu pindahkan sisa masa
  try {
    const { buf } = await buildBackupZip(oldChat, rec);
    const dests = [rec.ownerJid, ...sessions.getOwners().map((n) => `${n}@s.whatsapp.net`)].filter(Boolean);
    for (const d of dests) {
      try { await ctx.sock.sendMessage(d, { document: buf, fileName: `backup-sewa-${String(rec.groupName || oldChat).replace(/[^\w.-]+/g, '_').slice(0, 40)}.zip`, mimetype: 'application/zip', caption: `📦 Backup grup asal ${rec.groupName || oldChat} (sewa dipindahkan).` }); break; } catch {}
    }
  } catch (e) { console.log(`[sewa] backup pindah gagal: ${e?.message || e}`); }
  const collected = collectGroupData(oldChat);
  wipeGroupData(oldChat, collected);
  const moved = {
    ...rec,
    chat: newChat, groupName: meta.subject || '',
    ownerJid: pidOf(ownerPart), ownerIds: participantIds(ownerPart), ownerNumber: numberOf(pidOf(ownerPart)),
    startedAt: Date.now(), wiped: false, banned: [], disabledCmds: rec.disabledCmds || [],
    minMember: 0, lockjoin: false, reminded: {},
  };
  store.remove(oldChat);
  store.set(newChat, moved);
  store.addHistory('move-out', oldChat, numberOf(ctx.senderJid), `-> ${newChat}`);
  store.addHistory('move-in', newChat, numberOf(ctx.senderJid), `<- ${oldChat}`);
  await reply(`✅ *Sewa dipindahkan*\nDari: *${rec.groupName || oldChat}*\nKe: *${moved.groupName || newChat}*\nOwner grup baru: +${moved.ownerNumber}\nSisa masa tetap: ${remainingText(moved)}`).catch(() => {});
  if (config.sewaLeaveOnExpire !== false && oldChat !== ctx.from) {
    try { await ctx.sock.groupLeave(oldChat); } catch {}
  } else if (config.sewaLeaveOnExpire !== false && oldChat === ctx.from) {
    try { await ctx.sock.groupLeave(oldChat); } catch {}
  }
  return true;
}

function recLine(rec) {
  const st = statusOf(rec);
  return `${st === 'active' ? '🟢' : st === 'paused' ? '⏸️' : '⛔'} *${rec.groupName || rec.chat}* · owner +${rec.ownerNumber || numberOf(rec.ownerJid)} · sisa ${remainingText(rec)}`;
}

async function cmdListsewa(ctx, expiredOnly = false) {
  const { reply } = ctx;
  if (!ctx.isOwner) return reply('🔒 Khusus owner bot.'), true;
  const allRecs = store.all();
  const list = expiredOnly ? allRecs.filter((r) => statusOf(r) === 'expired') : allRecs;
  if (!list.length) return reply(expiredOnly ? '📭 Tidak ada sewa yang sudah habis.' : '📭 Belum ada grup yang disewa.'), true;
  const head = expiredOnly ? `⛔ *SEWA HABIS (${list.length})*` : `💎 *DAFTAR SEWA (${list.length})*`;
  const body = list.slice(0, 40).map((r) => `• ${recLine(r)}\n  ${r.chat}`).join('\n');
  return reply(`${head}\n\n${body}${list.length > 40 ? '\n…dan lainnya, persempit dengan ' + prefix + 'cari' : ''}`), true;
}

async function cmdCari(ctx) {
  const { reply } = ctx;
  if (!ctx.isOwner) return reply('🔒 Khusus owner bot.'), true;
  const q = String(ctx.text || '').trim().toLowerCase();
  if (!q) return reply(`💡 Contoh: *${prefix}cari nama grup* atau *${prefix}cari 62812…*`), true;
  const hits = store.all().filter((r) =>
    String(r.chat).toLowerCase().includes(q) ||
    String(r.groupName || '').toLowerCase().includes(q) ||
    String(r.ownerNumber || '').includes(q.replace(/\D/g, '')) && q.replace(/\D/g, '').length >= 4);
  if (!hits.length) return reply(`📭 Tidak ditemukan: *${ctx.text}*`), true;
  return reply(`🔎 *Hasil pencarian (${hits.length})*\n\n${hits.slice(0, 30).map((r) => `• ${recLine(r)}\n  ${r.chat}`).join('\n')}`), true;
}

async function cmdStatussewa(ctx) {
  const { reply } = ctx;
  const chat = ctx.isGroup ? ctx.from : resolveTargetChat(ctx, ctx.args, false);
  const rec = store.get(chat);
  if (!rec) {
    return reply(ctx.isGroup
      ? `⚪ Grup ini *belum disewa*.\nInfo: *${prefix}sewa*`
      : `💡 Sebutkan JID grup: *${prefix}statussewa <jid@g.us>*`), true;
  }
  const privileged = ctx.isOwner || isGroupOwner(ctx, rec) || ctx.isSelfAdminGc;
  const lines = [
    `💎 *STATUS SEWA*`,
    `Grup: *${rec.groupName || chat}*`,
    `Status: ${statusIcon(statusOf(rec))}`,
    `Owner grup: +${rec.ownerNumber || numberOf(rec.ownerJid)}`,
    `Mulai: ${fmtDate(rec.startedAt)}`,
    `Berakhir: ${fmtDate(rec.expiresAt)}`,
    `Sisa: ${remainingText(rec)}`,
  ];
  if (privileged) {
    lines.push(
      `Harga tercatat: ${rec.price ? 'Rp' + Number(rec.price).toLocaleString('id-ID') : '(tidak dicatat)'}`,
      `Min. member: ${rec.minMember || 0}`,
      `Lock-join: ${rec.lockjoin ? 'aktif' : 'nonaktif'}`,
      `Terban di grup: ${(rec.banned || []).length} user`,
      `Command nonaktif di grup: ${(rec.disabledCmds || []).length}`,
    );
  }
  const mentions = rec.ownerJid ? [rec.ownerJid] : undefined;
  return say(ctx, lines.join('\n'), mentions), true;
}

async function cmdLaporan(ctx) {
  const { reply } = ctx;
  if (ctx.isGroup && !ctx.isOwner) {
    const rec = store.get(ctx.from);
    if (!rec || !isGroupOwner(ctx, rec)) return reply('🔒 Laporan khusus owner grup ini / owner bot (di grup ini).'), true;
    let members = '?';
    try { const m = await ctx.sock.groupMetadata(ctx.from); members = (m.participants || []).length; } catch {}
    return reply([
      `🧾 *LAPORAN GRUP*`, `Grup: *${rec.groupName || ctx.from}*`,
      `Status: ${statusIcon(statusOf(rec))} · sisa ${remainingText(rec)}`,
      `Member: ${members} (min ${rec.minMember || 0})`,
      `Harga tercatat: ${rec.price ? 'Rp' + Number(rec.price).toLocaleString('id-ID') : '(tidak dicatat)'}`,
      `Riwayat kejadian: ${store.history(ctx.from, 500).length} catatan`,
    ].join('\n')), true;
  }
  if (!ctx.isOwner) return reply('🔒 Khusus owner bot.'), true;
  const allRecs = store.all();
  const act = allRecs.filter((r) => statusOf(r) === 'active');
  const pau = allRecs.filter((r) => statusOf(r) === 'paused');
  const exp = allRecs.filter((r) => statusOf(r) === 'expired');
  const soon = act.filter((r) => r.expiresAt && r.expiresAt - Date.now() <= 3 * DAY);
  const revenue = allRecs.reduce((a, r) => a + (Number(r.price) || 0), 0);
  return reply([
    `🧾 *LAPORAN SEWA BOT*`,
    `🟢 Aktif: ${act.length} · ⏸️ Pause: ${pau.length} · ⛔ Habis: ${exp.length} · Total record: ${allRecs.length}`,
    `💡 Berakhir ≤3 hari: ${soon.length}`,
    soon.length ? soon.map((r) => `• ${recLine(r)}`).join('\n') : '',
    `💰 Harga tercatat semua record: Rp${revenue.toLocaleString('id-ID')}`,
    `Mode penegakan: ${store.getMode(config.sewaMode) ? 'AKTIF (grup tak tersewa diabaikan)' : 'nonaktif'}`,
  ].filter(Boolean).join('\n')), true;
}

async function cmdRiwayat(ctx) {
  const { reply, args } = ctx;
  const n = Math.min(50, Math.max(1, parseInt(args.find((a) => /^\d+$/.test(a)) || '20', 10) || 20));
  let chat = '';
  if (ctx.isGroup) {
    const rec = store.get(ctx.from);
    if (!ctx.isOwner && !(rec && isGroupOwner(ctx, rec))) return reply('🔒 Riwayat grup ini khusus owner grup / owner bot.'), true;
    chat = ctx.from;
  } else {
    if (!ctx.isOwner) return reply('🔒 Khusus owner bot di PM.'), true;
    chat = resolveTargetChat(ctx, args, false) || '';
  }
  const list = store.history(chat || undefined, n);
  if (!list.length) return reply('📭 Riwayat kosong.'), true;
  const lines = list.slice().reverse().map((h) => `• ${fmtDate(h.at)} — *${h.type}* ${h.detail}${h.actor ? ` (oleh +${h.actor})` : ''}`);
  return reply(`🧾 *RIWAYAT SEWA${chat ? ' — ' + (store.get(chat)?.groupName || chat) : ' (semua grup)'}*\n\n${lines.join('\n')}`), true;
}

function targetUserOf(ctx) {
  const mentioned = ctx.mentioned && ctx.mentioned[0];
  if (mentioned) return { jid: String(mentioned), number: numberOf(mentioned) };
  const quotedPart = ctx.contextInfo?.participant;
  if (quotedPart) return { jid: String(quotedPart), number: numberOf(quotedPart) };
  const numArg = (ctx.args || []).find((a) => /^\d{6,15}$/.test(String(a)));
  if (numArg) return { jid: `${numArg}@s.whatsapp.net`, number: String(numArg) };
  return null;
}
function canModGroup(ctx, rec) {
  return ctx.isOwner || isGroupOwner(ctx, rec) || ctx.isSelfAdminGc;
}

async function cmdBan(ctx, ban = true) {
  const { reply } = ctx;
  if (!ctx.isGroup) return reply(`💡 Perintah ini hanya di dalam grup. ${ban ? `Ban global bot tetap ${prefix}banuser (owner).` : ''}`), true;
  const rec = store.get(ctx.from);
  if (!rec) return reply('💡 Grup ini belum disewa.'), true;
  if (!canModGroup(ctx, rec)) return reply('🔒 Khusus owner grup/admin grup ini.'), true;
  const t = targetUserOf(ctx);
  if (!t?.number) return reply(`💡 Sebutkan target: *${prefix}${ban ? 'ban' : 'unban'} @user* / balas pesannya / nomornya.`), true;
  if (store.isOwnerOf(rec, t.jid) || sessions.getOwners().includes(t.number)) return reply('💡 Tidak bisa mem-ban owner grup/owner bot.'), true;
  rec.banned = rec.banned || [];
  if (ban) {
    if (!rec.banned.some((b) => numberOf(b.jid || b.number) === t.number)) rec.banned.push({ jid: t.jid, number: t.number, at: Date.now(), by: numberOf(ctx.senderJid) });
    store.set(ctx.from, rec);
    store.addHistory('ban', ctx.from, numberOf(ctx.senderJid), '+' + t.number);
    return reply(`🚫 @${t.number} di-ban dari bot *di grup ini saja*.\nCabut: *${prefix}unban @user*`), true;
  }
  rec.banned = rec.banned.filter((b) => numberOf(b.jid || b.number) !== t.number);
  store.set(ctx.from, rec);
  store.addHistory('unban', ctx.from, numberOf(ctx.senderJid), '+' + t.number);
  return reply(`✅ Ban grup untuk @${t.number} dicabut.`), true;
}

async function cmdSetminmember(ctx) {
  const { reply } = ctx;
  if (!ctx.isGroup) return reply('💡 Hanya di grup sewa.'), true;
  const rec = store.get(ctx.from);
  if (!rec) return reply('💡 Grup ini belum disewa.'), true;
  if (!canModGroup(ctx, rec)) return reply('🔒 Khusus owner grup/admin grup ini.'), true;
  const n = parseInt((ctx.args || []).find((a) => /^\d+$/.test(a)), 10);
  if (Number.isNaN(n) || n < 0 || n > 100000) return reply(`💡 Format: *${prefix}setminmember <jumlah>* (0 = nonaktif)`), true;
  rec.minMember = n;
  store.set(ctx.from, rec);
  store.addHistory('setminmember', ctx.from, numberOf(ctx.senderJid), String(n));
  return reply(`👥 Member minimum grup ini: *${n}*${n ? '\nBot hanya melayani bila jumlah member mencapai angka itu.' : '\nFitur dimatikan.'}`), true;
}

async function cmdLockjoin(ctx) {
  const { reply, args } = ctx;
  if (!ctx.isGroup) return reply('💡 Hanya di grup sewa.'), true;
  const rec = store.get(ctx.from);
  if (!rec) return reply('💡 Grup ini belum disewa.'), true;
  if (!canModGroup(ctx, rec)) return reply('🔒 Khusus owner grup/admin grup ini.'), true;
  const a = String(args[0] || '').toLowerCase();
  if (!a) return reply(`🔒 Lock-join grup ini: *${rec.lockjoin ? 'AKTIF' : 'nonaktif'}*\nAtur: *${prefix}lockjoin on|off*`), true;
  if (!['on', 'off', '1', '0', 'true', 'false'].includes(a)) return reply(`💡 Format: *${prefix}lockjoin on|off*`), true;
  rec.lockjoin = ['on', '1', 'true'].includes(a);
  store.set(ctx.from, rec);
  store.addHistory('lockjoin-' + (rec.lockjoin ? 'on' : 'off'), ctx.from, numberOf(ctx.senderJid), '');
  return reply(rec.lockjoin
    ? '🔒 *Lock-join aktif.* Member baru yang masuk akan ditendang bot otomatis (owner grup & owner bot dikecualikan). Pastikan bot jadi admin.'
    : '🔓 *Lock-join nonaktif.* Member baru diterima normal.'), true;
}

async function cmdBackupsewa(ctx) {
  const { reply, args } = ctx;
  const chat = ctx.isGroup ? ctx.from : resolveTargetChat(ctx, args, false);
  if (!chat) return reply(`💡 Di PM sertakan JID grup: *${prefix}backupsewa <jid@g.us>*`), true;
  const rec = store.get(chat);
  if (!rec) return reply('💡 Grup itu belum punya record sewa.'), true;
  if (!ctx.isOwner && !(ctx.isGroup && isGroupOwner(ctx, rec))) return reply('🔒 Khusus owner grup ini / owner bot.'), true;
  try {
    const { buf } = await buildBackupZip(chat, rec);
    await ctx.sock.sendMessage(ctx.from, {
      document: buf, fileName: `backup-sewa-${String(rec.groupName || chat).replace(/[^\w.-]+/g, '_').slice(0, 40)}.zip`,
      mimetype: 'application/zip',
      caption: `📦 Backup data grup *${rec.groupName || chat}*`,
    }, config.quotedReply ? { quoted: ctx.msg } : undefined);
    store.addHistory('backup', chat, numberOf(ctx.senderJid), '');
    return true;
  } catch (e) {
    return reply(`😕 Backup gagal: ${e?.message || e}`), true;
  }
}

async function cmdRestore(ctx) {
  const { reply, args } = ctx;
  const isGO = ctx.isGroup && isGroupOwner(ctx, store.get(ctx.from));
  if (!ctx.isOwner && !isGO) return reply('🔒 Khusus owner bot / owner grup (di grupnya).'), true;
  let buf;
  try {
    const target = getMediaTarget(ctx.msg, ctx.from);
    buf = await downloadMedia(ctx.sock, target);
  } catch { buf = null; }
  if (!buf?.length) return reply(`💡 Balas (reply) file backup .zip/.json dengan *${prefix}restore*.`), true;
  let payload = null;
  try {
    const text = buf.slice(0, 2).toString('ascii');
    if (text === 'PK') {
      const unzipper = require('unzipper');
      const dir = await unzipper.Open.buffer(buf);
      const entry = dir.files.find((f) => f.path.endsWith('sewa-data.json')) || dir.files.find((f) => f.path.endsWith('.json'));
      if (!entry) throw new Error('sewa-data.json tidak ada di zip');
      payload = JSON.parse((await entry.buffer()).toString('utf8'));
    } else {
      payload = JSON.parse(buf.toString('utf8'));
    }
  } catch (e) {
    return reply(`😕 File backup tidak valid: ${e?.message || e}`), true;
  }
  if (!payload || typeof payload !== 'object' || !payload.chat) return reply('😕 Isi backup tidak dikenali.'), true;
  const targetChat = ctx.isGroup ? ctx.from : (resolveTargetChat(ctx, args, false) || payload.chat);
  if (String(payload.chat) !== String(targetChat)) {
    return reply(`💡 Backup ini untuk grup *${payload.chat}*, bukan grup tujuan *${targetChat}*.\n${
      ctx.isOwner ? 'Beri JID tujuan yang cocok di PM: ' + prefix + 'restore <jid@g.us> (tetap harus sama dengan isi backup) — atau pulihkan di grup asalnya.' : 'Pulihkan di grup asalnya.'}`), true;
  }
  // snapshot keadaan sekarang dulu (pulihkan bila restore ini salah)
  try {
    const nowRec = store.get(targetChat);
    const snap = { at: new Date().toISOString(), chat: targetChat, sewaRecord: nowRec || null, ...collectGroupData(targetChat) };
    const bdir = path.join(__dirname, '..', '..', 'sessions', 'sewa-backups');
    fs.mkdirSync(bdir, { recursive: true });
    fs.writeFileSync(path.join(bdir, `${String(targetChat).replace(/[^\w.-]+/g, '_')}-prerestore-${Date.now()}.json`), JSON.stringify(snap, null, 2));
  } catch {}
  let notes = [];
  try {
    if (payload.groupSettings && typeof payload.groupSettings === 'object') {
      const s = sessions.getSettings();
      s.groups = s.groups || {};
      s.groups[targetChat] = payload.groupSettings;
      sessions.saveSettings();
      notes.push('pengaturan grup');
    }
    if (payload.storeChat && typeof payload.storeChat === 'object') {
      const all = storeData.all();
      all.chats = all.chats || {};
      all.chats[targetChat] = payload.storeChat;
      storeData.save();
      notes.push('data store/toko');
    }
    if (payload.rpgPlayers && typeof payload.rpgPlayers === 'object') {
      let n = 0;
      for (const [k, v] of Object.entries(payload.rpgPlayers)) { rpg.data.players[k] = v; n++; }
      if (n) { rpg.save(); notes.push(`${n} pemain RPG`); }
    }
    if (payload.sewaRecord && typeof payload.sewaRecord === 'object') {
      const rec = { ...payload.sewaRecord, chat: targetChat };
      store.set(targetChat, rec);
      notes.push('record sewa');
    }
  } catch (e) {
    return reply(`😕 Restore gagal di tengah: ${e?.message || e}`), true;
  }
  store.addHistory('restore', targetChat, numberOf(ctx.senderJid), notes.join(', '));
  return reply(`✅ *Restore selesai* untuk *${payload.groupName || targetChat}*.\nDipulihkan: ${notes.join(', ') || '(tidak ada bagian yang cocok)'}.`), true;
}

async function cmdBroadcastsewa(ctx) {
  const { reply } = ctx;
  if (!ctx.isOwner) return reply('🔒 Khusus owner bot.'), true;
  const text = String(ctx.text || '').trim();
  if (!text) return reply(`💡 Format: *${prefix}broadcastsewa <pesan>*`), true;
  const targets = store.all().filter((r) => statusOf(r) === 'active');
  if (!targets.length) return reply('📭 Tidak ada grup sewa yang aktif.'), true;
  let ok = 0, fail = 0;
  for (const rec of targets) {
    try {
      await ctx.sock.sendMessage(rec.chat, { text: `📣 *Pengumuman owner bot*\n\n${text}` });
      ok++;
    } catch { fail++; }
    await new Promise((r) => setTimeout(r, 800));
  }
  store.addHistory('broadcast', '', numberOf(ctx.senderJid), `${ok} grup${fail ? `, ${fail} gagal` : ''}`);
  return reply(`📣 Broadcast sewa terkirim ke *${ok}/${targets.length}* grup aktif${fail ? `, gagal ${fail}` : ''}.`), true;
}

async function cmdSewamode(ctx) {
  const { reply, args } = ctx;
  if (!ctx.isOwner) return reply('🔒 Khusus owner bot.'), true;
  const a = String(args[0] || '').toLowerCase();
  if (a === 'on' || a === 'off') {
    store.setMode(a === 'on');
    return reply(store.getMode(config.sewaMode)
      ? '✅ *Mode sewa AKTIF.* Grup yang belum disewa diabaikan bot; grup tersewa dilayani penuh.'
      : '⏸️ *Mode sewa nonaktif.* Semua grup dilayani seperti biasa (record sewa tetap berlaku per grup: pause/expired/ban grup).'), true;
  }
  return reply(`💎 Mode penegakan sewa sekarang: *${store.getMode(config.sewaMode) ? 'AKTIF' : 'nonaktif'}*\nUbah: *${prefix}sewamode on|off*`), true;
}

// off/on command versi grup (hanya owner grup, hanya di grupnya)
async function cmdGroupOffOn(ctx, on) {
  const { reply, args } = ctx;
  if (!ctx.isGroup) return false;
  const rec = store.get(ctx.from);
  if (!rec || !isGroupOwner(ctx, rec) || ctx.isOwner) return false; // owner bot -> versi global di owner.js
  rec.disabledCmds = rec.disabledCmds || [];
  if (!args.length) {
    return reply(rec.disabledCmds.length
      ? `🚫 Command nonaktif *di grup ini*:\n${rec.disabledCmds.map((d) => '• ' + prefix + d).join('\n')}\nAktifkan: *${prefix}oncommand <nama>*`
      : `✅ Tidak ada command nonaktif di grup ini.\nNonaktifkan: *${prefix}offcommand <nama>*`), true;
  }
  const changed = [];
  for (const a of args) {
    const clean = String(a).replace(/^\./, '').toLowerCase();
    const name = ALIASES[clean] || clean;
    if (on) {
      const i = rec.disabledCmds.indexOf(name);
      if (i >= 0) { rec.disabledCmds.splice(i, 1); changed.push('+ ' + name); }
    } else if (!rec.disabledCmds.includes(name)) {
      rec.disabledCmds.push(name); changed.push('- ' + name);
    }
  }
  store.set(ctx.from, rec);
  if (!changed.length) return reply(on ? '💡 Command itu memang sedang aktif di grup ini.' : '💡 Command itu sudah nonaktif di grup ini.'), true;
  return reply(`${on ? '✅' : '🚫'} *${on ? 'Aktif kembali' : 'Nonaktif'} di grup ini:*\n${changed.join('\n')}`), true;
}

async function handleSewa(ctx) {
  const { command } = ctx;
  switch (command) {
    case 'sewa': return cmdSewa(ctx);
    case 'sewamode': return cmdSewamode(ctx);
    case 'addsewa': return cmdAddsewa(ctx);
    case 'perpanjang': return cmdPerpanjang(ctx);
    case 'setexpired': return cmdSetexpired(ctx);
    case 'delsewa': return cmdDelsewa(ctx);
    case 'pausesewa': return cmdPausesewa(ctx);
    case 'pindahsewa': return cmdPindahsewa(ctx);
    case 'listsewa': return cmdListsewa(ctx, false);
    case 'sewaexpired': return cmdListsewa(ctx, true);
    case 'cari': return cmdCari(ctx);
    case 'statussewa': return cmdStatussewa(ctx);
    case 'laporan': return cmdLaporan(ctx);
    case 'riwayat': return cmdRiwayat(ctx);
    case 'ban': return cmdBan(ctx, true);
    case 'unban': return cmdBan(ctx, false);
    case 'setminmember': return cmdSetminmember(ctx);
    case 'lockjoin': return cmdLockjoin(ctx);
    case 'backupsewa': return cmdBackupsewa(ctx);
    case 'restore': return cmdRestore(ctx);
    case 'broadcastsewa': return cmdBroadcastsewa(ctx);
    case 'offcommand': return (await cmdGroupOffOn(ctx, false)) === false ? false : true;
    case 'oncommand': return (await cmdGroupOffOn(ctx, true)) === false ? false : true;
    default: return false;
  }
}

module.exports = async (ctx) => {
  if (SEWA_CMDS.has(ctx.command) || ctx.command === 'offcommand' || ctx.command === 'oncommand') return handleSewa(ctx);
  return false;
};
module.exports.gateFor = gateFor;
module.exports.tick = tick;
module.exports.finalizeEnd = finalizeEnd;
module.exports.checkLockjoin = checkLockjoin;
module.exports.parseDur = parseDur;
module.exports.collectGroupData = collectGroupData;
module.exports.wipeGroupData = wipeGroupData;
