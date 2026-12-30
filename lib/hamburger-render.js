// Renderer lokal khusus template CapCut "i want a hamburger!" (7716533017569070357).
// Meniru komposisi timeline asli: background restoran/counter + cutout user ber-outline putih
// + bubble burger/minuman ber-keyframe + caption Impact + foreground counter + audio template.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const sharp = require('sharp');

const W = 1080;
const H = 1080;
const FPS = 30;
const DURATION = 9.081687;
const FRAMES = Math.round(DURATION * FPS);
const ASSETS = path.join(__dirname, '..', 'assets', 'hamburger');
const FONT = path.join(__dirname, '..', 'assets', 'brat2', 'impact.ttf');
const FONT_SIZE = 108;
const STROKE = 7;
const OUTLINE_R = 7;

const BUBBLE_CX = 540 + 0.479582667350769 * 540;
const BUBBLE_CY = 540 - 0.316666692495346 * 540;
const BUBBLE_CROP = { left: 61, top: 185, width: 962, height: 771 };
const CAP_CX = 540;
const CAP_CY = 540 - -0.740739703178406 * 540;
const DOT_CX = 540 + 0.461111307144165 * 540;
const DOT_CY = 540 - 0.219225704669952 * 540;

const K = {
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  at(keys, t) {
    if (!keys || !keys.length) return 0;
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i += 1) {
      if (t <= keys[i][0]) {
        const [t0, v0] = keys[i - 1];
        const [t1, v1] = keys[i];
        if (t1 === t0) return v1;
        return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
      }
    }
    return keys[keys.length - 1][1];
  },
};

const PHOTO_SEGS = [
  {
    which: 0,
    start: 0.1,
    end: 4.557945,
    clip: { scale: 0.915616512298584, tx: -0.046046044677496, ty: -0.154154151678085 },
    keys: {
      x: [[0, 0], [0.673, 0], [1.497, -0.178178176283836], [2.034, -0.178178176283836], [2.979, 0.002002001972869], [3.342, -0.046046044677496], [4.436, -0.164164170622826]],
      y: [[0, -0.157407402992249], [0.673, -0.157407402992249], [1.497, -0.154154151678085], [4.436, -0.154154151678085]],
      s: [[0, 0.915616512298584], [0.673, 1.047751426696777], [4.46, 1.047751426696777]],
    },
  },
  {
    which: 1,
    start: 4.557945,
    end: 6.763552,
    clip: { scale: 1.027296304702759, tx: 0, ty: -0.043518513441086 },
    keys: null,
  },
  {
    which: 0,
    start: 6.763552,
    end: 9.078537,
    clip: { scale: 1.047751426696777, tx: -0.186386421322823, ty: -0.150450438261032 },
    keys: {
      x: [[0.017, 0], [0.944, -0.186386421322823]],
      y: [[0.017, -0.156006008386612], [0.944, -0.150450438261032]],
      s: [[0.017, 1.047751426696777], [0.944, 1.047751426696777]],
    },
  },
];

const BUBBLE_SEGS = [
  { kind: 'burger', start: 1.2456, end: 2.708219, keys: [[0.0226, 0], [0.635119, 0.46], [1.446168, 0]] },
  { kind: 'burger', start: 3.45, end: 4.557944, keys: [[0.0226, 0], [0.635119, 0.46]] },
  { kind: 'burger', start: 6.78, end: 7.9, keys: [[0.0226, 0], [0.559505, 0.464886], [1.114172, 0]] },
  { kind: 'soda', start: 7.9, end: 9.02, keys: [[0.0226, 0], [0.559505, 0.464886], [1.114172, 0]] },
];

const CAPTIONS = [
  [0.16503, 0.382865, 'I'],
  [0.547895, 0.597403, 'I WANT'],
  [1.145298, 1.462921, 'A HAMBURGER'],
  [2.608219, 0.741781, 'PLEASE SIR!'],
  [3.35, 1.107944, 'A HAMBURGER!'],
  [6.672889, 1.107944, 'HAMBURGER'],
  [7.780833, 1.127111, 'AND SODA:3'],
];
const DOTS = [
  [4.457943, 0.584566, '.'],
  [5.042509, 0.539211, '..'],
  [5.58172, 1.081831, '...'],
];

