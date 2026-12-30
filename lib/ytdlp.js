// Helper yt-dlp (fallback YouTube saat Cobalt balas error.api.youtube.login / scraper mati).
const { execFile } = require('node:child_process');

const UA_DEFAULT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const BASE_ARGS = [
  '--no-playlist', '--no-warnings', '--no-progress',
  '--js-runtimes', 'node',
  '--remote-components', 'ejs:github',
];

function runYtDlp(args, timeout = 60000) {
  return new Promise((resolve) => {
    execFile('yt-dlp', [...BASE_ARGS, ...args], { timeout, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
      if (err) { console.log('[ytdlp] gagal:', String(err.message || err).slice(0, 160)); return resolve(null); }
      resolve(String(stdout || '').trim());
    });
  });
}

// Ambil URL media langsung (audio atau video progressive) + judul/durasi.
async function ytdlpGet(url, { audio = false, height = 720, ua = UA_DEFAULT } = {}) {
  const fmt = audio
    ? 'bestaudio[ext=m4a]/bestaudio'
    : `best[height<=${Math.min(1080, Number(height) || 720)}][ext=mp4]/best[ext=mp4]/best`;
  const out = await runYtDlp([
    '--user-agent', ua,
    '-f', fmt,
    '--print', '%(title)s',
    '--print', '%(duration)s',
    '--print', 'urls',
    url,
  ]);
  if (!out) return null;
  const lines = out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const mediaUrl = lines.find((l) => /^https?:\/\//i.test(l));
  if (!mediaUrl) return null;
  const title = lines[0] && !/^https?:\/\//i.test(lines[0]) ? lines[0] : 'YouTube';
  const duration = Number(lines[1]) || 0;
  const ext = audio
    ? (/mime=audio%2Fmp4|\.m4a(\?|$)/i.test(mediaUrl) ? 'm4a' : 'mp3')
    : 'mp4';
  return { url: mediaUrl, title, duration, ext };
}

async function ytdlpFetch(url, ua = UA_DEFAULT, timeoutMs = 180000) {
  const r = await fetch(url, {
    headers: { 'user-agent': ua, range: 'bytes=0-' },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!r.ok) throw new Error(`yt-dlp fetch HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (!buf.length) throw new Error('yt-dlp hasil kosong');
  return buf;
}

async function ytdlpDownload(url, { audio = false, height = 720, ua = UA_DEFAULT } = {}) {
  const info = await ytdlpGet(url, { audio, height, ua });
  if (!info) return null;
  const buf = await ytdlpFetch(info.url, ua);
  return { ...info, buf };
}

module.exports = { ytdlpGet, ytdlpDownload, ytdlpFetch, UA_DEFAULT };
