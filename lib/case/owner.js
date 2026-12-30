// Fitur OWNER MENU (khusus owner): owner list, limit, spam cooldown, PP bot,
// setconfig, ban user, off/on command, log, hapus command permanen, restart.
const fs = require('node:fs');
const path = require('node:path');
const config = require('../../config');
const sessions = require('../sessions');
const ui = require('../ui');
const daftar = require('../daftar');
const ringlog = require('../ringlog');
const { restartBot, flushAndRespawn } = require('../restart');
const { deleteCommand } = require('../delete-command');
const { ALIASES, section } = require('../menu');
const { getMediaTarget, downloadMedia, getContext, numberOf } = require('../utils');

const OWNER_CMDS = new Set([
  'ownermenu', 'addowner', 'delowner', 'addlimit', 'dellimit', 'addprem', 'listprem', 'delprem', 'setspam',
  'setppbot', 'setconfig', 'setmenu', 'banuser', 'delbanuser', 'offcommand', 'oncommand',
  'ceklog', 'deletecommand', 'restart', 'cekidch',
  'blacklist', 'unblacklist', 'listblacklist', 'blacklistgc', 'unblacklistgc', 'onlygroup',
  'addmoney', 'setmoney', 'delmoney',
]);

// ── Channel WhatsApp (owner): cek ID & link channel ─────────────────────────
const channelLinkOf = (invite) => (invite ? `https://whatsapp.com/channel/${invite}` : '');
const channelNameOf = (meta) => {
  const n = meta?.name ?? meta?.thread_metadata?.name;
  if (!n) return '';
  if (typeof n === 'string') return n;
  return String(n.text || n.name || '');
};
const configuredChannelLink = () => config.channel?.link
  || channelLinkOf(config.channel?.invite);

// "https://whatsapp.com/channel/XXXX", "channel/XXXX", atau kode invite / JID.
function parseChannelTarget(raw) {
  const s = String(raw || '').trim().replace(/^<|>$/g, '');
  if (!s) return null;
  if (/@newsletter$/i.test(s)) return { type: 'jid', key: s, invite: '' };
  const m = s.match(/(?:whatsapp\.com|wa\.me)\/channel\/([A-Za-z0-9_-]+)/i)
    || s.match(/channel\/([A-Za-z0-9_-]+)/i);
  if (m) return { type: 'invite', key: m[1], invite: m[1] };
  if (/^[A-Za-z0-9_-]{8,}$/.test(s)) return { type: 'invite', key: s, invite: s };
  return null;
}


function formatChannelInfo(meta, { fallbackInvite = '', target = null } = {}) {
  const name = channelNameOf(meta) || config.channel?.name || '-';
  const id = meta?.id || (target?.type === 'jid' ? target.key : '') || '-';
  const invite = meta?.invite
    || (target?.type === 'invite' ? target.key : '')
    || fallbackInvite
    || (id === config.channel?.jid ? config.channel?.invite : '');
  const subs = meta?.subscribers;
  const desc = meta?.description || meta?.thread_metadata?.description || '';
  const ver = meta?.verification === 'VERIFIED' ? '✅ Terverifikasi' : '';
  const lines = [
    '📢 *CHANNEL WHATSAPP*',
    `┃ Nama : ${name}`,
    `┃ ID   : ${id}`,
    `┃ Link : ${channelLinkOf(invite) || '-'}`,
  ];
  if (subs !== undefined && subs !== null && Number.isFinite(Number(subs))) lines.push(`┃ Subscriber : ${Number(subs).toLocaleString('id-ID')}`);
  if (ver) lines.push(`┃ Status : ${ver}`);
  if (desc) lines.push(`┃ Deskripsi : ${String(desc).replace(/\s+/g, ' ').slice(0, 300)}`);
  return lines.join('\n');
}

const root = (...p) => path.join(__dirname, '..', '..', ...p);

// "08xxx" / "+62xxx" / "628xxx" / "628xxx:2@s.whatsapp.net" -> "628xxx"
function normalizeNum(raw) {
  let d = String(raw || '').split('@')[0].split(':')[0].replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('0')) d = '62' + d.slice(1);
  else if (d.startsWith('8') && d.length >= 9) d = '62' + d;
  return d;
}
const isPhoneArg = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 9 && d.length <= 15; };

// Target user dari: argumen nomor > mention > peserta pesan yang di-quote.
function resolveTarget(ctx) {
  const a0 = (ctx.args || [])[0] || '';
  if (isPhoneArg(a0)) {
    const num = normalizeNum(a0);
    return { num, jid: `${num}@s.whatsapp.net` };
  }
  const mentioned = (ctx.mentioned || [])[0];
  if (mentioned) return { num: normalizeNum(mentioned), jid: String(mentioned) };
  const participant = getContext(ctx.msg)?.participant;
  if (participant) return { num: normalizeNum(participant), jid: String(participant) };
  return null;
}

