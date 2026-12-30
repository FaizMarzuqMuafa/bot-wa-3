// Upscaler gambar lokal (Real-ESRGAN x4 ONNX) — tanpa API key, offline.
// Model: assets/models/realesr-general-x4v3.onnx (4.8 MB, dari crispix/pixelith lineage).
// Teknik: tiling + feather blending supaya memori tetap datar untuk gambar besar.
const path = require('node:path');
const fs = require('node:fs');

const MODEL_PATH = path.join(__dirname, '..', 'assets', 'models', 'realesr-general-x4v3.onnx');
const TILE = 256;      // ukuran tile masukan (px)
const OVERLAP = 16;    // tumpang-tindih antar tile (px)
const STEP = TILE - OVERLAP;
const NATIVE = 4;      // model ini selalu 4x

let _ort = null;
let _session = null;
let _loading = null;

function ort() {
  if (!_ort) _ort = require('onnxruntime-node');
  return _ort;
}

function modelReady() {
  try { return fs.existsSync(MODEL_PATH); } catch { return false; }
}

async function getSession() {
  if (_session) return _session;
  if (!_loading) {
    _loading = (async () => {
      if (!modelReady()) throw new Error('model upscaler tidak ditemukan');
      const o = ort();
      _session = await o.InferenceSession.create(MODEL_PATH, {
        executionProviders: ['cpu'],
        graphOptimizationLevel: 'all',
        intraOpNumThreads: 0,
      });
      return _session;
    })().catch((e) => { _loading = null; throw e; });
  }
  return _loading;
}

// Titik awal tile sepanjang satu sumbu (panjang `len`).
function starts(len) {
  if (len <= TILE) return [0];
  const arr = [0];
  let s = 0;
  while (s + TILE < len) {
    s = Math.min(s + STEP, len - TILE);
    arr.push(s);
  }
  return arr;
}

// Indeks refleksi (mirror) untuk padding tepi kanan/bawah.
function reflect(i, len) {
  if (len <= 1) return 0;
  const period = 2 * len - 2;
  let x = ((i % period) + period) % period;
  if (x >= len) x = period - x;
  return x;
}

// Bobot feather 1-D. lo/hi = ada tetangga di kiri/kanan.
function ramp(n, ov, lo, hi) {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = 1;
  if (n <= 0) return w;
  if (lo) {
    const m = Math.min(ov, n);
    for (let i = 0; i < m; i++) w[i] = (i + 0.5) / ov;
  }
  if (hi) {
    const m = Math.min(ov, n);
    for (let i = 0; i < m; i++) {
      const idx = n - 1 - i;
      const v = (i + 0.5) / ov;
      if (v < w[idx]) w[idx] = v;
    }
  }
  return w;
}