const BG_INTERIOR = fs.readFileSync(path.join(ASSETS, 'bg-interior.jpg'));
const BG_COUNTER = fs.readFileSync(path.join(ASSETS, 'bg-counter.jpg'));
const FG_BIG = fs.readFileSync(path.join(ASSETS, 'fg-counter-big.png'));
const FG_SMALL = fs.readFileSync(path.join(ASSETS, 'fg-counter-small.png'));
const BUBBLES = {
  burger: fs.readFileSync(path.join(ASSETS, 'bubble-burger.png')),
  soda: fs.readFileSync(path.join(ASSETS, 'bubble-soda.png')),
};
const AUDIO = path.join(ASSETS, 'audio.m4a');

function dilateAlpha(alpha, w, h, r) {
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      let m = 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      for (let k = x0; k <= x1; k += 1) {
        const v = alpha[row + k];
        if (v > m) m = v;
      }
      tmp[row + x] = m;
    }
  }
  for (let x = 0; x < w; x += 1) {
    for (let y = 0; y < h; y += 1) {
      let m = 0;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(h - 1, y + r);
      for (let k = y0; k <= y1; k += 1) {
        const v = tmp[k * w + x];
        if (v > m) m = v;
      }
      out[y * w + x] = m;
    }
  }
  return out;
}

const PHOTO_FIT = 0.85;

async function buildPhotoLayer(cutout, scale, cache) {
  const meta = await sharp(cutout).metadata();
  const w = meta.width;
  const h = meta.height;
  if (!w || !h) throw new Error('foto tidak valid');
  const fit = Math.min(W / w, H / h) * PHOTO_FIT;
  const dw = Math.max(2, Math.round(w * fit * scale));
  const dh = Math.max(2, Math.round(h * fit * scale));
  const pad = OUTLINE_R + 2;
  const lw = dw + pad * 2;
  const lh = dh + pad * 2;
  const cacheKey = `${w}x${h}@${dw}x${dh}`;
  if (cache && cache.has(cacheKey)) return cache.get(cacheKey);
  const { data } = await sharp(cutout).ensureAlpha().resize(dw, dh, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  const n = lw * lh;
  const alpha = new Uint8Array(n);
  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      alpha[(y + pad) * lw + (x + pad)] = data[(y * dw + x) * 4 + 3];
    }
  }
  const dil = dilateAlpha(alpha, lw, lh, OUTLINE_R);
  const layer = Buffer.alloc(n * 4);
  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      const si = (y * dw + x) * 4;
      const pi = (y + pad) * lw + (x + pad);
      const sa = alpha[pi] / 255;
      const oa = dil[pi] / 255;
      const outA = sa + oa * (1 - sa);
      if (outA <= 0.001) continue;
      const o = pi * 4;
      layer[o] = Math.round((data[si] * sa + 255 * oa * (1 - sa)) / outA);
      layer[o + 1] = Math.round((data[si + 1] * sa + 255 * oa * (1 - sa)) / outA);
      layer[o + 2] = Math.round((data[si + 2] * sa + 255 * oa * (1 - sa)) / outA);
      layer[o + 3] = Math.round(outA * 255);
    }
  }
  // outline area di padding (di luar area cutout)
  for (let i = 0; i < n; i += 1) {
    if (layer[i * 4 + 3] > 0) continue;
    const oa = dil[i];
    if (oa <= 2) continue;
    const o = i * 4;
    layer[o] = 255;
    layer[o + 1] = 255;
    layer[o + 2] = 255;
    layer[o + 3] = oa;
  }
  const res = { buffer: layer, width: lw, height: lh };
  if (cache) cache.set(cacheKey, res);
  return res;
}

