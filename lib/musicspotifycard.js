// Renderer MUSIC SPOTIFY CARD — kartu now-playing 720x1280 jadi MP4.
// Template: assets/musicspotifycard/template.html (adaptasi dari HTML user).
// Animasi (progress + equalizer) digerakkan rAF di Chromium, frame ditangkap
// CDP screencast real-time, lalu di-encode ffmpeg dengan audio asli.
// Durasi output = durasi audio persis.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const config = require('../config');

const TEMPLATE = path.join(__dirname, '..', 'assets', 'musicspotifycard', 'template.html');
const W = 720;
const H = 1280;

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: opts.timeout || 180000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        err.stdout = String(stdout || '');
        err.stderr = String(stderr || '');
        reject(err);
        return;
      }
      resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

async function probeAudio(file) {
  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration:format_tags', '-of', 'json', file,
  ]);
  const j = JSON.parse(stdout || '{}');
  const tags = {};
  for (const [k, v] of Object.entries(j.format?.tags || {})) tags[String(k).toLowerCase()] = String(v);
  const dur = Number(j.format?.duration);
  return { duration: Number.isFinite(dur) ? dur : 0, tags };
}

// Energi audio per jendela 100ms -> level equalizer 0..1.
async function computeLevels(audioFile, work, duration) {
  const rawFile = path.join(work, 'levels.raw');
  await run('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', audioFile, '-vn', '-ac', '1', '-ar', '44100',
    '-f', 'f32le', rawFile,
  ], { timeout: 300000 });
  const buf = fs.readFileSync(rawFile);
  const n = Math.floor(buf.length / 4);
  const win = 4410; // 100ms @44.1k
  const count = Math.max(1, Math.ceil(duration * 10) + 2);
  const levels = new Array(count).fill(0);
  for (let i = 0; i < count; i++) {
    const start = i * win;
    if (start >= n) break;
    const end = Math.min(n, start + win);
    let sum = 0;
    for (let k = start; k < end; k++) {
      const v = buf.readFloatLE(k * 4);
      sum += v * v;
    }
    const rms = Math.sqrt(sum / Math.max(1, end - start));
    levels[i] = Math.round(Math.min(1, rms * 4) * 1000) / 1000;
  }
  return levels;
}

function parseOptions(text = '', tags = {}) {
  const opts = {
    title: '',
    artist: '',
    device: 'iPhone',
    volume: 0.93,
  };
  const raw = String(text || '').trim();
  const parts = raw ? raw.split(/\s*\|\s*|\n/).map((s) => s.trim()).filter(Boolean) : [];
  const kv = {};
  const positional = [];
  for (const part of parts) {
    const m = part.match(/^([A-Za-z_]+)\s*=\s*(.+)$/);
    if (m) kv[m[1].toLowerCase()] = m[2].trim();
    else positional.push(part);
  }
  if (positional[0]) opts.title = positional[0];
  if (positional[1]) opts.artist = positional[1];
  if (positional[2]) opts.device = positional[2];
  const alias = (obj, names) => {
    for (const n of names) if (obj[n]) return obj[n];
    return '';
  };
  opts.title = alias(kv, ['title', 'judul']) || opts.title;
  opts.artist = alias(kv, ['artist', 'artis', 'penyanyi']) || opts.artist;
  opts.device = alias(kv, ['device', 'perangkat']) || opts.device;
  const volRaw = alias(kv, ['vol', 'volume']);
  if (volRaw) {
    const v = Number(String(volRaw).replace('%', ''));
    if (Number.isFinite(v)) opts.volume = v > 1 ? v / 100 : v;
  }
  opts.volume = Math.min(1, Math.max(0, Number(opts.volume) || 0));
  if (!opts.title) opts.title = tags.title || 'Unknown Title';
  if (!opts.artist) opts.artist = tags.artist || tags.creator || 'Unknown Artist';
  if (!opts.device) opts.device = 'iPhone';
  return opts;
}

function buildHtml(opts, levels) {
  const tpl = fs.readFileSync(TEMPLATE, 'utf8');
  return tpl
    .replaceAll('__OPTS_JSON__', JSON.stringify(opts))
    .replaceAll('__LEVELS_JSON__', JSON.stringify(levels));
}

