// ============================================================================
// Entry point ESM untuk @japofc/baileys.
//
// Kenapa file terpisah dari index.js?
//   - @japofc/baileys adalah paket ESM-only yang memakai "top-level await",
//     sehingga TIDAK bisa di-require() dari CommonJS (error ERR_REQUIRE_ASYNC_MODULE).
//   - Folder lib/ sengaja tetap CommonJS. Di sini kita jembatani dengan
//     createRequire(), lalu menaruh instance Baileys di globalThis.__BAILEYS__
//     supaya lib/utils.js memakai library yang sama (bukan dobel instance).
//
// Jalankan:  npm start        (mengarah ke file ini)  atau  node index.mjs
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import pino from 'pino';
import { createRequire } from 'node:module';
import * as BAILEYS from '@japofc/baileys';

// Mini ANSI pengganti chalk (dependency dihapus — cukup untuk gaya di file ini).
const CHALK_CODES = { bold: 1, dim: 2, italic: 3, underline: 4, white: 37, green: 32, cyan: 36, yellow: 33, magentaBright: 95, cyanBright: 96 };
function _chalkHexCodes(hex) {
  const h = String(hex).replace('#', '');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return [r, g, b].every(Number.isFinite) ? [`38;2;${r};${g};${b}`] : [];
}
function makeChalk(codes = []) {
  const fn = (s) => `\x1b[${codes.join(';')}m${s}\x1b[0m`;
  fn.hex = (hex) => makeChalk([...codes, ..._chalkHexCodes(hex)]);
  return new Proxy(fn, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (CHALK_CODES[prop] != null) return makeChalk([...codes, CHALK_CODES[prop]]);
      return target[prop];
    },
  });
}
const chalk = makeChalk();

const require = createRequire(import.meta.url);
globalThis.__BAILEYS__ = BAILEYS; // dipakai oleh lib/utils.js
globalThis.__BOT_START_TS = Date.now(); // pagar anti-replay history sync

const config = require('./config.js');
// ── Console UI: log berbadge, filter log berisik, animasi TTY ───────────────
const ringlog = require('./lib/ringlog.js');
const consoleUi = require('./lib/console-ui.js');
consoleUi.install({
  ...(config.consoleUi || {}),
  onRecord: (line) => ringlog.push(line),
});

// ── Logger ──────────────────────────────────────────────────────────────────
const logSevere = (m) => console.log(`[ERROR PARAH] ${m}`);
const logError = (m) => console.log(`[ERROR] ${m}`);
const logWarn = (m) => console.log(`[PERINGATAN] ${m}`);

// ── Console UI: banner NeroMD (gaya Japofc) + pairing code ───────────────────
// Banner bawaan @japofc/baileys dimatikan (printBanner:false saat buat socket);
// sebagai gantinya banner NeroMD ini dicetak sekali per proses.
process.env.JAP_NO_BANNER = process.env.JAP_NO_BANNER ?? '1';
try { BAILEYS.setBannerEnabled?.(false); } catch {}

