// Data statis & penyimpanan MENU ISLAMIC: kuis, dzikir, doa, asmaul husna,
// hafalan, dan khatam. Teks Qur'an di lib/quran.js.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const Q = require('./quran');

const ASSETS = path.join(__dirname, '..', 'assets', 'islamic');
const STORE_FILE = path.join(__dirname, '..', 'data', 'islamic.json');

let doaCache = null;
function doaAll() {
  if (!doaCache) {
    const j = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ASSETS, 'doa.json.gz'))).toString('utf8'));
    doaCache = j.data || [];
  }
  return doaCache;
}
const doaByIndex = (n) => doaAll()[Number(n) - 1] || null;
const doaByTitle = (re) => doaAll().find((d) => re.test(d.judul || '')) || null;

let asmaCache = null;
function asmaulHusna() {
  if (!asmaCache) asmaCache = JSON.parse(fs.readFileSync(path.join(ASSETS, 'asmaulhusna.json'), 'utf8')).data || [];
  return asmaCache;
}

// ── Dzikir pagi/petang ──────────────────────────────────────────────────────
function dzikir(kind) {
  const pagi = kind !== 'petang';
  const items = [];
  const pushSurah = (n, label) => {
    const s = Q.surahs()[n - 1];
    const vs = Q.verseList(s, 1, s.verses.length);
    items.push({
      label,
      arab: vs.map((v) => v.arab).join(' '),
      latin: vs.map((v) => v.latin).filter(Boolean).join(' '),
      indo: vs.map((v) => v.indo).join(' '),
    });
  };
  const kursi = Q.verseList(Q.surahs()[1], 255, 255)[0];
  items.push({ label: 'Ayat Kursi (Al-Baqarah 255)', arab: kursi.arab, latin: kursi.latin, indo: kursi.indo });
  pushSurah(112, 'Al-Ikhlas (112)');
  pushSurah(113, 'Al-Falaq (113)');
  pushSurah(114, 'An-Nas (114)');
  const d = doaByIndex(pagi ? 65 : 67);
  if (d) items.push({ label: d.judul, arab: d.doa, latin: d.latin, indo: d.artinya });
  const sy = doaByIndex(35);
  if (sy) items.push({ label: sy.judul, arab: sy.doa, latin: sy.latin, indo: sy.artinya });
  items.push({
    label: pagi ? 'Tasbih pagi' : 'Tasbih petang',
    arab: 'سُبْحَانَ اللَّهِ • الْحَمْدُ لِلَّهِ • اللَّهُ أَكْبَرُ',
    latin: 'Subhanallah • Alhamdulillah • Allahu Akbar',
    indo: 'Dibaca masing-masing 33x, lalu ditutup: لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
  });
  return items;
}

