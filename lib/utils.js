const { spawn } = require('child_process');
// Baileys di-inject entry point (index.mjs) lewat globalThis.__BAILEYS__
// (@japofc/baileys ESM-only). Tanpa fallback paket resmi yang sudah dihapus.
const { downloadMediaMessage: _downloadMediaMessage } = globalThis.__BAILEYS__ || {};
async function downloadMediaMessage(...args) {
  if (typeof _downloadMediaMessage !== 'function') {
    throw new Error('Baileys belum siap (globalThis.__BAILEYS__). Jalankan bot lewat index.mjs.');
  }
  return _downloadMediaMessage(...args);
}

const numberOf = (jid = '') => String(jid).split('@')[0].split(':')[0];

function getText(msg) {
  const m = msg.message || {};
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    ''
  );
}

function getContext(msg) {
  const m = msg.message || {};
  return m.extendedTextMessage?.contextInfo || m.imageMessage?.contextInfo || m.videoMessage?.contextInfo || {};
}

function getQuotedText(msg) {
  const q = getContext(msg).quotedMessage;
  if (!q) return '';
  return q.conversation || q.extendedTextMessage?.text || q.imageMessage?.caption || q.videoMessage?.caption || '';
}

function getMentioned(msg) {
  return getContext(msg).mentionedJid || [];
}

// Pesan media yang dibalas (atau pesan media itu sendiri), siap untuk downloadMediaMessage
function getMediaTarget(msg, from) {
  const ctx = getContext(msg);
  if (ctx.quotedMessage) {
    return {
      key: { remoteJid: from, id: ctx.stanzaId, participant: ctx.participant, fromMe: false },
      message: ctx.quotedMessage,
    };
  }
  return msg;
}

function hasMedia(message = {}) {
  return ['imageMessage', 'videoMessage', 'stickerMessage', 'audioMessage'].find((k) => message[k]);
}

async function downloadMedia(sock, target) {
  return downloadMediaMessage(target, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage });
}

function uptime(sec) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return `${d} hari ${h} jam ${m} menit ${s} detik`;
}

function jakarta() {
  const d = new Date();
  const opts = { timeZone: 'Asia/Jakarta' };
  return {
    date: d.toLocaleDateString('id-ID', { ...opts, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    time: d.toLocaleTimeString('id-ID', { ...opts, hour12: false }),
    hour: Number(d.toLocaleString('en-US', { ...opts, hour: 'numeric', hour12: false })),
    weekday: d.toLocaleDateString('id-ID', { ...opts, weekday: 'long' }),
  };
}

// RAM dari /proc/meminfo (bytes)
function getRam() {
  try {
    const mem = require('fs').readFileSync('/proc/meminfo', 'utf8');
    const total = Number((mem.match(/MemTotal:\s+(\d+)/) || [])[1] || 0) * 1024;
    const avail = Number((mem.match(/MemAvailable:\s+(\d+)/) || [])[1] || 0) * 1024;
    return { total, used: Math.max(0, total - avail) };
  } catch {
    return { total: 0, used: 0 };
  }
}

// Disk dari statfs (bytes)
function getDisk(dir = '/') {
  try {
    const st = require('fs').statfsSync(dir);
    const total = st.blocks * st.bsize;
    const free = st.bfree * st.bsize;
    return { total, used: Math.max(0, total - free) };
  } catch {
    return { total: 0, used: 0 };
  }
}

const gb = (bytes) => `${(Number(bytes || 0) / 1024 ** 3).toFixed(2)}GB`;

// Progress bar teks, mis. [█░░░░░░░░░]
function bar(pct, len = 10) {
  const filled = Math.max(0, Math.min(len, Math.round((Number(pct || 0) / 100) * len)));
  return '█'.repeat(filled) + '░'.repeat(len - filled);
}

async function getJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function getBuffer(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

// Jalankan ffmpeg dengan input dari memori dan output ke memori
function ffmpegPipe(input, outArgs) {
  const args = ['-y', '-loglevel', 'error', '-i', 'pipe:0', ...outArgs, 'pipe:1'];
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', args);
    const out = [];
    let err = '';
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`ffmpeg gagal: ${err.slice(-200)}`))));
    p.stdin.on('error', () => {});
    p.stdin.end(input);
  });
}

module.exports = {
  numberOf, getText, getQuotedText, getMentioned, getContext,
  getMediaTarget, hasMedia, downloadMedia, uptime, jakarta, getJson, getBuffer,
  ffmpegPipe, getRam, getDisk, gb, bar,
};
