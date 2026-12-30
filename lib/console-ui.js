// Nero Console UI — tampilan log konsol bertema ice/winter.
//
// Fitur:
//  - Badge pil berwarna per kategori log + waktu WIB, satu baris rapi.
//  - Animasi hanya di terminal TTY: ketik untuk event penting (KONEKSI,
//    PAIRING, ERROR, ULANG), fade halus untuk log biasa, spinner saat bot
//    menyambung/menunggu.
//  - Penyaring log berisik: warning WASM yang tidak berbahaya, log emoji-db,
//    serta sisa log debug vo/vo-cache/musiccard. Aktifkan lewat
//    NERO_LOG_VERBOSE=1 atau config.consoleUi.verbose = true.
//  - Baris berawalan spasi/ANSI/box (banner, kartu notice, pairing) diteruskan
//    apa adanya supaya UI kartu tetap utuh.
'use strict';

const util = require('node:util');

// Console web panel (Pelican/Pterodactyl) punya TTY, tetapi setiap tulisan
// direkam sebagai log dan tidak mengerti \r / clear-line. Animasi spinner dan
// efek ketik di sana justru tercetak berulang, jadi animasi dimatikan.
const isPanelConsole = Boolean(
  process.env.P_SERVER_UUID ||
  process.env.PELICAN_SERVER_UUID ||
  process.env.PTERODACTYL_SERVER_UUID ||
  process.env.TERM === 'dumb'
);

const ANSI_RE = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
const stripAnsi = (s) => String(s).replace(ANSI_RE, '');
const visibleLen = (s) => [...stripAnsi(s)].reduce((w, ch) => w + (ch.codePointAt(0) > 0xffff ? 2 : 1), 0);

const BG = [5, 14, 22];
const BADGE_WIDTH = 13;

const TIME_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});
const timeWib = () => TIME_FMT.format(new Date());