const stripAnsi = (s) => String(s).replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '');
const visibleLen = (s) => [...stripAnsi(s)].reduce((w, ch) => w + (ch.codePointAt(0) > 0xffff ? 2 : 1), 0);
const padEndVisible = (s, width) => s + ' '.repeat(Math.max(0, width - visibleLen(s)));
const padBothVisible = (s, width) => {
  const gap = Math.max(0, width - visibleLen(s));
  const left = Math.floor(gap / 2);
  return ' '.repeat(left) + s + ' '.repeat(gap - left);
};
function hexLerp(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const GRAD_STOPS = ['#d9f7ff', '#8fe8ff', '#38c6ff', '#0b84ff']; // tema winter: biru es
function gradientAt(t, phase = 0) {
  const x = Math.min(0.9999, Math.max(0, t)) * (GRAD_STOPS.length - 1);
  const i = Math.floor(x);
  let col = hexLerp(GRAD_STOPS[i], GRAD_STOPS[i + 1], x - i);
  // Kilau berjalan: gelombang putih es bergerak menyusuri teks saat animasi.
  const sheen = Math.max(0, Math.sin((t * 1.4 - phase) * Math.PI * 2)) * 0.38;
  if (sheen > 0.01) col = hexLerp(col, '#ffffff', sheen);
  return chalk.hex(col);
}
function gradientText(text, phase = 0) {
  const chars = [...String(text)];
  const last = Math.max(1, chars.length - 1);
  return chars.map((ch, i) => (ch === ' ' ? ' ' : gradientAt(i / last, phase).bold(ch))).join('');
}

const FONT_5x5 = {
  N: ['█   █', '██  █', '█ █ █', '█  ██', '█   █'],
  E: ['█████', '█    ', '███  ', '█    ', '█████'],
  R: ['████ ', '█   █', '████ ', '█ █  ', '█  █ '],
  O: [' ███ ', '█   █', '█   █', '█   █', ' ███ '],
  M: ['█   █', '██ ██', '█ █ █', '█   █', '█   █'],
  D: ['████ ', '█   █', '█   █', '█   █', '████ '],
};
const NERO_WORDMARK = [0, 1, 2, 3, 4].map((r) => [...'NEROMD'].map((ch) => FONT_5x5[ch][r]).join(' '));
const NERO_ART = [
  '███╗   ██╗███████╗██████╗  ██████╗    ███╗   ███╗██████╗ ',
  '████╗  ██║██╔════╝██╔══██╗██╔═══██╗   ████╗ ████║██╔══██╗',
  '██╔██╗ ██║█████╗  ██████╔╝██║   ██║   ██╔████╔██║██║  ██║',
  '██║╚██╗██║██╔══╝  ██╔══██╗██║   ██║   ██║╚██╔╝██║██║  ██║',
  '██║ ╚████║███████╗██║  ██║╚██████╔╝   ██║ ╚═╝ ██║██████╔╝',
  '╚═╝  ╚═══╝╚══════╝╚═╝  ╚═╝ ╚═════╝    ╚═╝     ╚═╝╚═════╝ ',
];

let neroBannerShown = false;
const winterSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SNOW_CHARS = ['❄', '❅', '❆', '✦', '•', '·'];
const SNOW_COLORS = ['#ffffff', '#e8fbff', '#bdeeff', '#7fdcff', '#4cc3ff'];
const WINTER_DIVIDER = '❄  ❅  ❆  ❄  ❅  ❆  ❄  ❅  ❆  ❄  ❅  ❆  ❄  ❅  ❆  ❄  ❅  ❆  ❄  ❅  ❆  ❄';

function bannerMeta() {
  const packageVer = (() => { try { return require('./package.json').version || ''; } catch { return ''; } })();
  let total = '', cats = '';
  try {
    const m = require('./lib/menu.js');
    total = m.totalCommands();
    cats = Object.keys(m.ALL_CATEGORIES || m.CATEGORIES).length;
  } catch {}
  let mode = 'public';
  try { mode = require('./lib/sessions.js').getSettings().mode || 'public'; } catch {}
  return {
    version: packageVer,
    total, cats, mode,
    owner: String(config.ownerName || 'Owner'),
    prefix: String(config.prefix || '.'),
    link: String(config.previewUrl || '').replace(/^https?:\/\//, '').replace(/\/$/, ''),
  };
}

function renderWinterWordmark(cols, phase = 0) {
  const art = cols >= 68 ? NERO_ART : NERO_WORDMARK;
  const width = Math.max(...art.map((r) => [...r].length));
  const pad = ' '.repeat(Math.max(0, Math.floor((Math.min(cols, 80) - width) / 2)));
  return art.map((row) => `${pad}${gradientText(row, phase)}${pad}`);
}

function snowField(cols, height, flakes) {
  const width = Math.max(24, Math.min(cols - 4, 72));
  const grid = Array.from({ length: height }, () => Array(width).fill(' '));
  for (const fl of flakes) {
    fl.y += fl.speed;
    fl.x += fl.drift;
    if (fl.y >= height + 0.5) {
      fl.y = -0.5;
      fl.x = Math.random() * width;
      fl.ch = SNOW_CHARS[Math.floor(Math.random() * SNOW_CHARS.length)];
      fl.color = SNOW_COLORS[Math.floor(Math.random() * SNOW_COLORS.length)];
    }
    if (fl.x < 0) fl.x += width;
    if (fl.x >= width) fl.x -= width;
    const yy = Math.floor(fl.y);
    const xx = Math.floor(fl.x);
    if (yy >= 0 && yy < height && xx >= 0 && xx < width) grid[yy][xx] = chalk.hex(fl.color)(fl.ch);
  }
  const pad = ' '.repeat(Math.max(0, Math.floor((cols - width) / 2)));
  return grid.map((row) => `  ${pad}${row.join('')}${pad}`);
}

// Animasi winter: wordmark + salju turun + teks kecil Happy Winter (khusus terminal TTY).
async function playSnowAnimation(cols) {
  const height = Math.max(5, Math.min((process.stdout.rows || 24) - 13, 9));
  const width = Math.max(24, Math.min(cols - 4, 72));
  const flakes = Array.from({ length: Math.max(18, Math.floor(width / 3)) }, () => ({
    x: Math.random() * width,
    y: Math.random() * height - height,
    speed: 0.45 + Math.random() * 1.15,
    drift: (Math.random() - 0.5) * 0.14,
    ch: SNOW_CHARS[Math.floor(Math.random() * SNOW_CHARS.length)],
    color: SNOW_COLORS[Math.floor(Math.random() * SNOW_COLORS.length)],
  }));
  const frames = 12;
  for (let f = 0; f < frames; f++) {
    const artLines = renderWinterWordmark(cols, (f / frames) * 1.6);
    const lines = snowField(cols, height, flakes);
    process.stdout.write('\x1b[2J\x1b[H');
    process.stdout.write('\n');
    for (const line of artLines) process.stdout.write(`  ${line}\n`);
    const twinkle = f % 2 === 0 ? '#bfefff' : '#8fe8ff';
    process.stdout.write(`\n  ${chalk.hex(twinkle).dim('❄  Happy Winter  ❄')}   ${chalk.hex('#8fe8ff')('⛄ Winter Edition ⛄')}\n\n`);
    for (const line of lines) process.stdout.write(`${line}\n`);
    await winterSleep(95);
  }
  process.stdout.write('\x1b[2J\x1b[H');
}

async function printNeroBanner(waVersion = '') {
  if (neroBannerShown) return;
  neroBannerShown = true;
  const botName = String(config.botName || 'Nero-MD');
  const meta = bannerMeta();
  const version = meta.version;
  if (!process.stdout.isTTY || consoleUi.isPanelConsole) {
    console.log(`${botName}${version ? ` v${version}` : ''} | WA Web ${waVersion || '?'} | node ${process.versions.node} | ${process.platform}/${process.arch} | ❄ Happy Winter`);
    return;
  }
  try { console.clear(); } catch {}
  const cols = process.stdout.columns || 80;
  const hour = new Date().getHours();
  const greeting = hour < 4 ? 'Selamat malam' : hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang' : hour < 19 ? 'Selamat sore' : 'Selamat malam';
  if (cols >= 48) await playSnowAnimation(cols);
  try { console.clear(); } catch {}
  const ice = (hex, text) => chalk.hex(hex)(text);
  if (cols < 64) {
    console.log('');
    console.log(`  ${gradientText('NERO-MD')}`);
    console.log(`  ${chalk.hex('#bfefff').dim('❄  Happy Winter  ❄')}  ${ice('#8fe8ff', '⛄')}`);
    console.log(`  ${chalk.dim('WA Web')} ${ice('#d9f7ff', waVersion || '?')} ${chalk.dim('· node')} ${ice('#bfefff', process.versions.node)}`);
    if (meta.link) console.log(`  ${ice('#8fe8ff', meta.link)}`);
    console.log(`  ${chalk.hex('#8fe8ff').italic(greeting + ' — oleh NeroProject')}`);
    console.log('');
    return;
  }
  const heapMb = Math.round(process.memoryUsage().heapUsed / 1048576);
  const platformBits = cols >= 100
    ? `WA Web ${waVersion || '?'} • node ${process.versions.node} • ${process.platform}/${process.arch} • heap ${heapMb}MB • pid ${process.pid}`
    : `WA Web ${waVersion || '?'} • node ${process.versions.node} • ${process.platform}/${process.arch} • heap ${heapMb}MB`;
  console.log('');
  console.log(`  ${ice('#bfefff', WINTER_DIVIDER)}`);
  for (const row of renderWinterWordmark(cols)) console.log(`  ${row}`);
  console.log(`  ${chalk.hex('#bfefff').dim('❄  Happy Winter  ❄')}   ${ice('#8fe8ff', '⛄ Winter Edition ⛄')}   ${chalk.hex('#d9f7ff').dim('✧ Stay cozy & coding ✧')}`);
  console.log('');
  const rows = [
    `${ice('#ffffff', chalk.bold(botName))}${version ? ` ${ice('#9fefff', 'v' + version)}` : ''}  ${ice('#7fdcff', '❄')} ${ice('#d9f7ff', 'WhatsApp Bot · Multi-Device')}`,
    `${ice('#d9f7ff', platformBits)}`,
    `${ice('#8fe8ff', 'Owner')}: ${ice('#e8fbff', meta.owner)}  •  ${ice('#8fe8ff', 'Mode')}: ${ice('#e8fbff', meta.mode)}  •  ${ice('#8fe8ff', 'Prefix')}: ${ice('#e8fbff', meta.prefix)}`,
    `${ice('#8fe8ff', 'Fitur')}: ${ice('#e8fbff', meta.total || '-')} perintah · ${ice('#e8fbff', meta.cats || '-')} kategori${meta.link ? `  •  ${ice('#8fe8ff', meta.link)}` : ''}`,
    `${ice('#7fdcff', '❄')} ${chalk.hex('#9fcfe0')('downloader · group · tools · games · AI · RPG · store · sewa')}`,
  ];
  const inner = Math.max(...rows.map(visibleLen)) + 2;
  const border = (s) => chalk.hex('#5ec8e8')(s);
  console.log(`  ${border('╭' + '─'.repeat(inner) + '╮')}`);
  for (const row of rows) console.log(`  ${border('│')} ${padEndVisible(row, inner - 2)} ${border('│')}`);
  console.log(`  ${border('╰' + '─'.repeat(inner) + '╯')}`);
  console.log(`  ${ice('#9fe8ff', `☃ ${greeting}!`)} ${chalk.hex('#8fb8cc')('—')} ${chalk.hex('#bfefff').dim('❄ dibuat dengan semangat oleh NeroProject ❄')}`);
  console.log(`  ${chalk.hex('#bfefff').dim('❄  Happy Winter  ❄')}  ${chalk.hex('#8fb8cc')('•')}  ${ice('#8fe8ff', '⛄ Selamat menikmati musim dingin ⛄')}`);
  console.log('');
}

function printWinterNotice(title, lines, { icon = '❄', footer = '❄  Happy Winter  ❄' } = {}) {
  const ice = (hex, text) => chalk.hex(hex)(text);
  const cols = process.stdout.columns || 80;
  const cleanLines = lines.map((x) => String(x ?? ''));
  const titleText = `${icon} ${title}`;
  const maxContent = Math.max(visibleLen(titleText), ...cleanLines.map(visibleLen));
  const inner = Math.min(Math.max(28, maxContent + 4), Math.max(24, cols - 6));
  const border = (s2) => chalk.hex('#5ec8e8')(s2);
  console.log('');
  console.log(`  ${border('╭─〔 ')}${chalk.hex('#bff3ff').bold(titleText)}${border(' 〕' + '─'.repeat(Math.max(1, inner - 6 - visibleLen(titleText))) + '╮')}`);
  for (const line of cleanLines) {
    if (!line) {
      console.log(`  ${border('│')} ${' '.repeat(inner - 2)} ${border('│')}`);
      continue;
    }
    const content = padEndVisible(line, inner - 2);
    console.log(`  ${border('│')} ${content} ${border('│')}`);
  }
  console.log(`  ${border('╰' + '─'.repeat(inner) + '╯')}`);
  if (footer) console.log(`  ${chalk.hex('#bfefff').dim(footer)}`);
  console.log('');
}

function printUnregisteredCard() {
  const ice = (hex, text) => chalk.hex(hex)(text);
  const example = ice('#9fefff', chalk.bold('628123456789'));
  printWinterNotice('PAIRING BELUM TERDAFTAR', [
    ice('#d9f7ff', 'Nomor bot belum terhubung ke WhatsApp.'),
    '',
    ice('#bfefff', 'Ketik nomor bot di Console ini, contoh:'),
    `  ${example}  ${chalk.hex('#8fb8cc')('(tanpa + / 0 di depan)')}`,
    ice('#bfefff', 'lalu tekan Enter untuk mendapatkan kode pairing.'),
    '',
    chalk.hex('#8fb8cc').dim('Tips: isi config.botNumber agar kode diminta otomatis.'),
  ], { icon: '⛄' });
}

function printPairingCode(code, number = '') {
  const value = String(code || '').trim();
  const cols = process.stdout.columns || 80;
  const ice = (hex, text) => chalk.hex(hex)(text);
  const title = `❄ ${chalk.hex('#bff3ff').bold('KODE PAIRING')} ❄`;
  const numLine = number ? `${chalk.hex('#8fb8cc')('Nomor')}  ${ice('#e8fbff', '+' + number)}` : '';
  const codeLine = `${ice('#7fdcff', '❯')}  ${chalk.hex('#ffffff').bold(value)}  ${ice('#7fdcff', '❮')}`;
  const help1 = chalk.hex('#8fb8cc')('WhatsApp  ›  Perangkat tertaut  ›  Tautkan nomor');
  const help2 = chalk.hex('#8fb8cc')('Masukkan kode di atas, lalu tunggu sampai bot online.');
  const lines = [title, ...(numLine ? [numLine] : []), '', codeLine, '', help1, help2];
  const inner = Math.min(Math.max(30, ...lines.map(visibleLen)) + 4, Math.max(26, cols - 4));
  const border = (s2) => chalk.hex('#5ec8e8')(s2);
  console.log('');
  console.log(`  ${gradientText(String(config.botName || 'NERO-MD'))}`);
  console.log(`  ${border('╭' + '─'.repeat(inner) + '╮')}`);
  for (const line of lines) {
    if (!line) {
      console.log(`  ${border('│')}${' '.repeat(inner)}${border('│')}`);
      continue;
    }
    const content = line === codeLine ? padBothVisible(line, inner - 2) : padEndVisible(line, inner - 2);
    console.log(`  ${border('│')} ${content} ${border('│')}`);
  }
  console.log(`  ${border('╰' + '─'.repeat(inner) + '╯')}`);
  console.log(`  ${chalk.hex('#bfefff').dim('❄  Happy Winter  ❄')}`);
  console.log('');
}

const { handleMessage, clearGroupCache } = require('./lib/handler.js');
const sessions = require('./lib/sessions.js');
const { numberOf } = require('./lib/utils.js');
const msgCache = require('./lib/msg-cache.js');
const mediaCache = require('./lib/media-cache.js');
const rvoStore = require('./lib/rvo-store.js');
const soundSticker = require('./lib/sound-sticker.js');
const channelAutoJoin = require('./lib/channel-autojoin.js');
// Terima stiker bersuara (envelope field 134) yang masuk — tanpa ini, Baileys
// membuang field tak dikenal dan stiker bersuara tampak kosong.
soundSticker.installDecoder();
const welcomeCard = require('./lib/welcome-card.js');

const makeWASocket = BAILEYS.default || BAILEYS.makeWASocket;
const { useMultiFileAuthState, DisconnectReason, fetchLatestWaWebVersion, fetchLatestBaileysVersion } = BAILEYS;

const AUTH_DIR = 'sessions/auth';
let status = 'starting';
let currentSock = null;
let lastIncoming = null; // pesan masuk terakhir (untuk probe diagnosa)
const KABUR = new Map(); // `${gid}:${jid}` -> [timestamp join]

// Ambil JID dari peserta (di fork ini bisa string atau objek).
function pidOf(p) {
  if (!p) return '';
  if (typeof p === 'string') return p;
  return p.id || p.jid || p.lid || p.pn || p.phoneNumber || '';
}
function labelOf(p) {
  if (p && typeof p === 'object') return p.notify || p.name || p.verifiedName || '';
  return '';
}

function toJid(x) {
  if (!x) return '';
  const s = String(x);
  if (s.includes('@')) return s;
  const d = s.replace(/\D/g, '');
  return d ? d + '@s.whatsapp.net' : '';
}

// Ambil foto profil dari beberapa kandidat JID (PN dulu, lalu id/lid).
async function getAvatar(sock, participant, fallbackJid) {
  const cands = [];
  if (participant && typeof participant === 'object') {
    if (participant.pn) cands.push(toJid(participant.pn));
    if (participant.phoneNumber) cands.push(toJid(participant.phoneNumber));
    if (participant.id) cands.push(String(participant.id));
    if (participant.jid) cands.push(String(participant.jid));
    if (participant.lid) cands.push(String(participant.lid));
  }
  if (fallbackJid) cands.push(String(fallbackJid));
  // Kalau cuma ada LID, coba tukar ke nomor (PN) lewat socket.
  try {
    if (participant && !participant.pn && !participant.phoneNumber && participant.lid && typeof sock.getPNForLID === 'function') {
      const pn = await sock.getPNForLID(participant.lid);
      if (pn) cands.push(String(pn));
    }
  } catch {}
  const seen = new Set();
  for (const c of cands) {
    if (!c || seen.has(c)) continue;
    seen.add(c);
    for (const type of ['image', 'preview']) {
      try {
        // Arg ke-4 (tcToken) penting: PP yang privasinya dibatasi butuh token ini.
        const url = await sock.profilePictureUrl(c, type, 5000, true);
        if (!url) continue;
        const r = await fetch(url, { headers: { 'user-agent': 'WhatsApp/2.24.1' }, signal: AbortSignal.timeout(8000) });
        if (!r.ok) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 200) continue;
        const hex = buf.subarray(0, 4).toString('hex');
        const ok = hex.startsWith('ffd8') || hex.startsWith('89504e47') || hex.startsWith('52494646') || hex.startsWith('47494638');
        if (!ok) continue;
        const mime = hex.startsWith('89504e47') ? 'image/png' : hex.startsWith('47494638') ? 'image/gif' : hex.startsWith('52494646') ? 'image/webp' : 'image/jpeg';
        return `data:${mime};base64,` + buf.toString('base64');
      } catch (e) {
        // coba berikutnya
      }
    }
  }
  return null;
}

// Kirim kartu welcome/goodbye (gambar) + caption mention.
async function sendMemberCard(sock, { id, g, jid, num, kind, groupName, memberCount, date, time, memberLabel, participant }) {
  const isWelcome = kind === 'welcome';
  const custom = (isWelcome ? g.welcomeText : g.goodbyeText) || '';
  const clean = custom.replace(/@user/g, '@' + num).trim();
  const avatar = await getAvatar(sock, participant, jid);
  if (!avatar) console.log('[welcome] PP tidak ditemukan untuk', jid);
  const cap = `${isWelcome ? '👋 *Selamat datang*' : '👋 *Selamat tinggal*'} @${num}`;
  try {
    const img = await welcomeCard.renderWelcomeCard({
      kind, groupName, memberLabel: memberLabel || `@${num}`, message: clean,
      memberCount, date, time, avatar,
    });
    await sock.sendMessage(id, { image: img, caption: cap, mentions: [jid] });
  } catch (e) {
      logWarn(`welcome-card gagal, fallback teks: ${e?.message || e}`);
    const text = clean || (isWelcome ? 'Selamat datang @user di grup ini!' : 'Selamat tinggal @user, sampai jumpa!');
    await sock.sendMessage(id, { text: text.replace(/@user/g, '@' + num), mentions: [jid] }).catch(() => {});
  }
}

// Halaman status kecil di port panel + port server tambahan (5676).
// Read-only: tidak pernah menyajikan file, vault, atau ID channel.
const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

function statusHandler() {
  return async (req, res) => {
    const method = String(req.method || 'GET').toUpperCase();
    let pathname = '/';
    try { pathname = new URL(req.url || '/', 'http://localhost').pathname; } catch {}


    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
      res.end('Method Not Allowed');
      return;
    }
    if (pathname === '/channels' || pathname === '/channels.json' || pathname === '/v1/channels') {
      // Daftar channel GLOBAL read-only. Hanya server developer yang punya
      // daftar global; instance public tidak menyajikan endpoint ini.
      if (String(config.channelMode || 'public').toLowerCase() === 'public') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Not Found');
        return;
      }
      let channels = [];
      let updatedAt = null;
      try {
        const vault = require('./lib/channel-vault.js');
        channels = vault.jids();
        updatedAt = vault.updatedAt();
      } catch {}
      const body = JSON.stringify({ ok: true, count: channels.length, updatedAt, channels });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=30',
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(method === 'HEAD' ? '' : body);
      return;
    }
    if (pathname === '/health' || pathname === '/status.json') {
      const body = JSON.stringify({ ok: status === 'online', bot: config.botName, status });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(method === 'HEAD' ? '' : body);
      return;
    }
    if (pathname !== '/' && pathname !== '/index.html') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('Not Found');
      return;
    }
    const body = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(config.botName)}</title></head><body><h1>${escapeHtml(config.botName)}</h1><p>Status: ${escapeHtml(status)}</p></body></html>`;
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(method === 'HEAD' ? '' : body);
  };
}

function startStatusServer(port, label) {
  const server = http.createServer(statusHandler());
  server.on('error', (e) => {
    logWarn(`Server status ${label} port ${port} gagal: ${e?.code || e?.message || e}`);
  });
  server.listen(port, '0.0.0.0', () => console.log(`[WEB] ${label} berjalan di port ${port}`));
  return server;
}
startStatusServer(Number(config.port), 'panel');
// Aset berat (video karakter GFX Anime, data Alkitab/Qur'an) diunduh diam-diam
// bila tidak ikut di build public (config.bratApiUrl terisi).
try { require('./lib/assets-remote').prefetchAssets(); } catch {}
const extraStatusPort = Number(config.channelServerPort || 0);
if (extraStatusPort && extraStatusPort !== Number(config.port)) {
  startStatusServer(extraStatusPort, 'server');
}

async function getWaVersion() {
  // Versi WA Web terbaru, kalau gagal pakai versi bawaan Baileys
  try {
    const { version } = await fetchLatestWaWebVersion({ timeout: 10000 });
    return version;
  } catch {
    const { version } = await fetchLatestBaileysVersion();
    return version;
  }
}

// Minta kode pairing untuk nomor bot. Dipanggil dari config.botNumber atau dari ketikan di Console.
async function requestPairing(input) {
  const number = String(input).replace(/\D/g, '');
  if (!/^[1-9]\d{7,14}$/.test(number)) {
    logWarn(`Nomor tidak valid. Format: 628xxxxxxxxxx (tanpa + dan tanpa 0 di depan).`);
    return;
  }
  if (!currentSock) {
    logWarn('Koneksi belum siap, tunggu sebentar lalu ketik nomor lagi.');
    return;
  }
  if (currentSock.authState.creds.registered) {
    printWinterNotice('SUDAH TERDAFTAR', [chalk.hex('#d9f7ff')('Bot sudah terdaftar di WhatsApp — tidak perlu pairing.')], { icon: '✅', footer: '❄  Happy Winter  ❄' });
    return;
  }
  try {
    consoleUi.spinner.start(`Meminta kode pairing untuk +${number}`);
    consoleUi.setTitle(`❄ ${config.botName || 'Nero-MD'} · pairing +${number}`);
    console.log(`[PAIR] Meminta kode pairing untuk +${number}…`);
    const code = await currentSock.requestPairingCode(number);
    status = 'menunggu pairing';
    consoleUi.spinner.stop();
    printPairingCode(code, number);
    consoleUi.setTitle(`❄ ${config.botName || 'Nero-MD'} · menunggu pairing`);
  } catch (err) {
    consoleUi.spinner.stop();
    logError(`Gagal minta kode pairing: ${err?.message || err}`);
  }
}

// Input Console: ketik nomor bot (atau "pair 628...") untuk minta kode pairing
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const input = line.trim().replace(/^pair\s+/i, '');
  if (input) requestPairing(input);
});

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const version = await getWaVersion();
  await printNeroBanner(version.join('.'));
  if (parseInt(String(process.versions.node).split('.')[0], 10) < 22) {
    logWarn(`Node ${process.versions.node} < 22 — bot tidak akan berjalan 100%. Gunakan Node 22 LTS.`);
  }
  consoleUi.setTitle(`❄ ${config.botName || 'Nero-MD'} · menyambung…`);
  consoleUi.spinner.start('Menyambungkan ke WhatsApp');

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    printBanner: false,
    printQRInTerminal: false,
    browser: ['Ubuntu', 'Chrome', '20.0.04'],
  });
  currentSock = sock;
  globalThis.__nokosSock = sock;
  globalThis.__NERO_MAIN_SOCK__ = sock;
  try { rvoStore.attachSocket(sock); } catch {}

  sock.ev.on('creds.update', saveCreds);

  // CALL ZAPO dinonaktifkan — kembali ke voipcall default (chama-caller + call-greeting.mp3)


  // AutoACC: setujui otomatis join request grup yang mengaktifkan .autoacc on.
  sock.ev.on('group.join-request', (update) => {
    require('./lib/autoacc.js').handleJoinRequest(sock, update).catch((e) => logWarn(`autoacc: ${e?.message || e}`));
  });

  // STATUS HD (.swhd): kumpulkan kontak + privasi status akun untuk statusJidList.
  const statusHd = require('./lib/status-hd');
  sock.ev.on('contacts.upsert', (cs) => { try { statusHd.rememberContacts(cs); } catch {} });
  sock.ev.on('contacts.update', (cs) => { try { statusHd.rememberContacts(cs); } catch {} });
  sock.ev.on('contacts.set', (o) => { try { statusHd.rememberContacts(o && o.contacts); } catch {} });
  sock.ev.on('messaging-history.set', (o) => { try { statusHd.rememberContacts(o && o.contacts); } catch {} });
  sock.ev.on('settings.update', (u) => { try { if (u && u.setting === 'statusPrivacy') statusHd.rememberStatusPrivacy(u.value); } catch {} });

  // NOKOS: watcher OTP & top up otomatis (poll hemat kuota, tiap 1.5 dtk).
  if (!globalThis.__nokosTicker) {
    globalThis.__nokosTicker = true;
    const nokosTick = () => {
      try {
        const s = globalThis.__nokosSock || currentSock;
        if (s) require('./lib/case/nokos-shop.js').tick(s).catch(() => {});
      } catch {}
    };
    const iv = setInterval(nokosTick, 1500);
    if (iv.unref) iv.unref();
    setTimeout(nokosTick, 4000);
  }

  // CHANNEL: sync daftar global/lokal berkala (senyap, hanya channel baru).
  // Mode public mengambil daftar global read-only dari feed internal.
  if (!globalThis.__channelTicker) {
    globalThis.__channelTicker = true;
    const channelTick = () => {
      try {
        const s = currentSock;
        if (s) channelAutoJoin.joinAll(s).catch(() => {});
      } catch {}
    };
    const every = Math.max(60000, Number(config.channelSyncIntervalMs) || 600000);
    const iv = setInterval(channelTick, every);
    if (iv.unref) iv.unref();
  }

  // SEWA: checker pengingat + kadaluarsa tiap menit (sekali per proses).
  if (!globalThis.__sewaTicker) {
    globalThis.__sewaTicker = true;
    const sewaTick = () => { try { require('./lib/case/sewa.js').tick(sock).catch(() => {}); } catch {} };
    const iv = setInterval(sewaTick, 60000);
    if (iv.unref) iv.unref();
    setTimeout(sewaTick, 15000);
  }

  const wasRegistered = !!sock.authState.creds.registered;

  if (!sock.authState.creds.registered) {
    if (config.botNumber) {
      setTimeout(() => requestPairing(config.botNumber), 3000);
    } else {
      consoleUi.spinner.stop();
      printUnregisteredCard();
      consoleUi.setTitle(`❄ ${config.botName || 'Nero-MD'} · menunggu nomor`);
    }
  }

  sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
    if (connection === 'open') {
      status = 'online';
      consoleUi.spinner.stop();
      consoleUi.setTitle(`❄ ${config.botName || 'Nero-MD'} · online`);
      const justPaired = !wasRegistered && !!sock.authState.creds.registered;
      console.log(`[CONN] ${config.botName} TERHUBUNG ke WhatsApp (status: online)`);
      if (justPaired) console.log('[PAIR] Pairing berhasil — bot terdaftar & siap dipakai.');
      // AUTO JOIN CHANNEL: senyap, tanpa pesan/notifikasi ke chat maupun channel.
      setTimeout(() => { channelAutoJoin.joinAll(sock).catch(() => {}); }, 1500);
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      consoleUi.spinner.stop();
      if (code === DisconnectReason.loggedOut) {
        status = 'logged out';
        consoleUi.setTitle(`❄ ${config.botName || 'Nero-MD'} · keluar`);
        printWinterNotice('PERANGKAT DIKELUARKAN', [chalk.hex('#d9f7ff')('Perangkat dikeluarkan dari WhatsApp.'), chalk.hex('#bfefff')('Hapus folder auth lalu restart untuk pairing ulang.')], { icon: '⛄' });
        return;
      }
      status = 'menyambung ulang';
      consoleUi.setTitle(`❄ ${config.botName || 'Nero-MD'} · menyambung ulang…`);
      console.log(`[RECONNECT] Koneksi terputus (kode ${code}) — mencoba lagi…`);
      setTimeout(() => startBot().catch((e) => logSevere(`Gagal start ulang: ${e?.message || e}`)), 3000);
    }
  });

  // ── AUTO-ANGKAT TELEPON (baileys-voip resmi WhiskeySockets + node-datachannel) ──
  // Pakai socket @japofc yang sama (tanpa sesi kedua). Relay media lewat
  // node-datachannel (libdatachannel), audio sapaan diputar player Discord-style,
  // lalu hangup otomatis setelah audio selesai (config.callHangupAfterAudio).
  let callsAttached = false;
  sock.ev.on('connection.update', async ({ connection }) => {
    if (connection !== 'open' || callsAttached) return;
    callsAttached = true;
    if (config.autoAnswerCall === false) return;
    try {
      const greetPath = path.resolve('assets', 'call-greeting.mp3');
      const menuVoicePath = path.resolve('assets', 'menu-voice.ogg');
      const audioSource = fs.existsSync(greetPath) ? greetPath : fs.existsSync(menuVoicePath) ? menuVoicePath : 'silence';
      const V = await import('baileys-voip');
      const { createCallManager, createAudioPlayer, createAudioResource, entersState, CallStatus, AudioPlayerStatus, createNodeDatachannelDialer } = V;
      const calls = createCallManager(sock, { dialRelay: createNodeDatachannelDialer() });
      globalThis.__NERO_CALLS__ = calls;
      globalThis.__NERO_CALLMGR__ = { calls, createAudioPlayer, createAudioResource, entersState, CallStatus, AudioPlayerStatus };
      calls.on('error', (e) => console.error('[CALLMGR] error:', e?.stack || e?.message || e));
      calls.ready.then(() => console.log('[CALLMGR] engine WASM siap')).catch((e) => console.error('[CALLMGR] engine gagal:', e?.stack || e?.message || e));
      console.log(`[CALLMGR] baileys-voip aktif (dialer node-datachannel) — hookCall=${typeof sock.setCallStanzaHandler} getStatus=${typeof sock.getStatus} wsOn=${typeof sock.ws?.on} isOpen=${sock.ws?.isOpen} readyState=${sock.ws?.readyState}`);
      try {
        const _origUnexp = sock.onUnexpectedError;
        sock.onUnexpectedError = (err, msg) => { console.error(`[CALLMGR-ERR] ${msg}: ${err?.stack || err?.message || err}`); if (typeof _origUnexp === 'function') { try { return _origUnexp.call(sock, err, msg); } catch {} } };
        sock.ws.on('CB:call', (node) => console.log(`[CALLTAP] CB:call from=${node?.attrs?.from || '-'} id=${node?.attrs?.id || '-'} children=${Array.isArray(node?.content) ? node.content.map(c => c?.tag).join(',') : '-'}`));
        console.log('[CALLTAP] listener CB:call terpasang');
      } catch (e) { console.error('[CALLTAP] gagal pasang:', e?.message || e); }
      globalThis.__NERO_GROUP_OFFERS__ = globalThis.__NERO_GROUP_OFFERS__ || new Map();
      calls.on('groupCallNotice', (n) => console.log(`[CALLMGR] groupCallNotice id=${n?.callId} group=${n?.from}`));
      calls.on('incoming', async (offer) => {
        console.log(`[CALLMGR] panggilan masuk id=${offer.id} group=${!!offer.isGroup} video=${!!offer.isVideo} groupJid=${offer.groupJid || '-'}`);
        if (offer.isGroup) {
          const g = offer.groupJid || '';
          globalThis.__NERO_GROUP_OFFERS__.set(offer.id, { offer, groupJid: g, at: Date.now() });
          console.log(`[CALLMGR] offer grup disimpan (${g}) — menunggu perintah .joincall`);
          return;
        }
        let call;
        try {
          call = await offer.accept();
          await entersState(call, CallStatus.Active, 30000);
          console.log(`[CALLMGR] call ACTIVE id=${call.id} — memutar ${path.basename(audioSource)}`);
          const player = createAudioPlayer();
          call.subscribe(player);
          player.play(createAudioResource(audioSource));
          if (config.callHangupAfterAudio !== false) {
            player.on(AudioPlayerStatus.Idle, () => {
              console.log('[CALLMGR] sapaan selesai → hangup');
              try { call.hangup(); } catch {}
            });
          }
          call.on('stateChange', (from, to) => console.log(`[CALLMGR] state ${from?.status} → ${to?.status}`));
          call.on('error', (err) => console.error('[CALLMGR] call error:', err?.message || err));
        } catch (e) {
          console.error('[CALLMGR] gagal angkat panggilan:', e?.message || e);
          try { await call?.hangup(); } catch {}
        }
      });
    } catch (e) {
      logWarn(`[CALLMGR] gagal memuat baileys-voip (bot tetap jalan tanpa auto-answer): ${e?.message || e}`);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    // DEBUG: log setiap pesan yang masuk supaya kelihatan apakah event-nya jalan.
    for (const m of messages) {
      if (!m.key?.fromMe) lastIncoming = m;
    }
    // Terima 'notify' (pesan live) DAN 'append' (pesan offline/sinkron yang masuk
    // saat bot baru tersambung). Tanpa ini, pesan yang dikirim saat bot belum
    // siap / dari HP sendiri akan diabaikan.
    if (type !== 'notify' && type !== 'append') return;
    for (const msg of messages) {
      try {
        try { statusHd.rememberMsg(msg); } catch {}
        if (msg?.key?.remoteJid?.endsWith('@g.us')) msgCache.remember(msg);
        // Ingat media (gambar/audio) per chat untuk fitur yang butuh media
        // (mis. stickeraudio) — tidak bergantung urutan/penamaan pengirim.
        if (msg?.key?.remoteJid) mediaCache.remember(msg.key.remoteJid, msg);
        // Placeholder kosong (mis. view_once_unavailable_fanout): minta HP utama
        // mengirim ulang isi aslinya (placeholder resend PDO). Fork sengaja tidak
        // melakukannya otomatis untuk tipe VO, jadi kita picu sendiri.
        if (!msg?.message && msg?.key?.id && typeof sock.requestPlaceholderResend === 'function') {
          const cleanKey = { remoteJid: msg.key.remoteJid, fromMe: !!msg.key.fromMe, id: msg.key.id, participant: msg.key.participant };
          sock.requestPlaceholderResend(cleanKey, { key: msg.key, messageTimestamp: msg.messageTimestamp, pushName: msg.pushName, participant: msg.participant })
            .catch((e) => logWarn(`placeholder resend gagal id=${msg.key.id}: ${e?.message || e}`));
        }
        // Rekam payload view-once/media ke store memori ala Hoshino (.rvo).
        try { rvoStore.rememberMessage(msg); } catch {}
        await handleMessage(sock, msg);
      } catch (err) {
        logWarn(`Pesan gagal diproses: ${err?.message || err}`);
      }
    }
  });

  // ANTI EDIT / ANTI HAPUS: pantau perubahan pesan grup.
  sock.ev.on('messages.update', async (updates) => {
    // Konten placeholder yang muncul belakangan (resend HP utama) — rekam untuk .rvo.
    for (const u of updates || []) {
      try { rvoStore.rememberUpdate(u); } catch {}
    }
    for (const u of updates || []) {
      try {
        const grp = u.key?.remoteJid;
        if (!grp || !grp.endsWith('@g.us')) continue;
        const g = sessions.getGroup(grp);
        if (!g.antiapus && !g.antiedit) continue;
        const old = msgCache.recall(u.key.id);
        if (!old || old.group !== grp) continue;
        const proto = u.update?.message?.protocolMessage;
        const newMsg = u.update?.message;
        if (proto && proto.type === 0 && g.antiapus) {
          await sock.sendMessage(grp, {
            text: `🗑️ *Pesan dihapus* oleh @${numberOf(old.sender)}:\n\n${old.text || '_(' + (old.kind || 'media') + ')_'}`,
            mentions: [old.sender],
          });
          msgCache.forget(u.key.id);
        } else if (proto && proto.type === 14 && g.antiedit) {
          const edited = proto.editedMessage?.conversation || proto.editedMessage?.extendedTextMessage?.text || '';
          await sock.sendMessage(grp, {
            text: `✏️ *Pesan diedit* oleh @${numberOf(old.sender)}:\n*Sebelum:* ${old.text || '-'}\n*Sesudah:* ${edited || '-'}`,
            mentions: [old.sender],
          });
        } else if (newMsg && !proto && g.antiedit) {
          const edited = newMsg.conversation || newMsg.extendedTextMessage?.text || '';
          if (edited && edited !== old.text) {
            await sock.sendMessage(grp, {
              text: `✏️ *Pesan diedit* oleh @${numberOf(old.sender)}:\n*Sebelum:* ${old.text || '-'}\n*Sesudah:* ${edited}`,
              mentions: [old.sender],
            });
            old.text = edited;
          }
        }
      } catch {}
    }
  });

  // NOTIFIKASI BUKA/TUTUP GRUP (notifopengroup / notifclosegroup).
  sock.ev.on('groups.update', async (updates) => {
    try { await require('./lib/case/group-extra.js').onGroupsUpdate(sock, updates); } catch {}
  });

  // ANGKAT/KELUAR: antikabur + welcome/goodbye (kartu gambar).
  sock.ev.on('group-participants.update', async (upd) => {
    try {
      const { id, participants, action } = upd || {};
      if (!id || !participants || !participants.length) return;
      clearGroupCache(id); // status admin bisa berubah
      try { await require('./lib/case/group-extra.js').onParticipantUpdate(sock, upd); } catch {}
      // SEWA: lock-join grup tersewa (tendang member baru, owner dikecualikan).
      try { await require('./lib/case/sewa.js').checkLockjoin(sock, id, action, participants); } catch {}
      const g = sessions.getGroup(id);
      const gm = await sock.groupMetadata(id).catch(() => null);
      const groupName = (gm && gm.subject) || 'Grup';
      const memberCount = (gm && gm.participants && gm.participants.length) || 0;
      const now = new Date();
      const date = now.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      const time = now.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false });

      for (const p of participants) {
        const jid = pidOf(p);
        if (!jid) continue;
        const num = numberOf(jid);
        if (action === 'add') {
          const key = `${id}:${jid}`;
          const ts = Date.now();
          const arr = (KABUR.get(key) || []).filter((t) => ts - t < 10 * 60 * 1000);
          arr.push(ts);
          KABUR.set(key, arr);
          if (g.antikabur && arr.length >= 3) {
            KABUR.delete(key);
            await sock.groupParticipantsUpdate(id, [jid], 'remove').catch(() => {});
            await sock.sendMessage(id, { text: `💡 @${num} dikeluarkan (keluar-masuk berulang).`, mentions: [jid] }).catch(() => {});
            continue;
          }
          if (g.welcome) {
            await sendMemberCard(sock, { id, g, jid, num, kind: 'welcome', groupName, memberCount, date, time, memberLabel: labelOf(p), participant: p });
          }
        } else if (action === 'remove') {
          if (g.goodbye) {
            await sendMemberCard(sock, { id, g, jid, num, kind: 'goodbye', groupName, memberCount, date, time, memberLabel: labelOf(p), participant: p });
          }
        }
      }
    } catch (e) {
      logWarn(`group-participants: ${e?.message || e}`);
    }
  });
}

// Banner dicetak di startBot() lewat printNeroBanner() (setelah versi WA diketahui).
startBot().catch((err) => logSevere(`Gagal start bot: ${err?.message || err}`));

// Jadwal buka/tutup grup (.setjadwalgc): cek tiap 30 detik.
setInterval(async () => {
  try {
    if (!currentSock) return;
    const hhmm = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta', hour12: false }).slice(0, 5);
    const settings = sessions.getSettings();
    for (const [jid, g] of Object.entries(settings.groups || {})) {
      if (!g || !g.openTime || !g.closeTime) continue;
      const shouldClose = hhmm >= g.closeTime || hhmm < g.openTime;
      const want = shouldClose ? 'announcement' : 'not_announcement';
      if (g._lastSet !== want) {
        try {
          await currentSock.groupSettingUpdate(jid, want);
          g._lastSet = want;
          sessions.saveSettings();
        } catch {}
      }
    }
  } catch {}
}, 30000);
