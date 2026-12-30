// Kartu HTML rich untuk Alkitab (.alkitab): desain "buku" interaktif yang
// membaca API bolls.life di webview klien. Supaya halaman awal tetap tampil
// walau webview tidak punya akses internet, HTML di-seed dengan daftar kitab
// dan (bila diminta) satu pasal dari data TB lokal (lib/christian-bible).
const fs = require('node:fs');
const path = require('node:path');
const B = require('./christian-bible');

const READER_FILE = path.join(__dirname, '..', 'assets', 'alkitab', 'reader.html');
const { assetPath } = require('./assets-remote');
const BIBLE_GZ_ASSET = 'assets/alkitab/alkitab-tb.json.gz';
const MAX_BYTES = 256 * 1024; // batas kartu HTML di @japofc/baileys
const HTML_APP_MAX_BYTES = 2 * 1024 * 1024; // batas dokumen HTML app
const BOOK_BUDGET = 170 * 1024; // batas teks kitab yang di-embed (sisanya buat HTML + daftar kitab)
const TRUSTED = ['https://bolls.life', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

function seedFor(ref) {
  const books = B.allBooks().map((b) => ({ bookid: b.index + 1, name: b.name, chapters: b.chapters }));
  const seed = { books };
  if (!ref) return seed;
  const parsed = B.parseRef(ref);
  const bookData = B.load()[parsed.bookIndex];
  const total = bookData.chapters.length;
  // Pasal yang diminta didahulukan, lalu melebar +1, -1, +2, -2, ... selama muat.
  const order = [];
  for (let d = 0; d < total; d++) {
    if (parsed.chapter + d <= total) order.push(parsed.chapter + d);
    if (d && parsed.chapter - d >= 1) order.push(parsed.chapter - d);
  }
  const chapters = {};
  let size = 0;
  for (const c of order) {
    const verses = bookData.chapters[c - 1].map((text, i) => ({ verse: i + 1, text }));
    const chunk = JSON.stringify(verses).length + 12;
    if (size + chunk > BOOK_BUDGET) break;
    chapters[c] = verses;
    size += chunk;
  }
  seed.book = { b: parsed.bookIndex + 1, name: bookData.name, chapters, complete: Object.keys(chapters).length === total };
  seed.open = { b: parsed.bookIndex + 1, c: parsed.chapter };
  if (parsed.verseStart != null) seed.v = parsed.verseStart;
  return seed;
}

function escapeJsonForScript(json) {
  return json
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function buildAlkitabHtml(ref) {
  const raw = fs.readFileSync(READER_FILE, 'utf8');
  const seed = seedFor(ref);
  const json = escapeJsonForScript(JSON.stringify(seed));
  if (!raw.includes('/*__SEED__*/null')) throw new Error('Placeholder seed tidak ditemukan di reader.html.');
  const html = raw.replace('/*__SEED__*/null', json);
  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes > MAX_BYTES) throw new Error(`Kartu HTML Alkitab terlalu besar (${bytes} byte > ${MAX_BYTES}).`);
  return { html, trustedSources: TRUSTED.slice(), bytes, seed };
}

// Aplikasi Alkitab lengkap: SATU file HTML berisi seluruh TB (gzip+base64,
// didekompres di browser dengan DecompressionStream) — dikirim sebagai dokumen
// karena kartu chat dibatasi 256 KiB. Jalan penuh tanpa internet.
let appCache = null;
function buildAlkitabApp() {
  if (appCache) return appCache;
  const raw = fs.readFileSync(READER_FILE, 'utf8');
  const placeholder = '<script>window.__SEED__=/*__SEED__*/null;</script>';
  if (!raw.includes(placeholder)) throw new Error('Placeholder seed tidak ditemukan di reader.html.');
  const books = B.allBooks().map((b) => ({ bookid: b.index + 1, name: b.name, chapters: b.chapters }));
  const seed = escapeJsonForScript(JSON.stringify({ books }));
  const b64 = fs.readFileSync(assetPath(BIBLE_GZ_ASSET)).toString('base64');
  const inject = `<script>window.__SEED__=${seed};window.__BIBLE_GZ__="${b64}";</script>`;
  const html = raw.replace(placeholder, () => inject);
  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes > HTML_APP_MAX_BYTES) throw new Error(`Aplikasi Alkitab terlalu besar (${bytes} byte > ${HTML_APP_MAX_BYTES}).`);
  appCache = { html, bytes };
  return appCache;
}

module.exports = { buildAlkitabHtml, buildAlkitabApp, seedFor, escapeJsonForScript, TRUSTED, MAX_BYTES, HTML_APP_MAX_BYTES, READER_FILE };
