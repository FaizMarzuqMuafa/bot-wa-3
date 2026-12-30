// Fitur kategori UMUM (gaya switch-case)
// Hanya menyisakan: .menu (dengan list menu), .ping, .report
const fs = require('node:fs');
const path = require('node:path');
const config = require('../../config');
const sessions = require('../sessions');
const { sendWithFakeQuote, buildFakeQuoted } = require('../fakequote');

// Audio menu (voice note) — dimuat sekali, null bila file tidak ada.
let menuVoiceCache = null;
function menuVoice() {
  if (menuVoiceCache === null) {
    try { menuVoiceCache = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'menu-voice.ogg')); }
    catch { menuVoiceCache = undefined; }
  }
  return menuVoiceCache || null;
}
let menuMp3Cache = null;
function menuVoiceMp3() {
  if (menuMp3Cache === null) {
    try {
      const p = path.join(__dirname, '..', '..', 'assets', 'menu-voice.mp3');
      menuMp3Cache = fs.existsSync(p) ? { buf: fs.readFileSync(p), mimetype: 'audio/mpeg' } : null;
    } catch { menuMp3Cache = null; }
    if (!menuMp3Cache) {
      const ogg = menuVoice();
      if (ogg) menuMp3Cache = { buf: ogg, mimetype: 'audio/ogg; codecs=opus' };
    }
  }
  return menuMp3Cache;
}
const { ALL_CATEGORIES, buildMenuCard, buildAllMenuText, section, resolveCategoryKey, totalCommands } = require('../menu');
const ui = require('../ui');
const daftar = require('../daftar');
const R = require('../rpg');
const rpgCard = require('../rpg-card');
const { jakarta, numberOf, getRam, getDisk, gb, uptime } = require('../utils');
const pingCard = require('../ping-card');

const BOOT = Date.now() - process.uptime() * 1000;

// Menu versi teks biasa (cadangan bila interactive message gagal dikirim).
function buildMenuTextFallback() {
  const lines = ['📚 *MENU UTAMA*', ''];
  for (const [k, c] of Object.entries(ALL_CATEGORIES)) lines.push(`${c.icon} *${c.title}* (${c.cmds.length}) → ${config.prefix}menu ${k}`);
  lines.push('', '📣 Saluran WhatsApp: https://whatsapp.com/channel/0029Vb9zbkuLI8YQqprXe72S');
  return lines.join('\n');
}

// Cache pesan KONTAK per chat (dengan externalAdReply) agar tidak dikirim ulang
// setiap kali memilih kategori. Pesan ini yang di-quote (qkontak) oleh menu.
const contactCache = new Map();
async function getContactMsg(sock, from) {
  const hit = contactCache.get(from);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.msg;

  const botNum = numberOf(sock.user.id);
  const vcard = [
    'BEGIN:VCARD', 'VERSION:3.0',
    `FN:${config.botName}`,
    `ORG:${config.botName}`,
    `TEL;type=CELL;type=VOICE;waid=${botNum}:+${botNum}`,
    'END:VCARD',
  ].join('\n');
  const msg = await sock.sendMessage(from, {
    contacts: { displayName: config.botName, contacts: [{ vcard }] },
    contextInfo: {
      externalAdReply: {
        title: config.botName,
        body: `+${botNum} • klik untuk chat`,
        sourceUrl: `https://wa.me/${botNum}`,
        mediaType: 1,
        renderLargerThumbnail: false,
        showAdAttribution: false,
      },
    },
  });
  contactCache.set(from, { at: Date.now(), msg });
  return msg;
}

