// KORANPAPER — animasi 21 detik "koran viral highlight" (template HTML
// assets/koranpaper/template.html) dirender ke MP4 720x1280.
// Halaman koran berganti cepat (0–13 dtk), melambat (13–17 dtk), lalu
// berhenti di nama berstabilo kuning dengan zoom pelan (17–21 dtk).
// Audio balasan (opsional) jadi soundtrack; audio > 21 dtk dipotong di 21 dtk.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const config = require('../config');

const TEMPLATE = path.join(__dirname, '..', 'assets', 'koranpaper', 'template.html');
const W = 720;
const H = 1280;
const DEFAULT_DURATION = 21;

function run(cmd, args, timeout = 240000) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args);
    let out = '';
    let err = '';
    const timer = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} }, timeout);
    timer.unref?.();
    p.stdout.on('data', (d) => { out = (out + d).slice(-200000); });
    p.stderr.on('data', (d) => { err = (err + d).slice(-20000); });
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error(`${cmd} (${code}): ${err.split('\n').filter(Boolean).slice(-3).join(' ')}`));
    });
  });
}

async function probeAudio(file) {
  const out = await run('ffprobe', [
    '-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file,
  ], 30000);
  const j = JSON.parse(out || '{}');
  const a = (j.streams || []).find((s) => s.codec_type === 'audio');
  if (!a) throw new Error('File yang dibalas tidak memiliki audio');
  const dur = Number(j.format?.duration || a.duration || 0);
  if (!Number.isFinite(dur) || dur <= 0) throw new Error('Durasi audio tidak terbaca');
  return { duration: dur };
}

function parseInput(raw) {
  let clean = String(raw ?? '').replace(/\r/g, '').replace(/\s+/g, ' ').trim();
  if (clean.length > 600) clean = clean.slice(0, 600).trim();
  if (clean.includes('|')) {
    const parts = clean.split('|');
    return { name: (parts.shift() || '').trim(), suffix: parts.join(' ').trim() };
  }
  return { name: clean, suffix: '' };
}

/**
 * Render video koran 21 detik.
 * @param {{ text: string, audioBuf?: Buffer|null, log?: (m:string)=>void }} opts
 */
