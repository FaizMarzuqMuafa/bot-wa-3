// Kategori FUN: 50 fitur hiburan (teks acak, ramalan, cek-cek, gambar dari API gratis).
// API yang dipakai (tanpa key): JokeAPI, icanhazdadjoke, adviceslip, zenquotes,
// uselessfacts, dog.ceo, cataas, picsum, nekos.best, AniList, imgflip.
// waifu.pics (DNS mati) -> nekos.life, Jikan timeout dari server ini -> AniList.
const sharp = require('sharp');
const config = require('../../config');
const D = require('../fun-data');
const ui = require('../ui');
const { numberOf, jakarta, bar } = require('../utils');

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cap = (s) => { s = clean(s); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; };
const cut = (s, n = 800) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n).trim() + '…' : s; };
function hashStr(s) {
  let h = 5381; s = String(s ?? '');
  for (let i = 0; i < s.length; i++) h = (((h << 5) + h) + s.charCodeAt(i)) >>> 0;
  return h;
}
const seededPick = (arr, seed) => arr[hashStr(seed) % arr.length];
const seededInt = (seed, min, max) => min + (hashStr(seed) % (max - min + 1));
function seededPickN(arr, seed, n) {
  const out = []; let h = hashStr(seed);
  for (let i = 0; i < n && out.length < arr.length; i++) {
    h = (h * 1103515245 + 12345) >>> 0;
    const v = arr[h % arr.length];
    if (!out.includes(v)) out.push(v);
  }
  return out;
}
const pctBar = (pct) => `[${bar(Math.round(pct / 10) * 10)}] ${pct}%`;
const decodeEntities = (s) => String(s || '')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')
  .replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// ── HTTP helpers ────────────────────────────────────────────────────────────
