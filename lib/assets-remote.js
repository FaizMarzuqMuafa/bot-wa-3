// Aset berat (video karakter GFX Anime, data Alkitab & Qur'an) bisa ditaruh di
// server API (config.bratApiUrl) supaya SC public tetap ringan. Bot dev punya
// file lokal; build public tidak membawanya dan mengunduh sekali saat dipakai.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const config = require('../config');

const ROOT = path.join(__dirname, '..');
const CACHE = path.join(os.tmpdir(), 'nero-assets');

// Aset yang ikut disiapkan (prefetch) saat bot start & dilayani server API.
const REMOTE_ASSETS = [
  'assets/gfxanime1/character.mp4',
  'assets/alkitab/alkitab-tb.json.gz',
  'assets/quran/quran-kemenag.json.gz',
];

const normalize = (rel) => String(rel || '').split(path.sep).join('/');

// Path aset yang siap dipakai (lokal dulu, lalu cache unduhan). Sync: dipanggil
// loader data yang memang sinkron. Lempar pesan ramah bila belum ada.
function assetPath(rel) {
  const norm = normalize(rel);
  if (!norm || norm.split('/').includes('..')) throw new Error('Path aset tidak valid.');
  for (const p of [path.join(ROOT, norm), path.join(CACHE, norm)]) {
    try { if (fs.statSync(p).size > 0) return p; } catch {}
  }
  throw new Error(`Aset ${norm} belum tersedia. Hubungkan bot ke internet sekali agar aset diunduh otomatis.`);
}

// Pastikan aset ada: pakai lokal/cache, atau unduh dari server API.
async function fetchAsset(rel, { timeoutMs = 180000 } = {}) {
  const norm = normalize(rel);
  try { return assetPath(norm); } catch {}
  const base = String(config.bratApiUrl || '').replace(/\/+$/, '');
  if (!base) throw new Error(`Aset ${norm} tidak ada dan server API belum diatur.`);
  const dest = path.join(CACHE, norm);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const r = await fetch(`${base}/${norm}`, { signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`Unduh aset ${norm} gagal: HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (!buf.length) throw new Error(`Unduh aset ${norm} kosong.`);
  fs.writeFileSync(`${dest}.tmp`, buf);
  fs.renameSync(`${dest}.tmp`, dest);
  return dest;
}

// Prefetch diam-diam saat start (tidak memblokir bot). File yang sudah ada
// lokal langsung dilewati; gagal cukup dicatat, fitur terkait yang memutuskan.
function prefetchAssets() {
  if (!config.bratApiUrl) return;
  for (const rel of REMOTE_ASSETS) {
    fetchAsset(rel)
      .then((p) => console.log(`[aset] siap: ${normalize(rel)} (${p})`))
      .catch((e) => console.log(`[aset] ${normalize(rel)} belum bisa diunduh: ${e.message}`));
  }
}

module.exports = { assetPath, fetchAsset, prefetchAssets, REMOTE_ASSETS, CACHE };