function findUserKeyByNum(num) {
  const users = sessions.users();
  for (const k of Object.keys(users)) {
    if (numberOf(k) === num) return k;
  }
  return `${num}@s.whatsapp.net`;
}

function cut(s, n = 3400) { s = String(s); return s.length > n ? s.slice(0, n) + '\n… (dipotong)' : s; }

function parseBlDuration(str) {
  const s = String(str || '').trim().toLowerCase();
  if (!s) return 0;
  if (s === '0' || s === 'perm' || s === 'permanent' || s === 'permanen') return 0;
  const m = s.match(/^(\d+)([smhd])$/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return n * { s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2]];
}
function fmtBlDuration(ms) {
  if (!ms || ms <= 0) return 'Permanen';
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`, s && `${s}s`].filter(Boolean).join(' ') || '<1s';
}
function parseMoneyAmount(raw) {
  const m = String(raw || '').trim().toLowerCase().match(/^(\d+(?:\.\d+)?)(k|m|b|t)?$/);
  if (!m) return null;
  const val = Math.floor(Number(m[1]) * ({ k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[m[2]] || 1));
  return Number.isFinite(val) && val >= 0 ? val : null;
}
function blacklistTarget(ctx, args) {
  const mentioned = ctx.mentioned || [];
  const quoted = getContext(ctx.msg)?.participant;
  let tokens = [...(args || [])];
  let jid = null;
  let type = 'user';
  if (quoted) {
    jid = quoted;
  } else if (mentioned[0]) {
    jid = mentioned[0];
    tokens = tokens.filter((t) => !/^@/.test(t));
  } else if (tokens[0] && /@g\.us$/i.test(tokens[0])) {
    jid = tokens.shift();
    type = 'chat';
  } else if (tokens[0] && isPhoneArg(tokens[0])) {
    const num = normalizeNum(tokens.shift());
    jid = `${num}@s.whatsapp.net`;
  } else if (ctx.isGroup) {
    jid = ctx.from;
    type = 'chat';
  }
  return { jid, type, tokens };
}

module.exports = async (ctx) => {
  const { command, args, reply, sock, from } = ctx;
  if (!OWNER_CMDS.has(command)) return false;
  if (!ctx.isOwner) { await reply('🔒 Perintah owner saja.'); return true; }

  const settings = sessions.getSettings();

  switch (command) {
    case 'ownermenu': {
      await reply(`👑 *OWNER MENU*\nFitur berikut hanya bisa dipakai owner.\n\n${section('owner', config.prefix)}`);
      return true;
    }

    case 'addowner':
    case 'delowner': {
      const target = resolveTarget(ctx);
      const owners = sessions.getOwners();
      if (!target || !target.num) {
        return reply(`👑 *Owner saat ini:* ${owners.map((o) => '+' + o).join(', ')}\n\nTambah: *${config.prefix}addowner 628xxx*\nHapus: *${config.prefix}delowner 628xxx*`), true;
      }
      if (command === 'addowner') {
        if (owners.includes(target.num)) return reply(`💡 +${target.num} sudah jadi owner.`), true;
        sessions.setOwners([...owners, target.num]);
        return reply(`✅ *Owner ditambahkan:* +${target.num}\nTotal owner: ${sessions.getOwners().length}`), true;
      }
      if (!owners.includes(target.num)) return reply(`💡 +${target.num} bukan owner.`), true;
      if (owners.length <= 1) return reply('😕 Belum bisa hapus owner terakhir.'), true;
      sessions.setOwners(owners.filter((o) => o !== target.num));
      return reply(`✅ *Owner dihapus:* +${target.num}\nTotal owner: ${sessions.getOwners().length}`), true;
    }

    case 'addlimit':
    case 'dellimit': {
      const isAdd = command === 'addlimit';
      let targetNum = null; let amount = null; let selfKey = null;
      const [a0, a1] = args;
      if (a0 !== undefined && a1 !== undefined && isPhoneArg(a0) && /^\d+$/.test(String(a1))) {
        targetNum = normalizeNum(a0); amount = parseInt(a1, 10);
      } else if (a0 !== undefined && /^\d+$/.test(String(a0)) && args.length === 1) {
        selfKey = ctx.senderJid; amount = parseInt(a0, 10);
      } else if (!args.length) {
        const mine = sessions.getUser(ctx.senderJid)?.reg;
        return reply(
          `💳 *Credit & Limit*\n` +
          `┃ Credit kamu : ${mine ? mine.credits + ' ✦' : '0 ✦ (belum daftar)'}\n\n` +
          `Tambah ke orang: *${config.prefix}addlimit 628xxx 50*\nKurangi orang: *${config.prefix}dellimit 628xxx 10*\n` +
          `Untuk diri sendiri: *${config.prefix}addlimit 50*`
        ), true;
      } else {
        return reply(`💡 Format: *${config.prefix}${command} <nomor> <jumlah>* atau *${config.prefix}${command} <jumlah>* (diri sendiri).`), true;
      }
      if (!amount || amount < 1 || amount > 100000) return reply('💡 Jumlah harus angka 1–100000.'), true;

      const key = selfKey || findUserKeyByNum(targetNum);
      let u = sessions.getUser(key);
      if (!u) u = sessions.touchUser(key, '', null);
      if (!u.reg) {
        if (!isAdd) return reply(`💡 User *${targetNum || numberOf(key)}* belum terdaftar (tidak ada credit untuk dikurangi).`), true;
        u.reg = { type: 'auto', credits: amount, data: {}, at: Date.now() };
        sessions.saveSettings();
        return reply(`✅ User *${targetNum || numberOf(key)}* belum terdaftar — didaftarkan otomatis dengan *${amount} ✦*.`), true;
      }
      const before = u.reg.credits;
      u.reg.credits = isAdd ? before + amount : Math.max(0, before - amount);
      sessions.saveSettings();
      return reply(`${isAdd ? '➕' : '➖'} *Credit ${targetNum || numberOf(key)}:* ${before} ✦ → *${u.reg.credits} ✦*`), true;
    }

    // ── Premium: +300 ✦/hari otomatis (WIB), terpisah dari .claimdaily ───────
    case 'addprem': {
      const target = resolveTarget(ctx);
      if (!target || !target.num) {
        return reply(`💎 *Akses Premium*\n\nBeri premium + *${daftar.PREM_GRANT()} ✦*: *${config.prefix}addprem <nomor>* (atau reply/mention)\nLihat: *${config.prefix}listprem* · Cabut: *${config.prefix}delprem <nomor>*\n\nPremium mendapat *+${daftar.PREM_DAILY()} ✦* otomatis tiap hari WIB tanpa ${config.prefix}claimdaily.`), true;
      }
      const key = findUserKeyByNum(target.num);
      let u = sessions.getUser(key);
      if (!u) u = sessions.touchUser(key, '', null);
      if (!u.reg) u.reg = { type: 'auto', status: 'basic', credits: 0, data: {}, at: Date.now() };
      if (u.reg.status === 'premium') {
        return reply(`💡 +${target.num} sudah berstatus *premium* (${u.reg.credits} ✦).`), true;
      }
      const bonus = daftar.PREM_GRANT();
      u.reg.status = 'premium';
      u.reg.premAt = Date.now();
      u.reg.premDailyDay = daftar.wibDay(); // bonus +500 hari ini; +300 otomatis mulai besok WIB
      u.reg.credits = (Number(u.reg.credits) || 0) + bonus;
      sessions.saveSettings();
      return reply(`👑 *Premium aktif untuk +${target.num}* 💎\n\n┃ Bonus : *+${bonus} ✦*\n┃ Saldo : *${u.reg.credits} ✦*\n┃ Harian : *+${daftar.PREM_DAILY()} ✦* otomatis tiap hari WIB (tanpa ${config.prefix}claimdaily)\n┃ Status : *premium*`), true;
    }

    case 'listprem': {
      const list = daftar.premiumList();
      if (!list.length) return reply('💎 *Belum ada user premium.*\nBeri akses: *' + config.prefix + 'addprem <nomor>*'), true;
      const lines = list.map((p, i) =>
        `${i + 1}. *+${p.num}*${p.name ? ` (${p.name})` : ''} — ${p.credits} ✦` +
        (p.at ? ` · sejak ${new Date(p.at).toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric' })}` : '')
      );
      return reply(`💎 *DAFTAR USER PREMIUM* (${list.length})\n\n${lines.join('\n')}\n\nAkses +${daftar.PREM_DAILY()} ✦/hari otomatis (WIB)\nCabut: *${config.prefix}delprem <nomor>*`), true;
    }

    case 'delprem': {
      const target = resolveTarget(ctx);
      if (!target || !target.num) {
        return reply(`💡 Format: *${config.prefix}delprem <nomor>* (atau reply/mention).`), true;
      }
      const key = findUserKeyByNum(target.num);
      const u = sessions.getUser(key);
      if (!u?.reg || u.reg.status !== 'premium') {
        return reply(`💡 +${target.num} bukan user premium.`), true;
      }
      u.reg.status = 'basic';
      delete u.reg.premDailyDay;
      delete u.reg.premAt;
      sessions.saveSettings();
      return reply(`✅ *Premium dicabut dari +${target.num}*\nStatus kini *basic* · sisa saldo *${u.reg.credits} ✦* tetap.\nBisa claim harian: *${config.prefix}claimdaily*`), true;
    }

    case 'setspam': {
      const cur = Number(settings.spamCdSec || 0);
      if (!args[0]) {
        return reply(`⏱️ *Cooldown spam:* ${cur ? cur + ' detik antar command per user' : 'OFF (0)'}\nAtur: *${config.prefix}setspam <detik>* · matikan: *${config.prefix}setspam 0*`), true;
      }
      const n = parseInt(args[0], 10);
      if (!Number.isFinite(n) || n < 0 || n > 3600) return reply('💡 Detik harus angka 0–3600.'), true;
      settings.spamCdSec = n;
      sessions.saveSettings();
      return reply(n
        ? `✅ *Cooldown spam aktif ${n} detik:* tiap user hanya dilayani 1 command per ${n} detik, command berikutnya diabaikan sampai jeda habis. (Owner bebas)`
        : '✅ *Cooldown spam dimatikan (0).*'), true;
    }

    case 'setppbot': {
      const target = getMediaTarget(ctx.msg, from);
      const m = target.message || {};
      if (!m.imageMessage) return reply(`💡 Balas (reply) sebuah *gambar* dengan *${config.prefix}setppbot*.`), true;
      try {
        const sharp = require('sharp');
        const buf = await downloadMedia(sock, target);
        const jpg = await sharp(buf).rotate().resize(720, 720, { fit: 'cover' }).jpeg({ quality: 88 }).toBuffer();
        fs.writeFileSync(root('assets', 'preview.jpg'), jpg);
        fs.writeFileSync(root('assets', 'menu.jpg'), jpg);
        ui.clearImageCache();
        let waNote = 'PP WhatsApp diganti ✅';
        try { await sock.updateProfilePicture(sock.user.id, jpg); }
        catch (e) { waNote = `File diganti, tapi PP WhatsApp gagal: ${e.message}`; }
        return reply(`🖼️ *PP bot diganti*\n• assets/preview.jpg ✅\n• assets/menu.jpg ✅\n• ${waNote}`), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil set PP bot: ${e.message}`), true; }
    }

    case 'setconfig': {
      const keys = sessions.CONFIG_OVERRIDE_KEYS;
      const [keyRaw, ...rest] = args;
      if (!keyRaw) {
        const lines = keys.map((k) => `┃ ${k} : ${config[k]}`).join('\n');
        return reply(`⚙️ *Config aktif*\n${lines}\n\nUbah: *${config.prefix}setconfig <varian> <nilai>*\nContoh: *${config.prefix}setconfig botname Nero-MD*\nVarian: ${keys.join(', ')}`), true;
      }
      // kunci dinormalisasi: botname->botName, previewtitle->previewTitle, dst.
      const key = keys.find((k) => k.toLowerCase() === String(keyRaw).toLowerCase().replace(/[^a-z]/g, ''));
      if (!key) return reply(`💡 Varian tidak dikenal: *${keyRaw}*\nVarian yang bisa: ${keys.join(', ')}`), true;
      if (!rest.length) return reply(`⚙️ *${key}* saat ini: ${config[key]}\nUbah: *${config.prefix}setconfig ${key} <nilai baru>*`), true;
      const value = rest.join(' ').trim().slice(0, 200);
      if (!value) return reply('💡 Nilai kosong.'), true;
      if (key === 'prefix' && value.length > 3) return reply('💡 Prefix maksimal 3 karakter.'), true;
      settings.configOverrides = settings.configOverrides || {};
      settings.configOverrides[key] = value;
      sessions.saveSettings();
      config[key] = value; // berlaku langsung
      return reply(`✅ *${key}* diganti jadi: ${value}\n(Tersimpan permanen — tetap berlaku setelah restart)`), true;
    }

    case 'banuser':
    case 'delbanuser': {
      const isBan = command === 'banuser';
      const target = resolveTarget(ctx);
      if (!target || !target.num) {
        return reply(`💡 Format: *${config.prefix}${command} <nomor>* (atau reply/mention pesan user).`), true;
      }
      if (isBan && sessions.getOwners().includes(target.num)) return reply('😕 Owner tidak bisa di-ban.'), true;
      const banned = sessions.getBanned();
      if (isBan) {
        if (banned.some((b) => b.num === target.num)) return reply(`💡 +${target.num} sudah di-ban.`), true;
        banned.push({ jid: target.jid, num: target.num });
      } else {
        const before = banned.length;
        settings.banned = banned.filter((b) => b.num !== target.num && b.jid !== target.jid);
        if (settings.banned.length === before) return reply(`💡 +${target.num} tidak sedang di-ban.`), true;
      }
      sessions.saveSettings();
      // Blokir / buka blokir di WhatsApp (upaya terbaik)
      let waNote = '';
      try {
        let jid = target.jid;
        if (String(jid).endsWith('@lid') && typeof sock.getPNForLID === 'function') {
          jid = (await sock.getPNForLID(jid)) || `${target.num}@s.whatsapp.net`;
        }
        await sock.updateBlockStatus(jid, isBan ? 'block' : 'unblock');
        waNote = isBan ? 'Nomor *diblokir* di WhatsApp ✅' : 'Blokir WhatsApp dibuka ✅';
      } catch (e) { waNote = `_(blokir WA gagal: ${e.message})_`; }
      return reply(isBan
        ? `🚫 *User di-ban:* +${target.num}\nBot tidak akan merespon apa pun dari dia. ${waNote}\nCabut: *${config.prefix}delbanuser ${target.num}*`
        : `✅ *Ban dicabut:* +${target.num}\n${waNote}`), true;
    }

    case 'blacklist': {
      const info = blacklistTarget(ctx, args);
      if (!info.jid) {
        return reply(`💡 Format: *${config.prefix}blacklist [target] [durasi] [alasan]*\n\nTarget: balas pesan / tag / nomor / ID grup, atau di grup langsung blacklist grup ini.\nDurasi: *10m*, *2h*, *1d*, atau kosong/0 = permanen.\nContoh: *${config.prefix}blacklist 628123456789 1d spam*`), true;
      }
      let tokens = info.tokens;
      let durToken = tokens[0];
      let durationMs = parseBlDuration(durToken);
      if (durationMs === null) {
        if (durToken && /^(\d+[smhd]|0|perm|permanent|permanen)$/i.test(durToken)) {
          return reply(`💡 Format durasi tidak valid. Pakai mis. *10m*, *2h*, *1d*, atau kosong/0 untuk permanen.`), true;
        }
        durationMs = 0;
        durToken = '';
      } else if (durToken) {
        tokens = tokens.slice(1);
      }
      const reason = tokens.join(' ').trim() || 'Tanpa alasan';
      const targetJid = info.type === 'chat' ? String(info.jid) : `${normalizeNum(info.jid)}@s.whatsapp.net`;
      sessions.addBlacklist(targetJid, { type: info.type, reason, durationMs });
      return reply(`🚫 *Blacklist ditambahkan*\n\n┃ Target : ${targetJid}\n┃ Tipe : ${info.type === 'chat' ? 'GRUP' : 'USER'}\n┃ Durasi : ${fmtBlDuration(durationMs)}\n┃ Alasan : ${reason}\n\nCabut: *${config.prefix}unblacklist ${info.type === 'user' ? normalizeNum(info.jid) : targetJid}*`), true;
    }

    case 'unblacklist': {
      const info = blacklistTarget(ctx, args);
      if (!info.jid) return reply(`💡 Format: *${config.prefix}unblacklist <target>* (nomor / tag / balas pesan / ID grup / di grup)`), true;
      const targetJid = info.type === 'chat' ? String(info.jid) : `${normalizeNum(info.jid)}@s.whatsapp.net`;
      const ok = sessions.removeBlacklist(targetJid) || sessions.removeBlacklist(normalizeNum(info.jid));
      return reply(ok ? `✅ *${targetJid}* dihapus dari blacklist.` : `💡 *${targetJid}* tidak ada di blacklist.`), true;
    }

    case 'listblacklist': {
      const list = sessions.activeBlacklists();
      if (!list.length) return reply('🧾 Belum ada blacklist aktif.'), true;
      const lines = [`🧾 *BLACKLIST AKTIF (${list.length})*`, ''];
      list.slice(0, 60).forEach((b, i) => {
        const sisa = b.expiresAt ? fmtBlDuration(b.expiresAt - Date.now()) : 'Permanen';
        lines.push(`${i + 1}. [${String(b.type || 'user').toUpperCase()}] ${b.targetJid}`);
        lines.push(`   ⏳ ${sisa} • 📝 ${b.reason || '-'}`);
      });
      return reply(cut(lines.join('\n'))), true;
    }

    case 'blacklistgc':
    case 'unblacklistgc': {
      const isRemove = command === 'unblacklistgc';
      const arg = String(args[0] || '').trim();
      let groups = {};
      try { groups = await sock.groupFetchAllParticipating(); } catch {}
      const gName = (jid) => groups[jid]?.subject || jid;
      let target = null;
      if (/@g\.us$/i.test(arg)) target = arg;
      else if (arg.toLowerCase() === 'here' && ctx.isGroup) target = from;

      if (target) {
        if (isRemove) {
          const ok = sessions.removeBlacklist(target);
          return reply(ok ? `✅ Grup *${gName(target)}* dihapus dari blacklist.` : `💡 Grup *${gName(target)}* tidak ada di blacklist.`), true;
        }
        if (sessions.activeBlacklists().some((b) => b.targetJid === target)) return reply(`💡 Grup *${gName(target)}* sudah ada di blacklist.`), true;
        sessions.addBlacklist(target, { type: 'chat', reason: 'Blacklist grup (picker)', durationMs: 0 });
        return reply(`🚫 Grup *${gName(target)}* masuk blacklist. Bot tidak merespon di grup itu.\nCabut: *${config.prefix}unblacklistgc ${target}*`), true;
      }

      let entries;
      if (isRemove) {
        entries = sessions.activeBlacklists().filter((b) => String(b.targetJid).endsWith('@g.us'))
          .map((b) => ({ jid: b.targetJid, name: gName(b.targetJid), info: 'Blacklisted' }));
      } else {
        entries = Object.values(groups)
          .filter((g) => !sessions.activeBlacklists().some((b) => b.targetJid === g.id))
          .map((g) => ({ jid: g.id, name: g.subject || g.id, info: `${g.participants?.length || 0} anggota` }));
      }
      const kw = arg && arg.toLowerCase() !== 'here' ? arg.toLowerCase() : '';
      if (kw) entries = entries.filter((e) => e.name.toLowerCase().includes(kw));
      if (!entries.length) return reply(isRemove ? '🧾 Belum ada grup di blacklist.' : '💡 Tidak ada grup yang bisa dipilih.'), true;
      entries.sort((a, b) => a.name.localeCompare(b.name));
      const rows = entries.slice(0, 50).map((e) => ({
        id: `${config.prefix}${command} ${e.jid}`,
        title: String(e.name).slice(0, 24),
        description: e.info,
      }));
      await ui.sendInfoCard(sock, from, ctx.msg,
        isRemove ? `Pilih grup yang mau dikeluarkan dari blacklist (${entries.length}):` : `Pilih grup yang mau di-blacklist (${entries.length}):`, {
        sections: [{ title: 'Daftar Grup', rows }],
        listTitle: '📋 Pilih Grup',
      });
      return true;
    }

    case 'onlygroup': {
      const arg = String(args[0] || '').toLowerCase();
      const cur = sessions.isOnlyGroup();
      if (!arg || !['on', 'off'].includes(arg)) {
        return reply(`⚙️ *Only Group*: ${cur ? 'ON (hanya grup)' : 'OFF (PM diizinkan)'}\n\n• *${config.prefix}onlygroup on* — hanya grup, PM user non-owner diblokir otomatis\n• *${config.prefix}onlygroup off* — izinkan PM lagi`), true;
      }
      if ((arg === 'on') === cur) return reply(`⚙️ Only Group sudah *${arg.toUpperCase()}*.`), true;
      sessions.setOnlyGroup(arg === 'on');
      return reply(arg === 'on'
        ? '✅ *Only Group ON*\nBot hanya melayani grup; PM dari non-owner akan diblokir otomatis.'
        : '✅ *Only Group OFF*\nBot bisa dipakai di PM lagi. User yang terlanjur diblokir tetap diblokir sampai kamu buka manual.'), true;
    }

    case 'addmoney':
    case 'setmoney':
    case 'delmoney': {
      const R = require('../rpg');
      const mode = command === 'setmoney' ? 'set' : command === 'delmoney' ? 'del' : 'add';
      const usage = `💡 Format: *${config.prefix}${command} <jumlah>* (diri sendiri), *${config.prefix}${command} @user <jumlah>* (tag/reply), atau *${config.prefix}${command} <nomor> <jumlah>*.\nJumlah boleh 50000, 100k, 2.5m, 1b.`;
      let tokens = [...args];
      const mentioned = (ctx.mentioned || [])[0];
      const quoted = getContext(ctx.msg)?.participant;
      let targetKey = null;
      let explicitTarget = false;
      let targetLabel = '';
      if (mentioned) {
        targetKey = R.findPlayerKey(mentioned);
        explicitTarget = true;
        tokens = tokens.filter((t) => !/^@/.test(t));
      } else if (quoted) {
        targetKey = R.findPlayerKey(quoted);
        explicitTarget = true;
      } else if (tokens.length >= 2 && isPhoneArg(tokens[0])) {
        const num = normalizeNum(tokens.shift());
        targetKey = R.findPlayerKey(num);
        explicitTarget = true;
      }
      if (!explicitTarget) targetKey = R.findPlayerKey(ctx.senderJid);
      const amount = parseMoneyAmount(tokens[0]);
      if (amount === null || !targetKey) return reply(usage), true;
      if (amount > 1e12) return reply('💡 Jumlah terlalu besar (maks 1T).'), true;
      if (mode !== 'set' && amount === 0) return reply(usage), true;
      const p = R.getPlayer(targetKey);
      if (!p) return reply(`💡 Pemain target belum punya profil RPG. Minta dia ketik *${config.prefix}profile* dulu.`), true;
      targetLabel = p.name || R.num(targetKey);
      const before = p.gold || 0;
      if (mode === 'add') p.gold = before + amount;
      else if (mode === 'set') p.gold = amount;
      else p.gold = Math.max(0, before - amount);
      R.save();
      return reply(`💰 *Saldo RPG diperbarui*\n\n👤 Pemain : ${targetLabel}\n${mode === 'add' ? '➕ Ditambah' : mode === 'set' ? '🛠️ Diatur ke' : '➖ Dikurangi'} : ${R.fmt(amount)} 💰\nSebelum : ${R.fmt(before)} 💰\nSekarang : ${R.fmt(p.gold)} 💰`), true;
    }

    case 'setmenu': {
      const arg = String(args[0] || '').trim().toLowerCase();
      const cur = String(settings.menuVersion || 'v4').toLowerCase();
      if (!arg) {
        const text = `🖥️ *PILIH VERSI MENU*\n\nSekarang aktif: *${cur.toUpperCase()}*\n\nTekan tombol di bawah atau ketik *${config.prefix}setmenu v2..v4*:\n• *v2* — ButtonV2 (single_select + tombol Status)\n• *v3* — Document + kutipan verified\n• *v4* — Location Button (peta lokasi + tombol kategori + kutipan verified + MP3)`;
        try {
          await ui.sendQuickButtons(sock, from, ctx.msg, text, [
            { id: `${config.prefix}setmenu v2`, text: 'v2 • ButtonV2' },
            { id: `${config.prefix}setmenu v3`, text: 'v3 • Document' },
            { id: `${config.prefix}setmenu v4`, text: 'v4 • Location' },
          ], { footer: `Aktif: ${cur.toUpperCase()} • ${config.botName}`, quoted: ctx.msg });
        } catch (e) {
          await reply(text);
        }
        return true;
      }
      const ver = arg.replace(/^v/, '');
      if (!['2', '3', '4'].includes(ver)) return reply(`💡 Pilihan tidak valid. Menu v1 sudah dihapus. Pakai *${config.prefix}setmenu v2*, *v3*, atau *v4*.`), true;
      const next = `v${ver}`;
      settings.menuVersion = next;
      sessions.saveSettings();
      const desc = next === 'v4'
        ? 'Menu kini memakai tampilan v4 (header peta lokasi + limited_time_offer + tombol kategori + kutipan bisnis verified + MP3).'
        : next === 'v3'
          ? 'Menu kini memakai tampilan v3 (dokumen banner + caption + kutipan verified).'
          : 'Menu kini memakai tampilan ButtonV2 (single_select + thumbnail + tombol Status).';
      return reply(`✅ *VERSI MENU* diubah ke *${next.toUpperCase()}*.\n${desc}\nKetik *${config.prefix}menu* untuk melihat.`), true;
    }

    case 'offcommand':
    case 'oncommand': {
      const disabled = sessions.getDisabledCmds();
      if (!args.length) {
        return reply(disabled.length
          ? `🚫 *Command nonaktif (${disabled.length}):*\n${disabled.map((d) => '• ' + config.prefix + d).join('\n')}\n\nAktifkan: *${config.prefix}oncommand <nama>*`
          : `✅ Tidak ada command nonaktif.\nNonaktifkan: *${config.prefix}offcommand <nama>*`), true;
      }
      const names = args.map((a) => {
        const clean = String(a).replace(/^\./, '').toLowerCase();
        return ALIASES[clean] || clean;
      });
      const changed = [];
      for (const name of names) {
        if (command === 'offcommand') {
          if (!disabled.includes(name)) { disabled.push(name); changed.push('- ' + name); }
        } else {
          const i = disabled.indexOf(name);
          if (i >= 0) { disabled.splice(i, 1); changed.push('+ ' + name); }
        }
      }
      sessions.saveSettings();
      if (!changed.length) return reply(command === 'offcommand' ? '💡 Command itu sudah nonaktif.' : '💡 Command itu sedang tidak nonaktif.'), true;
      return reply(`${command === 'offcommand' ? '🚫' : '✅'} *${command === 'offcommand' ? 'Nonaktif' : 'Aktif kembali'}:*\n${changed.join('\n')}${command === 'offcommand' ? '\nBot tidak akan membalas command tersebut sama sekali.' : ''}`), true;
    }

    case 'cekidch': {
      const raw = (args || []).join(' ').trim();
      if (!raw) {
        const ch = config.channel || {};
        const lines = [
          '📢 *CHANNEL WHATSAPP BOT*',
          `┃ Nama : ${ch.name || '-'}`,
          `┃ ID   : ${ch.jid || '-'}`,
          `┃ Link : ${configuredChannelLink() || '-'}`,
          `┃ Forward menu : ${ch.forwardMenu ? 'ON' : 'OFF'}`,
          '',
          `Cek channel lain: *${config.prefix}cekidch <link channel / ID>*`,
          `Contoh: *${config.prefix}cekidch https://whatsapp.com/channel/0029ContohKodeInvite1234567*`,
        ];
        return reply(lines.join('\n')), true;
      }
      const target = parseChannelTarget(raw);
      if (!target) {
        return reply(`💡 Format tidak dikenali.\nKirim link channel (*https://whatsapp.com/channel/...*), kode invite, atau ID channel (*...@newsletter*).\nContoh: *${config.prefix}cekidch https://whatsapp.com/channel/0029ContohKodeInvite1234567*`), true;
      }
      const isConfigured = (target.type === 'jid' && target.key === config.channel?.jid)
        || (target.type === 'invite' && target.key === config.channel?.invite);
      try {
        if (typeof sock.newsletterMetadata !== 'function') throw new Error('newsletterMetadata tidak tersedia');
        const meta = await sock.newsletterMetadata(target.type, target.key);
        if (!meta || !meta.id) throw new Error('Channel tidak ditemukan');
        return reply(formatChannelInfo(meta, { target, fallbackInvite: isConfigured ? config.channel?.invite : '' })), true;
      } catch (e) {
        if (isConfigured) {
          return reply(`${formatChannelInfo({
            id: config.channel?.jid,
            name: config.channel?.name,
            invite: config.channel?.invite,
          }, { fallbackInvite: config.channel?.invite })}\n\n_(Info dari config — cek live gagal: ${String(e?.message || e).slice(0, 120)})_`), true;
        }
        return reply(`😕 Maaf, belum berhasil cek channel: ${String(e?.message || e).slice(0, 200)}\nPastikan link/ID channel benar dan bot terhubung.`), true;
      }
    }


    case 'ceklog': {
      if (args[0] === 'error') {
        const hits = ringlog.errors(parseInt(args[1], 10) || 20);
        return reply(hits.length ? `🧾 *LOG ERROR (${hits.length})*\n\`\`\`\n${cut(hits.join('\n'))}\n\`\`\`` : '🧾 Belum ada error tercatat di log.'), true;
      }
      const lines = ringlog.tail(parseInt(args[0], 10) || 20);
      return reply(lines.length ? `🧾 *LOG BOT (${lines.length} baris terakhir)*\n\`\`\`\n${cut(lines.join('\n'))}\n\`\`\`\nLog error saja: *${config.prefix}ceklog error*` : '🧾 Log masih kosong.'), true;
    }

    case 'deletecommand': {
      const name = (args[0] || '').replace(/^\./, '');
      if (!name) return reply(`💡 Format: *${config.prefix}deletecommand <namacommand>*\nCommand dihapus permanen dari file case (backup dibuat dulu, syntax dicek otomatis).`), true;
      const res = deleteCommand(name);
      if (!res.ok) return reply(`😕 ${res.error}`), true;
      await reply(
        `🗑️ *Command .${name} dihapus permanen*\n┃ File : ${res.file} (baris ${res.startLine}–${res.endLine})\n┃ Menu : ${res.menuRemoved ? 'entri di menu ikut dihapus ✅' : '(tidak ada di menu)'}\n┃ Backup: ${res.backup}\n🔄 Bot restart untuk menerapkan…`
      );
      flushAndRespawn(1500);
      return true;
    }

    case 'restart': {
      await restartBot(reply);
      return true;
    }

    default:
      return false;
  }
};