const hexToRgb = (hex) => {
  const h = String(hex).replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mixBg = (rgb, alpha) => rgb.map((v, i) => Math.round(BG[i] + (v - BG[i]) * alpha));

let colorOn = true;
let animOn = false;
let verbose = false;
let installed = false;
let recordFn = null;

function fg(hex, text, { alpha = 1, bold = false, dim = false, italic = false, underline = false } = {}) {
  const str = String(text);
  if (!colorOn) return str;
  const [r, g, b] = mixBg(hexToRgb(hex), Math.max(0, Math.min(1, alpha)));
  const codes = [];
  if (bold) codes.push('1');
  if (dim) codes.push('2');
  if (italic) codes.push('3');
  if (underline) codes.push('4');
  codes.push(`38;2;${r};${g};${b}`);
  return `\x1b[${codes.join(';')}m${str}\x1b[0m`;
}

function pill(hex, text, alpha = 1) {
  const str = String(text);
  if (!colorOn) return `[${str.trim()}]`;
  const [r, g, b] = mixBg(hexToRgb(hex), Math.max(0, Math.min(1, alpha)));
  return `\x1b[1;38;2;4;18;28;48;2;${r};${g};${b}m${str}\x1b[0m`;
}

const STYLES = new Map();
const defStyle = (tags, icon, label, color, opt = {}) => {
  const style = { icon, label, color, hero: !!opt.hero, tone: opt.tone || 'info' };
  for (const t of [].concat(tags)) STYLES.set(String(t).toLowerCase(), style);
};

defStyle('conn', '◈', 'KONEKSI', '#5ee7ff', { hero: true });
defStyle('reconnect', '↻', 'ULANG', '#ffd166', { hero: true });
defStyle('pair', '✦', 'PAIRING', '#a7d8ff', { hero: true });
defStyle(['cmd', 'command'], '▶', 'CMD', '#7dffb2');
defStyle(['unknown', 'cmd_unknown'], '✧', 'CMD?', '#ffd166');
defStyle('error', '✖', 'ERROR', '#ff6b81', { hero: true, tone: 'error' });
defStyle(['error parah', 'fatal'], '☠', 'FATAL', '#ff3b5c', { hero: true, tone: 'error' });
defStyle(['peringatan', 'warn'], '⚠', 'WARN', '#ffd166', { tone: 'warn' });
defStyle(['voip', 'call'], '☎', 'PANGGILAN', '#c4a7ff');
defStyle(['vo', 'vo-cache', 'rvo'], '◉', 'VIEW-ONCE', '#66e6d3');
defStyle('musiccard', '♫', 'MUSIK', '#ff8ad8');
defStyle('participants', '♟', 'GRUP', '#9fb8ff');
defStyle(['welcome', 'goodbye'], '☃', 'WELCOME', '#9fe8ff');
defStyle(['aset', 'assets'], '⬇', 'ASET', '#8fe8ff');
defStyle('public-sc', '⇪', 'PUBLIC', '#8fe8ff');
defStyle(['channel', 'channel-check'], '✉', 'CHANNEL', '#8fe8ff');
defStyle('readme', '✉', 'README', '#8fe8ff');
defStyle('autoacc', '✦', 'AUTOACC', '#c4a7ff');
defStyle(['sewa', 'store', 'payment-notify'], '▣', 'LAYANAN', '#ffd166');
defStyle(['brat-api', 'brat', 'brataudio', 'bratstickeraudio'], '✦', 'BRAT', '#ff8ad8');
defStyle(['canvas', 'canvasvideo'], '▧', 'CANVAS', '#9fd8ff');
defStyle('toanime', '✿', 'ANIME', '#ff9de2');
defStyle('game', '♟', 'GAME', '#7dffb2');
defStyle('web', '▤', 'WEB', '#8fe8ff');
defStyle('wasm stderr', '⚙', 'WASM', '#ffd166', { tone: 'warn' });
defStyle('wasm stdout', '⚙', 'WASM', '#8fb8cc');
defStyle('log', '·', 'LOG', '#8fb8cc');
defStyle('info', '❄', 'INFO', '#8fe8ff');

const PALETTE = ['#8fe8ff', '#a7d8ff', '#c4a7ff', '#ff8ad8', '#7dffb2', '#ffd166', '#66e6d3', '#ff9f7a'];
const GLYPHS = ['◆', '◇', '❖', '✦', '✧', '⬥'];
const hashStr = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

function styleForTag(tag, level) {
  const key = String(tag || '').toLowerCase();
  if (!key) {
    if (level === 'error') return STYLES.get('error');
    if (level === 'warn') return STYLES.get('warn');
    return STYLES.get('info');
  }
  const baseKey = key.includes(':') ? key.slice(0, key.indexOf(':')) : key;
  let style = STYLES.get(key) || STYLES.get(baseKey);
  if (!style) {
    const h = hashStr(baseKey);
    style = {
      icon: GLYPHS[h % GLYPHS.length],
      label: baseKey.toUpperCase().slice(0, 9),
      color: PALETTE[h % PALETTE.length],
      hero: false,
      tone: 'info',
    };
  }
  if (level === 'error' && style.tone !== 'error') {
    return { ...style, color: '#ff6b81', tone: 'error', hero: true };
  }
  if (level === 'warn' && style.tone === 'info') {
    return { ...style, color: '#ffd166', tone: 'warn' };
  }
  return style;
}

const DEFAULT_RULES = [
  { re: /https?:\/\/[^\s]+/g, hex: '#7fdcff', underline: true },
  { re: /\bid=[A-Za-z0-9._:-]+/g, hex: '#6fa9c4', dim: true },
  { re: /(?:^|\s)\+\d{8,15}\b/g, hex: '#ffffff', bold: true },
  { re: /\b\d+(?:[.,]\d+)?\s?(?:KB|MB|GB|B|byte|dtk|detik|ms)\b/g, hex: '#ffffff', bold: true },
];

function stylize(text, baseHex, alpha, rules = []) {
  const str = String(text);
  if (!colorOn) return str;
  if (!str) return '';
  const all = [...rules, ...DEFAULT_RULES];
  let out = '';
  let pos = 0;
  while (pos < str.length) {
    let best = null;
    for (const rule of all) {
      rule.re.lastIndex = pos;
      const m = rule.re.exec(str);
      if (!m || !m[0].length) continue;
      if (!best || m.index < best.index || (m.index === best.index && m[0].length > best.match.length)) {
        best = { index: m.index, match: m[0], rule };
      }
    }
    if (!best || best.index >= str.length) {
      out += fg(baseHex, str.slice(pos), { alpha });
      break;
    }
    if (best.index > pos) out += fg(baseHex, str.slice(pos, best.index), { alpha });
    out += fg(best.rule.hex, best.match, {
      alpha,
      bold: !!best.rule.bold,
      dim: !!best.rule.dim,
      underline: !!best.rule.underline,
    });
    pos = best.index + best.match.length;
  }
  return out;
}

function styleMessage(meta, override, alpha = 1) {
  const text = override !== undefined ? override : meta.msg;
  if (!colorOn) return text;
  const base = meta.style.tone === 'error' ? '#ffb3bd' : meta.style.tone === 'warn' ? '#ffe6ad' : '#d9f7ff';
  if (meta.tagLower === 'cmd' || meta.tagLower === 'unknown') {
    const m = text.match(/^(\S+)\s+dari\s+(\S+)\s+di\s+(GRUP|PM)(?:\s+\|\s+([\s\S]*))?$/);
    if (m) {
      let out = fg('#ffffff', m[1], { alpha, bold: true });
      out += ` ${fg('#6ba7c2', 'dari', { alpha, dim: true })} ${fg('#ffd166', m[2], { alpha })}`;
      out += ` ${fg('#6ba7c2', 'di', { alpha, dim: true })} ${fg(m[3] === 'GRUP' ? '#7dffb2' : '#8fe8ff', m[3], { alpha, bold: true })}`;
      if (m[4]) out += `  ${fg(meta.style.color, '│', { alpha, dim: true })} ${fg('#bfefff', m[4], { alpha, dim: true })}`;
      return out;
    }
  }
  if (meta.tagLower === 'conn') {
    return stylize(text, base, alpha, [
      { re: /\bTERHUBUNG\b/g, hex: '#7dffb2', bold: true },
      { re: /\bonline\b/g, hex: '#7dffb2' },
      { re: /\bMemakai versi WA Web\b/g, hex: '#8fb8cc', dim: true },
    ]);
  }
  if (meta.tagLower === 'reconnect') {
    return stylize(text, base, alpha, [
      { re: /\bKoneksi terputus\b/g, hex: '#ffd166', bold: true },
      { re: /\(kode \d+\)/g, hex: '#ffb3bd' },
    ]);
  }
  return stylize(text, base, alpha);
}

function badge(style, alpha = 1) {
  if (!colorOn) return `[${style.label}]`;
  const raw = (` ${style.icon} ${style.label}`).padEnd(BADGE_WIDTH).slice(0, BADGE_WIDTH);
  return pill(style.color, raw, alpha);
}

function renderSingle(meta, alpha, msgText) {
  if (!colorOn) return `  ${meta.time} [${meta.style.label}] › ${msgText}`;
  const rail = fg(meta.style.color, '┃', { alpha, bold: true });
  const time = fg('#6ba7c2', meta.time, { alpha: alpha * 0.92 });
  const arrow = fg(meta.style.color, '›', { alpha: alpha * 0.65 });
  return `  ${rail} ${time} ${badge(meta.style, alpha)} ${arrow} ${styleMessage(meta, msgText, alpha)}`;
}

function renderFull(meta, alpha = 1) {
  const lines = meta.msg.split('\n');
  const first = renderSingle(meta, alpha, lines[0]);
  if (lines.length === 1) return first;
  const base = meta.style.tone === 'error' ? '#ffb3bd' : meta.style.tone === 'warn' ? '#ffe6ad' : '#bfefff';
  const cont = lines.slice(1).map((line) => {
    if (!line) return '';
    if (!colorOn) return `    ${line}`;
    return `  ${fg(meta.style.color, '┃', { alpha: alpha * 0.65 })} ${fg('#6ba7c2', '↳', { alpha })} ${fg(base, line, { alpha, dim: true })}`;
  });
  return [first, ...cont].join('\n');
}

// ── Filter log berisik ───────────────────────────────────────────────────────
const QUIET_RE = [
  /^\[WASM stderr\]\s*Blocking on the main thread is very dangerous/i,
  /^\[LOG\]\s*Emoji(?:\s*versions:|\s*DB loaded)/i,
  /^\[LOG\]\s*EmojiDB loaded/i,
  /^\[WARN\]\s*DUBLICATE ENTRY IN DB/i,
  /^\[vo\]\s/,
  /^\[vo-cache\]\s/,
  /^\[participants\]\s/,
  /^\[musiccard\]\s*(?:foto masuk tapi tidak ada sesi aktif|sesi dihapus|sesi dimulai|menghitung level|probe |frame \d|susun |selesai \d+ byte$)/i,
];

function shouldSilence(plain, level) {
  if (level === 'debug' && !verbose) return true;
  if (verbose) return false;
  const first = String(plain).split('\n', 1)[0];
  return QUIET_RE.some((re) => re.test(first));
}

function isPreformatted(raw, plain) {
  if (!plain.trim()) return true;
  if (/^[ \t]/.test(raw) || /^[ \t]/.test(plain)) return true;
  if (/^\s*\[[^\]]+\]/.test(plain)) return false;
  if (raw.includes('\x1b')) return true;
  if (plain.includes('\r')) return true;
  if (/[╭╮╰╯│─━┃]/.test(plain)) return true;
  return false;
}

