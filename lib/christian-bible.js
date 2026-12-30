// Data Alkitab Terjemahan Baru (TB) lokal, dikompres gzip di assets/alkitab/.
// Dipakai untuk .randomayat/.cariayat/.ayatharian/.quizalkitab/.tebakayat
// dan fallback bila API alkitab.sabda.org tidak merespons.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const { assetPath } = require('./assets-remote');
const DATA_ASSET = 'assets/alkitab/alkitab-tb.json.gz';
let cache = null;
let aliasMap = null;

function load() {
  if (cache) return cache;
  const json = zlib.gunzipSync(fs.readFileSync(assetPath(DATA_ASSET))).toString('utf8');
  const data = JSON.parse(json);
  cache = data.books.map((b) => ({
    name: b.name,
    abbr: b.abbr || [],
    chapters: b.chapters || [],
  }));
  return cache;
}

const romanToNum = (s) => s.replace(/^iii\b/i, '3').replace(/^ii\b/i, '2').replace(/^i\b/i, '1');
const compact = (s) => romanToNum(String(s || '').trim())
  .toLowerCase()
  .replace(/[.\-–—_:]/g, ' ')
  .replace(/\s+/g, '');

const EXTRA_ALIASES = {
  mazmur: 'Mazmur', mzm: 'Mazmur', maz: 'Mazmur', mzmur: 'Mazmur',
  kisah: 'Kisah Para Rasul', kis: 'Kisah Para Rasul', kpr: 'Kisah Para Rasul',
  kisahpararasul: 'Kisah Para Rasul', kisahrasul: 'Kisah Para Rasul',
  kidungagung: 'Kidung Agung', kid: 'Kidung Agung',
  pengkhotbah: 'Pengkhotbah', pkh: 'Pengkhotbah',
  why: 'Wahyu', wah: 'Wahyu', wahyu: 'Wahyu',
  yl: 'Yoel', yoel: 'Yoel', ob: 'Obaja', obaja: 'Obaja',
  mi: 'Mikha', mik: 'Mikha', mikha: 'Mikha',
  ayb: 'Ayub', ayub: 'Ayub',
  mrk: 'Markus', markus: 'Markus', mark: 'Markus',
  yoh: 'Yohanes', yohanes: 'Yohanes', john: 'Yohanes',
  mat: 'Matius', matius: 'Matius', matthew: 'Matius',
  luk: 'Lukas', lukas: 'Lukas', luke: 'Lukas',
  rm: 'Roma', rom: 'Roma', roma: 'Roma',
  ef: 'Efesus', efesus: 'Efesus',
  flp: 'Filipi', filipi: 'Filipi', philip: 'Filipi',
  kol: 'Kolose', kolose: 'Kolose',
  ibr: 'Ibrani', ibrani: 'Ibrani',
  yak: 'Yakobus', yakobus: 'Yakobus', james: 'Yakobus',
  yud: 'Yudas', yudas: 'Yudas', jude: 'Yudas',
};
function buildAliasMap() {
  if (aliasMap) return aliasMap;
  const books = load();
  aliasMap = new Map();
  for (let i = 0; i < books.length; i++) {
    const b = books[i];
    const keys = [
      b.name,
      ...(Array.isArray(b.abbr) ? b.abbr : []),
      b.name.replace(/-/g, ' '),
      b.name.replace(/\s+/g, ''),
    ];
    for (const k of keys) {
      const c = compact(k);
      if (c) aliasMap.set(c, i);
    }
  }
  for (const [alias, name] of Object.entries(EXTRA_ALIASES)) {
    const idx = books.findIndex((b) => b.name === name);
    if (idx >= 0) aliasMap.set(compact(alias), idx);
  }
  return aliasMap;
}

function findBookIndex(raw) {
  const c = compact(raw);
  const map = buildAliasMap();
  if (map.has(c)) return map.get(c);
  // coba tanpa awalan nomor ("1 korintus" → "korintus" tidak valid; cukup exact)
  return -1;
}