// Upscale buffer RGB mentah (3 kanal, 8-bit) → { data, width, height }.
// scale: 2 atau 4. onProgress(0..1).
async function upscaleRGB(rgb, W, H, { scale = 4, onProgress, signal } = {}) {
  if (!(W > 0 && H > 0)) throw new Error('ukuran gambar tidak valid');
  if (!(scale === 2 || scale === 4)) scale = 4;
  const session = await getSession();
  const o = ort();
  const OW4 = W * NATIVE;
  const OH4 = H * NATIVE;
  const plane = OW4 * OH4;

  const acc = new Float32Array(3 * plane);
  const wsum = new Float32Array(plane);

  const xs = starts(W);
  const ys = starts(H);
  const total = xs.length * ys.length;
  let done = 0;

  for (const sy of ys) {
    for (const sx of xs) {
      if (signal?.aborted) throw new Error('dibatalkan');
      const validW = Math.min(sx + TILE, W) - sx;
      const validH = Math.min(sy + TILE, H) - sy;

      // Susun patch TILE x TILE x 3 (NCHW, 0..1) dari sumber, padding reflect.
      const inp = new Float32Array(3 * TILE * TILE);
      const tt = TILE * TILE;
      for (let j = 0; j < TILE; j++) {
        const yy = sy + j;
        const y2 = yy < H ? yy : reflect(yy, H);
        const rowBase = y2 * W;
        for (let i = 0; i < TILE; i++) {
          const xx = sx + i;
          const x2 = xx < W ? xx : reflect(xx, W);
          const p = (rowBase + x2) * 3;
          const q = j * TILE + i;
          inp[q] = rgb[p] / 255;
          inp[tt + q] = rgb[p + 1] / 255;
          inp[2 * tt + q] = rgb[p + 2] / 255;
        }
      }

      const tensor = new o.Tensor('float32', inp, [1, 3, TILE, TILE]);
      const feeds = {};
      feeds[session.inputNames[0] || 'input'] = tensor;
      const out = await session.run(feeds);
      const od = out[session.outputNames[0]].data; // NCHW 1,3,4T,4T

      const OP = NATIVE * TILE;
      const vw = validW * NATIVE;
      const vh = validH * NATIVE;
      const wx = ramp(vw, OVERLAP * NATIVE, sx > 0, sx + TILE < W);
      const wy = ramp(vh, OVERLAP * NATIVE, sy > 0, sy + TILE < H);
      const ox0 = sx * NATIVE;
      const oy0 = sy * NATIVE;

      for (let j = 0; j < vh; j++) {
        const wyj = wy[j];
        const rowIn = j * OP;
        const rowOut = (oy0 + j) * OW4 + ox0;
        for (let i = 0; i < vw; i++) {
          const w = wx[i] * wyj;
          const oi = rowOut + i;
          const pi = rowIn + i;
          acc[oi] += od[pi] * w;
          acc[plane + oi] += od[OP * OP + pi] * w;
          acc[2 * plane + oi] += od[2 * OP * OP + pi] * w;
          wsum[oi] += w;
        }
      }

      done++;
      onProgress?.(done / total);
    }
  }

  const OW = W * scale;
  const OH = H * scale;
  const out = Buffer.alloc(OW * OH * 3);
  const nrm = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));

  if (scale === NATIVE) {
    for (let k = 0; k < plane; k++) {
      const w = wsum[k] || 1;
      out[k * 3] = nrm(acc[k] / w);
      out[k * 3 + 1] = nrm(acc[plane + k] / w);
      out[k * 3 + 2] = nrm(acc[2 * plane + k] / w);
    }
  } else {
    const F = NATIVE / scale; // 2
    for (let y = 0; y < OH; y++) {
      for (let x = 0; x < OW; x++) {
        let r = 0, g = 0, b = 0;
        for (let dy = 0; dy < F; dy++) {
          for (let dx = 0; dx < F; dx++) {
            const k = (y * F + dy) * OW4 + (x * F + dx);
            const w = wsum[k] || 1;
            r += acc[k] / w;
            g += acc[plane + k] / w;
            b += acc[2 * plane + k] / w;
          }
        }
        const n = F * F;
        const o3 = (y * OW + x) * 3;
        out[o3] = nrm(r / n);
        out[o3 + 1] = nrm(g / n);
        out[o3 + 2] = nrm(b / n);
      }
    }
  }

  return { data: out, width: OW, height: OH };
}

// Helper: Buffer gambar (jpg/png/webp) → Buffer gambar hasil upscale.
async function upscaleImage(input, { scale = 4, format = 'png', quality = 92, onProgress, signal } = {}) {
  const sharp = require('sharp');
  const img = sharp(input, { limitInputPixels: 80 * 1e6 }).rotate();
  const meta = await img.metadata();
  let W = meta.width || 0;
  let H = meta.height || 0;
  if (!W || !H) throw new Error('gagal membaca dimensi gambar');

  const { data } = await img.removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const res = await upscaleRGB(data, W, H, { scale, onProgress, signal });

  let enc = sharp(res.data, { raw: { width: res.width, height: res.height, channels: 3 } });
  if (format === 'jpeg' || format === 'jpg') enc = enc.jpeg({ quality, mozjpeg: true });
  else if (format === 'webp') enc = enc.webp({ quality });
  else enc = enc.png({ compressionLevel: 9 });
  return { buffer: await enc.toBuffer(), width: res.width, height: res.height };
}

// Perkiraan waktu proses (detik) berdasar throughput terukur CPU (~0.1 MPix/s).
function estimateSeconds(W, H, scale) {
  const mp = (W * H) / 1e6;
  return Math.max(2, Math.round(mp / 0.1 + (scale === 4 ? 1 : 0.5)));
}

// Statistik frame video (durasi, resolusi, fps) lewat ffprobe.
function probe(file) {
  return new Promise((resolve, reject) => {
    const { spawn } = require('node:child_process');
    const p = spawn('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,avg_frame_rate,duration', '-show_entries', 'format=duration', '-of', 'json', file]);
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error(err.slice(-200) || 'ffprobe gagal'));
      try {
        const j = JSON.parse(out);
        const s = (j.streams && j.streams[0]) || {};
        const [num, den] = String(s.avg_frame_rate || '0/0').split('/').map(Number);
        const fps = den ? num / den : 0;
        const duration = Number(s.duration || (j.format && j.format.duration) || 0);
        return resolve({ width: Number(s.width) || 0, height: Number(s.height) || 0, fps, duration });
      } catch (e) { reject(e); }
    });
  });
}

module.exports = {
  upscaleRGB, upscaleImage, estimateSeconds, probe, modelReady, getSession,
  TILE, OVERLAP, NATIVE, MODEL_PATH,
};