async function placeLayer(buffer, w, h, left, top) {
  let x0 = left;
  let y0 = top;
  let sx = 0;
  let sy = 0;
  let sw = w;
  let sh = h;
  if (x0 < 0) { sx = -x0; sw += x0; x0 = 0; }
  if (y0 < 0) { sy = -y0; sh += y0; y0 = 0; }
  if (x0 + sw > W) sw = W - x0;
  if (y0 + sh > H) sh = H - y0;
  if (sw <= 0 || sh <= 0) return null;
  if (sx === 0 && sy === 0 && sw === w && sh === h) {
    return { input: buffer, raw: { width: w, height: h, channels: 4 }, left: x0, top: y0 };
  }
  const cut = await sharp(buffer, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left: sx, top: sy, width: sw, height: sh })
    .raw()
    .toBuffer();
  return { input: cut, raw: { width: sw, height: sh, channels: 4 }, left: x0, top: y0 };
}

function runFfmpegText(text, cx, cy, tmpDir, key) {
  return new Promise((resolve, reject) => {
    const tf = path.join(tmpDir, `txt-${key}.txt`);
    const out = path.join(tmpDir, `txt-${key}.png`);
    fs.writeFileSync(tf, text);
    const esc = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
    const vf = `drawtext=fontfile=${esc(FONT)}:textfile=${esc(tf)}:fontsize=${FONT_SIZE}:fontcolor=white:borderw=${STROKE}:bordercolor=black:x=${cx}-text_w/2:y=${cy}-text_h/2`;
    const args = [
      '-y', '-loglevel', 'error',
      '-f', 'lavfi', '-i', `color=c=black@0.0:s=${W}x${H},format=rgba`,
      '-vf', vf, '-frames:v', '1', out,
    ];
    const p = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg text gagal: ${err.slice(-300)}`));
      return resolve(out);
    });
    p.on('error', reject);
  });
}

async function renderHamburger({ photo1, photo2, output, onProgress } = {}) {
  if (!photo1 || !photo2) throw new Error('butuh 2 foto cutout');
  if (!output) throw new Error('output wajib diisi');
  const cutouts = [Buffer.isBuffer(photo1) ? photo1 : Buffer.from(photo1), Buffer.isBuffer(photo2) ? photo2 : Buffer.from(photo2)];
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nero-hamburger-'));
  const cleanup = () => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {} };
  try {
    const progress = (p) => { try { if (typeof onProgress === 'function') onProgress(p); } catch {} };
    progress(0);
    const captionFiles = [];
    for (let i = 0; i < CAPTIONS.length; i += 1) {
      captionFiles.push(await runFfmpegText(CAPTIONS[i][2], CAP_CX, CAP_CY, tmpDir, `cap${i}`));
    }
    const dotFiles = [];
    for (let i = 0; i < DOTS.length; i += 1) {
      dotFiles.push(await runFfmpegText(DOTS[i][2], DOT_CX, DOT_CY, tmpDir, `dot${i}`));
    }
    const captionPng = captionFiles.map((f) => fs.readFileSync(f));
    const dotPng = dotFiles.map((f) => fs.readFileSync(f));
    const bubblePng = await Promise.all(Object.entries(BUBBLES).map(async ([k, buf]) => [k, await sharp(buf).ensureAlpha().png().toBuffer()]));
    const bubbleMap = Object.fromEntries(bubblePng);

    const ff = spawn('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
      '-i', AUDIO,
      '-af', `adelay=100|100,atrim=duration=${DURATION.toFixed(3)}`,
      '-map', '0:v:0', '-map', '1:a:0',
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(FPS),
      '-c:a', 'aac', '-b:a', '160k', '-t', DURATION.toFixed(3), '-movflags', '+faststart',
      output,
    ], { stdio: ['pipe', 'ignore', 'pipe'] });
    let ffErr = '';
    ff.stderr.on('data', (d) => { ffErr += d; });
    const closed = new Promise((resolve, reject) => {
      ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg encode gagal: ${ffErr.slice(-400)}`))));
      ff.on('error', reject);
    });
    const writeFrame = (buf) => new Promise((resolve) => {
      if (ff.stdin.write(buf)) return resolve();
      ff.stdin.once('drain', resolve);
      return undefined;
    });
    ff.stdin.on('error', () => {});

    const bgInteriorRaw = await sharp(BG_INTERIOR).removeAlpha().raw().toBuffer();
    const bgCounterRaw = await sharp(BG_COUNTER).removeAlpha().raw().toBuffer();

    const layerCache = new Map();
    let lastProgress = -1;
    for (let fi = 0; fi < FRAMES; fi += 1) {
      const t = fi / FPS;
      const pct = Math.round((fi / FRAMES) * 100);
      if (pct !== lastProgress && pct % 10 === 0) { lastProgress = pct; progress(pct); }

      const bg = t >= 4.457944 && t < 6.663551 ? bgCounterRaw : bgInteriorRaw;

      const comps = [];
      const seg = PHOTO_SEGS.find((s) => t >= s.start && t < s.end);
      if (seg) {
        const rel = t - seg.start;
        let tx = seg.clip.tx;
        let ty = seg.clip.ty;
        let sc = seg.clip.scale;
        if (seg.keys) {
          tx = K.at(seg.keys.x, rel);
          ty = K.at(seg.keys.y, rel);
          sc = K.at(seg.keys.s, rel);
        }
        const layer = await buildPhotoLayer(cutouts[seg.which], sc, layerCache);
        const cx = W / 2 + tx * (W / 2);
        const cy = H / 2 - ty * (H / 2);
        const left = Math.round(cx - layer.width / 2);
        const top = Math.round(cy - layer.height / 2);
        const placed = await placeLayer(layer.buffer, layer.width, layer.height, left, top);
        if (placed) comps.push(placed);
      }
      if (t >= 4.557944 && t < 6.763551) comps.push({ input: FG_BIG, left: 0, top: 0 });
      else if ((t >= 0.1 && t < 4.557944) || (t >= 6.763552 && t <= 9.0767)) comps.push({ input: FG_SMALL, left: 0, top: 0 });

      const bub = BUBBLE_SEGS.find((s) => t >= s.start && t < s.end);
      if (bub) {
        const k = K.clamp(K.at(bub.keys, t - bub.start), 0, 1);
        if (k > 0.004) {
          const bw = Math.max(1, Math.round(BUBBLE_CROP.width * k));
          const bh = Math.max(1, Math.round(BUBBLE_CROP.height * k));
          const resized = await sharp(bubbleMap[bub.kind]).resize(bw, bh, { fit: 'fill' }).png().toBuffer();
          const left = Math.round(BUBBLE_CX + (BUBBLE_CROP.left - 540) * k);
          const top = Math.round(BUBBLE_CY + (BUBBLE_CROP.top - 540) * k);
          comps.push({ input: resized, left, top });
        }
      }

      let capIdx = -1;
      for (let i = 0; i < CAPTIONS.length; i += 1) {
        if (t >= CAPTIONS[i][0] && t < CAPTIONS[i][0] + CAPTIONS[i][1]) { capIdx = i; break; }
      }
      if (capIdx >= 0) comps.push({ input: captionPng[capIdx], left: 0, top: 0 });
      let dotIdx = -1;
      for (let i = 0; i < DOTS.length; i += 1) {
        if (t >= DOTS[i][0] && t < DOTS[i][0] + DOTS[i][1]) { dotIdx = i; break; }
      }
      if (dotIdx >= 0) comps.push({ input: dotPng[dotIdx], left: 0, top: 0 });

      const frame = await sharp(bg, { raw: { width: W, height: H, channels: 3 } }).composite(comps).removeAlpha().raw().toBuffer();
      if (frame.length !== W * H * 3) throw new Error(`ukuran frame tidak valid: ${frame.length}`);
      await writeFrame(frame);
    }
    ff.stdin.end();
    await closed;
    progress(100);
    const stat = fs.statSync(output);
    return { output, size: stat.size, durationSec: DURATION, width: W, height: H, frames: FRAMES };
  } finally {
    cleanup();
  }
}

module.exports = { renderHamburger, DURATION, FPS, WIDTH: W, HEIGHT: H };