function parseRef(input) {
  const raw = String(input || '').trim();
  if (!raw) throw new Error('Referensi Alkitab kosong.');
  const s = raw.replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
  const m = s.match(/^(.+?)\s+(\d+)(?:\s*[:.;]\s*(\d+)(?:\s*-\s*(\d+))?)?$/);
  if (!m) throw new Error(`Format referensi tidak dikenali. Contoh: Yohanes 3:16`);
  const bookRaw = m[1].trim();
  const bookIndex = findBookIndex(bookRaw);
  const books = load();
  if (bookIndex < 0) throw new Error(`Kitab "${bookRaw}" tidak ditemukan.`);
  const book = books[bookIndex];
  const chapter = Number(m[2]);
  if (!Number.isInteger(chapter) || chapter < 1 || chapter > book.chapters.length) {
    throw new Error(`${book.name} tidak memiliki pasal ${m[2]} (1–${book.chapters.length}).`);
  }
  const verses = book.chapters[chapter - 1];
  let verseStart = m[3] != null ? Number(m[3]) : null;
  let verseEnd = m[4] != null ? Number(m[4]) : null;
  if (verseStart != null) {
    if (!Number.isInteger(verseStart) || verseStart < 1 || verseStart > verses.length) {
      throw new Error(`${book.name} ${chapter} hanya memiliki ${verses.length} ayat.`);
    }
    if (verseEnd == null) verseEnd = verseStart;
    if (!Number.isInteger(verseEnd) || verseEnd < verseStart) throw new Error('Rentang ayat tidak valid.');
    if (verseEnd > verses.length) verseEnd = verses.length;
  }
  return { bookIndex, book: book.name, chapter, verseStart, verseEnd, chapterCount: book.chapters.length, verseCount: verses.length };
}

function refLabel(parsed, { withBook = true } = {}) {
  let tail = String(parsed.chapter);
  if (parsed.verseStart != null) {
    tail += `:${parsed.verseStart}`;
    if (parsed.verseEnd != null && parsed.verseEnd !== parsed.verseStart) tail += `-${parsed.verseEnd}`;
  }
  return withBook ? `${parsed.book} ${tail}` : tail;
}

function getPassage(input) {
  const parsed = typeof input === 'string' ? parseRef(input) : input;
  const books = load();
  const b = books[parsed.bookIndex];
  const chapterVerses = b.chapters[parsed.chapter - 1];
  const start = parsed.verseStart != null ? parsed.verseStart : 1;
  const end = parsed.verseStart != null ? (parsed.verseEnd || parsed.verseStart) : chapterVerses.length;
  const verses = [];
  for (let n = start; n <= end; n++) verses.push({ n, text: chapterVerses[n - 1] });
  return { ref: refLabel(parsed), book: b.name, chapter: parsed.chapter, verses, wholeChapter: parsed.verseStart == null };
}

function randomVerse({ book } = {}) {
  const books = load();
  let candidates = books.map((b, i) => ({ b, i }));
  if (book) {
    const idx = findBookIndex(book);
    if (idx < 0) throw new Error(`Kitab "${book}" tidak ditemukan.`);
    candidates = [{ b: books[idx], i: idx }];
  }
  const pick = candidates[Math.floor(Math.random() * candidates.length)];
  const chIdx = Math.floor(Math.random() * pick.b.chapters.length);
  const verses = pick.b.chapters[chIdx];
  const vIdx = Math.floor(Math.random() * verses.length);
  return {
    ref: `${pick.b.name} ${chIdx + 1}:${vIdx + 1}`,
    book: pick.b.name,
    chapter: chIdx + 1,
    verse: vIdx + 1,
    text: verses[vIdx],
  };
}

function searchVerses(keyword, { limit = 5, maxScan = Infinity } = {}) {
  const q = String(keyword || '').trim().toLowerCase();
  if (q.length < 2) throw new Error('Kata kunci minimal 2 huruf.');
  const tokens = q.split(/\s+/).filter(Boolean);
  const books = load();
  const matches = [];
  let total = 0;
  outer: for (let bi = 0; bi < books.length; bi++) {
    const b = books[bi];
    for (let ci = 0; ci < b.chapters.length; ci++) {
      const ch = b.chapters[ci];
      for (let vi = 0; vi < ch.length; vi++) {
        const low = ch[vi].toLowerCase();
        if (tokens.every((t) => low.includes(t))) {
          total++;
          if (matches.length < limit) matches.push({ ref: `${b.name} ${ci + 1}:${vi + 1}`, text: ch[vi] });
          if (total >= maxScan) break outer;
        }
      }
    }
  }
  return { total, matches, query: q };
}

function allBooks() {
  return load().map((b, i) => ({ index: i, name: b.name, chapters: b.chapters.length, verses: b.chapters.reduce((a, c) => a + c.length, 0) }));
}

module.exports = { load, parseRef, refLabel, getPassage, randomVerse, searchVerses, allBooks, findBookIndex };