async function renderMusicCard({ audioBuf, coverBuf, text = '', log = () => {} } = {}) {
  if (!Buffer.isBuffer(audioBuf) || !audioBuf.length) throw new Error('Audio tidak valid');
  if (!Buffer.isBuffer(coverBuf) || !coverBuf.length) throw new Error('Gambar tidak valid');
  const cfg = config.musicCard || {};
  const maxDur = Math.max(10, Number(cfg.maxDurationSec) || 600);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nero-musiccard-'));
  const shotsDir = path.join(work, 'shots');
  const selDir = path.join(work, 'sel');
  fs.mkdirSync(shotsDir, { recursive: true });
  fs.mkdirSync(selDir, { recursive: true });
  const audioFile = path.join(work, 'input.audio');
  const outFile = path.join(work, 'out.mp4');
  let browser = null;
  try {
    fs.writeFileSync(audioFile, audioBuf);
    const info = await probeAudio(audioFile);
    if (!info.duration || info.duration < 1) throw new Error('Durasi audio tidak terbaca. Coba MP3 lain.');
    if (info.duration > maxDur + 0.05) throw new Error(`Durasi audio ${info.duration.toFixed(1)} dtk melebihi batas ${maxDur} dtk.`);
    const opts = parseOptions(text, info.tags);
    opts.duration = info.duration;
    opts.playing = true;

    const sharp = require('sharp');
    const coverJpg = await sharp(coverBuf).rotate().resize(1080, 1080, { fit: 'cover' }).jpeg({ quality: 88 }).toBuffer();
    fs.writeFileSync(path.join(work, 'cover.jpg'), coverJpg);

    log('menghitung level equalizer…');
    const levels = await computeLevels(audioFile, work, info.duration);
    fs.writeFileSync(path.join(work, 'index.html'), buildHtml(opts, levels));

    const fps = info.duration <= 90 ? 20 : 12;
    log(`probe ${info.duration.toFixed(2)}s -> 720x1280@${fps} (judul: ${opts.title})`);

    const { launchBrowser } = require('./chrome-launch');
    browser = await launchBrowser([
        '--font-render-hinting=none', '--autoplay-policy=no-user-gesture-required',
        '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      ]);
    const page = await browser.newPage();
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
    await page.goto('file://' + path.join(work, 'index.html'), { waitUntil: 'load', timeout: 30000 });
    await page.evaluate(() => window.__ready);

    // Render frame-per-frame: tiap frame digambar utuh lalu di-screenshot,
    // jadi tidak ada tearing seperti screencast pada canvas 2D.
    const total = Math.max(1, Math.round(info.duration * fps));
    for (let i = 0; i < total; i++) {
      const t = i / fps;
      const li = Math.min(levels.length - 1, Math.floor(t * 10));
      const lvNext = levels[Math.min(levels.length - 1, li + 1)] || 0;
      const lv = (levels[li] || 0) + (lvNext - (levels[li] || 0)) * ((t * 10) % 1);
      await page.evaluate((ms, l) => window.__setFrame(ms, l), Math.round(t * 1000), lv);
      const shot = await page.screenshot({ type: 'jpeg', quality: 88 });
      fs.writeFileSync(path.join(selDir, `f_${String(i + 1).padStart(6, '0')}.jpg`), shot);
      if (i % 90 === 0) log(`frame ${i}/${total}`);
    }
    log(`susun ${total} frame output`);
    const encTimeout = Math.max(300000, Math.min(1800000, Math.round(info.duration * 2000)));
    await run('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-framerate', String(fps), '-i', path.join(selDir, 'f_%06d.jpg'),
      '-i', audioFile,
      '-map', '0:v:0', '-map', '1:a:0',
      '-vf', `scale=${W}:${H}:flags=lanczos`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k',
      '-t', String(info.duration),
      '-movflags', '+faststart',
      outFile,
    ], { timeout: encTimeout });
    const outBuf = fs.readFileSync(outFile);
    if (!outBuf.length) throw new Error('Hasil video kosong');
    log(`selesai ${outBuf.length} byte`);
    return { buffer: outBuf, info, opts, fps, frames: total };
  } finally {
    if (browser) { try { await browser.close(); } catch {} }
    try { fs.rmSync(work, { recursive: true, force: true }); } catch {}
  }
}

module.exports = { renderMusicCard, parseOptions, probeAudio, computeLevels };