// ── Kuis Islam ─────────────────────────────────────────────────────────────
const QUIZ = [
  { q: 'Berapa jumlah surah dalam Al-Qur\'an?', options: ['114', '112', '120', '99'], answer: 0, ref: 'Al-Qur\'an' },
  { q: 'Surah pertama dalam Al-Qur\'an?', options: ['Al-Baqarah', 'Al-Fatihah', 'An-Nas', 'Al-Ikhlas'], answer: 1, ref: 'Al-Fatihah' },
  { q: 'Surah terpanjang dalam Al-Qur\'an?', options: ['Ali Imran', 'Al-Baqarah', 'An-Nisa', 'Al-Maidah'], answer: 1, ref: 'Al-Baqarah (286 ayat)' },
  { q: 'Berapa jumlah juz Al-Qur\'an?', options: ['20', '25', '30', '40'], answer: 2, ref: 'Al-Qur\'an' },
  { q: 'Siapa nabi terakhir?', options: ['Isa AS', 'Musa AS', 'Muhammad SAW', 'Ibrahim AS'], answer: 2, ref: 'QS Al-Ahzab 40' },
  { q: 'Kitab yang diturunkan kepada Nabi Musa AS?', options: ['Injil', 'Taurat', 'Zabur', 'Al-Qur\'an'], answer: 1, ref: 'Taurat' },
  { q: 'Kitab yang diturunkan kepada Nabi Daud AS?', options: ['Zabur', 'Taurat', 'Injil', 'Suhuf'], answer: 0, ref: 'Zabur' },
  { q: 'Kitab yang diturunkan kepada Nabi Isa AS?', options: ['Taurat', 'Zabur', 'Injil', 'Al-Qur\'an'], answer: 2, ref: 'Injil' },
  { q: 'Malaikat yang menyampaikan wahyu?', options: ['Mikail', 'Jibril', 'Israfil', 'Izrail'], answer: 1, ref: 'Jibril' },
  { q: 'Malaikat yang mencatat amal baik?', options: ['Atid', 'Raqib', 'Malik', 'Nakir'], answer: 1, ref: 'Raqib' },
  { q: 'Malaikat yang mencatat amal buruk?', options: ['Atid', 'Raqib', 'Munkar', 'Ridwan'], answer: 0, ref: 'Atid' },
  { q: 'Malaikat yang meniup sangkakala?', options: ['Izrail', 'Israfil', 'Jibril', 'Mikail'], answer: 1, ref: 'Israfil' },
  { q: 'Berapa jumlah rukun Islam?', options: ['4', '5', '6', '7'], answer: 1, ref: 'Rukun Islam' },
  { q: 'Berapa jumlah rukun iman?', options: ['5', '6', '7', '8'], answer: 1, ref: 'Rukun Iman' },
  { q: 'Berapa kali shalat wajib dalam sehari?', options: ['3', '4', '5', '6'], answer: 2, ref: 'Shalat' },
  { q: 'Puasa wajib dilaksanakan pada bulan?', options: ['Syawal', 'Rajab', 'Ramadhan', 'Muharram'], answer: 2, ref: 'QS Al-Baqarah 185' },
  { q: 'Ibadah haji dilaksanakan di kota?', options: ['Madinah', 'Mekah', 'Jeddah', 'Taif'], answer: 1, ref: 'Haji' },
  { q: 'Ka\'bah berada di masjid?', options: ['Masjid Nabawi', 'Masjidil Aqsha', 'Masjidil Haram', 'Masjid Quba'], answer: 2, ref: 'Masjidil Haram' },
  { q: 'Nabi yang membangun bahtera besar?', options: ['Nuh AS', 'Hud AS', 'Shaleh AS', 'Lut AS'], answer: 0, ref: 'QS Hud 37' },
  { q: 'Nabi yang selamat dari api yang membara?', options: ['Musa AS', 'Ibrahim AS', 'Yusuf AS', 'Yunus AS'], answer: 1, ref: 'QS Al-Anbiya 69' },
  { q: 'Nabi yang ditelan ikan besar?', options: ['Yunus AS', 'Ayyub AS', 'Ilyas AS', 'Zakaria AS'], answer: 0, ref: 'QS As-Saffat 142' },
  { q: 'Surah yang tidak diawali basmalah?', options: ['Al-Fatihah', 'At-Taubah', 'Al-Kahfi', 'Yasin'], answer: 1, ref: 'At-Taubah' },
  { q: 'Surah yang berisi kisah Ashabul Kahfi?', options: ['Al-Kahfi', 'Maryam', 'Al-Anbiya', 'Al-Qashash'], answer: 0, ref: 'Al-Kahfi' },
  { q: 'Bulan diturunkannya Al-Qur\'an?', options: ['Rajab', 'Sya\'ban', 'Ramadhan', 'Dzulhijjah'], answer: 2, ref: 'QS Al-Baqarah 185' },
  { q: 'Malam kemuliaan turunnya Al-Qur\'an disebut?', options: ['Lailatul Qadar', 'Lailatul Mi\'raj', 'Lailatul Barah', 'Nisfu Sya\'ban'], answer: 0, ref: 'QS Al-Qadr' },
  { q: 'Surah terpendek dalam Al-Qur\'an?', options: ['Al-Kautsar', 'Al-Ashr', 'An-Nas', 'Al-Ikhlas'], answer: 0, ref: 'Al-Kautsar (3 ayat)' },
  { q: 'Sahabat yang pertama menjadi khalifah?', options: ['Umar bin Khattab', 'Abu Bakar Ash-Shiddiq', 'Utsman bin Affan', 'Ali bin Abi Thalib'], answer: 1, ref: 'Khulafaur Rasyidin' },
  { q: 'Khalifah kedua setelah Nabi Muhammad SAW?', options: ['Abu Bakar', 'Umar bin Khattab', 'Utsman bin Affan', 'Ali bin Abi Thalib'], answer: 1, ref: 'Khulafaur Rasyidin' },
  { q: 'Perjalanan Nabi dari Masjidil Haram ke Masjidil Aqsha disebut?', options: ['Isra', 'Mi\'raj', 'Hijrah', 'Fathu Mekah'], answer: 0, ref: 'QS Al-Isra 1' },
  { q: 'Hijrah Nabi ke kota?', options: ['Mekah', 'Madinah', 'Thaif', 'Khaibar'], answer: 1, ref: 'Hijrah 622 M' },
];

// ── Penyimpanan hafalan & khatam ───────────────────────────────────────────
function loadStore() {
  try { return JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')); } catch { return { users: {} }; }
}
function saveStore(s) {
  fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
  fs.writeFileSync(STORE_FILE, JSON.stringify(s, null, 1));
}
function userState(jid) {
  const s = loadStore();
  if (!s.users[jid]) s.users[jid] = { hafalan: [], khatam: [] };
  const u = s.users[jid];
  if (!Array.isArray(u.hafalan)) u.hafalan = [];
  if (!Array.isArray(u.khatam)) u.khatam = [];
  return { s, u };
}
const normRef = (s) => String(s || '').toLowerCase().replace(/\s+/g, '').replace(/[:.]/g, ':' );
function hafalanAdd(jid, ref) {
  const { s, u } = userState(jid);
  const key = normRef(ref);
  if (u.hafalan.some((h) => normRef(h.ref) === key)) return { ok: false, reason: 'sudah ada' };
  u.hafalan.push({ ref: String(ref), at: Date.now() });
  saveStore(s);
  return { ok: true, total: u.hafalan.length };
}
function hafalanDel(jid, ref) {
  const { s, u } = userState(jid);
  const key = normRef(ref);
  const before = u.hafalan.length;
  u.hafalan = u.hafalan.filter((h) => normRef(h.ref) !== key);
  saveStore(s);
  return { ok: u.hafalan.length < before, total: u.hafalan.length };
}
function hafalanList(jid) { return userState(jid).u.hafalan; }
function khatamToggle(jid, juz) {
  const { s, u } = userState(jid);
  const n = Number(juz);
  const idx = u.khatam.indexOf(n);
  if (idx >= 0) u.khatam.splice(idx, 1); else u.khatam.push(n);
  u.khatam.sort((a, b) => a - b);
  saveStore(s);
  return { done: idx < 0, total: u.khatam.length };
}
function khatamReset(jid) {
  const { s, u } = userState(jid);
  u.khatam = [];
  saveStore(s);
}
function khatamList(jid) { return userState(jid).u.khatam; }

module.exports = {
  doaAll, doaByIndex, doaByTitle, asmaulHusna, dzikir, QUIZ,
  hafalanAdd, hafalanDel, hafalanList, khatamToggle, khatamReset, khatamList,
  loadStore, saveStore, STORE_FILE,
};
