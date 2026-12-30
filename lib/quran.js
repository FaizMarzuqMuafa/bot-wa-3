// Data Al-Qur'an (Kemenag RI via equran.id) lokal di assets/quran/.
// Dipakai semua perintah MENU ISLAMIC dan app offline .al-quranapp.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const { assetPath } = require('./assets-remote');
const DATA_ASSET = 'assets/quran/quran-kemenag.json.gz';
const SURAH_COUNT = 114;
// Awal tiap juz (surah, ayat) 1-30.
const JUZ_START = [
  [1, 1], [2, 142], [2, 253], [3, 93], [4, 24], [4, 148], [5, 82], [6, 111],
  [7, 88], [8, 41], [9, 93], [11, 6], [12, 53], [15, 1], [17, 1], [18, 75],
  [21, 1], [23, 1], [25, 21], [27, 56], [29, 46], [33, 31], [36, 28], [39, 32],
  [41, 47], [46, 1], [51, 31], [58, 1], [67, 1], [78, 1],
];

let cache = null;
function load() {
  if (!cache) cache = JSON.parse(zlib.gunzipSync(fs.readFileSync(assetPath(DATA_ASSET))).toString('utf8'));
  return cache;
}
const surahs = () => load().surahs;

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

function findSurah(query) {
  const list = surahs();
  const raw = String(query ?? '').trim();
  if (!raw) return null;
  if (/^\d{1,3}$/.test(raw)) {
    const n = Number(raw);
    return n >= 1 && n <= SURAH_COUNT ? list[n - 1] : null;
  }
  const target = norm(raw);
  if (!target) return null;
  return list.find((s) => norm(s.latin) === target)
    || list.find((s) => norm(s.latin).endsWith(target))
    || list.find((s) => target.endsWith(norm(s.latin)))
    || list.find((s) => norm(s.latin).includes(target) || target.includes(norm(s.latin)))
    || null;
}

// "2:255", "2 255", "2:1-5", "Al-Baqarah 255", "albaqarah:255", "q 2:255"
function parseRef(text) {
  let s = String(text ?? '').trim();
  s = s.replace(/^(al-?qur'?an|quran|qur'an|q)\s+/i, '').replace(/^(surat|surah|surah)\s+/i, '');
  if (!s) return null;
  let m = s.match(/^(.+?)[\s:.\-]+(\d{1,3})(?:\s*-\s*(\d{1,3}))?$/);
  if (m) {
    const surah = findSurah(m[1]);
    if (surah) {
      const from = Number(m[2]);
      const to = m[3] ? Number(m[3]) : from;
      return { surah, from, to };
    }
  }
  m = s.match(/^(\d{1,3})\s*[:.\s]\s*(\d{1,3})(?:\s*-\s*(\d{1,3}))?$/);
  if (m) {
    const n = Number(m[1]);
    if (n >= 1 && n <= SURAH_COUNT) {
      const from = Number(m[2]);
      const to = m[3] ? Number(m[3]) : from;
      return { surah: surahs()[n - 1], from, to };
    }
  }
  return null;
}

function verseList(surah, from, to) {
  const max = surah.verses.length;
  const a = Math.max(1, Math.min(from || 1, max));
  const b = Math.max(a, Math.min(to || a, max));
  const out = [];
  for (let i = a; i <= b; i++) {
    const [arab, latin, indo] = surah.verses[i - 1];
    out.push({ surah: surah.n, ayat: i, arab, latin, indo });
  }
  return out;
}

function randomVerse() {
  const list = surahs();
  for (;;) {
    const s = list[Math.floor(Math.random() * list.length)];
    if (!s.verses.length) continue;
    const a = 1 + Math.floor(Math.random() * s.verses.length);
    const [arab, latin, indo] = s.verses[a - 1];
    return { surah: s.n, latinSurah: s.latin, ayat: a, arab, latin, indo };
  }
}

function searchVerses(keyword, { limit = 5 } = {}) {
  const q = String(keyword ?? '').trim().toLowerCase();
  if (q.length < 2) throw new Error('Kata kunci minimal 2 huruf.');
  const matches = [];
  let total = 0;
  for (const s of surahs()) {
    for (let i = 0; i < s.verses.length; i++) {
      const [arab, latin, indo] = s.verses[i];
      if (String(indo).toLowerCase().includes(q) || String(latin).toLowerCase().includes(q) || String(arab).includes(keyword.trim())) {
        total++;
        if (matches.length < limit) matches.push({ surah: s.n, latinSurah: s.latin, ayat: i + 1, indo });
      }
    }
  }
  return { total, matches, query: keyword };
}

function juzInfo(n) {
  const j = Number(n);
  if (!Number.isInteger(j) || j < 1 || j > 30) throw new Error('Juz harus 1-30.');
  const [startS, startA] = JUZ_START[j - 1];
  const endParts = j < 30 ? JUZ_START[j] : null;
  let endS = 114, endA = surahs()[113].verses.length;
  if (endParts) {
    endS = endParts[0];
    endA = endParts[1] - 1;
    if (endA < 1) { endS -= 1; endA = surahs()[endS - 1].verses.length; }
  }
  const names = [];
  for (let s = startS; s <= endS; s++) names.push(`${s}. ${surahs()[s - 1].latin}`);
  return {
    juz: j, startS, startA, endS, endA,
    startSurah: surahs()[startS - 1], endSurah: surahs()[endS - 1], names,
  };
}

// Audio (equran CDN): qari 05 = Misyari Rasyid Al-Afasi.
const QARI_EQURAN = {
  '01': 'Abdullah Al-Juhany', '02': 'Abdul Muhsin Al-Qasim', '03': 'Abdurrahman As-Sudais',
  '04': 'Ibrahim Al-Dossari', '05': 'Misyari Rasyid Al-Afasi', '06': 'Yasser Al-Dosari',
};
const slug = (name) => name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
const pad3 = (n) => String(n).padStart(3, '0');
function partialAudio(surah, ayat, qari = '05') {
  return `https://cdn.equran.id/audio-partial/${slug(QARI_EQURAN[qari] || QARI_EQURAN['05'])}/${pad3(surah)}${pad3(ayat)}.mp3`;
}
function fullAudio(surah, qari = '05') {
  return `https://cdn.equran.id/audio-full/${slug(QARI_EQURAN[qari] || QARI_EQURAN['05'])}/${pad3(surah)}.mp3`;
}

module.exports = {
  load, surahs, findSurah, parseRef, verseList, randomVerse, searchVerses, juzInfo,
  partialAudio, fullAudio, QARI_EQURAN, JUZ_START, SURAH_COUNT,
};
