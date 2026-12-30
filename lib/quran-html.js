// Pembangun file HTML app Al-Qur'an (.al-quranapp): satu file berisi seluruh
// teks Qur'an Kemenag (gzip+base64, didekompres di browser) supaya jalan offline.
const fs = require('node:fs');
const path = require('node:path');

const APP_FILE = path.join(__dirname, '..', 'assets', 'quran', 'app.html');
const { assetPath } = require('./assets-remote');
const DATA_ASSET = 'assets/quran/quran-kemenag.json.gz';
const HTML_APP_MAX_BYTES = 2 * 1024 * 1024;

let cache = null;
function buildQuranApp() {
  if (cache) return cache;
  const raw = fs.readFileSync(APP_FILE, 'utf8');
  const placeholder = '<script>window.__QURAN_GZ__=/*__QURAN_GZ__*/null;</script>';
  if (!raw.includes(placeholder)) throw new Error('Placeholder data tidak ditemukan di app.html.');
  const b64 = fs.readFileSync(assetPath(DATA_ASSET)).toString('base64');
  const html = raw.replace(placeholder, () => `<script>window.__QURAN_GZ__="${b64}";</script>`);
  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes > HTML_APP_MAX_BYTES) throw new Error(`App Al-Qur'an terlalu besar (${bytes} byte > ${HTML_APP_MAX_BYTES}).`);
  cache = { html, bytes };
  return cache;
}

module.exports = { buildQuranApp, APP_FILE, HTML_APP_MAX_BYTES };