// ── MENU v2: gaya ButtonV2 (adaptasi menu shirokocode/hsin) ────────────────
const MENU_V2_ROWS_PER_SECTION = 10;
const MENU_V2_MAX_SECTIONS = 10;
function greetingWIB() {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Jakarta' }).format(new Date()));
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}
function buildMenuV2Sections() {
  const rows = [
    { header: '✨ Ringkasan', title: '📋 Semua perintah', description: `📜 ${totalCommands()} perintah dalam satu daftar`, id: `${config.prefix}menu all` },
    ...Object.entries(ALL_CATEGORIES).map(([cat, c]) => ({
      header: `${c.icon} ${c.title}`,
      title: `${c.icon} ${c.title}`,
      description: `📜 ${c.cmds.length} perintah`,
      id: `${config.prefix}menu ${cat}`,
    })),
  ];
  // Satu section saja (semua kategori digabung) supaya tidak ada section "Kategori 21–24".
  return [{ title: '📚 Menu', rows }];
}
function buildMenuV2CategoryBody(catKey, ctx) {
  const c = ALL_CATEGORIES[catKey];
  const cmds = c.cmds.map(([n]) => `${config.prefix}${n}`);
  const creditText = daftar.creditTextOf(ctx.senderJid, ctx.isOwner);
  const statusText = daftar.statusTextOf(ctx.senderJid, ctx.isOwner);
  const dailyText = daftar.dailyTextOf(ctx.senderJid, ctx.isOwner);
  return `*${c.icon} ${c.title}* — ${cmds.length} perintah\n\n\`\`\`\n${cmds.join('\n')}\n\`\`\`\n\n` +
    `👤 ${ctx.name || 'kak'} • ✦ Credit: ${creditText} • 🎫 Status: ${statusText}\n🎁 Daily: ${dailyText}\n\n` +
    `_Kembali ke awal: ${config.prefix}menu_`;
}
function buildMenuV2AllBody(ctx) {
  const creditText = daftar.creditTextOf(ctx.senderJid, ctx.isOwner);
  const statusText = daftar.statusTextOf(ctx.senderJid, ctx.isOwner);
  const dailyText = daftar.dailyTextOf(ctx.senderJid, ctx.isOwner);
  return `*📋 SEMUA PERINTAH — ${totalCommands()} fitur*\n\n${buildAllMenuText(config.prefix)}\n\n` +
    `👤 ${ctx.name || 'kak'} • ✦ Credit: ${creditText} • 🎫 Status: ${statusText}\n🎁 Daily: ${dailyText}\n\n` +
    `_Kembali ke awal: ${config.prefix}menu_`;
}
function buildMenuV2HomeBody(ctx) {
  const settings = sessions.getSettings();
  const packageVer = (() => { try { return require('../../package.json').version || ''; } catch { return ''; } })();
  const num = numberOf(ctx.senderJid);
  const mode = settings.mode === 'self' ? 'Self' : 'Public';
  const prefixList = config.prefix;
  const creditText = daftar.creditTextOf(ctx.senderJid, ctx.isOwner);
  const statusText = daftar.statusTextOf(ctx.senderJid, ctx.isOwner);
  const dailyText = daftar.dailyTextOf(ctx.senderJid, ctx.isOwner);
  const rp = R.getPlayer(ctx.senderJid);
  const rpgText = rp
    ? `Lv ${rp.level} • 💰${R.fmt(rp.gold)} 🏦${R.fmt(rp.bank)}`
    : `belum mulai — ketik ${config.prefix}profile`;
  const t = jakarta();
  return [
    `hallo ${ctx.name || 'kak'}, ${greetingWIB()} 🌅`,
    `i am a WhatsApp bot developed By -${config.ownerName || 'Owner'}, The latest generation of script 2026!`,
    '',
    '『 ボット情報 • INFO BOT 』',
    `◦ Name : ${config.botName} bots`,
    `◦ Owner : ${config.ownerName || 'Owner'}`,
    `◦ Version : v${packageVer}`,
    `◦ Mode : ${mode}`,
    `◦ Prefix : [ ${prefixList} ]`,
    `◦ Runtime : ${uptime(process.uptime())}`,
    `◦ Library : @japofc/baileys`,
    `◦ Fitur : ${totalCommands()} perintah • ${Object.keys(ALL_CATEGORIES).length} kategori`,
    '',
    '『 👤 INFO PENGGUNA 』',
    `◦ Nama : ${ctx.name || 'kak'}`,
    `◦ Nomor : ${num}`,
    `◦ Pengguna : ${sessions.countUsers()}`,
    `◦ Credit : ${creditText}`,
    `◦ Status : ${statusText}`,
    `◦ Daily : ${dailyText}`,
    `◦ RPG : ${rpgText}`,
    `◦ Tanggal : ${t.date} • ${t.time} WIB`,
    '',
    `_Ketuk tombol di bawah untuk buka menu_`,
  ].join('\n');
}