// ── Antrean output + animasi ─────────────────────────────────────────────────
const out = (text) => { try { process.stdout.write(text); } catch {} };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let chain = Promise.resolve();
let pending = 0;
let animBusy = false;
let lastAnimEnd = 0;

function enqueue(task) {
  pending++;
  chain = chain
    .then(async () => {
      try { await task(); } catch {}
    })
    .finally(() => { pending--; });
  return chain;
}

function record(plain) {
  if (!recordFn) return;
  const text = stripAnsi(plain).replace(/\s+$/, '');
  if (!text) return;
  try { recordFn(text); } catch {}
}

const spinner = {
  timer: null,
  text: '',
  tick: 0,
  visible: false,
  pauseUntil: 0,
};

function clearSpinnerLine() {
  if (!spinner.visible) return;
  out('\r\x1b[2K');
  spinner.visible = false;
}

const SPIN_FRAMES = ['❄', '❅', '❆', '✦', '✧', '·'];
const SPIN_COLORS = ['#5ee7ff', '#8fe8ff', '#bfefff', '#a7d8ff'];

function drawSpinner() {
  if (!spinner.timer || animBusy || pending > 0) return;
  if (Date.now() < spinner.pauseUntil) return;
  const frame = SPIN_FRAMES[spinner.tick % SPIN_FRAMES.length];
  const color = SPIN_COLORS[spinner.tick % SPIN_COLORS.length];
  const dots = '.'.repeat(spinner.tick % 4);
  const line = colorOn
    ? `  ${fg(color, frame, { bold: true })} ${fg('#bfefff', spinner.text)}${fg('#5ee7ff', dots)}${' '.repeat(3 - dots.length)}`
    : `  ${frame} ${spinner.text}${dots}`;
  out(`\r\x1b[2K${line}`);
  spinner.visible = true;
  spinner.tick++;
}

