// Kategori CHRISTIAN: 21 fitur Alkitab, doa, kidung, renungan, kuis.
// Sumber aktif:
// - Teks Alkitab TB: API alkitab.sabda.org + data lokal assets/alkitab
// - KJ/PKJ/NKB: scrape alkitab.mobi/kidung
// - Lagu rohani: Blogger feed lagurohani.id
// - Renungan: RSS renunganharian.net
// - Ayat harian: sabda.org (fallback daftar referensi TB lokal)
const config = require('../../config');
const B = require('../christian-bible');
const S = require('../christian-songs');
const D = require('../christian-data');

const prefix = config.prefix;
const UA = 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';

const cut = (s, n) => {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1).trim() + '…' : s;
};

function decodeXml(s) {
  return String(s ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch { return ''; } })
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch { return ''; } });
}
const cleanHtml = (s) => decodeXml(String(s ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const xmlTag = (block, name) => {
  const m = String(block).match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i'));
  return m ? m[1] : '';
};
const fmtDate = (d = new Date()) => d.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtDateTime = (s) => {
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return fmtDate();
  return d.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

async function fetchText(url, timeout = 15000) {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

// ── Alkitab: API Sabda + fallback data lokal ───────────────────────────────
const sabdaCache = new Map();
async function fetchSabda(ref) {
  const hit = sabdaCache.get(ref);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.data;
  const url = `https://alkitab.sabda.org/api/passage.php?passage=${encodeURIComponent(ref)}&version=tb`;
  const xml = await fetchText(url, 12000);
  const title = decodeXml(xmlTag(xml, 'title')).trim();
  const book = decodeXml((xml.match(/<book\s+name="([^"]+)"/i) || [])[1] || '');
  const chapter = Number(xmlTag(xml, 'chap')) || 0;
  const verses = [...xml.matchAll(/<verse>([\s\S]*?)<\/verse>/gi)].map((m) => {
    const b = m[1];
    return {
      n: Number(xmlTag(b, 'number')) || 0,
      heading: decodeXml(xmlTag(b, 'title')).trim(),
      text: decodeXml(xmlTag(b, 'text')).trim(),
    };
  }).filter((v) => v.text);
  if (!verses.length) throw new Error('passage kosong');
  const data = { ref: title || ref, book, chapter, verses };
  sabdaCache.set(ref, { at: Date.now(), data });
  if (sabdaCache.size > 100) sabdaCache.delete(sabdaCache.keys().next().value);
  return data;
}

async function resolvePassage(refText, { mode = 'exact' } = {}) {
  const parsed = B.parseRef(refText);
  if (mode === 'chapter') {
    parsed.verseStart = null;
    parsed.verseEnd = null;
  } else if (mode === 'single') {
    if (parsed.verseStart == null) { parsed.verseStart = 1; parsed.verseEnd = 1; }
    else if (parsed.verseEnd == null) parsed.verseEnd = parsed.verseStart;
  }
  const ref = B.refLabel(parsed);
  try {
    const data = await fetchSabda(ref);
    return { ...data, wholeChapter: parsed.verseStart == null, source: 'alkitab.sabda.org' };
  } catch (e) {
    const local = B.getPassage(parsed);
    return {
      ref: local.ref, book: local.book, chapter: local.chapter,
      verses: local.verses.map((v) => ({ n: v.n, text: v.text, heading: '' })),
      wholeChapter: local.wholeChapter, source: 'data lokal TB',
    };
  }
}

// Section primitive HTML untuk kartu rich (sama persis dengan kartu game di
// lib/case/game.js yang sudah terbukti tampil di WhatsApp).
function htmlSection(html, trusted = []) {
  return {
    __typename: 'GenAIUnifiedResponseSection',
    view_model: {
      __typename: 'GenAISingleLayoutViewModel',
      primitive: {
        __typename: 'FOAHtmlPrimitiveDemoDONOTUSE',
        trusted_sources: Array.isArray(trusted) ? trusted : [],
        payload: html,
      },
    },
  };
}

// Kirim kartu HTML Alkitab lewat AIRich (jalur yang sama dengan kartu game).
async function sendAlkitabCard(ctx, card) {
  const AIRich = (globalThis.__BAILEYS__ || {}).AIRich;
  if (typeof AIRich !== 'function') throw new Error('AIRich tidak tersedia');
  const rich = new AIRich(ctx.sock);
  rich.addSection(htmlSection(card.html, card.trustedSources));
  rich.addText(`📖 Ketik ${prefix}alkitab Yohanes 3:16 untuk ayat cepat.`);
  rich.addTip('Pilih kitab dari daftar isi, lalu pilih pasal. A−/A+ mengatur ukuran huruf.');
  await rich.send(ctx.from, config.quotedReply ? { quoted: ctx.msg } : {});
}

// Kirim aplikasi Alkitab lengkap (1 file HTML seluruh TB) sebagai dokumen.
async function sendAlkitabApp(ctx) {
  const app = require('../christian-html').buildAlkitabApp();
  const { sendHtmlDocument } = globalThis.__BAILEYS__ || {};
  if (typeof sendHtmlDocument !== 'function') throw new Error('pengirim dokumen HTML tidak tersedia');
  await sendHtmlDocument(ctx.sock, ctx.from, app.html, {
    fileName: 'Alkitab-TB.html',
    caption: '📖 *Alkitab TB lengkap*\nSeluruh 66 kitab ada di dalam file ini dan tetap jalan tanpa internet. Simpan file-nya, lalu buka di browser HP untuk membaca, mencari kata, dan berpindah pasal.',
    ...(config.quotedReply ? { quoted: ctx.msg } : {}),
  });
  return app;
}

function formatPassage(p) {
  const lines = [`📖 *${p.ref}* (TB)`, ''];
  if (p.wholeChapter) {
    for (const v of p.verses) {
      if (v.heading) lines.push(`_${v.heading}_`);
      lines.push(`*${v.n}.* ${v.text}`);
    }
  } else if (p.verses.length === 1) {
    lines.push(`“${p.verses[0].text}”`);
  } else {
    for (const v of p.verses) {
      if (v.heading) lines.push(`_${v.heading}_`);
      lines.push(`*${v.n}.* ${v.text}`);
    }
  }
  lines.push('', `_Sumber: Alkitab Terjemahan Baru (LAI) • ${p.source}_`);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function formatRandomVerse(v, title = 'AYAT ACAK') {
  return [
    `🎲 *${title}*`,
    `📖 *${v.ref}* (TB)`,
    '',
    `“${v.text}”`,
    '',
    `_Ketik ${prefix}pasal ${v.book} ${v.chapter} untuk membaca satu pasal._`,
  ].join('\n');
}

// ── Renungan Harian ────────────────────────────────────────────────────────
let renunganCache = null;
async function getRenungan() {
  if (renunganCache && Date.now() - renunganCache.at < 10 * 60 * 1000) return renunganCache.data;
  const xml = await fetchText('https://www.renunganharian.net/?format=feed&type=rss', 15000);
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  if (!items.length) throw new Error('RSS renungan kosong');
  const it = items[0];
  const title = cleanHtml(xmlTag(it, 'title'));
  const link = decodeXml(xmlTag(it, 'link')).trim();
  const pubDate = cleanHtml(xmlTag(it, 'pubDate'));
  const desc = cleanHtml(xmlTag(it, 'description'));
  const rawDesc = xmlTag(it, 'description');
  let bacaan = '';
  const bm = rawDesc.match(/Baca[\s\S]{0,200}?<strong>([\s\S]*?)<\/strong>/i);
  if (bm) bacaan = cleanHtml(bm[1]);
  const rapiBacaan = (s) => String(s || '').toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase()).replace(/\bDan\b/g, 'dan');
  bacaan = rapiBacaan(bacaan);
  let body = '';
  if (link) {
    try {
      const html = await fetchText(link, 15000);
      const start = html.indexOf('<div class="item-page">');
      if (start >= 0) {
        const chunk = html.slice(start, start + 16000);
        if (!bacaan) {
          const hb = chunk.match(/Baca[\s\S]{0,200}?<strong>([\s\S]*?)<\/strong>/i);
          if (hb) bacaan = rapiBacaan(cleanHtml(hb[1]));
        }
        const paras = [...chunk.matchAll(/<p[\s>]([\s\S]*?)<\/p>/gi)]
          .map((m) => cleanHtml(m[1]))
          .filter(Boolean);
        if (paras.length) {
          const useful = paras.slice(1).filter((p) =>
            p.length > 60 && !/renunganharian\.net|Anda diberkati|Alkitab Terjemahan|Didukung oleh|Hak cipta|^—/i.test(p)
            && !/^RASA HORMAT/i.test(p));
          body = useful.slice(0, 2).join('\n\n');
        }
      }
    } catch (e) { /* pakai ringkasan RSS */ }
  }
  if (!body) body = cut(desc.replace(/^Baca\s*[:\-]?\s*/i, ''), 900);
  const data = { title, link, date: fmtDateTime(pubDate), bacaan, body: cut(body, 1300) };
  renunganCache = { at: Date.now(), data };
  return data;
}

// ── Ayat hari ini ──────────────────────────────────────────────────────────
let ayahCache = null;
async function getAyatHarian() {
  const dayKey = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  if (ayahCache && ayahCache.dayKey === dayKey) return ayahCache.data;
  const today = fmtDate();
  let created = null;
  try {
    const html = await fetchText('https://www.sabda.org/renungan/', 15000);
    const m = html.match(/Alkitab Hari Ini[\s\S]{0,1500}?alkitab\.sabda\.org\/\?([^"']+)["'][^>]*>([^<]+)</i);
    if (m) {
      const raw = decodeURIComponent(m[1]).replace(/\+/g, ' ').trim();
      const parsed = B.parseRef(raw);
      const ref = B.refLabel(parsed);
      let text = '';
      let shownRef = ref;
      try {
        const p = await fetchSabda(ref);
        text = p.verses.map((v) => v.text).join(' ');
        shownRef = p.ref || ref;
      } catch {
        const local = B.getPassage(parsed);
        text = local.verses.map((v) => v.text).join(' ');
      }
      if (text) created = { ref: shownRef, text, source: 'sabda.org' };
    }
  } catch (e) { /* fallback lokal */ }
  if (!created) {
    const dayIdx = Math.floor(Date.now() / 86400000);
    const ref = D.DAILY_REFS[dayIdx % D.DAILY_REFS.length];
    const local = B.getPassage(B.parseRef(ref));
    created = { ref: local.ref, text: local.verses.map((v) => v.text).join(' '), source: 'Alkitab TB' };
  }
  const data = { ...created, today };
  ayahCache = { dayKey, data };
  return data;
}

// ── Doa & renungan statis ──────────────────────────────────────────────────
function showPrayer(p, icon = '🙏') {
  return [
    `${icon} *${p.title}*`,
    p.ref ? `📖 ${p.ref}` : '',
    '',
    p.text,
  ].filter((x, i) => x !== '' || i === 2).join('\n').trim();
}

function findPrayer(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return { matches: [] };
  const num = Number(q);
  if (Number.isInteger(num) && num >= 1 && num <= D.PRAYERS.length) return { one: D.PRAYERS[num - 1] };
  const exact = D.PRAYERS.find((p) => p.title.toLowerCase() === q || p.title.toLowerCase() === `doa ${q}`);
  if (exact) return { one: exact };
  const tokens = q.split(/\s+/).filter((t) => t && t !== 'doa');
  if (!tokens.length) return { matches: D.PRAYERS };
  let matches = D.PRAYERS.filter((p) => {
    const hay = `${p.title} ${p.category} ${p.ref || ''}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });
  if (!matches.length) {
    matches = D.PRAYERS.filter((p) => {
      const hay = `${p.title} ${p.category} ${p.ref || ''} ${p.text}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }
  if (matches.length === 1) return { one: matches[0] };
  return { matches };
}

// ── Kuis & tebak ayat (state per pengguna) ────────────────────────────────
const QUIZ_TTL = 10 * 60 * 1000;
const quizState = new Map();
const quizScore = new Map();
const tebakState = new Map();
const tebakScore = new Map();
const stateKey = (ctx) => `${ctx.from}|${ctx.senderJid}`;

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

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
  const answerIdx = opts.indexOf(correct);
  const key = stateKey(ctx);
  quizState.set(key, { q, options: opts, answerIdx, at: Date.now() });
  const letters = ['A', 'B', 'C', 'D'];
  const lines = [
    '🧠 *KUIS ALKITAB*',
    '',
    q.q,
    '',
    ...opts.map((o, i) => `${letters[i]}. ${o}`),
    '',
    `Jawab dengan *${prefix}quizalkitab A* (atau B/C/D).`,
  ];
  return ctx.reply(lines.join('\n'));
}

function startTebak(ctx) {
  let v = null;
  for (let i = 0; i < 40; i++) {
    const r = B.randomVerse();
    if (r.text.length >= 60 && r.text.length <= 240 && !/[<>]/.test(r.text)) { v = r; break; }
  }
  if (!v) v = B.randomVerse();
  const books = B.allBooks().map((b) => b.name);
  const wrong = shuffle(books.filter((b) => b !== v.book)).slice(0, 3);
  const opts = shuffle([v.book, ...wrong]);
  const answerIdx = opts.indexOf(v.book);
  tebakState.set(stateKey(ctx), { v, options: opts, answerIdx, at: Date.now() });
  const letters = ['A', 'B', 'C', 'D'];
  const lines = [
    '📖 *TEBAK AYAT*',
    '',
    `“${cut(v.text, 260)}”`,
    '',
    'Ayat ini berasal dari kitab mana?',
    '',
    ...opts.map((o, i) => `${letters[i]}. ${o}`),
    '',
    `Jawab dengan *${prefix}tebakayat A* (atau B/C/D).`,
  ];
  return ctx.reply(lines.join('\n'));
}

// ── Handler utama ──────────────────────────────────────────────────────────
module.exports = async (ctx) => {
  const { command, args } = ctx;
  const reply = ctx.reply;
  const text = String(ctx.text || args.join(' ')).trim();

  try {
    switch (command) {
      case 'alkitab': {
        const wantsApp = /^(app|file|offline)$/i.test(text);
        if (wantsApp) {
          try { await sendAlkitabApp(ctx); }
          catch (e) {
            console.error('[alkitabapp] gagal:', (e && e.message) || e);
            await reply(`📖 Maaf, file Alkitab belum bisa dikirim: ${cut((e && e.message) || e, 140)}`);
          }
          return true;
        }
        const wantsHtml = !text || /^html\b/i.test(text);
        if (wantsHtml) {
          const refArg = text.replace(/^html\s*/i, '').trim();
          try {
            const card = require('../christian-html').buildAlkitabHtml(refArg || undefined);
            await sendAlkitabCard(ctx, card);
          } catch (e) {
            console.error('[alkitab:html] gagal:', (e && e.message) || e);
            await reply(`📖 Kartu Alkitab belum bisa dikirim${e && e.message ? `: ${cut(e.message, 120)}` : '.'}\nCoba *${prefix}alkitab Yohanes 3:16* ya.`);
          }
          return true;
        }
        let p;
        try { p = await resolvePassage(text); }
        catch (e) { return reply(`😕 ${e.message}\nContoh: *${prefix}alkitab Yohanes 3:16*`), true; }
        return reply(formatPassage(p)), true;
      }

      case 'alkitabapp': {
        try { await sendAlkitabApp(ctx); }
        catch (e) {
          console.error('[alkitabapp] gagal:', (e && e.message) || e);
          await reply(`📖 Maaf, file Alkitab belum bisa dikirim: ${cut((e && e.message) || e, 140)}`);
        }
        return true;
      }

      case 'ayat': {
        if (!text) {
          const v = B.randomVerse();
          return reply(formatRandomVerse(v, 'AYAT ALKITAB')), true;
        }
        let p;
        try { p = await resolvePassage(text, { mode: 'single' }); }
        catch (e) { return reply(`😕 ${e.message}\nContoh: *${prefix}ayat Yohanes 3:16*`), true; }
        return reply(formatPassage(p)), true;
      }

      case 'pasal': {
        if (!text) return reply(`📖 Contoh: *${prefix}pasal Yohanes 3*`), true;
        let p;
        try { p = await resolvePassage(text, { mode: 'chapter' }); }
        catch (e) { return reply(`😕 ${e.message}\nContoh: *${prefix}pasal Yohanes 3*`), true; }
        return reply(formatPassage(p)), true;
      }

      case 'randomayat': {
        let v;
        const buku = String(text || '').replace(/^(alkitab|bible|injil)\s*/i, '').trim();
        try { v = B.randomVerse({ book: buku || undefined }); }
        catch (e) { return reply(`😕 ${e.message}`), true; }
        return reply(formatRandomVerse(v)), true;
      }

      case 'cariayat': {
        if (!text) return reply(`🔍 Contoh: *${prefix}cariayat kasih*`), true;
        let res;
        try { res = B.searchVerses(text, { limit: 5, maxScan: 20000 }); }
        catch (e) { return reply(`😕 ${e.message}`), true; }
        if (!res.total) return reply(`🔍 Tidak ditemukan ayat yang mengandung *${cut(text, 40)}*.\nCoba kata kunci lain ya.`), true;
        const lines = [`🔍 *CARI AYAT: "${cut(text, 40)}"*`, `Ditemukan *${res.total}${res.total >= 20000 ? '+' : ''}* ayat (menampilkan ${res.matches.length}).`, ''];
        res.matches.forEach((m, i) => {
          lines.push(`${i + 1}. *${m.ref}*`);
          lines.push(`   ${cut(m.text, 190)}`);
          if (i < res.matches.length - 1) lines.push('');
        });
        lines.push('', `_Ketik ${prefix}alkitab <referensi> untuk membaca ayat lengkap._`);
        return reply(lines.join('\n')), true;
      }

      case 'renungan': {
        const r = await getRenungan();
        const lines = [
          '✝️ *RENUNGAN HARIAN*',
          `📖 *${r.title}*`,
          `🗓️ ${r.date}`,
          '',
          r.bacaan ? `📌 *Bacaan:* ${r.bacaan}` : '',
          '',
          r.body,
          '',
          r.link ? `🔗 ${r.link}` : '',
          '_Sumber: renunganharian.net_',
        ].filter((x, i) => x !== '' || i === 3 || i === 5).join('\n').replace(/\n{3,}/g, '\n\n').trim();
        return reply(lines), true;
      }

      case 'ayatharian': {
        const a = await getAyatHarian();
        const lines = [
          '📖 *AYAT HARI INI*',
          `🗓️ ${a.today}`,
          '',
          `*${a.ref}* (TB)`,
          `“${a.text}”`,
          '',
          `_Sumber: ${a.source}_`,
        ];
        return reply(lines.join('\n')), true;
      }

      case 'doakristen': {
        if (!text) {
          const lines = [
            '🙏 *KUMPULAN DOA KRISTEN*',
            '',
            ...D.PRAYERS.map((p, i) => `${i + 1}. *${p.title}* — _${p.category}_`),
            '',
            `Ketik *${prefix}doakristen <nomor/judul>* untuk membaca doanya.`,
          ];
          return reply(lines.join('\n')), true;
        }
        const found = findPrayer(text);
        if (found.one) return reply(showPrayer(found.one)), true;
        if (found.matches.length) {
          const lines = [
            `🙏 *Doa ditemukan (${found.matches.length}):*`,
            ...found.matches.slice(0, 10).map((p, i) => `${i + 1}. *${p.title}*`),
            '',
            `Ketik *${prefix}doakristen <judul>* lebih spesifik ya.`,
          ];
          return reply(lines.join('\n')), true;
        }
        return reply(`🙏 Doa *${cut(text, 40)}* belum ada di daftar.\nKetik *${prefix}doakristen* untuk melihat kumpulan doa.`), true;
      }

      case 'doabapakami': {
        let verses = [];
        try {
          const p = B.getPassage('Matius 6:9-13');
          verses = p.verses.map((v, i) => `${v.n}. ${i === 0 ? v.text.replace(/^Karena itu berdoalah demikian:\s*/i, '') : v.text}`);
        } catch {
          verses = D.DOA_BAPAKAMI_FALLBACK.verses;
        }
        const lines = [
          '🙏 *DOA BAPA KAMI*',
          `📖 ${D.DOA_BAPAKAMI_FALLBACK.ref} (TB)`,
          '',
          ...verses,
          '',
          '_Tuhan Yesus mengajarkan doa ini kepada murid-murid-Nya._',
        ];
        return reply(lines.join('\n')), true;
      }

      case 'doapagi': {
        let p = D.PRAYERS_PAGI[Math.floor(Math.random() * D.PRAYERS_PAGI.length)];
        const num = Number(text);
        if (Number.isInteger(num) && num >= 1 && num <= D.PRAYERS_PAGI.length) p = D.PRAYERS_PAGI[num - 1];
        return reply(showPrayer({ ...p, title: `Doa Pagi — ${p.title}` }, '🌅')), true;
      }

      case 'doamalam': {
        let p = D.PRAYERS_MALAM[Math.floor(Math.random() * D.PRAYERS_MALAM.length)];
        const num = Number(text);
        if (Number.isInteger(num) && num >= 1 && num <= D.PRAYERS_MALAM.length) p = D.PRAYERS_MALAM[num - 1];
        return reply(showPrayer({ ...p, title: `Doa Malam — ${p.title}` }, '🌙')), true;
      }

      case 'kidungjemaat':
      case 'pkj':
      case 'nkb': {
        const code = command === 'kidungjemaat' ? 'kj' : command;
        const meta = S.KIDUNG_BOOKS[code];
        if (!text) {
          const lines = [
            `🎵 *${meta.label} (${meta.short})*`,
            `Total ${meta.total} lagu.`,
            '',
            'Cara pakai:',
            `• *${prefix}${command} 1* — cari berdasarkan nomor`,
            `• *${prefix}${command} Haleluya* — cari berdasarkan judul`,
            '',
            `_Sumber: alkitab.mobi/kidung/${code}_`,
          ];
          return reply(lines.join('\n')), true;
        }
        const found = await S.searchKidung(code, text);
        if (found.exact) {
          const song = await S.getKidungSong(code, found.exact);
          return reply(`🎵 *${song.title}*\n_${meta.label} (${meta.short})_\n\n${song.lyrics}`), true;
        }
        if (!found.matches.length) {
          return reply(`🎵 Lagu *${cut(text, 40)}* tidak ditemukan di ${meta.label} (${meta.short}).\nCoba nomor atau kata lain ya.`), true;
        }
        if (found.matches.length > 1) {
          const lines = [
            `🎵 *${meta.label} — ${found.matches.length} lagu cocok:*`,
            '',
            ...found.matches.slice(0, 12).map((s) => `• *${s.title}*`),
            found.matches.length > 12 ? `… dan ${found.matches.length - 12} lainnya` : '',
            '',
            `Ketik *${prefix}${command} <nomor>* atau judul lebih spesifik.`,
          ].filter(Boolean);
          return reply(lines.join('\n')), true;
        }
        const song = await S.getKidungSong(code, found.matches[0].id);
        return reply(`🎵 *${song.title}*\n_${meta.label} (${meta.short})_\n\n${song.lyrics}`), true;
      }

      case 'lagurohani': {
        if (!text) {
          const latest = await S.fetchLrFeed({ max: 8 });
          const lines = [
            '🎵 *LAGU ROHANI*',
            '',
            'Lagu terbaru:',
            ...latest.map((s, i) => `${i + 1}. *${s.title}*`),
            '',
            `Cari lirik: *${prefix}lagurohani <judul>*`,
            '_Sumber: lagurohani.id_',
          ];
          return reply(lines.join('\n')), true;
        }
        const matches = await S.fetchLrFeed({ q: text, max: 5 });
        if (!matches.length) return reply(`🎵 Lagu rohani *${cut(text, 50)}* tidak ditemukan. Coba kata kunci lain ya.`), true;
        const song = await S.getLrSong(matches[0]);
        const others = matches.slice(1).map((s) => s.title);
        const lines = [
          `🎵 *${song.title}*`,
          '',
          song.lyrics,
          '',
          `🔗 ${song.link}`,
          others.length ? `_Hasil lain: ${others.join(', ')}_` : '',
          '_Sumber: lagurohani.id_',
        ].filter(Boolean);
        return reply(lines.join('\n')), true;
      }

      case 'kisahalkitab': {
        const q = text.toLowerCase();
        if (q === 'list' || q === 'daftar') {
          const lines = ['📜 *DAFTAR KISAH ALKITAB*', '', ...D.STORIES.map((s, i) => `${i + 1}. *${s.title}* (${s.ref})`), '', `Ketik *${prefix}kisahalkitab <nomor/judul>*`];
          return reply(lines.join('\n')), true;
        }
        let story;
        if (!text) story = D.STORIES[Math.floor(Math.random() * D.STORIES.length)];
        else {
          const num = Number(q);
          if (Number.isInteger(num) && num >= 1 && num <= D.STORIES.length) story = D.STORIES[num - 1];
          else {
            const tokens = q.split(/\s+/).filter(Boolean);
            const matches = D.STORIES.filter((s) => tokens.every((t) => `${s.title} ${s.ref} ${s.summary}`.toLowerCase().includes(t)));
            if (!matches.length) return reply(`📜 Kisah *${cut(text, 50)}* tidak ditemukan.\nKetik *${prefix}kisahalkitab list* untuk daftar kisah.`), true;
            if (matches.length > 1) {
              const lines = [`📜 *Kisah ditemukan (${matches.length}):*`, '', ...matches.slice(0, 10).map((s) => `• *${s.title}* (${s.ref})`), '', `Ketik *${prefix}kisahalkitab <judul>* lebih spesifik.`];
              return reply(lines.join('\n')), true;
            }
            story = matches[0];
          }
        }
        const lines = ['📜 *KISAH ALKITAB*', `*${story.title}*`, `📖 ${story.ref}`, '', story.summary, '', `💡 *Pesan:* ${story.moral}`, '', `_Ketik ${prefix}kisahalkitab list untuk kisah lain._`];
        return reply(lines.join('\n')), true;
      }

      case 'tokohalkitab': {
        const q = text.toLowerCase();
        if (q === 'list' || q === 'daftar') {
          const names = D.FIGURES.map((f, i) => `${i + 1}. ${f.name}`);
          const lines = ['👤 *DAFTAR TOKOH ALKITAB*', '', ...names, '', `Ketik *${prefix}tokohalkitab <nama>* untuk info.`];
          return reply(lines.join('\n')), true;
        }
        let fig;
        if (!text) fig = D.FIGURES[Math.floor(Math.random() * D.FIGURES.length)];
        else {
          const num = Number(q);
          if (Number.isInteger(num) && num >= 1 && num <= D.FIGURES.length) fig = D.FIGURES[num - 1];
          else {
            const tokens = q.split(/\s+/).filter(Boolean);
            let matches = D.FIGURES.filter((f) => tokens.every((t) => f.name.toLowerCase().includes(t)));
            if (!matches.length) matches = D.FIGURES.filter((f) => tokens.every((t) => `${f.name} ${f.role} ${f.ref} ${f.desc}`.toLowerCase().includes(t)));
            if (!matches.length) return reply(`👤 Tokoh *${cut(text, 50)}* tidak ditemukan.\nKetik *${prefix}tokohalkitab list* untuk daftar tokoh.`), true;
            if (matches.length > 1) {
              const lines = [`👤 *Tokoh ditemukan (${matches.length}):*`, '', ...matches.slice(0, 12).map((f) => `• *${f.name}* — ${f.role}`), '', `Ketik *${prefix}tokohalkitab <nama>* lebih spesifik.`];
              return reply(lines.join('\n')), true;
            }
            fig = matches[0];
          }
        }
        const lines = ['👤 *TOKOH ALKITAB*', `*${fig.name}*`, `🏷️ ${fig.role}`, `📖 ${fig.ref}`, '', fig.desc, '', `_Ketik ${prefix}tokohalkitab list untuk tokoh lain._`];
        return reply(lines.join('\n')), true;
      }

      case 'quizalkitab': {
        const key = stateKey(ctx);
        const st = quizState.get(key);
        const active = st && Date.now() - st.at < QUIZ_TTL;
        if (active) {
          const choice = parseChoice(text, st.options);
          if (choice == null) {
            return reply(`🧠 Jawab dengan *${prefix}quizalkitab A* (atau B/C/D).`), true;
          }
          quizState.delete(key);
          const letters = ['A', 'B', 'C', 'D'];
          if (choice === st.answerIdx) {
            const n = (quizScore.get(key) || 0) + 1;
            quizScore.set(key, n);
            return reply(`✅ *Benar!* Jawabannya *${letters[choice]}. ${st.options[choice]}*.\n${st.q.ref ? `📖 ${st.q.ref}\n` : ''}🔥 Skor kamu: *${n}*\n\nKetik *${prefix}quizalkitab* untuk soal baru.`), true;
          }
          return reply(`😕 Belum tepat. Jawaban yang benar: *${letters[st.answerIdx]}. ${st.options[st.answerIdx]}*.\n${st.q.ref ? `📖 ${st.q.ref}\n` : ''}\nKetik *${prefix}quizalkitab* untuk coba lagi.`), true;
        }
        return startQuiz(ctx), true;
      }

      case 'tebakayat': {
        const key = stateKey(ctx);
        const st = tebakState.get(key);
        const active = st && Date.now() - st.at < QUIZ_TTL;
        if (active) {
          const choice = parseChoice(text, st.options);
          if (choice == null) {
            return reply(`📖 Jawab dengan *${prefix}tebakayat A* (atau B/C/D).`), true;
          }
          tebakState.delete(key);
          if (choice === st.answerIdx) {
            const n = (tebakScore.get(key) || 0) + 1;
            tebakScore.set(key, n);
            return reply(`✅ *Benar!* Ayat itu berasal dari *${st.v.ref}*.\n\n“${cut(st.v.text, 220)}”\n\n🔥 Skor kamu: *${n}*\nKetik *${prefix}tebakayat* untuk tebak ayat lain.`), true;
          }
          return reply(`😕 Belum tepat. Ayat itu berasal dari *${st.v.ref}* (kitab ${st.v.book}).\n\nKetik *${prefix}tebakayat* untuk tebak ayat lain.`), true;
        }
        return startTebak(ctx), true;
      }

      case 'natal':
      case 'paskah': {
        const isNatal = command === 'natal';
        const rawName = text.replace(/^natal\s+/i, '').replace(/^paskah\s+/i, '').trim();
        const name = rawName ? cut(rawName, 30) : 'Sahabat';
        const greetings = isNatal ? D.NATAL_GREETINGS : D.PASKAH_GREETINGS;
        const refs = isNatal ? D.NATAL_REFS : D.PASKAH_REFS;
        const greeting = greetings[Math.floor(Math.random() * greetings.length)].replace(/\{name\}/g, name);
        const ref = refs[Math.floor(Math.random() * refs.length)];
        let verseText = '';
        let refLabel = ref;
        try {
          const p = await resolvePassage(ref);
          refLabel = p.ref;
          verseText = p.verses.map((v) => v.text).join(' ');
        } catch (e) { /* tanpa ayat */ }
        const lines = [
          isNatal ? '🎄 *SELAMAT NATAL*' : '✝️ *SELAMAT PASKAH*',
          '',
          greeting,
          '',
          verseText ? `📖 *${refLabel}* (TB)` : '',
          verseText ? `“${verseText}”` : '',
          '',
          isNatal ? '✨ _Tuhan Yesus memberkati._' : '🌅 _Kristus telah bangkit — Haleluya!_',
        ].filter((x, i) => x !== '' || i === 3);
        return reply(lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()), true;
      }

      default:
        return false;
    }
  } catch (e) {
    console.error(`[christian:${command}] gagal:`, (e && e.stack) || e);
    await reply(`😕 Ups, *${prefix}${command}* belum berhasil: ${cut((e && e.message) || e, 140)}`);
    return true;
  }
};

module.exports._test = { quizState, quizScore, tebakState, tebakScore, startQuiz, startTebak, getRenungan, getAyatHarian };