// ── MENU v3: gaya Document + verified quoted (diaktifkan via .setmenu v3) ───
// Dokumen = banner menu + thumbnail 300x300, caption = teks menu, contextInfo
// forwarded + linkPreview, dikutip contactMessage "verified" dari status@broadcast.
function menuV3VerifiedQuoted() {
  const name = config.botName || 'Nero-MD';
  return {
    key: { participant: '0@s.whatsapp.net', remoteJid: 'status@broadcast' },
    message: {
      contactMessage: {
        displayName: `❄ ${name}`,
        vcard: 'BEGIN:VCARD\nVERSION:3.0\nN:none;;;\nFN:none\nitem1.TEL;waid=13135550002:+1 (313) 555-0002\nitem1.X-ABLabel:Ponsel\nEND:VCARD',
        sendEphemeral: true,
      },
    },
  };
}
function menuV3ContextInfo(senderJid, thumbBuffer) {
  const url = config.previewUrl || 'https://github.com/MTS4YOU';
  return {
    mentionedJid: [senderJid],
    forwardingScore: 9,
    isForwarded: true,
    linkPreview: {
      'matched-text': url,
      title: config.previewTitle || config.botName || 'Nero-MD',
      description: config.previewDescription || 'BOT WHATSAPP MULTI DEVICE',
      previewType: 0,
      jpegThumbnail: thumbBuffer || undefined,
      linkPreviewMetadata: { linkMediaDuration: 0, socialMediaPostType: 4 },
    },
  };
}
function buildMenuV3Caption(card, catKey, isCategory) {
  const P = config.prefix;
  if (catKey === 'allmenu' || catKey === 'all') return `${card.infoSimple}\n\n${buildAllMenuText(P)}\n\n💡 Kalau ada kendala, ketik \`${P}report\``;
  if (isCategory) return `${card.infoSimple}\n\n${section(catKey, P)}\n\n💡 Kalau ada kendala, ketik \`${P}report\``;
  const list = Object.entries(ALL_CATEGORIES)
    .map(([k, c]) => `- ◦ ${P}menu ${k} ${c.icon} *${c.title}* (${c.cmds.length})`)
    .join('\n');
  return `${card.info}\n\n📂 *DAFTAR MENU*\n${list}\n\n💡 Ketik *${P}menu all* untuk semua fitur sekaligus`;
}
async function sendMenuV3(ctx, { card, catKey, isCategory }) {
  const { sock, from } = ctx;
  const sharp = require('sharp');
  const caption = buildMenuV3Caption(card, catKey, isCategory);
  let banner = null;
  try { banner = fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'menu.jpg')); } catch {}
  if (!banner) {
    await sock.sendMessage(from, { text: ui.withFooter(caption) }, config.quotedReply ? { quoted: ctx.msg } : undefined);
    return;
  }
  let thumb = null;
  try { thumb = await sharp(banner).resize(300, 300, { fit: 'cover' }).jpeg({ quality: 80 }).toBuffer(); } catch { thumb = banner; }
  await sock.sendMessage(from, {
    document: banner,
    mimetype: 'image/jpeg',
    fileLength: 999999999999,
    fileSize: 999999999999,
    fileName: 'ɴᴏ ᴘᴀɪɴ ɴᴏ ɢᴀɪɴ',
    caption,
    jpegThumbnail: thumb,
    contextInfo: menuV3ContextInfo(ctx.senderJid, banner),
  }, { quoted: menuV3VerifiedQuoted() });
}

