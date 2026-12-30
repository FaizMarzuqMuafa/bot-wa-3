// Kategori ISLAMIC MENU: Qur'an, sholat, kiblat, hadits, doa, dzikir,
// asmaul husna, kuis, hafalan, khatam, dan app Al-Qur'an offline.
// Sumber: data Qur'an lokal (equran.id/Kemenag), api.myquran.com (hadits, doa,
// jadwal sholat), mp3quran.net (qari/murottal), open-meteo (koordinat kota).
const config = require('../../config');
const Q = require('../quran');
const D = require('../islamic-data');
const B = require('../christian-bible');

const prefix = config.prefix;
const UA = `Mozilla/5.0 (compatible; ${config.botName || 'Nero-MD'}; +${config.previewUrl || 'https://wa.me'})`;
const MYQURAN = 'https://api.myquran.com/v2';
const EQURAN = 'https://equran.id/api/v2';

const cut = (s, n) => {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1).trim() + '…' : s;
};
const cache = new Map();
async function cached(key, ttl, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.data;
  const data = await fn();
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  return data;
}
async function fetchJson(url, timeout = 15000) {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, redirect: 'follow', signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
const todayJakarta = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const fmtTanggal = (d = new Date()) => d.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

// ── Format ────────────────────────────────────────────────────────────────
function ayatBlock(v, { indo = 420 } = {}) {
  const lines = [`🕋 *${v.arab}*`];
  if (v.latin) lines.push(`_${v.latin}_`);
  lines.push(cut(v.indo, indo));
  return lines.join('\n');
}
function ayatHeader(s, a, rangeLabel) {
  const tail = rangeLabel || `ayat ${a}`;
  return `📖 *${s.latin} ${tail}* (QS ${s.n}:${a})`;
}

// ── Deteksi referensi Alkitab (untuk .ayat/.randomayat yang dipakai bersama) ─
function looksLikeBible(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  if (/^(alkitab|bible|injil)\b/i.test(t)) return true;
  try { B.parseRef(t); return true; } catch { /* cek nama kitab saja */ }
  const words = t.split(/\s+/);
  for (let n = Math.min(3, words.length); n >= 1; n--) {
    if (B.findBookIndex(words.slice(0, n).join(' ')) >= 0) return true;
  }
  return false;
}

// ── Sholat & kiblat ───────────────────────────────────────────────────────
const lastCity = new Map();
async function cityList() {
  return cached('sholat:cities', 24 * 3600 * 1000, async () => {
    const j = await fetchJson(`${MYQURAN}/sholat/kota/semua`);
    if (!j.status) throw new Error(j.message || 'daftar kota tidak tersedia');
    return j.data;
  });
}
const cityNorm = (s) => String(s || '').toLowerCase().replace(/kab\.?|kabupaten|kota|administrasi/g, ' ').replace(/[^a-z0-9]/g, '');
async function findCity(query) {
  const list = await cityList();
  const q = cityNorm(query);
  if (!q) return null;
  return list.find((c) => cityNorm(c.lokasi) === q)
    || list.find((c) => cityNorm(c.lokasi).startsWith(q))
    || list.find((c) => cityNorm(c.lokasi).includes(q))
    || null;
}
async function resolveCity(query, ctx) {
  let raw = String(query || '').trim();
  if (!raw) raw = lastCity.get(ctx.senderJid) || 'Jakarta';
  const city = await findCity(raw);
  if (!city) throw new Error(`Kota *${cut(raw, 40)}* tidak ditemukan. Contoh: *${prefix}jadwalsholat Jakarta*`);
  lastCity.set(ctx.senderJid, raw.replace(/^(kota|kab\.?)\s*/i, ''));
  return city;
}
async function sholatSchedule(cityId, dateStr) {
  const [y, m, d] = dateStr.split('-');
  return cached(`sholat:${cityId}:${dateStr}`, 30 * 60 * 1000, async () => {
    const j = await fetchJson(`${MYQURAN}/sholat/jadwal/${cityId}/${y}/${m}/${d}`);
    if (!j.status) throw new Error(j.message || 'jadwal tidak tersedia');
    return j.data;
  });
}
const KAABA = { lat: 21.4225, lng: 39.8262 };
function qiblaBearing(lat, lng) {
  const rad = (x) => x * Math.PI / 180;
  const p1 = rad(lat), p2 = rad(KAABA.lat), dl = rad(KAABA.lng - lng);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
function compassDir(deg) {
  const dirs = ['Utara', 'Timur Laut', 'Timur', 'Tenggara', 'Selatan', 'Barat Daya', 'Barat', 'Barat Laut'];
  return dirs[Math.round(deg / 45) % 8];
}
async function geocode(name) {
  return cached(`geo:${name.toLowerCase()}`, 24 * 3600 * 1000, async () => {
    const j = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=id&format=json`);
    const r = j.results && j.results[0];
    if (!r) throw new Error(`Lokasi *${cut(name, 40)}* tidak ditemukan.`);
    return { name: r.name, country: r.country || '', lat: r.latitude, lng: r.longitude };
  });
}

// ── Audio ────────────────────────────────────────────────────────────────
async function downloadAudio(url, cap = 15 * 1024 * 1024) {
  const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const len = Number(r.headers.get('content-length') || 0);
  if (len > cap) return { tooBig: true, size: len, url };
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > cap) return { tooBig: true, size: buf.length, url };
  return { buf, url };
}
async function reciters() {
  return cached('mp3quran:reciters:id', 6 * 3600 * 1000, async () => {
    const j = await fetchJson('https://mp3quran.net/api/v3/reciters?language=ind', 20000);
    const out = [];
    for (const r of j.reciters || []) {
      for (const m of r.moshaf || []) {
        if (m.server) out.push({ reciterId: r.id, name: r.name, moshaf: m.name, server: m.server });
      }
    }
    return out;
  });
}

// ── Hadits ───────────────────────────────────────────────────────────────
async function haditsRandom() {
  const j = await fetchJson(`${MYQURAN}/hadits/koleksi/acak`);
  if (!j.status) throw new Error(j.message || 'hadits tidak tersedia');
  const d = j.data;
  return { title: d.title, arab: d.ar && d.ar.hadis, indo: d.idn && d.idn.hadis, narrator: d.idn && d.idn.rawi, id: d.id };
}
async function haditsArbain(n) {
  const j = await fetchJson(`${MYQURAN}/hadits/arbain/${n}`);
  if (!j.status) throw new Error(j.message || 'hadits tidak tersedia');
  return { title: j.data.judul, arab: j.data.arab, indo: j.data.indo, no: j.data.no };
}

// ── Kuis ────────────────────────────────────────────────────────────────
const QUIZ_TTL = 10 * 60 * 1000;
const quizState = new Map();
const quizScore = new Map();
const stateKey = (ctx) => `${ctx.from}|${ctx.senderJid}`;
function shuffle(a) { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; }
function parseChoice(text, options) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const low = raw.toLowerCase();
  const exact = options.findIndex((o) => String(o).toLowerCase() === low);
  if (exact >= 0) return exact;
  const m = raw.match(/^([a-dA-D1-4])(?:\b|[.)])/);
  if (m) {
    const c = m[1].toUpperCase();
    const idx = /^[1-4]$/.test(c) ? Number(c) - 1 : c.charCodeAt(0) - 65;
    return idx >= 0 && idx < options.length ? idx : null;
  }
  return null;
}
function startQuiz(ctx) {
  const q = D.QUIZ[Math.floor(Math.random() * D.QUIZ.length)];
  const correct = q.options[q.answer];
  const opts = shuffle(q.options);
  quizState.set(stateKey(ctx), { q, options: opts, answerIdx: opts.indexOf(correct), at: Date.now() });
  return ctx.reply([
    '🕌 *KUIS ISLAM*', '', q.q, '',
    ...opts.map((o, i) => `${['A', 'B', 'C', 'D'][i]}. ${o}`), '',
    `Jawab: *${prefix}quizislam A* (atau B/C/D)`,
  ].join('\n'));
}

// ── Hafalan & khatam ─────────────────────────────────────────────────────
function hafalanPreview(ref) {
  try {
    const p = Q.parseRef(ref);
    if (!p) return '';
    const v = Q.verseList(p.surah, p.from, p.from)[0];
    return v ? cut(v.indo, 60) : '';
  } catch { return ''; }
}

module.exports = async (ctx) => {
  const { command, text } = ctx;
  const reply = ctx.reply;
  try {
    switch (command) {
      // ── Qur'an ─────────────────────────────────────────────────────────
      case 'surah': {
        if (!text) return reply(`📖 Contoh: *${prefix}surah 2* atau *${prefix}surah Al-Baqarah*`), true;
        const s = Q.findSurah(text);
        if (!s) return reply(`Surah *${cut(text, 30)}* tidak ditemukan. Lihat *${prefix}surahlist*.`), true;
        const vs = Q.verseList(s, 1, 3);
        const lines = [
          `🕌 *${s.latin}* (${s.name})`,
          `Surah ke-${s.n} • ${s.arti} • ${s.ayatCount} ayat • ${s.place}`,
          '',
          ...vs.map((v, i) => [ayatBlock(v, { indo: 300 }), i < vs.length - 1 ? '' : ''].join('\n')),
          '',
          `Baca ayat lain: *${prefix}ayat ${s.n}:4-10*`,
        ];
        return reply(lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()), true;
      }

      case 'ayat': {
        if (!text) return reply(`📖 *AYAT*\n• Al-Qur'an: *${prefix}ayat 2:255* atau *${prefix}ayat Al-Baqarah 255*\n• Alkitab: *${prefix}ayat Yohanes 3:16*`), true;
        if (looksLikeBible(text)) return false;
        const r = Q.parseRef(text);
        if (!r) return reply(`Format referensi belum dikenali.\nContoh: *${prefix}ayat 2:255* atau *${prefix}ayat 2:1-5*`), true;
        const list = Q.verseList(r.surah, r.from, r.to);
        if (!list.length) return reply('Ayat tidak ditemukan.'), true;
        if (list.length > 20) return reply(`Rentang terlalu panjang (${list.length} ayat). Maksimal 20 ayat sekali baca ya.`), true;
        const range = list.length > 1 ? `ayat ${r.from}-${r.to}` : `ayat ${r.from}`;
        const lines = [ayatHeader(r.surah, r.from, range), ''];
        list.forEach((v) => { lines.push(ayatBlock(v)); lines.push(''); });
        lines.push(`_Sumber: Al-Qur'an Kemenag RI_`);
        return reply(lines.join('\n').trim()), true;
      }

      case 'juz': {
        const j = Q.juzInfo(Number(text) || 1);
        const first = Q.verseList(j.startSurah, j.startA, Math.min(j.startA + 1, j.startSurah.verses.length));
        const lines = [
          `📚 *JUZ ${j.juz}*`,
          `Mulai: ${j.startSurah.latin} ${j.startA}`,
          `Selesai: ${j.endSurah.latin} ${j.endA}`,
          `Surah dalam juz ini (${j.names.length}):`,
          j.names.slice(0, 12).join(', ') + (j.names.length > 12 ? ` … +${j.names.length - 12}` : ''),
          '',
          ...first.map((v) => ayatBlock(v, { indo: 260 })),
          '',
          `Baca: *${prefix}ayat ${j.startSurah.n}:${j.startA}-${Math.min(j.startA + 4, j.startSurah.verses.length)}*`,
        ];
        return reply(lines.join('\n')), true;
      }

      case 'tafsir': {
        if (!text) return reply(`📚 Contoh: *${prefix}tafsir Al-Baqarah 255*`), true;
        const r = Q.parseRef(text);
        if (!r) return reply('Referensi tidak dikenali. Contoh: *.tafsir 2:255*'), true;
        if (looksLikeBible(text)) return false;
        const data = await cached(`tafsir:${r.surah.n}`, 30 * 60 * 1000, async () => {
          const j = await fetchJson(`${EQURAN}/tafsir/${r.surah.n}`, 20000);
          if (!j.data || !Array.isArray(j.data.tafsir)) throw new Error('tafsir tidak tersedia');
          return j.data.tafsir;
        });
        const t = data.find((x) => Number(x.ayat) === r.from);
        if (!t || !t.teks) return reply(`Tafsir untuk ayat ${r.from} tidak ditemukan.`), true;
        return reply([
          `📚 *Tafsir ${r.surah.latin} ${r.from}* (QS ${r.surah.n}:${r.from})`,
          '',
          cut(t.teks, 3500),
          '',
          `_Sumber: Tafsir Kemenag (equran.id)_`,
        ].join('\n')), true;
      }

      case 'randomayat': {
        if (text && looksLikeBible(text)) return false;
        let s = null;
        if (text) s = Q.findSurah(text);
        let v;
        if (s) {
          const a = 1 + Math.floor(Math.random() * s.verses.length);
          const [arab, latin, indo] = s.verses[a - 1];
          v = { surah: s.n, latinSurah: s.latin, ayat: a, arab, latin, indo };
        } else v = Q.randomVerse();
        return reply([
          '🎲 *AYAT ACAK*',
          `📖 *${v.latinSurah} ${v.ayat}* (QS ${v.surah}:${v.ayat})`,
          '',
          ayatBlock(v),
          '',
          `_Alkitab? Ketik ${prefix}randomayat Mazmur._`,
        ].join('\n')), true;
      }

      case 'surahlist': {
        const lines = ['📜 *DAFTAR 114 SURAH*', ''];
        for (const s of Q.surahs()) lines.push(`${s.n}. *${s.latin}* (${s.ayatCount}) • ${s.place === 'Mekah' ? 'Makkiyah' : 'Madaniyah'}`);
        lines.push('', `Buka: *${prefix}surah <nomor/nama>*`);
        return reply(lines.join('\n')), true;
      }

      case 'murottal': {
        if (!text) return reply(`🎧 Contoh:\n• *${prefix}murottal 1* (surah Al-Fatihah)\n• *${prefix}murottal 2:255* (ayat kursi)\n• *${prefix}murottal 1 5* (qari id 5, lihat *${prefix}qari*)`), true;
        const parts = text.split(/\s+/);
        let r = Q.parseRef(parts[0]);
        if (!r) {
          const s = Q.findSurah(parts[0]);
          if (s) r = { surah: s, from: 1, to: s.verses.length };
        }
        if (!r) return reply('Referensi tidak dikenali. Contoh: *.murottal 1* atau *.murottal 2:255*'), true;
        const qariId = parts[1] ? Number(parts[1]) : 0;
        let url, label;
        const single = r.from === r.to;
        if (single) {
          url = Q.partialAudio(r.surah.n, r.from);
          label = `${r.surah.latin} ${r.from} (Misyari Rasyid)`;
        } else if (qariId) {
          const list = await reciters();
          const q = list.find((x) => x.reciterId === qariId);
          if (!q) return reply(`Qari id ${qariId} tidak ditemukan. Lihat *${prefix}qari*.`), true;
          url = `${String(q.server).replace(/\/$/, '')}/${String(r.surah.n).padStart(3, '0')}.mp3`;
          label = `${r.surah.latin} (${q.name})`;
        } else {
          url = Q.fullAudio(r.surah.n);
          label = `${r.surah.latin} (Misyari Rasyid)`;
        }
        const res = await downloadAudio(url);
        if (res.tooBig) {
          return reply(`🎧 Audio *${label}* terlalu besar untuk dikirim (${(res.size / 1048576).toFixed(1)} MB).\nBuka langsung: ${url}`), true;
        }
        await reply(`🎧 Mengirim murottal *${label}*…`);
        await ctx.sock.sendMessage(ctx.from, { audio: res.buf, mimetype: 'audio/mpeg', ptt: false, fileName: `${label}.mp3` }, config.quotedReply ? { quoted: ctx.msg } : undefined);
        return true;
      }

      case 'qari':
      case 'listqari': {
        const list = await reciters();
        const seen = new Set();
        const rows = [];
        for (const q of list) {
          if (seen.has(q.reciterId)) continue;
          seen.add(q.reciterId);
          rows.push(`${q.reciterId}. *${q.name}*`);
          if (rows.length >= 20) break;
        }
        return reply([
          '🎙️ *DAFTAR QARI* (mp3quran)',
          '',
          ...rows,
          '',
          `Pakai: *${prefix}murottal 1 <id qari>*`,
        ].join('\n')), true;
      }

      // ── Doa, dzikir, asmaul husna ─────────────────────────────────────
      case 'doaharian': {
        const harian = D.doaAll().filter((d) => d.source === 'harian');
        const d = (harian.length ? harian : D.doaAll())[Math.floor(Math.random() * (harian.length || D.doaAll().length))];
        if (!d) return reply('Doa tidak tersedia.'), true;
        return reply([
          `🤲 *${d.judul}*`,
          d.ayat ? `📖 ${d.ayat}` : '',
          '',
          `🕋 ${d.doa}`,
          d.latin ? `_${d.latin}_` : '',
          '',
          cut(d.artinya, 700),
          '',
          `_Sumber: myQuran.com_`,
        ].filter((x, i) => x !== '' || i === 2).join('\n').replace(/\n{3,}/g, '\n\n').trim()), true;
      }

      case 'dzikirpagi':
      case 'dzikirpetang': {
        const petang = command === 'dzikirpetang';
        const items = D.dzikir(petang ? 'petang' : 'pagi');
        const lines = [petang ? '🌙 *DZIKIR PETANG*' : '🌅 *DZIKIR PAGI*', `${fmtTanggal()}`, ''];
        items.forEach((it, i) => {
          lines.push(`*${i + 1}. ${it.label}*`);
          lines.push(`🕋 ${it.arab}`);
          if (it.latin) lines.push(`_${cut(it.latin, 300)}_`);
          lines.push(cut(it.indo, 320));
          lines.push('');
        });
        return reply(lines.join('\n').trim()), true;
      }

      case 'asmaulhusna': {
        const list = D.asmaulHusna();
        const n = Number(text);
        if (Number.isInteger(n) && n >= 1 && n <= list.length) {
          const a = list[n - 1];
          return reply(`☝️ *${a.latin}* (${a.arabic})\nAsma no. ${a.index}\n\n${a.translation_id}`), true;
        }
        const lines = ['☝️ *ASMAUL HUSNA (99)*', ''];
        for (const a of list) lines.push(`${a.index}. *${a.latin}* (${a.arabic}) — ${cut(a.translation_id, 60)}`);
        lines.push('', `Detail: *${prefix}asmaulhusna 1*`);
        return reply(lines.join('\n')), true;
      }

      // ── Sholat & kiblat ──────────────────────────────────────────────
      case 'jadwalsholat':
      case 'imsak': {
        const city = await resolveCity(text, ctx);
        const sched = await sholatSchedule(city.id, todayJakarta());
        const j = sched.jadwal;
        if (command === 'imsak') {
          return reply([
            `🌙 *IMSak & SUBUH — ${sched.lokasi}*`,
            `📅 ${j.tanggal}`,
            '',
            `⏰ *Imsak:* ${j.imsak}`,
            `🕌 *Subuh:* ${j.subuh}`,
            `🌅 Terbit: ${j.terbit}`,
            '',
            `_Jadwal lengkap: ${prefix}jadwalsholat ${cut(text || city.lokasi, 25)}_`,
          ].join('\n')), true;
        }
        return reply([
          `🕌 *JADWAL SHOLAT — ${sched.lokasi}*`,
          `📅 ${j.tanggal}`,
          '',
          `⏰ *Imsak:* ${j.imsak}`,
          `🌙 *Subuh:* ${j.subuh}`,
          `🌅 Terbit: ${j.terbit}`,
          `☀️ Dhuha: ${j.dhuha}`,
          `🌞 *Dzuhur:* ${j.dzuhur}`,
          `🌤️ *Ashar:* ${j.ashar}`,
          `🌇 *Maghrib:* ${j.maghrib}`,
          `🌃 *Isya:* ${j.isya}`,
          '',
          `_Sumber: myQuran.com (Kemenag)_`,
        ].join('\n')), true;
      }

      case 'arahkiblat': {
        const raw = String(text || '').trim() || lastCity.get(ctx.senderJid) || 'Jakarta';
        const geo = await geocode(raw);
        lastCity.set(ctx.senderJid, raw);
        const deg = qiblaBearing(geo.lat, geo.lng);
        return reply([
          `🧭 *ARAH KIBLAT — ${geo.name}${geo.country ? ', ' + geo.country : ''}*`,
          `📍 ${geo.lat.toFixed(4)}, ${geo.lng.toFixed(4)}`,
          '',
          `Arah kiblat: *${deg.toFixed(1)}°* dari Utara (searah jarum jam)`,
          `≈ ${compassDir(deg)} menuju Ka'bah`,
          '',
          `_Ka'bah: 21.4225°N, 39.8262°E_`,
        ].join('\n')), true;
      }

      // ── Hadits ───────────────────────────────────────────────────────
      case 'hadits': {
        const parts = text.split(/\s+/).filter(Boolean);
        if (parts[0] && /^arbain$/i.test(parts[0])) {
          const n = Number(parts[1]) || 1 + Math.floor(Math.random() * 42);
          const h = await haditsArbain(Math.max(1, Math.min(42, n)));
          return reply([
            `📜 *HADITS ARBAIN ${h.no}*`,
            `🏷️ ${h.title}`,
            '',
            `🕋 ${cut(h.arab, 1200)}`,
            '',
            cut(h.indo, 1800),
            '',
            `_1-42: ${prefix}hadits arbain <nomor>_`,
          ].join('\n')), true;
        }
        if (parts[0] && Number(parts[0])) {
          const j = await fetchJson(`${MYQURAN}/hadits/koleksi/no/${Number(parts[0])}`);
          if (!j.status) return reply('Hadits tidak ditemukan.'), true;
          const d = j.data;
          return reply([`📜 *HADITS #${d.id}*`, '', `🕋 ${cut(d.ar && d.ar.hadis, 1200)}`, '', cut(d.idn && d.idn.hadis, 1800)].join('\n')), true;
        }
        const h = await haditsRandom();
        return reply([
          '📜 *HADITS ACAK*',
          `🏷️ ${cut(h.title, 300)}`,
          '',
          `🕋 ${cut(h.arab, 900)}`,
          '',
          cut(h.indo, 1500),
          '',
          `_Sumber: myQuran.com • ${prefix}hadits arbain 1 untuk hadits Arbain_`,
        ].join('\n')), true;
      }

      // ── Kuis ────────────────────────────────────────────────────────
      case 'quizislam': {
        const key = stateKey(ctx);
        const st = quizState.get(key);
        if (st && Date.now() - st.at < QUIZ_TTL) {
          const choice = parseChoice(text, st.options);
          if (choice == null) return reply(`🕌 Jawab dengan *${prefix}quizislam A* (atau B/C/D).`), true;
          quizState.delete(key);
          if (choice === st.answerIdx) {
            const n = (quizScore.get(key) || 0) + 1;
            quizScore.set(key, n);
            return reply(`✅ *Benar!* Jawabannya *${st.options[choice]}*.\n${st.q.ref ? `📖 ${st.q.ref}\n` : ''}🔥 Skor: *${n}*\nKetik *${prefix}quizislam* untuk soal baru.`), true;
          }
          return reply(`😕 Belum tepat. Jawaban benar: *${st.options[st.answerIdx]}*.\n${st.q.ref ? `📖 ${st.q.ref}\n` : ''}\nKetik *${prefix}quizislam* untuk coba lagi.`), true;
        }
        return startQuiz(ctx), true;
      }

      // ── Hafalan & khatam ────────────────────────────────────────────
      case 'hafalan': {
        const parts = text.split(/\s+/).filter(Boolean);
        const sub = (parts[0] || '').toLowerCase();
        if (sub === 'add' || sub === 'tambah') {
          const ref = parts.slice(1).join(' ');
          if (!ref) return reply(`Contoh: *${prefix}hafalan add 2:255*`), true;
          const p = Q.parseRef(ref);
          if (!p) return reply('Referensi tidak dikenali. Contoh: 2:255 atau Al-Baqarah 255'), true;
          const r = D.hafalanAdd(ctx.senderJid, `${p.surah.n}:${p.from}`);
          return reply(r.ok ? `📚 Tersimpan: *${p.surah.latin} ${p.from}* (total ${r.total})` : `Ayat itu sudah ada di hafalanmu (total ${r.total}).`), true;
        }
        if (sub === 'hapus' || sub === 'del' || sub === 'delete') {
          const r = D.hafalanDel(ctx.senderJid, parts.slice(1).join(' '));
          return reply(r.ok ? `🗑️ Dihapus. Sisa ${r.total} hafalan.` : 'Ayat itu tidak ada di daftar hafalanmu.'), true;
        }
        if (sub === 'acak') {
          const v = Q.randomVerse();
          return reply(['📚 *LATIHAN HAFALAN*', '', ayatBlock(v), '', `Simpan: *${prefix}hafalan add ${v.surah}:${v.ayat}*`].join('\n')), true;
        }
        const list = D.hafalanList(ctx.senderJid);
        if (!list.length) return reply(`📚 Hafalanmu masih kosong.\nTambah: *${prefix}hafalan add 2:255*\nLatihan: *${prefix}hafalan acak*`), true;
        return reply([
          `📚 *HAFALAN KAMU* (${list.length})`, '',
          ...list.slice(0, 30).map((h, i) => `${i + 1}. *${h.ref}*${hafalanPreview(h.ref) ? `\n   ${hafalanPreview(h.ref)}` : ''}`),
          '',
          `Tambah: *${prefix}hafalan add <ref>* • Hapus: *${prefix}hafalan hapus <ref>* • Acak: *${prefix}hafalan acak*`,
        ].join('\n')), true;
      }

      case 'khatam': {
        const arg = String(text || '').trim().toLowerCase();
        if (arg === 'reset') {
          D.khatamReset(ctx.senderJid);
          return reply('🔄 Progress khatam di-reset. Mulai lagi dari juz 1 ya.'), true;
        }
        const n = Number(arg);
        if (Number.isInteger(n) && n >= 1 && n <= 30) {
          const r = D.khatamToggle(ctx.senderJid, n);
          return reply(r.done ? `✅ Juz ${n} ditandai selesai (${r.total}/30).` : `↩️ Tanda juz ${n} dibatalkan (${r.total}/30).`), true;
        }
        if (arg) return reply(`Contoh: *${prefix}khatam 5* (tandai juz 5) atau *${prefix}khatam reset*`), true;
        const done = D.khatamList(ctx.senderJid);
        const filled = Math.round(done.length / 30 * 12);
        const bar = '█'.repeat(filled) + '░'.repeat(12 - filled);
        return reply([
          '📖 *KHATAM AL-QUR\'AN*',
          '',
          `[${bar}] ${done.length}/30 juz (${Math.round(done.length / 30 * 100)}%)`,
          done.length ? `Selesai: ${done.map((x) => 'juz ' + x).join(', ')}` : 'Belum ada juz yang ditandai.',
          '',
          `Tandai: *${prefix}khatam <1-30>* • Reset: *${prefix}khatam reset*`,
        ].join('\n')), true;
      }

      // ── App Al-Qur'an offline ────────────────────────────────────────
      case 'al-quranapp': {
        const app = require('../quran-html').buildQuranApp();
        const { sendHtmlDocument } = globalThis.__BAILEYS__ || {};
        if (typeof sendHtmlDocument !== 'function') throw new Error('pengirim dokumen HTML tidak tersedia');
        await sendHtmlDocument(ctx.sock, ctx.from, app.html, {
          fileName: 'Al-Quran-Kemenag.html',
          caption: '📖 *Al-Qur\'an Digital lengkap*\nSeluruh 114 surah ada di dalam file ini dan tetap jalan tanpa internet. Simpan file-nya, lalu buka di browser HP untuk membaca, mencari surah, dan memutar murottal.',
          ...(config.quotedReply ? { quoted: ctx.msg } : {}),
        });
        return true;
      }

      default:
        return false;
    }
  } catch (e) {
    console.error(`[islamic:${command}] gagal:`, (e && e.stack) || e);
    await reply(`😕 Ups, *${prefix}${command}* belum berhasil: ${cut((e && e.message) || e, 140)}`);
    return true;
  }
};

module.exports._test = { quizState, quizScore, startQuiz, looksLikeBible, qiblaBearing, compassDir };
