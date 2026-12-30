// Cek dependency sebelum bot jalan. Kalau node_modules belum ada / belum lengkap,
// otomatis jalankan `npm install` supaya cukup `npm start` saja.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkgPath = path.join(root, 'package.json');
let pkg;
try {
  pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
} catch (e) {
  console.error(`[setup] Gagal membaca package.json: ${e?.message || e}`);
  process.exit(1);
}

const nodeMajor = parseInt(String(process.versions.node).split('.')[0], 10);
if (nodeMajor < 22) {
  console.log(`[PERINGATAN] Node ${process.versions.node} terdeteksi.`);
  console.log('[PERINGATAN] Bot ini membutuhkan Node 22+ agar berjalan 100%. Di bawah Node 22 (mis. v21), beberapa fitur mungkin tidak berjalan sempurna.');
}

const deps = Object.keys(pkg.dependencies || {});
const missing = () => deps.filter((name) => !fs.existsSync(path.join(root, 'node_modules', name, 'package.json')));
const firstMissing = missing();
if (!firstMissing.length) { await ensureChrome(); process.exit(0); }

const preview = firstMissing.slice(0, 5).join(', ') + (firstMissing.length > 5 ? ', ...' : '');
console.log(`[setup] ${firstMissing.length} modul belum terpasang (${preview}).`);
console.log('[setup] Menjalankan npm install otomatis, tunggu sebentar...');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const r = spawnSync(npm, ['install', '--no-audit', '--no-fund'], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});
if (r.error) {
  console.error(`[setup] Gagal menjalankan npm install: ${r.error.message}`);
  process.exit(1);
}
if (r.status !== 0) {
  console.error(`[setup] npm install gagal (kode ${r.status}). Coba jalankan manual: npm install`);
  process.exit(r.status || 1);
}
const still = missing();
if (still.length) {
  console.error(`[setup] Masih ada modul yang belum lengkap: ${still.join(', ')}`);
  process.exit(1);
}
await ensureChrome();
console.log('[setup] Dependency siap. Menjalankan bot...');

// Chromium untuk puppeteer-core: pakai yang sudah ada (sistem/cache), atau
// unduh HANYA chrome-headless-shell (~200 MB) sekali saja ke ~/.cache/nero-chrome.
// File SC/zip tidak ikut membesar — unduhan di luar folder project.
function scanBrowser(base, innerPath) {
  try {
    for (const m of fs.readdirSync(base, { withFileTypes: true })) {
      if (!m.isDirectory()) continue;
      const full = path.join(base, m.name, innerPath);
      if (fs.existsSync(full)) return full;
    }
  } catch {}
  return null;
}
function findChrome() {
  const home = os.homedir();
  const fixed = [process.env.CHROME_BIN, process.env.PUPPETEER_EXECUTABLE_PATH,
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable', '/usr/bin/chrome'].filter(Boolean);
  for (const f of fixed) if (fs.existsSync(f)) return f;
  return scanBrowser(path.join(home, '.cache', 'nero-chrome', 'chrome-headless-shell'), 'chrome-headless-shell-linux64/chrome-headless-shell')
    || scanBrowser(path.join(home, '.cache', 'puppeteer', 'chrome-headless-shell'), 'chrome-headless-shell-linux64/chrome-headless-shell')
    || scanBrowser(path.join(home, '.cache', 'nero-chrome', 'chrome'), 'chrome-linux64/chrome')
    || scanBrowser(path.join(home, '.cache', 'puppeteer', 'chrome'), 'chrome-linux64/chrome');
}
async function ensureChrome() {
  if (findChrome()) return;
  const target = path.join(os.homedir(), '.cache', 'nero-chrome');
  console.log('[setup] Chromium belum ditemukan — mengunduh chrome-headless-shell saja (~200 MB, sekali ini saja)...');
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const r = spawnSync(npx, ['-y', '@puppeteer/browsers', 'install', 'chrome-headless-shell@stable', '--path', target], {
    cwd: root, stdio: 'inherit', env: process.env,
  });
  if (r.error || r.status !== 0 || !findChrome()) {
    console.log('[setup] PERINGATAN: unduhan Chromium gagal. Fitur render browser (welcome/ping/canvas/musiccard/webshot) butuh Chromium — pasang google-chrome/chromium manual atau set env CHROME_BIN. Bot tetap jalan.');
  } else {
    console.log('[setup] Chromium siap.');
  }
}
