// Canvas Video "mountaincanvas": render video dari 5 foto + 1 video.
// - Video kiriman jadi background (frame diekstrak ffmpeg, jadi tidak bergantung
//   codec di Chromium).
// - 5 foto jadi kartu melayang ala template The Endless Green.
// - HTML dirender frame-by-frame dengan Puppeteer; animasi CSS dibekukan sesuai
//   waktu video (WAAPI), lalu frame dikirim ke ffmpeg bersama audio asli.
// - Durasi output mengikuti durasi video (dibatasi config.canvasVideo.maxDurationSec).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const ASSETS = path.join(__dirname, '..', 'assets', 'canvas-video');
const TEMPLATE = path.join(ASSETS, 'template.html');
const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
const config = require('../config');

const DEFAULTS = {
  small: 'The',
  title: 'Endless Green',
  subtitle: 'storytelling by nature',
  eyebrow: 'THE ART OF EXPLORATION',
  search: 'Gunung Kembang',
  logo: 'Wilderness.',
  nav: ['DISCOVER', 'ALTITUDE', 'EXPLORE'],
  author: 'Adventure In A Bottle',
  authorSub: 'Explore the unexplored',
  button: 'DISCOVER MORE \u2197',
  cards: ['01 / THE LAKE', '02 / FOREST', '03 / WILDERNESS', '04 / ALTITUDE', '05 / THE SUMMIT'],
  counter: '01 \u2014 05',
};

const clean = (s, n = 80) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const KEY_ALIASES = {
  judul: 'title', titletext: 'title', judulbesar: 'title',
  kecil: 'small', titlesmall: 'small', smalltitle: 'small',
  sub: 'subtitle', subjudul: 'subtitle',
  cari: 'search', searchtext: 'search', kata: 'search',
  atas: 'eyebrow', eyebrowtext: 'eyebrow',
  logo: 'logo', nav: 'nav', navigasi: 'nav', menu: 'nav',
  author: 'author', author_sub: 'authorSub', authorsub: 'authorSub', penulis: 'author',
  tombol: 'button', button: 'button', btn: 'button',
  kartu: 'cards', cards: 'cards', card: 'cards',
  counter: 'counter', angka: 'counter',
};

function stripQuotes(s) {
  const t = String(s || '').trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1);
  return t;
}

function splitList(s, max = 5) {
  return String(s || '').split(/\s*[,;]\s*/).map((x) => stripQuotes(x)).filter(Boolean).slice(0, max);
}