// ── MENU v4: Location Button (adaptasi v21 Hoshino; aktif via .setmenu v4) ──
// Header peta (fake location Shibuya), limited_time_offer, body sapaan + mention,
// footer kotak SYSTEM, lalu tombol nativeFlow: single_select kategori, cta_url
// saluran (ikon tag), quick_reply "all".
const MENU_V4_CHANNEL = 'https://whatsapp.com/channel/0029Vb9zbkuLI8YQqprXe72S';
const MENU_V4_GROUPS = [
  { title: '╭─「𝗨𝗠𝗨𝗠」', tags: ['fun', 'news', 'search', 'anime', 'stalk', 'novel', 'christian', 'islamic'] },
  { title: '╭─「𝗔𝗜 & 𝗧𝗢𝗢𝗟𝗦」', tags: ['ai', 'tools', 'convert', 'canvas', 'canvasvideo', 'sticker'] },
  { title: '╭─「𝗗𝗢𝗪𝗡𝗟𝗢𝗔𝗗 & 𝗠𝗘𝗗𝗜𝗔」', tags: ['downloader', 'amrender'] },
  { title: '╭─「𝗦𝗢𝗨𝗡𝗗」', tags: ['sound'] },
  { title: '╭─「𝗚𝗔𝗠𝗘 & 𝗥𝗣𝗚」', tags: ['game', 'rpg'] },
  { title: '╭─「𝗚𝗥𝗢𝗨𝗣 & 𝗣𝗨𝗦𝗛」', tags: ['group', 'push', 'nokos'] },
  { title: '╭─「𝗦𝗜𝗦𝗧𝗘𝗠」', tags: ['owner', 'store', 'sewa'] },
];
function menuV4BoldSans(str) {
  return String(str).replace(/[a-zA-Z0-9]/g, (ch) => {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) return String.fromCodePoint(0x1d5d4 + (code - 65));
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1d5ee + (code - 97));
    if (code >= 48 && code <= 57) return String.fromCodePoint(0x1d7ec + (code - 48));
    return ch;
  });
}
function menuV4Uptime(sec) {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}
function menuV4TimeHM() {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).format(new Date());
}
function buildMenuV4Sections({ isOwner, isGroup }) {
  const counts = {};
  let totalFitur = 0;
  for (const [k, c] of Object.entries(ALL_CATEGORIES)) {
    if (k === 'owner' && !isOwner) continue;
    if (!c.cmds.length) continue;
    counts[k] = c.cmds.length;
    totalFitur += c.cmds.length;
  }
  const known = new Set(MENU_V4_GROUPS.flatMap((g) => g.tags));
  const loose = Object.keys(counts).filter((k) => !known.has(k));
  const groups = loose.length ? [...MENU_V4_GROUPS, { title: '╭─「𝗟𝗔𝗜𝗡𝗡𝗬𝗔」', tags: loose }] : MENU_V4_GROUPS;
  const sections = [];
  for (const group of groups) {
    const visible = group.tags.filter((k) => counts[k]);
    if (!visible.length) continue;
    sections.push({
      title: group.title,
      rows: visible.map((k) => ({
        title: `${ALL_CATEGORIES[k].icon || '📌'} ${menuV4BoldSans(ALL_CATEGORIES[k].title.replace(/^MENU\s+/i, '').replace(/\s*MENU$/i, ''))}`,
        description: `📜 ${counts[k]} command`,
        id: `${config.prefix}menu ${k}`,
      })),
    });
  }
  return { sections, totalFitur, totalKategori: Object.keys(counts).length };
}
function buildMenuV4Content(ctx, { catKey = '', isCategory = false } = {}) {
  const botName = String(config.botName || 'Nero-MD');
  const { sections, totalFitur, totalKategori } = buildMenuV4Sections(ctx);
  const t = jakarta();
  const timeHM = menuV4TimeHM();
  const P = config.prefix;
  const isAll = catKey === 'allmenu' || catKey === 'all';
  const isPrem = !ctx.isOwner && daftar.isPremium(ctx.senderJid);
  const roleEmoji = ctx.isOwner ? '👑' : isPrem ? '💎' : '👤';
  const role = ctx.isOwner ? 'Owner' : isPrem ? 'Premium' : 'User';
  const creditText = daftar.creditTextOf(ctx.senderJid, ctx.isOwner);
  const statusText = daftar.statusTextOf(ctx.senderJid, ctx.isOwner);
  const dailyText = daftar.dailyTextOf(ctx.senderJid, ctx.isOwner);
  const rp = R.getPlayer(ctx.senderJid);
  const rpgTxt = rp
    ? `Lv ${rp.level} • 💰 ${R.fmt(rp.gold)} • 🏦 ${R.fmt(rp.bank)}`
    : `Belum mulai — ketik *${P}profile*`;
  const greetingBox = [
    `╭─〔 ✦ *${botName.toUpperCase()}* ✦ 〕─╮`,
    `│ 👋 ${greetingWIB()}, @${numberOf(ctx.senderJid)}`,
    `│ 📅 ${t.date}  •  🕒 ${timeHM} WIB`,
    `╰──────────────────────╯`,
  ].join('\n');
  const statusBox = [
    `╭─〔 📊 *STATUS AKUN* 〕─╮`,
    `│ ${roleEmoji} Peran  : ${role}`,
    `│ ✦ Credit : ${creditText}`,
    `│ 🎫 Status : ${statusText}`,
    `│ 🎁 Daily  : ${dailyText}`,
    `╰──────────────────────╯`,
  ].join('\n');
  const rpgBox = [
    `╭─〔 🎮 *RPG DYNASTY* 〕─╮`,
    `│ ${rpgTxt}`,
    `│ 🧭 Buka RPG : *${P}rpg*`,
    `╰──────────────────────╯`,
  ].join('\n');
  let bodyText;
  if (isCategory) {
    bodyText = [
      greetingBox,
      '',
      section(catKey, P),
      '',
      `_${P}menu • ${P}menu all_`,
    ].join('\n');
  } else if (isAll) {
    bodyText = [
      greetingBox,
      '',
      `📋 *SEMUA PERINTAH* — ${totalCommands()} fitur`,
      '',
      buildAllMenuText(P),
      '',
      `_${P}menu_`,
    ].join('\n');
  } else {
    bodyText = [
      greetingBox,
      '',
      statusBox,
      '',
      rpgBox,
      '',
      `╭─〔 📚 *MENU UTAMA* 〕─╮`,
      `│ 📦 ${totalFitur} fitur • 🗂 ${totalKategori} kategori`,
      `│ 🔽 Pilih kategori di tombol bawah`,
      `│ 📜 Semua fitur : *${P}menu all*`,
      `╰──────────────────────╯`,
      '',
      '_Pilih menu lewat tombol di bawah, ya._',
    ].join('\n');
  }
  const limitText = ctx.isOwner || isPrem
    ? '∞'
    : daftar.isRegistered(ctx.senderJid) ? `${daftar.creditsOf(ctx.senderJid)} ✦` : '0 ✦ (belum daftar)';
  const version = (() => { try { return require('../../package.json').version || ''; } catch { return ''; } })();
  const locCfg = config.menuLocation || {};
  const lat = Number(locCfg.lat ?? locCfg.latitude);
  const long = Number(locCfg.long ?? locCfg.lng ?? locCfg.longitude);
  const location = {
    degreesLatitude: Number.isFinite(lat) ? lat : 35.6595,
    degreesLongitude: Number.isFinite(long) ? long : 139.7005,
    name: locCfg.name || `❄ ${botName} · Shibuya, Tokyo`,
    address: locCfg.address || `東京都渋谷区 · Shibuya, Tokyo 🇯🇵 · v${version}`,
  };
  const link = config.menuLink || MENU_V4_CHANNEL;
  return {
    interactiveMessage: {
      header: {
        title: botName.toUpperCase(),
        subtitle: `Online · ${timeHM} WIB`,
        hasMediaAttachment: false,
        locationMessage: location,
      },
      body: { text: bodyText },
      footer: {
        text: `© ${botName}`,
      },
      nativeFlowMessage: {
        buttons: [
          {
            name: 'single_select',
            buttonParamsJson: JSON.stringify({ title: '📚 List Menu', sections, icon: 'DEFAULT' }),
          },
          {
            name: 'cta_url',
            buttonParamsJson: JSON.stringify({ display_text: ' ', url: link, icon: 'PROMOTION' }),
          },
          {
            name: 'quick_reply',
            buttonParamsJson: JSON.stringify({ display_text: '📋 Semua Fitur', id: `${config.prefix}menu all`, icon: 'DOCUMENT' }),
          },
        ],
        messageParamsJson: JSON.stringify({
          bottom_sheet: {
            list_title: '📂 Pilih Kategori',
            button_title: '🍙 Lihat Kategori',
            in_thread_buttons_limit: 3,
            divider_indices: [1, 2],
          },
          limited_time_offer: {
            text: botName.toUpperCase(),
            url: link,
            copy_code: 'NERO',
            expiration_time: Date.now() + 3600000,
          },
        }),
      },
      contextInfo: { mentionedJid: [ctx.senderJid] },
    },
  };
}
async function sendMenuV4(ctx, opts = {}) {
  const { sock, from, msg } = ctx;
  const B = globalThis.__BAILEYS__ || {};
  if (typeof B.generateWAMessageFromContent !== 'function') throw new Error('Baileys belum siap (globalThis.__BAILEYS__)');
  const content = buildMenuV4Content(ctx, opts);
  let quoted = msg;
  if (config.fakeQuoteJid) {
    try {
      quoted = buildFakeQuoted({
        participant: config.fakeQuoteJid,
        remoteJid: config.fakeQuoteJid,
        text: `▶ ${config.botName || 'Nero-MD'}`,
      });
    } catch {}
  }
  const full = B.generateWAMessageFromContent(from, content, {
    userJid: sock.user?.id || sock.user?.jid,
    userLid: sock.user?.lid,
    quoted,
  });
  await sock.relayMessage(from, full.message, { messageId: full.key.id });
  return { full, content };
}
async function sendMenuV4Mp3(ctx) {
  const { sock, from } = ctx;
  const voice = menuVoiceMp3();
  if (!voice) return false;
  let quoted;
  if (config.fakeQuoteJid) {
    try {
      quoted = buildFakeQuoted({
        participant: config.fakeQuoteJid,
        remoteJid: config.fakeQuoteJid,
        text: `▶ ${config.botName || 'Nero-MD'}`,
      });
    } catch {}
  }
  await sock.sendMessage(from, {
    audio: voice.buf,
    mimetype: voice.mimetype,
    ptt: false,
    fileName: 'Nero-MD.mp3',
  }, quoted ? { quoted } : (config.quotedReply ? { quoted: ctx.msg } : undefined));
  return true;
}