const UA = `${config.botName} (${config.previewUrl})`;
async function fetchJson(url, { timeout = 12000, headers = {}, method, body } = {}) {
  const r = await fetch(url, {
    method, body,
    headers: { 'user-agent': UA, ...headers },
    signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
async function fetchBuf(url, { timeout = 25000, headers = {} } = {}) {
  const r = await fetch(url, { headers: { 'user-agent': UA, ...headers }, signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
function sendImage(ctx, buf, caption) {
  return ctx.sock.sendMessage(ctx.from, { image: buf, caption }, config.quotedReply ? { quoted: ctx.msg } : undefined);
}
async function replyMentions(ctx, text, jids) {
  const list = [...new Set((jids || []).filter(Boolean))];
  if (!list.length) return ctx.reply(text);
  try {
    return await ctx.sock.sendMessage(
      ctx.from,
      { text: ui.withFooter(text), mentions: list },
      config.quotedReply ? { quoted: ctx.msg } : undefined,
    );
  } catch { return ctx.reply(text); }
}

// Cooldown khusus perintah gambar (API eksternal): 3 detik per user per perintah.
const lastMediaAt = new Map();
async function mediaCooldown(ctx) {
  const k = ctx.senderJid + '|' + ctx.command;
  const now = Date.now();
  if (now - (lastMediaAt.get(k) || 0) < 3000) {
    await ctx.reply(`💡 Pelan-pelan~ tunggu 3 detik sebelum pakai *${config.prefix}${ctx.command}* lagi.`);
    return true;
  }
  lastMediaAt.set(k, now);
  return false;
}

// ── Resolusi target (mention / nama / reply) ────────────────────────────────
function labelOf(ctx, jid) {
  if (!jid) return '';
  if (jid === ctx.senderJid) return clean(ctx.name) || numberOf(jid);
  if (ctx.groupMeta?.participants) {
    const p = ctx.groupMeta.participants.find(
      (x) => numberOf(x.id || x.jid || x.lid || x.phoneNumber || '') === numberOf(jid),
    );
    if (p) return clean(p.pushName || p.name || p.notify || '') || numberOf(jid);
  }
  return numberOf(jid);
}
const stripMentions = (t) => clean(String(t || '').replace(/@\d+/g, ' '));
const quotedJid = (ctx) => (ctx.contextInfo && ctx.contextInfo.participant) || null;

function parsePair(ctx) {
  const mentioned = ctx.mentioned || [];
  const text = clean(ctx.text);
  // 1) pemisah eksplisit: "nama1 & nama2" / "nama1 + nama2"
  const parts = text.split(/\s*(?:&|\||\+)\s*/).map((s) => clean(s)).filter(Boolean);
  if (parts.length >= 2) {
    const aj = mentioned[0] || null, bj = mentioned[1] || null;
    return {
      aLabel: aj ? labelOf(ctx, aj) : parts[0].replace(/^@/, ''),
      bLabel: bj ? labelOf(ctx, bj) : parts[1].replace(/^@/, ''),
      aJid: aj, bJid: bj,
    };
  }
  // 2) dua mention
  if (mentioned.length >= 2) {
    return { aLabel: labelOf(ctx, mentioned[0]), bLabel: labelOf(ctx, mentioned[1]), aJid: mentioned[0], bJid: mentioned[1] };
  }
  // 3) satu mention -> dengan pengirim
  if (mentioned.length === 1) {
    return { aLabel: labelOf(ctx, ctx.senderJid), bLabel: labelOf(ctx, mentioned[0]), aJid: ctx.senderJid, bJid: mentioned[0] };
  }
  // 4) reply pesan orang -> dengan pengirim
  const q = quotedJid(ctx);
  if (q && q !== ctx.senderJid) {
    return { aLabel: labelOf(ctx, ctx.senderJid), bLabel: labelOf(ctx, q), aJid: ctx.senderJid, bJid: q };
  }
  // 5) nama teks: dua kata, atau dibagi dua
  const words = stripMentions(text).split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const mid = Math.ceil(words.length / 2);
    return {
      aLabel: words.slice(0, mid).join(' '), bLabel: words.slice(mid).join(' '),
      aJid: null, bJid: null,
    };
  }
  // 6) grup tanpa argumen: random anggota lain
  if (ctx.isGroup && ctx.groupMeta?.participants?.length) {
    const others = ctx.groupMeta.participants.filter(
      (p) => numberOf(p.id || p.jid || p.lid || p.phoneNumber || '') !== numberOf(ctx.senderJid));
    if (others.length) {
      const p = pick(others);
      const jid = p.id || p.jid || p.lid || p.phoneNumber;
      return { aLabel: labelOf(ctx, ctx.senderJid), bLabel: labelOf(ctx, jid), aJid: ctx.senderJid, bJid: jid };
    }
  }
  return null;
}
const pairUsage = (ctx) => `💡 Contoh: *${config.prefix}${ctx.command} @user1 @user2*\natau *${config.prefix}${ctx.command} nama1 & nama2*\natau reply pesan seseorang dengan *${config.prefix}${ctx.command}*`;
function pairPct(salt, pr) {
  const key = [String(pr.aLabel).toLowerCase(), String(pr.bLabel).toLowerCase()].sort().join('|');
  return seededInt(`${salt}:${key}`, 0, 100);
}

// ── Zodiak: parsing tanggal Indonesia ───────────────────────────────────────
const MONTH_ID = {
  januari: 1, jan: 1, februari: 2, feb: 2, maret: 3, mar: 3, april: 4, apr: 4, mei: 5, juni: 6, jun: 6,
  juli: 7, jul: 7, agustus: 8, agu: 8, september: 9, sep: 9, sept: 9, oktober: 10, okt: 10,
  november: 11, nov: 11, desember: 12, des: 12, dec: 12,
};
const SIGN_STARTS = [
  ['Aquarius', 1, 20], ['Pisces', 2, 19], ['Aries', 3, 21], ['Taurus', 4, 20], ['Gemini', 5, 21],
  ['Cancer', 6, 21], ['Leo', 7, 23], ['Virgo', 8, 23], ['Libra', 9, 23], ['Scorpio', 10, 23],
  ['Sagittarius', 11, 22], ['Capricorn', 12, 22],
];
const SIGN_INFO = {
  Aries: { el: 'Api', planet: 'Mars', traits: 'berani, kompetitif, spontan, dan pemimpin alami' },
  Taurus: { el: 'Tanah', planet: 'Venus', traits: 'setia, sabar, dan menyukai kenyamanan' },
  Gemini: { el: 'Angin', planet: 'Merkurius', traits: 'cerdas, komunikatif, dan penuh rasa penasaran' },
  Cancer: { el: 'Air', planet: 'Bulan', traits: 'penyayang, protektif, dan intuitif' },
  Leo: { el: 'Api', planet: 'Matahari', traits: 'percaya diri, karismatik, dan suka menjadi pusat perhatian' },
  Virgo: { el: 'Tanah', planet: 'Merkurius', traits: 'teliti, analitis, dan perfeksionis' },
  Libra: { el: 'Angin', planet: 'Venus', traits: 'diplomatis, adil, dan menghargai keindahan' },
  Scorpio: { el: 'Air', planet: 'Pluto', traits: 'intens, misterius, dan sangat loyal' },
  Sagittarius: { el: 'Api', planet: 'Jupiter', traits: 'optimis, petualang, dan jujur apa adanya' },
  Capricorn: { el: 'Tanah', planet: 'Saturnus', traits: 'ambisius, disiplin, dan bertanggung jawab' },
  Aquarius: { el: 'Angin', planet: 'Uranus', traits: 'unik, visioner, dan berpikiran terbuka' },
  Pisces: { el: 'Air', planet: 'Neptunus', traits: 'emosional, artistik, dan penuh empati' },
};
function zodiacOf(m, d) {
  let cur = 'Capricorn';
  for (const [name, sm, sd] of SIGN_STARTS) if (m > sm || (m === sm && d >= sd)) cur = name;
  return cur;
}
function extractDate(text) {
  let m;
  if ((m = text.match(/(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})/)) && MONTH_ID[m[2].toLowerCase()]) {
    return { d: +m[1], mo: MONTH_ID[m[2].toLowerCase()], y: +m[3], raw: m[0] };
  }
  if ((m = text.match(/(\d{4})-(\d{1,2})-(\d{1,2})/))) return { y: +m[1], mo: +m[2], d: +m[3], raw: m[0] };
  if ((m = text.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/))) {
    let y = +m[3]; if (y < 100) y += y < 30 ? 2000 : 1900;
    return { d: +m[1], mo: +m[2], y, raw: m[0] };
  }
  if ((m = text.match(/(\d{1,2})\s+([A-Za-z]+)\.?/)) && MONTH_ID[m[2].toLowerCase()]) {
    return { d: +m[1], mo: MONTH_ID[m[2].toLowerCase()], y: null, raw: m[0] };
  }
  return null;
}

// ── Kalkulator cocoklogi (parser aman, tanpa eval) ──────────────────────────
function evalExpr(expr) {
  const t = String(expr || '').replace(/×/g, '*').replace(/÷/g, '/').replace(/,/g, '.');
  if (!/^[\d+\-*/().\s]+$/.test(t) || !/\d/.test(t) || !/[+\-*/]/.test(t)) return null;
  const toks = t.match(/\d+(?:\.\d+)?|[+\-*/()]/g);
  if (!toks) return null;
  let pos = 0;
  const peek = () => toks[pos];
  function parseExpr() {
    let v = parseTerm();
    while (peek() === '+' || peek() === '-') { const op = toks[pos++]; const r = parseTerm(); v = op === '+' ? v + r : v - r; }
    return v;
  }
  function parseTerm() {
    let v = parseFactor();
    while (peek() === '*' || peek() === '/') { const op = toks[pos++]; const r = parseFactor(); v = op === '*' ? v * r : v / r; }
    return v;
  }
  function parseFactor() {
    const tk = toks[pos++];
    if (tk === '(') { const v = parseExpr(); if (toks[pos++] !== ')') throw new Error('kurung'); return v; }
    if (tk === '-') return -parseFactor();
    const n = Number(tk);
    if (Number.isNaN(n)) throw new Error('angka');
    return n;
  }
  try {
    const v = parseExpr();
    if (pos !== toks.length || !Number.isFinite(v)) return null;
    return v;
  } catch { return null; }
}

// ── Sumber gambar/API per perintah ──────────────────────────────────────────
let memeCache = { at: 0, list: [] };
async function nekoImage(cat) {
  const j = await fetchJson(`https://nekos.best/api/v2/${cat}`);
  const r = j && j.results && j.results[0];
  if (!r || !r.url) throw new Error('hasil kosong');
  return { buf: await fetchBuf(r.url), artist: r.artist_name || '' };
}
async function waifuPicsImage(ep) {
  const j = await fetchJson(`https://nekos.life/api/v2/img/${ep}`);
  if (!j || !j.url) throw new Error('hasil kosong');
  return { buf: await fetchBuf(j.url), artist: '' };
}
async function imgflipRandom() {
  if (Date.now() - memeCache.at > 3600e3 || !memeCache.list.length) {
    const j = await fetchJson('https://api.imgflip.com/get_memes');
    if (!j.success || !j.data?.memes?.length) throw new Error('daftar meme kosong');
    memeCache = { at: Date.now(), list: j.data.memes };
  }
  const m = pick(memeCache.list);
  return { buf: await fetchBuf(m.url), name: m.name || 'Meme' };
}
async function anilistAnime() {
  const query = 'query { Page(perPage: 50) { media(type: ANIME, sort: POPULARITY_DESC) { title { romaji english } coverImage { large } averageScore description(asHtml: false) genres seasonYear } } }';
  const j = await fetchJson('https://graphql.anilist.co', {
    method: 'POST', timeout: 15000,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }),
  });
  const list = j?.data?.Page?.media || [];
  if (!list.length) throw new Error('daftar anime kosong');
  const a = pick(list);
  const title = (a.title && (a.title.english || a.title.romaji)) || 'Anime';
  const desc = cut(decodeEntities(a.description || ''), 450);
  const caption = [
    `🎬 *${title}*`,
    a.averageScore ? `⭐ Skor: ${(a.averageScore / 10).toFixed(1)}/10` : '',
    a.genres?.length ? `🎭 Genre: ${a.genres.join(', ')}` : '',
    a.seasonYear ? `📅 Tahun: ${a.seasonYear}` : '',
    desc ? `\n${desc}` : '',
  ].filter(Boolean).join('\n');
  return { buf: await fetchBuf(a.coverImage.large), caption };
}
async function jikanAnime() {
  const j = await fetchJson('https://api.jikan.moe/v4/random/anime', { timeout: 8000 });
  const a = j && j.data;
  if (!a) throw new Error('hasil kosong');
  const title = a.title_english || a.title || 'Anime';
  const genres = (a.genres || []).map((g) => g.name).join(', ');
  const caption = [
    `🎬 *${title}*`,
    a.score ? `⭐ Skor: ${a.score}/10` : '',
    genres ? `🎭 Genre: ${genres}` : '',
    a.year ? `📅 Tahun: ${a.year}` : '',
    a.synopsis ? `\n${cut(decodeEntities(a.synopsis), 450)}` : '',
  ].filter(Boolean).join('\n');
  const img = a.images?.jpg?.large_image_url || a.images?.jpg?.image_url;
  if (!img) throw new Error('sampul kosong');
  return { buf: await fetchBuf(img), caption };
}

// Pemilih jawaban ya/tidak (bisakah / apakah)
function yesNoAnswer(cmd, q) {
  const pct = seededInt(cmd + ':' + String(q).toLowerCase(), 0, 99);
  if (cmd === 'bisakah') {
    if (pct < 40) return { ans: 'Ya, pasti bisa!', conf: 70 + (pct % 30), why: seededPick(['langkah pertamanya sudah ada di tanganmu', 'tidak ada yang menghalangimu selain keraguan', 'asal tekun, ini sangat mungkin terjadi'], q) };
    if (pct < 75) return { ans: 'Mungkin, tergantung usahamu', conf: 50 + (pct % 25), why: seededPick(['peluangnya terbuka kalau kamu konsisten', 'bisa, tapi butuh rencana yang matang', 'bukan tidak mungkin, asalkan tidak menyerah di tengah'], q) };
    return { ans: 'Sulit, tapi bukan mustahil', conf: 30 + (pct % 25), why: seededPick(['jalannya terjal, tapi tetap ada jalan', 'butuh pengorbanan lebih dari biasanya', 'mungkin perlu bantuan orang lain untuk mewujudkannya'], q) };
  }
  if (pct < 45) return { ans: 'Ya', conf: 70 + (pct % 30), why: seededPick(['semua tanda mengarah ke sana', 'firasat terbaca positif', 'jawaban ini terasa paling masuk akal'], q) };
  if (pct < 75) return { ans: 'Bisa jadi', conf: 50 + (pct % 25), why: seededPick(['tergantung keadaan yang sedang berjalan', 'belum jelas, tapi peluangnya ada', 'kita lihat saja perkembangannya'], q) };
  return { ans: 'Sepertinya tidak', conf: 30 + (pct % 25), why: seededPick(['indikasinya sedang tidak mendukung', 'sebaiknya pikirkan ulang dulu', 'ada hambatan yang perlu diselesaikan lebih dulu'], q) };
}

module.exports = async (ctx) => {
  const { command, args, reply } = ctx;
  const text = clean(ctx.text);
  const senderLabel = clean(ctx.name) || numberOf(ctx.senderJid);

  switch (command) {
    // ── Sosial / curhat anon ────────────────────────────────────────────────
    case 'confess': {
      const msg = cut(text, 1000);
      if (!msg) return reply(`💡 Contoh: *${config.prefix}confess Capek banget hari ini, pengen cerita...*\nDi grup, confess dikirim *anonim* (tanpa nama pengirim).`), true;
      if (ctx.isGroup) {
        return reply(`💌 *CONFESS ANONIM*\n\n"${msg}"\n\n_Dikirim tanpa nama pengirim_ 💭`), true;
      }
      return reply(`💌 *Confess kamu siap!*\n\n"${msg}"\n\nKirim perintah yang sama di grup untuk mempostingnya secara anonim — atau salin teks di atas lalu copas ke grup mana pun.`), true;
    }
    case 'menfess': {
      if (!ctx.isGroup) return reply(`💡 *${config.prefix}menfess* hanya bisa dipakai di grup.\nContoh: *${config.prefix}menfess @user Kamu hebat banget hari ini, makasih ya*`), true;
      let target = (ctx.mentioned && ctx.mentioned[0]) || quotedJid(ctx);
      let targetLabel = '';
      const atMatch = text.match(/@(\d{5,})/);
      if (!target && atMatch) target = `${atMatch[1]}@s.whatsapp.net`;
      if (target) targetLabel = labelOf(ctx, target);
      const msg = cut(stripMentions(text), 1000);
      if (!target || !msg) return reply(`💡 Contoh: *${config.prefix}menfess @user Isi pesanmu di sini*\nTarget wajib di-tag; pengirimnya tetap anonim.`), true;
      await replyMentions(ctx, `💌 *MENFESS untuk @${numberOf(target)}*\n\n"${msg}"${targetLabel ? `\n\n_untuk ${targetLabel}_` : ''}\n\n_Dikirim tanpa nama pengirim_ 💭`, [target]);
      break;
    }

    // ── Truth or Dare ───────────────────────────────────────────────────────
    case 'truth':
      return reply(`🫣 *TRUTH*\n\n${pick(D.TRUTH)}\n\nJawab dengan jujur ya, tidak boleh bohong! 🤭`), true;
    case 'dare':
      return reply(`😈 *DARE*\n\n${pick(D.DARE)}\n\nBerani tidak nih? Jangan sampai mundur ya! 😜`), true;
    case 'wouldyourather':
      return reply(`🤔 *WOULD YOU RATHER*\n\nLebih baik ${cap(pick(D.WOULD_YOU_RATHER))}\nPilih satu dan jelaskan alasannya di grup!`), true;

    // ── Pasangan: ship / jodoh / match ──────────────────────────────────────
    case 'ship':
    case 'jodoh':
    case 'match': {
      const pr = parsePair(ctx);
      if (!pr) return reply(pairUsage(ctx)), true;
      const pct = pairPct(command, pr);
      const reasons = {
        ship: [
          'Chemistry mereka terasa seperti lagu yang pas didengar berdua.',
          'Ada tarik-menarik yang tidak bisa dijelaskan logika.',
          'Cara mereka saling melengkapi itu langka.',
          'Setiap obrolan mereka selalu berakhir baper.',
        ],
        jodoh: [
          'Tanda-tandanya mengarah ke hubungan yang serius.',
          'Ada benang merah yang menghubungkan mereka berdua.',
          'Kalau dijodohkan alam, kandidatnya kuat.',
        ],
        match: [
          'Mereka selalu nyambung kalau ngobrol.',
          'Komplementer: yang satu menutupi kekurangan yang lain.',
          'Frekuensi mereka seirama, tinggal dijaga saja.',
          'Modal awal kecocokan yang sangat bagus.',
        ],
      };
      const head = command === 'ship' ? '🚢 *SHIP* — Kecocokan Kalian' : command === 'jodoh' ? '💘 *JODOH* — Ramalan Kecocokan' : '💞 *MATCH* — Kecocokan';
      const tier = pct >= 90 ? 'Jodoh banget! 💍' : pct >= 75 ? 'Cocok banget nih! 💖' : pct >= 55 ? 'Lumayan cocok! ✨' : pct >= 35 ? 'Masih abu-abu~' : 'Perlu perjuangan ekstra 😅';
      const mentions = [pr.aJid, pr.bJid].filter(Boolean);
      const body = `${head}\n\n💑 *${pr.aLabel}*  ×  *${pr.bLabel}*\n${pctBar(pct)}\n🎯 ${tier}\n\n${seededPick(reasons[command], command + pr.aLabel + pr.bLabel)}`;
      await replyMentions(ctx, body, mentions);
      break;
    }
    case 'rate': {
      const t = stripMentions(text) || (ctx.mentioned?.[0] ? labelOf(ctx, ctx.mentioned[0]) : '') || senderLabel;
      const pct = seededInt('rate:' + String(t).toLowerCase(), 0, 100);
      const label = pct >= 90 ? 'Sempurna! 🌟' : pct >= 70 ? 'Bagus banget! ✨' : pct >= 50 ? 'Cukup baik 👍' : pct >= 30 ? 'Kurang nih 😬' : 'Yah, jelek banget 😭';
      return reply(`⭐ *RATE*\n\n🎯 *${t}*\n${pctBar(pct)}\n${label}`), true;
    }
    case 'cekkhodam': {
      const targetJid = (ctx.mentioned && ctx.mentioned[0]) || null;
      const tName = stripMentions(text) || (targetJid ? labelOf(ctx, targetJid) : '') || senderLabel;
      const seed = targetJid || String(tName).toLowerCase();
      const k = seededPick(D.KHODAM, 'khodam:' + seed);
      const power = seededInt('khodam-power:' + seed, 15, 99);
      const mentions = targetJid ? [targetJid] : [];
      const body = `👻 *CEK KHODAM*\n\n🎯 Target: *${tName}*\n🌀 Khodam: *${k.name}*\n${k.desc}\n⚡ Power: ${pctBar(power)}`;
      await replyMentions(ctx, body, mentions);
      break;
    }

    // ── Quotes / motivasi / pantun ──────────────────────────────────────────
    case 'quotes': {
      try {
        const j = await fetchJson('https://zenquotes.io/api/random');
        const item = Array.isArray(j) ? j[0] : null;
        if (item?.q) return reply(`💬 *QUOTES*\n\n"${decodeEntities(item.q)}"\n— ${decodeEntities(item.a || '')}`), true;
        throw new Error('quote kosong');
      } catch {
        const q = pick(D.QUOTES_FALLBACK);
        return reply(`💬 *QUOTES*\n\n"${q.q}"\n— ${q.a}`), true;
      }
    }
    case 'motivasi': {
      try {
        const j = await fetchJson(`https://api.adviceslip.com/advice?t=${Date.now()}`);
        if (j?.slip?.advice) return reply(`🌟 *MOTIVASI*\n\n"${j.slip.advice}"\n\n_Sumber: Advice Slip (EN)_`), true;
        throw new Error('motivasi kosong');
      } catch {
        return reply(`🌟 *MOTIVASI*\n\n${pick(D.MOTIVASI_ID)}`), true;
      }
    }
    case 'pantun':
      return reply(`🎶 *PANTUN*\n\n${pick(D.PANTUN)}`), true;
    case 'faktaunik':
    case 'randomfact': {
      try {
        const j = await fetchJson('https://uselessfacts.jsph.pl/api/v2/facts/random?language=en');
        // Basis data uselessfacts ada yang vulgar — saring, jatuh ke fakta lokal Indonesia.
        if (j?.text && !/\b(sex|orgasm|penis|vagina|porn|shit|fuck)\b/i.test(j.text)) {
          return reply(`🤯 *FAKTA UNIK*\n\n${j.text}\n\n_Sumber: uselessfacts (EN)_`), true;
        }
        throw new Error('fakta kosong/kasar');
      } catch {
        return reply(`🤯 *FAKTA UNIK*\n\n${pick(D.FAKTA_ID)}`), true;
      }
    }

    // ── Ramalan & kepribadian ───────────────────────────────────────────────
    case 'tebakkepribadian': {
      const nm = stripMentions(text) || senderLabel;
      const letters = (String(nm).match(/\p{L}/gu) || []).length || 1;
      const vowels = (String(nm).match(/[aeiou]/gi) || []).length;
      const el = seededPick(['Api 🔥', 'Air 💧', 'Tanah 🌍', 'Angin 🌬️'], 'pribadi-el:' + String(nm).toLowerCase());
      const pos = seededPickN(D.TRAITS_POS, 'pribadi-pos:' + String(nm).toLowerCase(), 3);
      const neg = seededPick(D.TRAITS_NEG, 'pribadi-neg:' + String(nm).toLowerCase());
      return reply(
        `🔮 *TEBAK KEPRIBADIAN*\n\n🎯 Nama: *${nm}*\n` +
        `🔤 Huruf: ${letters} • Vokal: ${vowels} • Unsur dominan: *${el}*\n\n` +
        `✅ Kelebihanmu:\n${pos.map((p) => `• ${p}`).join('\n')}\n` +
        `💡 Hal yang perlu diperbaiki: ${neg}.\n\n` +
        `_Ditebak dari huruf namamu, hiburan semata ya~_`,
      ), true;
    }
    case 'zodiak': {
      const date = extractDate(text);
      if (!date || date.d < 1 || date.d > 31 || date.mo < 1 || date.mo > 12) {
        return reply(`💡 Contoh: *${config.prefix}zodiak Budi 17 Agustus 2005*\nFormat tanggal lain juga bisa: *17/08/2005* atau *2005-08-17*.`), true;
      }
      const name = clean(text.replace(date.raw, '').replace(/[,&|]/g, ' ')) || senderLabel;
      const sign = zodiacOf(date.mo, date.d);
      const info = SIGN_INFO[sign];
      const lucky = seededInt('zodiak-lucky:' + name.toLowerCase() + date.d + date.mo, 1, 99);
      const color = seededPick(D.LUCKY_COLORS, 'zodiak-color:' + sign + name.toLowerCase());
      const when = date.y ? `${date.d}/${date.mo}/${date.y}` : `${date.d}/${date.mo}`;
      return reply(
        `♈ *ZODIAK*\n\n🎯 *${name}*\n📅 Lahir: *${when}*\n🌟 Zodiak: *${sign}*\n` +
        `🔥🪨💧💨 Unsur: *${info.el}* • Planet: *${info.planet}*\n` +
        `🧬 Karakter: ${info.traits}.\n` +
        `🍀 Angka keberuntungan: *${lucky}* • Warna: *${color}*\n\n` +
        `_Ramalan zodiak untuk hiburan ya~_`,
      ), true;
    }
    case 'ramal': {
      const nm = stripMentions(text) || senderLabel;
      const daySeed = jakarta().date;
      const base = 'ramal:' + String(nm).toLowerCase() + ':' + daySeed;
      const lucky = seededInt(base + ':n', 1, 99);
      const hoki = seededInt(base + ':h', 5, 99);
      const mood = seededPick(['Sangat baik 😄', 'Ceria 🌈', 'Tenang 😌', 'Semangat 🔥', 'Agak sensitif 🥺', 'Produktif 💪'], base + ':m');
      const color = seededPick(D.LUCKY_COLORS, base + ':c');
      const pesan = seededPick(D.RAMAL_PESAN, base + ':p');
      return reply(
        `🔮 *RAMALAN HARI INI*\n\n🎯 *${nm}*\n` +
        `🍀 Keberuntungan: ${pctBar(hoki)}\n` +
        `🎲 Angka hoki: *${lucky}* • Warna hoki: *${color}*\n` +
        `😊 Mood: *${mood}*\n\n💬 ${pesan}\n\n_Ramalan harian berganti setiap hari, hiburan semata._`,
      ), true;
    }
    case 'artinama': {
      const nm = clean(text.replace(/^@\d+\s*/, ''));
      if (!nm) return reply(`💡 Contoh: *${config.prefix}artinama Budi*\nTulis nama yang mau diartikan.`), true;
      const first = cap(nm.split(/\s+/)[0].replace(/[^A-Za-z]/g, '')) || nm;
      const letter = (first[0] || '').toUpperCase();
      const meaning = D.LETTER_MEANING[letter] || 'punya kepribadian yang unik dan sulit ditebak';
      const pos = seededPickN(D.TRAITS_POS, 'nama-pos:' + nm.toLowerCase(), 2);
      const neg = seededPick(D.TRAITS_NEG, 'nama-neg:' + nm.toLowerCase());
      const lucky = seededInt('nama-lucky:' + nm.toLowerCase(), 1, 99);
      const color = seededPick(D.LUCKY_COLORS, 'nama-color:' + nm.toLowerCase());
      return reply(
        `📛 *ARTI NAMA*\n\n🎯 *${cap(nm)}*\n` +
        `💬 Awalan huruf *${letter}* bermakna: ${meaning}.\n` +
        `✅ Ciri positif: ${pos.join(', ')}.\n` +
        `💡 Catatan: ${neg}.\n` +
        `🍀 Angka hoki: *${lucky}* • Warna: *${color}*\n\n` +
        `_Diartikan dari huruf awal namamu, hiburan semata ya~_`,
      ), true;
    }
    case 'artimimpi': {
      const q = text.toLowerCase();
      if (!q) return reply(`💡 Contoh: *${config.prefix}artimimpi ular*\nTopik populer: ular, gigi, air, jatuh, terbang, hantu, uang, banjir, menikah, ujian.`), true;
      const keys = Object.keys(D.MIMPI).sort((a, b) => b.length - a.length);
      const key = keys.find((k) => q.includes(k));
      if (key) return reply(`🌙 *ARTI MIMPI: ${key.toUpperCase()}*\n\n${D.MIMPI[key]}`), true;
      const generic = seededPick([
        'belum ada di kamus mimpi bot, tapi secara umum mimpi ini melambangkan perasaanmu yang sedang mencari jawaban atas hal yang belum selesai.',
        'tanda alam bawah sadarmu sedang memproses sesuatu. Ada hal yang akhir-akhir ini mengganggu pikiranmu, coba ingat perasaan dominan saat mimpi itu.',
        'bisa berarti perubahan kecil yang sedang mendekat. Perhatikan konteks dan orang-orang yang muncul di mimpimu.',
      ], 'mimpi:' + q);
      return reply(`🌙 *ARTI MIMPI*\n\n"${cut(text, 120)}"\n\n${cap(generic)}\n\n_Arti mimpi bersifat hiburan/psikologis, bukan kepastian._`), true;
    }

    // ── Tanya bot: bisakah / apakah / kapankah / siapakah / bagaimanakah ────
    case 'bisakah':
    case 'apakah': {
      if (!text) return reply(`💡 Contoh: *${config.prefix}${command}* ${command === 'bisakah' ? 'aku lolos seleksi tahun ini?' : 'besok akan hujan?'}`), true;
      const a = yesNoAnswer(command, text);
      const head = command === 'bisakah' ? '🎱 *BISAKAH?*' : '❓ *APAKAH?*';
      return reply(`${head}\n\n❔ "${cut(text, 200)}"\n\n✅ *${a.ans}* (keyakinan ${a.conf}%)\n${cap(a.why)}.`), true;
    }
    case 'kapankah': {
      if (!text) return reply(`💡 Contoh: *${config.prefix}kapankah aku akan sukses?*`), true;
      const days = seededInt('kapan:' + text.toLowerCase(), 1, 800);
      const when = new Date(Date.now() + days * 864e5).toLocaleDateString('id-ID', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta',
      });
      const moment = seededPick(['pagi hari', 'siang hari', 'sore hari', 'malam hari'], 'kapan-m:' + text.toLowerCase());
      return reply(`🗓️ *KAPANKAH?*\n\n❔ "${cut(text, 200)}"\n\n📆 Ramalannya: pada *${when}* (${moment}).\nItu ${days} hari lagi dari sekarang — sabar ya menunggu 😄`), true;
    }
    case 'siapakah': {
      if (!text) return reply(`💡 Contoh: *${config.prefix}siapakah yang akan membantuku minggu ini?*`), true;
      const seed = 'siapa:' + text.toLowerCase();
      const first = seededPick([...D.FIRST_MALE, ...D.FIRST_FEMALE], seed);
      const last = seededPick(D.LAST_NAMES, seed + ':l');
      const role = seededPick([
        'adalah orang yang selama ini diam-diam memperhatikanmu. Dia akan muncul saat kamu paling membutuhkannya.',
        'adalah sosok yang namanya mirip dengan orang terdekatmu. Coba ingat siapa yang belakangan sering muncul.',
        'adalah orang yang akan membawakan kabar baik untukmu. Bersiaplah!',
        'adalah nama yang harus kamu ingat baik-baik hari ini.',
      ], seed + ':r');
      return reply(`👤 *SIAPAKAH?*\n\n❔ "${cut(text, 200)}"\n\n🎯 Jawabannya: *${first} ${last}*\n${cap(role)}`), true;
    }
    case 'bagaimanakah': {
      if (!text) return reply(`💡 Contoh: *${config.prefix}bagaimanakah cara belajar yang efektif?*`), true;
      const method = seededPick([
        'dengan langkah kecil yang konsisten setiap hari, bukan sekali jalan besar',
        'dengan bertanya pada orang yang sudah berpengalaman di bidang itu',
        'dengan mencatat progresmu, supaya kamu tahu sedang menuju ke mana',
        'dengan membagi masalah besar menjadi potongan-potongan kecil yang bisa dikerjakan',
        'dengan berani mencoba, gagal, lalu memperbaiki di percobaan berikutnya',
        'dengan meminta bantuan dan tidak malu untuk belajar dari nol',
        'dengan fokus pada satu hal dalam satu waktu, tanpa terburu-buru',
        'dengan mengevaluasi diri setiap minggu dan menyesuaikan strategi',
      ], 'bagaimana:' + text.toLowerCase());
      return reply(`🧭 *BAGAIMANAKAH?*\n\n❔ "${cut(text, 200)}"\n\n✅ Caranya: ${cap(method)}.`), true;
    }

    // ── Cocoklogi ───────────────────────────────────────────────────────────
    case 'cocoklogi': {
      if (text) {
        const val = evalExpr(text);
        if (val !== null) {
          const pretty = Number.isInteger(val) ? String(val) : String(Math.round(val * 100) / 100);
          const nums = text.match(/\d+(?:[.,]\d+)?/g) || [];
          const a = nums[0] || '?', b = nums[1] || '?';
          const tpl = seededPick([
            `🧮 *COCOKLOGI*\n${cut(text, 80)} = *${pretty}*\nArtinya: ${a} bertemu ${b} menghasilkan ${pretty} — secara cocoklogi, itu memang sudah seharusnya begitu.`,
            `🧮 *COCOKLOGI*\n${cut(text, 80)} = *${pretty}*\nKesimpulan ahli cocoklogi: hasil ${pretty} adalah bukti nyata bahwa hitung-hitungan perasaan tidak pernah salah.`,
            `🧮 *COCOKLOGI*\n${cut(text, 80)} = *${pretty}*\nKalau dihitung pakai logika biasa mungkin aneh, tapi pakai logika cocoklogi hasilnya sempurna.`,
          ], 'cocok:' + text);
          return reply(tpl), true;
        }
        const pr = parsePair(ctx);
        if (pr && /&|\+|\|/.test(text)) {
          const pct = pairPct('cocoklogi', pr);
          return reply(`🧮 *COCOKLOGI*\n\n💑 *${pr.aLabel}* & *${pr.bLabel}*\n${pctBar(pct)}\nSecara cocoklogi, angka ${pct} ini berarti mereka ${pct >= 60 ? 'memang sudah ditakdirkan berjodoh' : pct >= 35 ? 'punya potensi kalau dirawat baik-baik' : 'masih butuh banyak "chemistry" tambahan'}.`), true;
        }
      }
      const a = Math.floor(Math.random() * 90) + 5;
      const b = Math.floor(Math.random() * 90) + 5;
      const tpl = pick(D.COCOKLOGI_JOKES);
      const op = tpl.includes('×') ? '*' : tpl.includes('−') || tpl.includes(' - ') ? '-' : '+';
      const r = op === '*' ? a * b : op === '-' ? a - b : a + b;
      return reply(tpl.replaceAll('{a}', a).replaceAll('{b}', b).replaceAll('{r}', r)), true;
    }

    // ── Rayuan & quote galau ────────────────────────────────────────────────
    case 'pickupline':
      return reply(`💘 *PICKUP LINE*\n\n${pick(D.PICKUP)}`), true;
    case 'gombal':
      return reply(`🥰 *GOMBAL*\n\n${pick(D.GOMBAL)}`), true;
    case 'rayuan':
      return reply(`🌹 *RAYUAN*\n\n${pick(D.RAYUAN)}`), true;
    case 'bucin':
      return reply(`🫠 *BUCIN*\n\n${pick(D.BUCIN)}`), true;
    case 'galau':
      return reply(`🌧️ *GALAU*\n\n${pick(D.GALAU)}`), true;
    case 'sadboy':
      return reply(`🥀 *SADBOY*\n\n${pick(D.SADBOY)}`), true;
    case 'sadgirl':
      return reply(`🥀 *SADGIRL*\n\n${pick(D.SADGIRL)}`), true;

    // ── Jokes ───────────────────────────────────────────────────────────────
    case 'jokes': {
      try {
        const j = await fetchJson('https://v2.jokeapi.dev/joke/Any?blacklistFlags=nsfw,religious,political,racist,sexist,explicit');
        if (j && !j.error) {
          if (j.joke) return reply(`😂 *JOKES* (${j.category || 'Any'})\n\n${j.joke}\n\n_Sumber: JokeAPI (EN)_`), true;
          if (j.setup && j.delivery) return reply(`😂 *JOKES* (${j.category || 'Any'})\n\n${j.setup}\n${j.delivery}\n\n_Sumber: JokeAPI (EN)_`), true;
        }
        throw new Error('joke kosong');
      } catch {}
      try {
        const j = await fetchJson('https://icanhazdadjoke.com/', { headers: { Accept: 'application/json' } });
        if (j?.joke) return reply(`😂 *JOKES*\n\n${j.joke}\n\n_Sumber: icanhazdadjoke (EN)_`), true;
        throw new Error('joke kosong');
      } catch {
        return reply(`😂 *JOKES*\n\n${pick(D.JOKES_ID)}`), true;
      }
    }
    case 'darkjokes': {
      try {
        const j = await fetchJson('https://v2.jokeapi.dev/joke/Dark?blacklistFlags=nsfw,religious,political,racist,sexist,explicit');
        if (j && !j.error) {
          if (j.joke) return reply(`🕶️ *DARK JOKE* (EN)\n\n${j.joke}\n\n_Sumber: JokeAPI_`), true;
          if (j.setup && j.delivery) return reply(`🕶️ *DARK JOKE* (EN)\n\n${j.setup}\n${j.delivery}\n\n_Sumber: JokeAPI_`), true;
        }
        throw new Error('joke kosong');
      } catch {
        return reply(`🕶️ *DARK JOKE*\n\n${pick(D.DARK_JOKES_ID)}`), true;
      }
    }
    case 'roast': {
      const targetJid = (ctx.mentioned && ctx.mentioned[0]) || null;
      const t = stripMentions(text) || (targetJid ? labelOf(ctx, targetJid) : '') || senderLabel;
      const line = pick(D.ROAST).replaceAll('{t}', cap(t));
      const mentions = targetJid ? [targetJid] : [];
      await replyMentions(ctx, `🔥 *ROAST*\n\n${line}\n\n_Justru ini hiburan~ jangan dibawa serius ya._`, mentions);
      break;
    }

    // ── Gambar: pap / pp / waifu / husbando / anime / kucing / anjing / meme ─
    case 'paprandom': {
      if (await mediaCooldown(ctx)) break;
      try {
        const seed = 'pap' + Date.now() + Math.floor(Math.random() * 1e6);
        const buf = await fetchBuf(`https://picsum.photos/seed/${seed}/800/600`);
        await sendImage(ctx, buf, pick(D.PAP_CAPTIONS));
      } catch (e) { await reply(`😕 Maaf, belum berhasil mengambil gambar: ${e.message}`); }
      break;
    }
    case 'randompp': {
      if (await mediaCooldown(ctx)) break;
      try {
        const seed = 'pp' + Date.now() + Math.floor(Math.random() * 1e6);
        const buf = await fetchBuf(`https://picsum.photos/seed/${seed}/500/500`);
        await sendImage(ctx, buf, '🖼️ *PP RANDOM*\nSemoga cocok jadi foto profil baru kamu~ ✨');
      } catch (e) { await reply(`😕 Maaf, belum berhasil mengambil gambar: ${e.message}`); }
      break;
    }
    case 'randomwaifu': {
      if (await mediaCooldown(ctx)) break;
      try {
        let r;
        try { r = await nekoImage('waifu'); } catch { r = await waifuPicsImage('waifu'); }
        await sendImage(ctx, r.buf, `🌸 *WAIFU RANDOM*${r.artist ? `\n🎨 oleh: ${r.artist}` : ''}\n_Sumber: nekos.best_`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil mengambil gambar waifu: ${e.message}`); }
      break;
    }
    case 'randomhusbu': {
      if (await mediaCooldown(ctx)) break;
      try {
        let r;
        try { r = await nekoImage('husbando'); } catch { r = await waifuPicsImage('husbando'); }
        await sendImage(ctx, r.buf, `🌸 *HUSBANDO RANDOM*${r.artist ? `\n🎨 oleh: ${r.artist}` : ''}\n_Sumber: nekos.best_`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil mengambil gambar husbando: ${e.message}`); }
      break;
    }
    case 'randomanime': {
      if (await mediaCooldown(ctx)) break;
      try {
        let r;
        try { r = await anilistAnime(); } catch { r = await jikanAnime(); }
        await sendImage(ctx, r.buf, `🎬 *ANIME RANDOM*\n${r.caption.replace(/^🎬\s*/, '')}`);
      } catch {
        try {
          const a = pick(D.ANIME_LOCAL);
          const img = await nekoImage('waifu');
          await sendImage(ctx, img.buf, `🎬 *ANIME RANDOM*\n\n*${a.title}* (${a.year})\n🎭 ${a.genre}\n\n${a.desc}\n\n_Sumber gambar: nekos.best_`);
        } catch (e) { await reply(`😕 Maaf, belum berhasil mengambil anime: ${e.message}`); }
      }
      break;
    }
    case 'randomcat': {
      if (await mediaCooldown(ctx)) break;
      try {
        const buf = await fetchBuf('https://cataas.com/cat?width=800', { headers: { Accept: 'image/jpeg' } });
        await sendImage(ctx, buf, '🐱 *KUCING RANDOM*\nMeong~ semoga harimu secerah kucing ini ✨');
      } catch (e) { await reply(`😕 Maaf, belum berhasil mengambil gambar kucing: ${e.message}`); }
      break;
    }
    case 'randomdog': {
      if (await mediaCooldown(ctx)) break;
      try {
        const j = await fetchJson('https://dog.ceo/api/breeds/image/random');
        if (!j?.message) throw new Error('hasil kosong');
        const buf = await fetchBuf(j.message);
        await sendImage(ctx, buf, '🐶 *ANJING RANDOM*\nGuk~ teman setia yang selalu bahagia melihatmu 🐾');
      } catch (e) { await reply(`😕 Maaf, belum berhasil mengambil gambar anjing: ${e.message}`); }
      break;
    }
    case 'randommeme': {
      if (await mediaCooldown(ctx)) break;
      try {
        const r = await imgflipRandom();
        await sendImage(ctx, r.buf, `🖼️ *MEME RANDOM*\n${r.name}\n_Sumber: imgflip_`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil mengambil meme: ${e.message}`); }
      break;
    }
    case 'randomcolor': {
      if (await mediaCooldown(ctx)) break;
      const h = Math.floor(Math.random() * 360);
      const s = 45 + Math.floor(Math.random() * 50);
      const li = 35 + Math.floor(Math.random() * 40);
      const c = Math.round((1 - Math.abs((2 * li) / 100 - 1)) * (s / 100) * 255);
      const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
      const m = Math.round(li * 2.55 - c / 2);
      let rgb;
      if (h < 60) rgb = [c, x, 0]; else if (h < 120) rgb = [x, c, 0]; else if (h < 180) rgb = [0, c, x];
      else if (h < 240) rgb = [0, x, c]; else if (h < 300) rgb = [x, 0, c]; else rgb = [c, 0, x];
      rgb = rgb.map((v) => Math.round(v + m));
      const hex = '#' + rgb.map((v) => v.toString(16).padStart(2, '0').toUpperCase()).join('');
      const mood = h < 30 || h >= 330 ? 'hangat & berani 🔥' : h < 90 ? 'cerah & hangat 🌞' : h < 170 ? 'segar & alami 🌿' : h < 260 ? 'tenang & dalam 🌊' : 'lembut & misterius 🔮';
      const caption = `🎨 *WARNA RANDOM*\n\nHEX: *${hex}*\nRGB: ${rgb.join(', ')}\nHSL: ${h}, ${s}%, ${li}%\nKesan: ${mood}`;
      try {
        const buf = await sharp({
          create: { width: 600, height: 400, channels: 3, background: { r: rgb[0], g: rgb[1], b: rgb[2] } },
        }).png().toBuffer();
        await sendImage(ctx, buf, caption);
      } catch { await reply(caption); }
      break;
    }

    // ── Random teks ─────────────────────────────────────────────────────────
    case 'randomnumber': {
      const nums = args.map((a) => parseInt(String(a).replace(/[^\d-]/g, ''), 10)).filter((n) => Number.isFinite(n));
      let min = 1, max = 100;
      if (nums.length === 1) { max = nums[0]; }
      if (nums.length >= 2) { [min, max] = [nums[0], nums[1]]; }
      if (min > max) [min, max] = [max, min];
      if (max - min > 1e9 || min === max) return reply(`💡 Contoh: *${config.prefix}randomnumber* (1–100) atau *${config.prefix}randomnumber 1 1000*`), true;
      const v = min + Math.floor(Math.random() * (max - min + 1));
      return reply(`🎲 *ANGKA RANDOM*\n\n*${v.toLocaleString('id-ID')}*\n\n_rentang ${min.toLocaleString('id-ID')} – ${max.toLocaleString('id-ID')}_`), true;
    }
    case 'randomname': {
      const a0 = (args[0] || '').toLowerCase();
      const pool = /^(laki|cowok|pria|male|m)$/.test(a0) ? D.FIRST_MALE
        : /^(perempuan|cewek|wanita|female|f)$/.test(a0) ? D.FIRST_FEMALE
          : [...D.FIRST_MALE, ...D.FIRST_FEMALE];
      return reply(`📛 *NAMA RANDOM*\n\n*${pick(pool)} ${pick(D.LAST_NAMES)}*\n\n_Mau versi cowok/cewek? ketik ${config.prefix}randomname cowok/cewek_`), true;
    }
    case 'randomemoji': {
      let n = parseInt(args[0], 10);
      if (!Number.isFinite(n)) n = 5;
      n = Math.max(1, Math.min(20, n));
      const out = Array.from({ length: n }, () => pick(D.EMOJI_LIST)).join(' ');
      return reply(`😀 *EMOJI RANDOM*\n\n${out}`), true;
    }
    case 'randomtopic':
      return reply(`💡 *TOPIK RANDOM*\n\n${pick(D.TOPICS)}`), true;
    case 'randomquestion':
      return reply(`❓ *PERTANYAAN RANDOM*\n\n${pick(D.RANDOM_QUESTIONS)}`), true;

    default:
      return false;
  }
  return true;
};