// Parse argumen: key=value dipisah "|" atau baris baru. Tanpa "=", potongan
// pertama = judul, kedua = teks search, ketiga = subjudul, keempat = author.
function parseOptions(raw) {
  const opts = { ...DEFAULTS, cards: [...DEFAULTS.cards], nav: [...DEFAULTS.nav] };
  const provided = new Set();
  const text = String(raw || '').trim();
  if (!text) {
    if (opts.title === DEFAULTS.title) provided.add('title');
    return { opts, provided, loose: false };
  }
  const segs = text.split(/\s*\|\s*|\n+/).map((s) => s.trim()).filter(Boolean);
  const hasKV = segs.some((s) => s.includes('='));
  if (!hasKV) {
    const vals = segs.map(stripQuotes);
    if (vals[0]) { opts.title = clean(vals[0], 60); opts.small = ''; provided.add('title'); provided.add('small'); }
    if (vals[1]) { opts.search = clean(vals[1], 60); provided.add('search'); }
    if (vals[2]) { opts.subtitle = clean(vals[2], 80); provided.add('subtitle'); }
    if (vals[3]) { opts.author = clean(vals[3], 40); provided.add('author'); }
    return { opts, provided, loose: true };
  }
  for (const seg of segs) {
    const eq = seg.indexOf('=');
    if (eq < 0) continue;
    const rawKey = seg.slice(0, eq).trim().toLowerCase().replace(/[-\s]/g, '_');
    const val = stripQuotes(seg.slice(eq + 1));
    const key = KEY_ALIASES[rawKey] || rawKey;
    if (!val) continue;
    if (key === 'small') { opts.small = clean(val, 30); provided.add('small'); }
    else if (key === 'title') { opts.title = clean(val, 60); provided.add('title'); }
    else if (key === 'subtitle') { opts.subtitle = clean(val, 80); provided.add('subtitle'); }
    else if (key === 'eyebrow') { opts.eyebrow = clean(val, 60); provided.add('eyebrow'); }
    else if (key === 'search') { opts.search = clean(val, 60); provided.add('search'); }
    else if (key === 'logo') { opts.logo = clean(val, 40); provided.add('logo'); }
    else if (key === 'nav') { const l = splitList(val, 3); if (l.length) { opts.nav = [l[0] || DEFAULTS.nav[0], l[1] || DEFAULTS.nav[1], l[2] || DEFAULTS.nav[2]]; provided.add('nav'); } }
    else if (key === 'author') { opts.author = clean(val, 50); provided.add('author'); }
    else if (key === 'authorSub') { opts.authorSub = clean(val, 60); provided.add('authorSub'); }
    else if (key === 'button') { opts.button = clean(val, 40); provided.add('button'); }
    else if (key === 'cards') {
      const l = splitList(val, 5);
      if (l.length) {
        opts.cards = l.map((x, i) => clean(x, 32));
        while (opts.cards.length < 5) opts.cards.push(DEFAULTS.cards[opts.cards.length]);
        provided.add('cards');
      }
    } else if (key === 'counter') { opts.counter = clean(val, 20); provided.add('counter'); }
  }
  // Kalau user mengganti judul tanpa menyebut teks kecil, jangan paksa "The".
  if (provided.has('title') && !provided.has('small')) opts.small = '';
  return { opts, provided, loose: false };
}

let templateCache = null;
function template() {
  if (!templateCache) templateCache = fs.readFileSync(TEMPLATE, 'utf8');
  return templateCache;
}

function bodyClassFor(outW, outH) {
  if (outH > outW) return '';
  return outH < 820 ? 'compact' : '';
}

function buildHtml(opts, { bodyClass = '', firstFrame = 'photos/1.jpg', overlay = false, liveVideo = false, videoSrc = '' } = {}) {
  const cls = [bodyClass, overlay ? 'overlay' : '', liveVideo ? 'livevideo' : ''].filter(Boolean).join(' ');
  const cards = [...opts.cards];
  while (cards.length < 5) cards.push(DEFAULTS.cards[cards.length]);
  const nav = [...opts.nav];
  while (nav.length < 3) nav.push(DEFAULTS.nav[nav.length]);
  return template()
    .replaceAll('__TITLE__', esc(opts.title))
    .replaceAll('__BODYCLASS__', esc(cls))
    .replaceAll('__BGFRAME__', esc(firstFrame))
    .replaceAll('__VIDEO__', esc(videoSrc || ''))
    .replaceAll('__LOGO__', esc(opts.logo))
    .replaceAll('__NAV1__', esc(nav[0]))
    .replaceAll('__NAV2__', esc(nav[1]))
    .replaceAll('__NAV3__', esc(nav[2]))
    .replaceAll('__EYEBROW__', esc(opts.eyebrow))
    .replaceAll('__SMALL__', esc(opts.small))
    .replaceAll('__TITLE__', esc(opts.title))
    .replaceAll('__SUBTITLE__', esc(opts.subtitle))
    .replaceAll('__SEARCH__', esc(opts.search))
    .replaceAll('__CARD1__', esc(cards[0]))
    .replaceAll('__CARD2__', esc(cards[1]))
    .replaceAll('__CARD3__', esc(cards[2]))
    .replaceAll('__CARD4__', esc(cards[3]))
    .replaceAll('__CARD5__', esc(cards[4]))
    .replaceAll('__AUTHOR__', esc(opts.author))
    .replaceAll('__AUTHORSUB__', esc(opts.authorSub))
    .replaceAll('__BUTTON__', esc(opts.button))
    .replaceAll('__COUNTER__', esc(opts.counter));
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args);
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => { out = (out + d).slice(-200000); });
    p.stderr.on('data', (d) => { err = (err + d).slice(-20000); });
    p.on('error', reject);
    p.on('close', (code) => code === 0 ? resolve(out) : reject(new Error(`${cmd} (${code}): ${err.split('\n').filter(Boolean).slice(-3).join(' ')}`)));
  });
}