spinner.start = (text) => {
  if (!animOn) return;
  spinner.text = String(text || '');
  spinner.pauseUntil = Date.now() + 80;
  if (!spinner.timer) {
    spinner.timer = setInterval(drawSpinner, 105);
    if (spinner.timer.unref) spinner.timer.unref();
  }
};

spinner.stop = () => {
  if (spinner.timer) {
    clearInterval(spinner.timer);
    spinner.timer = null;
  }
  clearSpinnerLine();
};

spinner.setText = (text) => { spinner.text = String(text || ''); };

async function animateTypewriter(meta, finalLine) {
  animBusy = true;
  clearSpinnerLine();
  const chars = [...meta.msg];
  const frames = Math.min(11, Math.max(4, Math.ceil(chars.length / 7)));
  const cursors = ['❄', '❅', '❆', '✦'];
  for (let i = 1; i <= frames; i++) {
    const n = Math.max(1, Math.ceil((chars.length * i) / frames));
    const partial = chars.slice(0, n).join('');
    const alpha = 0.62 + 0.38 * (i / frames);
    const cursor = fg(meta.style.color, cursors[i % cursors.length], { bold: true });
    out(`\r\x1b[2K${renderSingle(meta, alpha, partial)} ${cursor}`);
    await sleep(16);
  }
  await sleep(40);
  out(`\r\x1b[2K${finalLine}\n`);
  animBusy = false;
  lastAnimEnd = Date.now();
  spinner.pauseUntil = Date.now() + 180;
}