module.exports = async (ctx) => {
  const { command, args, reply, msg, from, sock, name } = ctx;
  switch (command) {
    case 'menu':
      {
        // Reaksi stiker: tempelkan stiker #menuStickerIndex milik pengirim ke
        // pesan .menu-nya (hanya kalau koleksinya ada). Fire-and-forget.
        if (config.menuStickerReact !== false) {
          try {
            const { reactOwnSticker } = require('./sticker-react');
            reactOwnSticker(ctx, Number(config.menuStickerIndex) || 1).catch(() => {});
          } catch {}
        }
        // Tombol daftar di bawah menu untuk user yang belum terdaftar;
        // claim daily untuk member basic (premium dapat credit otomatis).
        const regQuick = daftar.isRegistered(ctx.senderJid) ? [] : [{ id: `${config.prefix}daftar`, text: '📝 Daftar • Gratis Credit 🎁' }];
        const claimQuick = daftar.isRegistered(ctx.senderJid) && !ctx.isOwner && !daftar.isPremium(ctx.senderJid)
          ? [{ id: `${config.prefix}claimdaily`, text: '🎁 Claim Daily' }] : [];
        // Tombol link (cta_url) ke saluran WhatsApp + salin nomor bot (cta_copy).
        const channelQuick = { text: '📣 Saluran WhatsApp', url: 'https://whatsapp.com/channel/0029Vb9zbkuLI8YQqprXe72S' };
        const copyQuick = { text: '📋 Salin Nomor Bot', copy: numberOf(sock.user.id) };
        const menuButtons = [...regQuick, ...claimQuick, channelQuick, copyQuick];
        // Statistik sistem ASLI (RAM, disk, ping)
        const ram = getRam();
        const disk = getDisk();
        const ramPct = ram.total ? Number(((ram.used / ram.total) * 100).toFixed(1)) : 0;
        const diskPct = disk.total ? Number(((disk.used / disk.total) * 100).toFixed(1)) : 0;
        const pingMs = Math.max(0, Date.now() - Number(msg.messageTimestamp) * 1000);
        const statsMenu = {
          ping: pingMs.toFixed(2),
          ramUsed: gb(ram.used), ramTotal: gb(ram.total), ramPct,
          diskUsed: gb(disk.used), diskTotal: gb(disk.total), diskPct,
        };
        // Ringkasan RPG untuk menu utama (ada profilnya saja)
        const rp = R.getPlayer(ctx.senderJid);
        statsMenu.rpgText = rp
          ? `Lv ${rp.level} • 💰${R.fmt(rp.gold)} 🏦${R.fmt(rp.bank)}`
          : `belum mulai — ketik ${config.prefix}profile`;
        const card = buildMenuCard({
          name, users: sessions.countUsers(), started: BOOT, stats: statsMenu,
          creditText: daftar.creditTextOf(ctx.senderJid, ctx.isOwner),
          statusText: daftar.statusTextOf(ctx.senderJid, ctx.isOwner),
          dailyText: daftar.dailyTextOf(ctx.senderJid, ctx.isOwner),
        });
        const catKey = resolveCategoryKey(args[0]);
        const isCategory = !!ALL_CATEGORIES[catKey];

        // ── MENU RPG: hub super interaktif (gambar petualangan + select aksi/karakter + quick reply) ──
        if (isCategory && catKey === 'rpg') {
          try {
            const pMe = R.ensurePlayer(ctx.senderJid, name, from);
            R.regen(pMe);
            await require('../rpg-ui').sendRpgHub(ctx, pMe, R.maxStats(pMe));
          } catch (e) {
            console.log('Menu RPG hub gagal, fallback teks:', e.message);
            await sock.sendMessage(from, { text: ui.withFooter(card.info) }, config.quotedReply ? { quoted: msg } : undefined);
          }
          break;
        }

        // ── MENU v2 (gaya ButtonV2 hsin): single_select + thumbnail + Status ──
        const rawMenuVer = String(sessions.getSettings().menuVersion || 'v4').toLowerCase();
        const menuVersion = ['v2', 'v3'].includes(rawMenuVer) ? rawMenuVer : 'v4'; // v1 dihapus → fallback v4
        if (menuVersion === 'v2') {
          const isAllMenu = catKey === 'allmenu' || catKey === 'all';
          const body = isCategory ? buildMenuV2CategoryBody(catKey, ctx)
            : isAllMenu ? buildMenuV2AllBody(ctx) : buildMenuV2HomeBody(ctx);
          // Verified bisnis BCA di kutipan menu v2 — sama seperti audio menu (sound menu).
          let v2Quoted;
          if (config.fakeQuoteJid) {
            try {
              const contactMsg = await getContactMsg(sock, from);
              v2Quoted = buildFakeQuoted({
                participant: config.fakeQuoteJid,
                remoteJid: config.fakeQuoteJid,
                stanzaId: contactMsg.key.id,
                message: contactMsg.message,
              });
            } catch {}
          }
          try {
            await ui.sendInfoCard(sock, from, msg, body, {
              title: `✦ ${config.botName}`,
              subtitle: 'Asisten WhatsApp Kamu ^_^',
              footer: `Dibuat oleh ${config.ownerName || 'Owner'}`,
              sections: buildMenuV2Sections(),
              listTitle: '📚 Buka Menu',
              quickButtons: [{ id: `${config.prefix}ping`, text: '📊 Status' }],
              image: ui.thumb(),
              quoted: v2Quoted,
            });
          } catch (e) {
            console.log('Menu v2 gagal, fallback teks:', e.message);
            await sock.sendMessage(from, { text: ui.withFooter(body) }, config.quotedReply ? { quoted: msg } : undefined);
          }
          break;
        }

        // ── MENU v3: Document + verified quoted (aktif setelah .setmenu v3) ──
        if (menuVersion === 'v3') {
          try {
            await sendMenuV3(ctx, { card, catKey, isCategory });
          } catch (e) {
            console.log('Menu v3 gagal, fallback teks:', e.message);
            await sock.sendMessage(from, { text: ui.withFooter(card.info) }, config.quotedReply ? { quoted: msg } : undefined);
          }
          break;
        }

        // ── MENU v4 (default; v1 sudah dihapus): Location Button + quoted bisnis verified + MP3 ──
        {
          const isAllMenu = catKey === 'allmenu' || catKey === 'all';
          let sentV4 = false;
          try {
            await sendMenuV4(ctx, { catKey, isCategory });
            sentV4 = true;
          } catch (e) {
            console.log('Menu v4 gagal, fallback teks:', e.message);
            const fallback = isAllMenu
              ? `${card.infoSimple}\n\n${buildAllMenuText(config.prefix)}\n\n💡 Kalau ada kendala, ketik \`${config.prefix}report\``
              : isCategory
                ? `${card.infoSimple}\n\n${section(catKey, config.prefix)}\n\n💡 Kalau ada kendala, ketik \`${config.prefix}report\``
                : card.info;
            await sock.sendMessage(from, { text: ui.withFooter(fallback) }, config.quotedReply ? { quoted: msg } : undefined);
          }
          // Pesan kedua: kirim MP3 menu (kutipan bisnis verified) untuk menu utama.
          if (sentV4 && !isCategory && !isAllMenu) {
            try { await sendMenuV4Mp3(ctx); } catch (e) { console.log('MP3 menu v4 gagal:', e.message); }
          }
          break;
        }
      }
      break;

    case 'ping': {
      const pingMs = Math.max(0, Date.now() - Number(msg.messageTimestamp) * 1000);
      const ram = getRam();
      const disk = getDisk();
      const ramPct = ram.total ? (ram.used / ram.total) * 100 : 0;
      const diskPct = disk.total ? (disk.used / disk.total) * 100 : 0;
      const hist = pingCard.pushLatency(pingMs);
      const t = jakarta();
      try {
        const img = await pingCard.renderPingCard({
          ping: pingMs,
          ramUsed: ram.used, ramTotal: ram.total, ramPct,
          diskUsed: disk.used, diskTotal: disk.total, diskPct,
          uptime: uptime(process.uptime()),
          users: sessions.countUsers(),
          date: t.date, time: t.time,
          history: hist,
        });
        await sock.sendMessage(
          from,
          { image: img, caption: `🏓 *Pong!* ${pingMs.toFixed(0)} ms` },
          config.quotedReply ? { quoted: msg } : undefined
        );
      } catch (e) {
        await reply(`🏓 *Pong!*\n⚡ Delay: ${pingMs.toFixed(0)} ms\n💡 Kartu gagal dirender: ${e.message}`);
      }
      break;
    }

    case 'report':
      await reply(
        `📮 *Lapor Error*\n\n` +
        `Kalau ada fitur yang error, kirim laporan ke owner bot.\n` +
        `Sertakan: *nama fitur*, *link/argumen*, dan *screenshot* error-nya.`
      );
      break;

    // Pendaftaran member + credit: .daftar / .daftar auto / .daftar manual
    case 'daftar': {
      const sub = (args[0] || '').toLowerCase();
      if (sub === 'auto' || sub === 'otomatis') return daftar.daftarAuto(ctx);
      if (sub === 'manual') return daftar.daftarManual(ctx);
      return daftar.daftarCommand(ctx);
    }

    // Daily credit: +50 ✦ sekali per hari kalender WIB (basic).
    case 'claimdaily':
      return daftar.claimDailyCommand(ctx);

    // Mode bot: self = hanya owner (user lain tidak ada respon sama sekali),
    // public = semua user. Hanya owner yang bisa mengubah.
    case 'self':
    case 'public': {
      if (!ctx.isOwner) return reply('🔒 Perintah owner saja.');
      const s = sessions.getSettings();
      s.mode = command; // 'self' | 'public'
      sessions.saveSettings();
      await reply(command === 'self'
        ? '🔒 Mode *SELF* aktif — hanya owner yang bisa pakai bot.\nUser lain: perintah apapun tidak ada respon.\nBuka lagi: *.public*'
        : '🌐 Mode *PUBLIC* aktif — semua user bisa pakai bot.\nKunci lagi: *.self*');
      break;
    }

    default:
      return false;
  }
  return true;
};