async function probeVideo(file) {
  const out = await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file]);
  const j = JSON.parse(out);
  const v = (j.streams || []).find((s) => s.codec_type === 'video');
  if (!v) throw new Error('File video tidak memiliki stream video');
  let width = Number(v.width) || 0;
  let height = Number(v.height) || 0;
  let rotation = 0;
  for (const sd of v.side_data_list || []) {
    if (sd.rotation !== undefined) rotation = Number(sd.rotation) || 0;
  }
  if (Math.abs(rotation) % 180 === 90) [width, height] = [height, width];
  const dur = Number(v.duration || j.format?.duration || 0);
  const fr = String(v.avg_frame_rate || '30/1').split('/');
  const fps = Number(fr[0]) / (Number(fr[1]) || 1);
  return {
    width, height,
    duration: Number.isFinite(dur) && dur > 0 ? dur : 0,
    fps: Number.isFinite(fps) && fps > 0 ? fps : 30,
    hasAudio: (j.streams || []).some((s) => s.codec_type === 'audio'),
    codec: String(v.codec_name || ''),
    rotation,
  };
}

const even = (n) => Math.max(2, Math.round(Number(n) / 2) * 2);

function chooseOutput(info) {
  const w0 = Math.max(1, Number(info.width) || 1);
  const h0 = Math.max(1, Number(info.height) || 1);
  const ratio = w0 / h0;
  let outW, outH;
  if (ratio < 0.9) {
    // Portrait: lebar 540 (CSS mobile), tinggi mengikuti rasio, maks 960.
    outW = 540;
    outH = even(outW / ratio);
    if (outH > 960) { outH = 960; outW = even(outH * ratio); }
    if (outW > 540) { outW = 540; outH = even(outW / ratio); }
  } else if (ratio > 1.1) {
    // Landscape: target lebar 1280, tinggi mengikuti rasio, 720..960.
    outW = 1280;
    outH = even(outW / ratio);
    if (outH > 960) { outH = 960; outW = even(outH * ratio); }
    if (outH < 720) { outH = 720; outW = even(outH * ratio); }
  } else {
    // Hampir kotak: pertahankan rasio, sisi besar 900.
    outW = 900;
    outH = even(outW / ratio);
    if (outH < 800) { outH = 800; outW = even(outH * ratio); }
    if (outH > 1000) { outH = 1000; outW = even(outH * ratio); }
  }
  // Batasi ukuran supaya render tetap cepat.
  const maxSide = 1280;
  if (outW > maxSide || outH > maxSide) {
    if (outW >= outH) { outW = maxSide; outH = even(outW / ratio); }
    else { outH = maxSide; outW = even(outH * ratio); }
  }
  // Screencast CDP bekerja dalam piksel CSS (deviceScaleFactor diabaikan),
  // jadi viewport = ukuran output supaya tajam tanpa upscale.
  return { outW: even(outW), outH: even(outH), cssW: even(outW), cssH: even(outH), dsf: 1 };
}

async function normalizePhoto(buf, outFile) {
  try {
    const sharp = require('sharp');
    await sharp(buf, { failOn: 'none' })
      .rotate()
      .resize({ width: 640, height: 640, fit: 'cover', withoutEnlargement: false })
      .jpeg({ quality: 88, chromaSubsampling: '4:2:0' })
      .toFile(outFile);
  } catch (e) {
    // Fallback: simpan apa adanya; browser biasanya tetap bisa decode JPEG/PNG/WebP.
    fs.writeFileSync(outFile, buf);
  }
}