async function animateFade(meta, finalLine) {
  animBusy = true;
  clearSpinnerLine();
  out(`\r\x1b[2K${renderFull(meta, 0.42)}`);
  await sleep(22);
  out(`\r\x1b[2K${finalLine}\n`);
  animBusy = false;
  lastAnimEnd = Date.now();
  spinner.pauseUntil = Date.now() + 160;
}

function emitLog(meta) {
  enqueue(async () => {
    const finalLine = renderFull(meta, 1);
    const single = !meta.msg.includes('\n');
    const cols = process.stdout.columns || 80;
    const fits = single && visibleLen(finalLine) <= Math.max(20, cols - 2);
    if (animOn && single && fits && meta.style.hero && pending <= 3) {
      await animateTypewriter(meta, finalLine);
      return;
    }
    if (animOn && single && fits && !meta.style.hero && pending <= 1 && Date.now() - lastAnimEnd > 140) {
      await animateFade(meta, finalLine);
      return;
    }
    clearSpinnerLine();
    out(`${finalLine}\n`);
    spinner.pauseUntil = Date.now() + 160;
  });
}

function handle(level, args) {
  let raw;
  try {
    raw = util.format(...args);
  } catch {
    raw = args.map((a) => (typeof a === 'string' ? a : String(a))).join(' ');
  }
  if (raw == null) raw = '';
  raw = String(raw).replace(/\s+$/, '');
  const plain = stripAnsi(raw);

  if (shouldSilence(plain, level)) return;

  if (isPreformatted(raw, plain)) {
    if (plain.trim()) record(plain);
    enqueue(async () => {
      clearSpinnerLine();
      out(`${raw}\n`);
      spinner.pauseUntil = Date.now() + 180;
    });
    return;
  }

  const match = plain.match(/^\s*\[([^\]\r\n]{1,40})\]\s?([\s\S]*)$/);
  const tag = match ? match[1].trim() : '';
  const msg = (match ? match[2] : plain).replace(/\n+$/, '');
  const style = styleForTag(tag, level);
  const time = timeWib();
  const meta = {
    tag,
    tagLower: tag.toLowerCase(),
    time,
    style,
    msg,
    level,
  };
  record(`[${time}] ${plain}`);
  emitLog(meta);
}

function setTitle(title) {
  if (!process.stdout.isTTY || isPanelConsole) return;
  const clean = String(title || '').replace(/[\x07\x1b]/g, '').slice(0, 80);
  try { process.stdout.write(`\x1b]0;${clean}\x07`); } catch {}
}

function install(options = {}) {
  if (installed) return api;
  installed = true;
  colorOn = options.color !== false && process.env.NO_COLOR === undefined;
  animOn = !!(process.stdout.isTTY && !isPanelConsole && options.animations !== false && process.env.NERO_NO_ANIM !== '1');
  verbose = options.verbose === true || process.env.NERO_LOG_VERBOSE === '1';
  recordFn = typeof options.onRecord === 'function' ? options.onRecord : null;

  console.log = (...a) => handle('info', a);
  console.info = (...a) => handle('info', a);
  console.warn = (...a) => handle('warn', a);
  console.error = (...a) => handle('error', a);
  console.debug = (...a) => handle('debug', a);
  return api;
}

const api = { install, spinner, setTitle, stripAnsi, visibleLen, isVerbose: () => verbose, isPanelConsole };

module.exports = api;
