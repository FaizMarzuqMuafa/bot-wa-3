// TOANIME — foto jadi gaya anime memakai AnimeGANv3 (ONNX, CPU via onnxruntime-node).
// Model resmi AnimeGANv3 v1.1.0:
//   assets/models/animeganv3-shinkai.onnx (Shinkai_37)
//   assets/models/animeganv3-hayao.onnx   (Hayao_36)
// Dipakai lokal oleh bot dev dan oleh API server (lib/brat-api.js /api/toanime).
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const config = require('../config');

const MODEL_DIR = path.join(__dirname, '..', 'assets', 'models');
const STYLES = {
  shinkai: { file: 'animeganv3-shinkai.onnx', label: 'AnimeGANv3 · Shinkai' },
  hayao: { file: 'animeganv3-hayao.onnx', label: 'AnimeGANv3 · Hayao' },
};
const STYLE_ALIASES = {
  shinkai: 'shinkai', makoto: 'shinkai', yourname: 'shinkai',
  hayao: 'hayao', ghibli: 'hayao', miyazaki: 'hayao',
};

let _ort = null;
const _sessions = new Map();
const _loading = new Map();
let queue = Promise.resolve();

function ort() {
  if (!_ort) _ort = require('onnxruntime-node');
  return _ort;
}

function normalizeStyle(v) {
  const k = String(v ?? '').trim().toLowerCase();
  if (!k) return null;
  return STYLE_ALIASES[k] || null;
}

const DEFAULT_STYLE = normalizeStyle(config.toanime?.style) || 'shinkai';

function modelPath(style) {
  const key = normalizeStyle(style) || DEFAULT_STYLE;
  return path.join(MODEL_DIR, STYLES[key].file);
}

function modelReady(style) {
  try {
    const p = modelPath(style || DEFAULT_STYLE);
    return fs.existsSync(p) && fs.statSync(p).size > 1024 * 1024;
  } catch { return false; }
}

async function getSession(style) {
  const key = normalizeStyle(style) || DEFAULT_STYLE;
  if (_sessions.has(key)) return _sessions.get(key);
  if (!_loading.has(key)) {
    _loading.set(key, (async () => {
      if (!modelReady(key)) throw new Error(`Model AnimeGANv3 (${key}) belum tersedia di server.`);
      const session = await ort().InferenceSession.create(modelPath(key), {
        executionProviders: ['cpu'],
        graphOptimizationLevel: 'all',
        intraOpNumThreads: 0,
      });
      _sessions.set(key, session);
      return session;
    })().catch((e) => { _loading.delete(key); throw e; }));
  }
  return _loading.get(key);
}

function enqueue(fn) {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
}

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

// AnimeGANv3: dimensi kelipatan 8, min 256, dibatasi maxSide/maxPixels.
function fitSize(w, h, maxSide = 1024, maxPixels = 1200000) {
  const sw = Math.max(1, Number(w) || 1);
  const sh = Math.max(1, Number(h) || 1);
  const scale = Math.min(1, maxSide / Math.max(sw, sh), Math.sqrt(maxPixels / (sw * sh)));
  const maxMul = Math.max(256, Math.floor(maxSide / 8) * 8);
  const W = clamp(Math.round((sw * scale) / 8) * 8, 256, maxMul);
  const H = clamp(Math.round((sh * scale) / 8) * 8, 256, maxMul);
  return { W, H };
}

async function infer(inputBuf, { style = '', log = () => {} } = {}) {
  if (!Buffer.isBuffer(inputBuf) || inputBuf.length < 64) throw new Error('Foto kosong / tidak valid.');
  const cfg = config.toanime || {};
  const styleKey = normalizeStyle(style) || DEFAULT_STYLE;
  const st = STYLES[styleKey];
  const maxSide = Math.max(256, Math.min(1280, Number(cfg.maxSide) || 1024));
  const maxPixels = Math.max(65536, Math.min(2000000, Number(cfg.maxPixels) || 1200000));
  const quality = clamp(Number(cfg.jpegQuality) || 92, 70, 100);
  const t0 = Date.now();

  let meta;
  try {
    meta = await sharp(inputBuf, { failOn: 'none', limitInputPixels: 100 * 1024 * 1024 }).metadata();
  } catch {
    throw new Error('Format gambar tidak dikenali.');
  }
  if (!meta || !meta.width || !meta.height) throw new Error('Ukuran gambar tidak terbaca.');
  const srcW = meta.autoOrient?.width || meta.width;
  const srcH = meta.autoOrient?.height || meta.height;
  const { W, H } = fitSize(srcW, srcH, maxSide, maxPixels);

  const raw = await sharp(inputBuf, { failOn: 'none', limitInputPixels: 100 * 1024 * 1024 })
    .rotate()
    .flatten({ background: '#ffffff' })
    .resize(W, H, { fit: 'fill', kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer();
  if (raw.length !== W * H * 3) throw new Error('Gagal menyiapkan piksel gambar.');

  const session = await getSession(styleKey);
  const ortMod = ort();
  const n = W * H * 3;
  const inp = new Float32Array(n);
  for (let i = 0; i < n; i++) inp[i] = raw[i] / 127.5 - 1;
  const tensor = new ortMod.Tensor('float32', inp, [1, H, W, 3]);
  log(`infer ${styleKey} ${W}x${H}…`);
  const out = await session.run({ [session.inputNames[0]]: tensor });
  const o = out[session.outputNames[0]];
  const od = o.data;
  if (!od || od.length < n) throw new Error('Keluaran model tidak valid.');
  const rgb = Buffer.allocUnsafe(n);
  for (let i = 0; i < n; i++) {
    const v = (od[i] + 1) * 127.5;
    rgb[i] = v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
  }
  const buf = await sharp(rgb, { raw: { width: W, height: H, channels: 3 } })
    .jpeg({ quality, chromaSubsampling: '4:2:0' })
    .toBuffer();
  const elapsedMs = Date.now() - t0;
  log(`selesai ${styleKey} ${W}x${H} dalam ${elapsedMs} ms (${(buf.length / 1024).toFixed(0)} KB)`);
  return {
    buffer: buf,
    width: W,
    height: H,
    srcWidth: srcW,
    srcHeight: srcH,
    elapsedMs,
    model: st.label,
    style: styleKey,
    mime: 'image/jpeg',
  };
}

function toAnime(inputBuf, opts = {}) {
  return enqueue(() => infer(inputBuf, opts));
}

module.exports = {
  toAnime,
  modelReady,
  fitSize,
  normalizeStyle,
  MODEL_DIR,
  STYLES,
  styles: Object.keys(STYLES),
  defaultStyle: DEFAULT_STYLE,
  MODEL_PATH: modelPath(DEFAULT_STYLE),
};