/**
 * Render video canvas.
 * @param {object} opts
 * @param {Buffer} opts.videoBuf
 * @param {Buffer[]} opts.photos 5 buffer
 * @param {string} opts.text argumen teks (key=value)
 * @param {(msg:string)=>void} [opts.log]
 * @param {number} [opts.maxDurationSec]
 */
async function renderCanvasVideo({ videoBuf, photos, text = '', log = () => {}, maxDurationSec } = {}) {
  if (!Buffer.isBuffer(videoBuf) || !videoBuf.length) throw new Error('Video tidak valid');
  if (!Array.isArray(photos) || photos.length < 5) throw new Error('Butuh 5 foto');
  const { opts } = parseOptions(text);
  const cfg = config.canvasVideo || {};
  const maxDur = Math.max(3, Number(maxDurationSec ?? cfg.maxDurationSec ?? 60));
  const fpsCfg = Math.max(12, Math.min(30, Number(cfg.fps ?? 30)));
  const crf = Math.max(16, Math.min(34, Number(cfg.crf ?? 23)));
  const preset = cfg.preset || 'veryfast';
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nero-cv-'));
  const photosDir = path.join(work, 'photos');
  const shotsDir = path.join(work, 'shots');
  const selDir = path.join(work, 'sel');
  const fontsDir = path.join(work, 'fonts');
  fs.mkdirSync(photosDir, { recursive: true });
  fs.mkdirSync(shotsDir, { recursive: true });
  fs.mkdirSync(selDir, { recursive: true });
  fs.mkdirSync(fontsDir, { recursive: true });
  const videoFile = path.join(work, 'input.mp4');
  const browserVideo = path.join(work, 'browser.mp4');
  const outFile = path.join(work, 'out.mp4');
  let browser = null;
  try {
    fs.writeFileSync(videoFile, videoBuf);
    for (const f of ['dmsans-latin.woff2', 'playfair-normal-latin.woff2', 'playfair-italic-latin.woff2']) {
      try { fs.copyFileSync(path.join(FONT_DIR, f), path.join(fontsDir, f)); } catch {}
    }
    for (let i = 0; i < 5; i++) await normalizePhoto(photos[i], path.join(photosDir, `${i + 1}.jpg`));

    const info = await probeVideo(videoFile);
    if (!info.duration || info.duration < 0.2) throw new Error('Durasi video tidak terbaca');
    if (info.duration > maxDur + 0.05) throw new Error(`Durasi video ${info.duration.toFixed(1)} dtk melebihi batas ${maxDur} dtk`);
    const out = chooseOutput(info);
    const fps = Math.min(fpsCfg, Math.max(15, Math.round(info.fps || 30)));
    log(`probe ${info.width}x${info.height} ${info.duration.toFixed(2)}s ${info.fps.toFixed(1)}fps codec=${info.codec || '?'} audio=${info.hasAudio} -> ${out.outW}x${out.outH}@${fps}`);

    // Chrome hanya bisa memutar codec tertentu. Kalau codec video bukan yang
    // umum didukung browser, transcode dulu (video saja; audio final tetap asli).
    let playFile = videoFile;
    if (!/^(h264|vp8|vp9|av1)$/i.test(info.codec || '')) {
      log(`transcode ${info.codec || 'unknown'} -> h264 untuk browser`);
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', videoFile, '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-pix_fmt', 'yuv420p', browserVideo]);
      playFile = browserVideo;
    }

    const bodyClass = bodyClassFor(out.outW, out.outH);
    fs.writeFileSync(path.join(work, 'index.html'), buildHtml(opts, {
      bodyClass,
      liveVideo: true,
      videoSrc: path.basename(playFile),
      firstFrame: 'photos/1.jpg',
    }));
    const { launchBrowser } = require('./chrome-launch');
    browser = await launchBrowser([
        '--font-render-hinting=none', '--autoplay-policy=no-user-gesture-required',
        '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      ]);
    const page = await browser.newPage();
    await page.setViewport({ width: out.cssW, height: out.cssH, deviceScaleFactor: 1 });
    await page.goto('file://' + path.join(work, 'index.html'), { waitUntil: 'load', timeout: 30000 });
    await page.evaluate(() => window.__ready);
    await page.evaluate(async () => {
      try { await document.fonts.ready; } catch {}
      await Promise.all([...document.images].map((img) => (img.decode ? img.decode().catch(() => {}) : Promise.resolve())));
    });

    // Screencast real-time: video background diputar di Chromium, frame
    // ditangkap oleh compositor (jauh lebih cepat dari screenshot per frame).
    const client = await page.target().createCDPSession();
    const shots = [];
    let writeChain = Promise.resolve();
    client.on('Page.screencastFrame', (ev) => {
      const n = shots.length + 1;
      const file = path.join(shotsDir, `s_${String(n).padStart(6, '0')}.jpg`);
      shots.push({ ts: Number(ev.metadata?.timestamp) || 0, file, n });
      writeChain = writeChain.then(() => fs.promises.writeFile(file, Buffer.from(ev.data, 'base64'))).catch(() => {});
      client.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {});
    });
    await client.send('Page.startScreencast', {
      format: 'jpeg', quality: 92,
      maxWidth: out.outW, maxHeight: out.outH,
      everyNthFrame: 1,
    });
    const live = await page.evaluate(() => window.__startLive());
    if (!live || !live.ok || !(Number(live.w) > 0)) {
      throw new Error(`Browser gagal memutar video${live && live.err ? `: ${live.err}` : ''}. Coba MP4 H.264.`);
    }
    const playAt = Date.now() / 1000;
    // Tunggu seluruh durasi + sedikit ekor supaya frame akhir tertangkap.
    await new Promise((r) => setTimeout(r, (info.duration + 0.7) * 1000));
    try { await client.send('Page.stopScreencast'); } catch {}
    await writeChain;
    if (!shots.length) throw new Error('Tidak ada frame yang tertangkap');
    log(`screencast ${shots.length} frame, playAt=${playAt.toFixed(2)} first=${shots[0].ts.toFixed(2)} last=${shots.at(-1).ts.toFixed(2)}`);

    // Pilih frame sesuai grid fps output (duplikasi/drop seperlunya).
    const total = Math.max(1, Math.round(info.duration * fps));
    let cursor = 0;
    for (let i = 0; i < total; i++) {
      const t = i / fps;
      while (cursor + 1 < shots.length && (shots[cursor + 1].ts - playAt) <= t + 0.001) cursor++;
      const src = shots[cursor].file;
      const dst = path.join(selDir, `f_${String(i + 1).padStart(6, '0')}.jpg`);
      try { fs.linkSync(src, dst); } catch { fs.copyFileSync(src, dst); }
    }
    log(`susun ${total} frame output`);
    const ffArgs = [
      '-y', '-loglevel', 'error',
      '-framerate', String(fps), '-i', path.join(selDir, 'f_%06d.jpg'),
      '-i', videoFile,
      '-map', '0:v:0', '-map', '1:a:0?',
      '-vf', `scale=${out.outW}:${out.outH}:flags=lanczos`,
      '-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '128k',
      '-t', String(info.duration),
      '-movflags', '+faststart',
      outFile,
    ];
    log('encode final…');
    await run('ffmpeg', ffArgs);
    const outBuf = fs.readFileSync(outFile);
    if (!outBuf.length) throw new Error('Hasil video kosong');
    log(`selesai ${outBuf.length} byte`);
    return { buffer: outBuf, info, out, fps, frames: total };
  } finally {
    if (browser) { try { await browser.close(); } catch {} }
    try { fs.rmSync(work, { recursive: true, force: true }); } catch {}
  }
}

module.exports = {
  DEFAULTS,
  parseOptions,
  buildHtml,
  probeVideo,
  chooseOutput,
  renderCanvasVideo,
};