async function renderKoranPaper({ text, audioBuf = null, log = () => {} } = {}) {
  const { name, suffix } = parseInput(text);
  if (!name && !suffix) throw new Error('Teks wajib diisi');
  const cfg = config.koranpaper || {};
  const duration = Math.min(DEFAULT_DURATION, Math.max(1, Number(cfg.maxDurationSec ?? DEFAULT_DURATION)));
  const fps = Math.min(30, Math.max(15, Number(cfg.fps ?? 30)));
  const crf = Math.min(30, Math.max(18, Number(cfg.crf ?? 25)));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nero-koran-'));
  const shotsDir = path.join(work, 'shots');
  const framesDir = path.join(work, 'frames');
  fs.mkdirSync(shotsDir, { recursive: true });
  fs.mkdirSync(framesDir, { recursive: true });
  const audioFile = path.join(work, 'audio.bin');
  const outFile = path.join(work, 'out.mp4');
  let browser = null;
  let client = null;
  try {
    let audioDur = 0;
    const hasAudio = !!(audioBuf && Buffer.isBuffer(audioBuf) && audioBuf.length);
    if (hasAudio) {
      fs.writeFileSync(audioFile, audioBuf);
      const info = await probeAudio(audioFile);
      audioDur = info.duration;
    }
    const trimmed = hasAudio && audioDur > duration + 0.02;
    log(`durasi=${duration.toFixed(2)}s audio=${hasAudio ? audioDur.toFixed(2) + 's' : '-'} trim=${trimmed}`);

    const { launchBrowser } = require('./chrome-launch');
    browser = await launchBrowser([
      '--font-render-hinting=none',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
    ]);
    const page = await browser.newPage();
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
    await page.goto('file://' + TEMPLATE, { waitUntil: 'load', timeout: 30000 });
    await page.evaluate(async ({ n, s }) => {
      document.body.classList.add('play');
      window.__setInput(n, s);
      try { await document.fonts.ready; } catch {}
    }, { n: name, s: suffix });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));

    // Rekam layar canvas real-time via CDP screencast (21 dtk), lalu frame
    // dipetakan ke grid fps output agar halus dan tidak ada frame hilang.
    client = await page.target().createCDPSession();
    const shots = [];
    let chain = Promise.resolve();
    client.on('Page.screencastFrame', (ev) => {
      const n = shots.length + 1;
      const file = path.join(shotsDir, `s_${String(n).padStart(6, '0')}.jpg`);
      shots.push({ ts: Number(ev.metadata?.timestamp) || 0, file, n });
      chain = chain.then(() => fs.promises.writeFile(file, Buffer.from(ev.data, 'base64'))).catch(() => {});
      client.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {});
    });
    await client.send('Page.startScreencast', {
      format: 'jpeg', quality: 92,
      maxWidth: W, maxHeight: H,
      everyNthFrame: 1,
    });
    const playAt = await page.evaluate(() => window.__startPlay());
    log(`mulai rekam ${new Date(playAt * 1000).toISOString()}`);
    await new Promise((r) => setTimeout(r, (duration + 0.45) * 1000));
    try { await client.send('Page.stopScreencast'); } catch {}
    try { await page.close(); } catch {}
    client = null;
    await chain;
    if (!shots.length) throw new Error('Tidak ada frame yang tertangkap');
    const totalFrames = Math.max(1, Math.round(duration * fps));
    log(`screencast ${shots.length} frame, first=${(shots[0].ts - playAt).toFixed(3)} last=${(shots.at(-1).ts - playAt).toFixed(3)}`);

    let cursor = 0;
    for (let i = 0; i < totalFrames; i++) {
      const t = i / fps;
      while (cursor + 1 < shots.length && (shots[cursor + 1].ts - playAt) <= t + 0.001) cursor++;
      const src = shots[cursor].file;
      const dst = path.join(framesDir, `f_${String(i + 1).padStart(6, '0')}.jpg`);
      try { fs.linkSync(src, dst); } catch { fs.copyFileSync(src, dst); }
    }
    log(`susun ${totalFrames} frame output @${fps}fps`);

    const args = [
      '-y', '-loglevel', 'error',
      '-framerate', String(fps), '-i', path.join(framesDir, 'f_%06d.jpg'),
    ];
    if (hasAudio) args.push('-i', audioFile);
    args.push('-map', '0:v:0');
    if (hasAudio) args.push('-map', '1:a:0');
    args.push(
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-pix_fmt', 'yuv420p',
      '-r', String(fps),
    );
    if (hasAudio) {
      const audioEnd = Math.min(duration, audioDur);
      const fadeOutStart = Math.max(0, audioEnd - 0.4);
      args.push(
        '-af', `afade=t=in:st=0:d=0.05,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=0.4`,
        '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2',
      );
    }
    args.push(
      '-frames:v', String(totalFrames), '-t', duration.toFixed(3),
      '-movflags', '+faststart', outFile,
    );
    log('encode mp4…');
    await run('ffmpeg', args, 240000);
    const outBuf = fs.readFileSync(outFile);
    if (!outBuf.length) throw new Error('Hasil video kosong');
    log(`selesai ${outBuf.length} byte`);
    return {
      buffer: outBuf,
      duration,
      audioDuration: audioDur,
      trimmed,
      hasAudio,
      width: W,
      height: H,
      fps,
      frames: totalFrames,
      name,
      suffix,
    };
  } finally {
    if (client) { try { await client.detach(); } catch {} }
    if (browser) { try { await browser.close(); } catch {} }
    try { fs.rmSync(work, { recursive: true, force: true }); } catch {}
  }
}

module.exports = {
  MAX_DURATION: DEFAULT_DURATION,
  parseInput,
  renderKoranPaper,
};
