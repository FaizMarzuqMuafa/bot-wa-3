// Kategori ANIME: pencarian & info anime/manga/karakter/seiyuu via AniList GraphQL
// (utama, terbukti terjangkau dari server ini), Jikan dicoba singkat untuk
// news/themes bila suatu saat terjangkau (dari server ini api.jikan.moe timeout),
// AnimeChan v2 untuk quote, iTunes untuk lagu opening/ending + preview audio,
// nekos.best untuk gambar waifu/husbu/wallpaper cadangan, Wallhaven untuk wallpaper.
// .randomanime/.randomwaifu/.randomhusbu tetap ditangani lib/case/fun.js (handler
// fun berjalan sebelum anime) — menu anime tetap menampilkannya.
const sharp = require('sharp');
const config = require('../../config');
const ui = require('../ui');
const D = require('../anime-data');
const { jakarta } = require('../utils');

const prefix = config.prefix;
const UA = `${config.botName} (${config.previewUrl})`;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const trunc = (s, n) => { s = clean(s); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; };
const cut = (s, n = 600) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n).trim() + '…' : s; };
function hashStr(s) { let h = 5381; s = String(s ?? ''); for (let i = 0; i < s.length; i++) h = (((h << 5) + h) + s.charCodeAt(i)) >>> 0; return h; }
const seededInt = (seed, min, max) => min + (hashStr(seed) % (max - min + 1));
const decodeEntities = (s) => String(s || '')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')
  .replace(/<[^>]*>/g, ' ').replace(/~![^~]*!~/g, '(spoiler)')
  .replace(/\s+/g, ' ').trim();

// ── HTTP helpers ────────────────────────────────────────────────────────────
async function fetchJson(url, { timeout = 15000, headers = {}, method, body } = {}) {
  const r = await fetch(url, { method, body, headers: { 'user-agent': UA, ...headers }, signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
async function fetchBufSafe(url, timeout = 20000) {
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(timeout) });
    if (!r.ok) return null;
    return Buffer.from(await r.arrayBuffer());
  } catch (e) { console.log('[anime] unduh gambar gagal:', String(url).slice(0, 90), e.message); return null; }
}
async function ani(query, variables) {
  const body = { query, ...(variables ? { variables } : {}) };
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch('https://graphql.anilist.co', {
      method: 'POST', timeout: 20000,
      headers: { 'user-agent': UA, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    }).catch((e) => { throw new Error(e.message); });
    if ((r.status === 429 || r.status >= 500) && attempt === 0) {
      const wait = r.status === 429
        ? Math.min(8000, Math.max(1500, (parseInt(r.headers.get('retry-after') || '2', 10) || 2) * 1000))
        : 2000;
      await new Promise((res) => setTimeout(res, wait));
      continue;
    }
    if (!r.ok) throw new Error(`AniList HTTP ${r.status}`);
    const j = await r.json();
    if (j.errors && j.errors.length) throw new Error(j.errors[0].message);
    return j.data;
  }
  throw new Error('AniList HTTP 429');
}
// Jikan: dicoba dengan timeout pendek; bila gagal, sesi ini langsung pakai fallback.
let jikanDown = false;
async function jikan(path) {
  if (jikanDown) return null;
  try {
    const r = await fetch(`https://api.jikan.moe${path}`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } catch { jikanDown = true; return null; }
}

// ── Kartu UI (sendInfoCard: gambar header + caption + list tombol + quick buttons) ──
async function sendCard(ctx, { caption, imageUrl, imageBuf, rows, listTitle, buttons, footer }) {
  const buf = imageBuf || (imageUrl ? await fetchBufSafe(imageUrl) : null);
  return ui.sendInfoCard(ctx.sock, ctx.from, ctx.msg, caption, {
    ...(buf ? { image: buf } : {}),
    ...(rows && rows.length ? { sections: [{ title: listTitle || '📋 Pilih', rows }], listTitle: listTitle || '📋 Pilih' } : {}),
    ...(buttons && buttons.length ? { quickButtons: buttons } : {}),
    ...(footer ? { footer } : {}),
  });
}

// ── Format field AniList ────────────────────────────────────────────────────
const titleOf = (m) => (m && m.title && (m.title.english || m.title.romaji)) || 'Tanpa judul';
const scoreOf = (m) => (m && m.averageScore ? (m.averageScore / 10).toFixed(1) : '-');
const SEASON_LABEL = { WINTER: 'Winter ❄️', SPRING: 'Spring 🌸', SUMMER: 'Summer ☀️', FALL: 'Fall 🍂' };
const FORMAT_LABEL = { TV: 'TV', TV_SHORT: 'TV Pendek', MOVIE: 'Film', SPECIAL: 'Special', OVA: 'OVA', ONA: 'ONA', MUSIC: 'Musik', MANGA: 'Manga', NOVEL: 'Novel', ONE_SHOT: 'One Shot' };
const STATUS_LABEL = { FINISHED: 'Tamat ✅', RELEASING: 'Sedang Tayang 📺', NOT_YET_RELEASED: 'Belum Rilis ⏳', CANCELLED: 'Dibatalkan', HIATUS: 'Hiatus' };
const seasonOf = (m) => (m.season ? `${SEASON_LABEL[m.season] || m.season}${m.seasonYear ? ' ' + m.seasonYear : ''}` : (m.seasonYear ? String(m.seasonYear) : '-'));
function currentSeason() {
  const mo = parseInt(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jakarta', month: 'numeric' }), 10);
  const y = parseInt(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jakarta', year: 'numeric' }), 10);
  return { seasonYear: y, season: mo <= 3 ? 'WINTER' : mo <= 6 ? 'SPRING' : mo <= 9 ? 'SUMMER' : 'FALL' };
}

const MF_LIST = `id idMal title{romaji english native} coverImage{extraLarge large} averageScore meanScore popularity favourites seasonYear season format status episodes chapters volumes genres siteUrl`;
const MF_FULL = `${MF_LIST} description(asHtml:false) duration source startDate{year month day} endDate{year month day} trailer{id site thumbnail} externalLinks{url site type} studios{nodes{id name}}`;

async function searchMediaList(type, search, sort = 'SEARCH_MATCH', perPage = 10, extraArgs = '') {
  const args = [`type:${type}`, `sort:${sort}`, ...(search ? [`search:${JSON.stringify(search)}`] : []), ...(extraArgs ? [extraArgs] : [])];
  const d = await ani(`query{ Page(perPage:${perPage}){ media(${args.join(', ')}){ ${MF_LIST} } } }`);
  return (d.Page && d.Page.media) || [];
}
async function resolveMedia(arg, type = 'ANIME') {
  const a = clean(arg);
  if (!a) return null;
  if (/^\d{1,7}$/.test(a)) {
    const d = await ani(`query{ Media(id:${a}, type:${type}){ ${MF_FULL} } }`);
    if (d.Media) return d.Media;
  }
  const list = await searchMediaList(type, a, 'SEARCH_MATCH', 1);
  const first = list[0];
  if (!first) return null;
  try {
    const d = await ani(`query{ Media(id:${first.id}, type:${type}){ ${MF_FULL} } }`);
    if (d.Media) return d.Media;
  } catch {}
  return first;
}
async function mediaListCard(ctx, { list, header, type = 'ANIME', detailCmd = 'animeinfo', footerNote, extraButtons = [] }) {
  if (!list.length) return ctx.reply(`💡 Tidak ditemukan. Coba kata kunci lain ya.`), true;
  const lines = [header, ''];
  list.forEach((m, i) => {
    lines.push(`${i + 1}. *${titleOf(m)}*  ⭐${scoreOf(m)}`);
    lines.push(`   📅 ${seasonOf(m)} • ${FORMAT_LABEL[m.format] || m.format || '-'}${m.episodes ? ` • ${m.episodes} ep` : ''}${m.chapters ? ` • ${m.chapters} ch` : ''}`);
  });
  lines.push('', `👇 Pencet tombol *${type === 'MANGA' ? '📚 Pilih Manga' : '📺 Pilih Anime'}* untuk lihat detailnya.`);
  const rows = list.map((m) => ({
    id: `${prefix}${detailCmd} ${m.id}`,
    title: trunc(titleOf(m), 38),
    description: `⭐ ${scoreOf(m)} • ${m.seasonYear || '-'} • ${(m.genres || []).slice(0, 2).join(', ')}`,
  }));
  await sendCard(ctx, {
    caption: lines.join('\n'),
    imageUrl: list[0].coverImage && list[0].coverImage.extraLarge,
    rows,
    listTitle: type === 'MANGA' ? '📚 Pilih Manga' : '📺 Pilih Anime',
    buttons: [{ id: `${prefix}menu anime`, text: '📋 Menu Anime' }, { id: `${prefix}randomanime`, text: '🎲 Anime Acak' }, ...extraButtons],
    footer: `${footerNote || `Sumber: AniList`}\n${config.footer}`,
  });
  return true;
}
async function mediaDetailCard(ctx, m) {
  const isManga = m.type === 'MANGA' || m.chapters != null || m.format === 'MANGA' || m.format === 'NOVEL' || m.format === 'ONE_SHOT';
  const lines = [];
  lines.push(`${isManga ? '📚' : '🎬'} *${titleOf(m)}*`);
  if (m.title && m.title.romaji && m.title.english && m.title.romaji !== m.title.english) lines.push(`🇯🇵 ${m.title.romaji}`);
  if (m.title && m.title.native) lines.push(`🗾 ${m.title.native}`);
  lines.push(`⭐ Skor: *${scoreOf(m)}*/10${m.meanScore ? ` (rata-rata ${(m.meanScore / 10).toFixed(1)})` : ''} • ❤️ ${((m.favourites || 0) / 1000).toFixed(1)}rb • 🔥 Popularitas ${(m.popularity || 0).toLocaleString('id-ID')}`);
  lines.push(`📅 ${seasonOf(m)} • ${FORMAT_LABEL[m.format] || m.format || '-'} • ${STATUS_LABEL[m.status] || m.status || '-'}`);
  lines.push(isManga
    ? `📖 Chapter: ${m.chapters ?? '-'} • 📚 Volume: ${m.volumes ?? '-'}`
    : `🎞 Episode: ${m.episodes ?? '-'}${m.duration ? ` • ${m.duration} mnt/ep` : ''}`);
  if (m.genres && m.genres.length) lines.push(`🎭 Genre: ${m.genres.join(', ')}`);
  const studio = m.studios && m.studios.nodes && m.studios.nodes[0];
  if (studio) lines.push(`🏢 Studio: ${studio.name}`);
  if (m.startDate && m.startDate.year) lines.push(`🗓 Mulai: ${m.startDate.day}/${m.startDate.month}/${m.startDate.year}${m.endDate && m.endDate.year ? ` • Selesai: ${m.endDate.day}/${m.endDate.month}/${m.endDate.year}` : ''}`);
  if (m.description) lines.push('', `📖 ${cut(decodeEntities(m.description), 500)}`);
  if (m.siteUrl) lines.push('', `🔗 ${m.siteUrl}`);
  const buttons = isManga
    ? [
        { id: `${prefix}mangarecommend ${m.id}`, text: '✨ Rekomendasi' },
        { id: `${prefix}topmanga`, text: '🏆 Top Manga' },
        { id: `${prefix}animemanga`, text: '🔎 Cari Manga' },
      ]
    : [
        { id: `${prefix}animetrailer ${m.id}`, text: '🎬 Trailer' },
        { id: `${prefix}opening ${m.id}`, text: '🎵 Opening' },
        { id: `${prefix}ending ${m.id}`, text: '🎵 Ending' },
        { id: `${prefix}animewatch ${m.id}`, text: '📺 Nonton Resmi' },
        { id: `${prefix}animerecommend ${m.id}`, text: '✨ Rekomendasi' },
      ];
  await sendCard(ctx, {
    caption: lines.join('\n'),
    imageUrl: m.coverImage && (m.coverImage.extraLarge || m.coverImage.large),
    buttons,
    footer: `Sumber: AniList (ID ${m.id}${m.idMal ? ` • MAL ${m.idMal}` : ''})\n${config.footer}`,
  });
  return true;
}

// ── Karakter & Seiyuu ───────────────────────────────────────────────────────
const CF_LIST = `id name{full native} image{large} favourites gender age`;
const CF_FULL = `id name{full native alternative} image{large} description gender age bloodType favourites dateOfBirth{year month day} media(perPage:6, sort:POPULARITY_DESC){ edges{ node{ id title{romaji english} } } }`;
// Pengisi suara TIDAK ada di Character; mereka ada di CharacterEdge milik sebuah Media.
// Ambil media tempat karakter muncul, lalu cari edge karakter itu di daftar karakter medianya.
async function characterVoiceActors(charId) {
  const d1 = await ani(`query{ Character(id:${charId}){ media(perPage:5, sort:POPULARITY_DESC){ edges{ node{ id } } } } }`);
  const medias = ((d1.Character && d1.Character.media && d1.Character.media.edges) || []).map((e) => e.node.id);
  for (const mid of medias) {
    const d2 = await ani(`query{ Media(id:${mid}){ characters(perPage:50){ edges{ node{ id } voiceActors{ id name{full native} languageV2 image{large} } } } } }`);
    const edges = (d2.Media && d2.Media.characters && d2.Media.characters.edges) || [];
    const edge = edges.find((e) => e.node && e.node.id === charId);
    if (edge && edge.voiceActors && edge.voiceActors.length) return edge.voiceActors;
  }
  return [];
}
async function resolveCharacter(arg) {
  const a = clean(arg);
  if (!a) return null;
  if (/^\d{1,7}$/.test(a)) {
    const d = await ani(`query{ Character(id:${a}){ ${CF_FULL} } }`);
    if (d.Character) return d.Character;
  }
  const d = await ani(`query{ Page(perPage:1){ characters(search:${JSON.stringify(a)}, sort:SEARCH_MATCH){ ${CF_LIST} } } }`);
  const first = d.Page.characters[0];
  if (!first) return null;
  const full = await ani(`query{ Character(id:${first.id}){ ${CF_FULL} } }`);
  return full.Character || first;
}
async function characterCard(ctx, c, vaList = []) {
  const lines = [`🎭 *${c.name.full}*`];
  if (c.name.native) lines.push(`🗾 ${c.name.native}`);
  if (c.name.alternative && c.name.alternative.length) lines.push(`🏷 Alias: ${c.name.alternative.slice(0, 4).join(', ')}`);
  const meta = [];
  if (c.gender) meta.push(c.gender === 'Female' ? 'Perempuan' : c.gender === 'Male' ? 'Laki-laki' : c.gender);
  if (c.age) meta.push(`Umur: ${c.age}`);
  if (c.bloodType) meta.push(`Gol. darah: ${c.bloodType}`);
  if (c.dateOfBirth && c.dateOfBirth.month) meta.push(`Ultah: ${c.dateOfBirth.day}/${c.dateOfBirth.month}`);
  if (meta.length) lines.push(`📌 ${meta.join(' • ')}`);
  lines.push(`❤️ Favorit: ${(c.favourites || 0).toLocaleString('id-ID')}`);
  const vas = (vaList || []).filter((v) => v.languageV2 === 'Japanese' || !v.languageV2).slice(0, 3);
  if (vas.length) lines.push(`🎙 Pengisi suara (JP): ${vas.map((v) => v.name.full).join(', ')}`);
  const medias = ((c.media && c.media.edges) || []).map((e) => titleOf(e.node)).filter(Boolean);
  if (medias.length) lines.push(`📺 Muncul di: ${medias.slice(0, 3).join(', ')}`);
  if (c.description) lines.push('', `📖 ${cut(decodeEntities(c.description), 600)}`);
  await sendCard(ctx, {
    caption: lines.join('\n'),
    imageUrl: c.image && c.image.large,
    buttons: [
      { id: `${prefix}charactervoice ${c.id}`, text: '🎙 Pengisi Suara' },
      { id: `${prefix}randomcharacter`, text: '🎲 Karakter Acak' },
      { id: `${prefix}animecharacter`, text: '🔎 Cari Karakter' },
    ],
    footer: `Sumber: AniList (Karakter ID ${c.id})\n${config.footer}`,
  });
  return true;
}

// ── Gambar nekos.best (waifu/husbu/wallpaper) ───────────────────────────────
async function nekoImage(cat) {
  const j = await fetchJson(`https://nekos.best/api/v2/${cat}`, { timeout: 20000 });
  const r = j && j.results && j.results[0];
  if (!r || !r.url) throw new Error('hasil gambar kosong');
  const buf = await fetchBufSafe(r.url);
  if (!buf) throw new Error('gagal unduh gambar');
  return { buf, artist: r.artist_name || '', source: r.source_url || '' };
}
async function sendImageCaption(ctx, buf, caption) {
  return ctx.sock.sendMessage(ctx.from, { image: buf, caption }, config.quotedReply ? { quoted: ctx.msg } : undefined);
}

// ── State kuis & tebak ──────────────────────────────────────────────────────
const quizState = new Map(); // senderJid -> {order:[idx], pos, score}
const guessState = new Map(); // senderJid -> {kind, answerId, answerLabel, correctIdx, options:[label]}
const LETTERS = ['A', 'B', 'C', 'D'];
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
let poolCache = { at: 0, anime: [], chars: [] };
async function animePool() {
  if (Date.now() - poolCache.at < 600000 && poolCache.anime.length) return poolCache.anime;
  const d = await ani(`query{ Page(perPage:30){ media(type:ANIME, sort:POPULARITY_DESC, isAdult:false){ id title{romaji english} coverImage{large extraLarge} genres seasonYear format averageScore description(asHtml:false) studios{nodes{name}} } } }`);
  poolCache.anime = (d.Page && d.Page.media) || [];
  poolCache.at = Date.now();
  return poolCache.anime;
}
async function charPool() {
  if (Date.now() - poolCache.at < 600000 && poolCache.chars.length) return poolCache.chars;
  const d = await ani(`query{ Page(perPage:30){ characters(sort:FAVOURITES_DESC){ id name{full native} image{large} gender age bloodType favourites } } }`);
  poolCache.chars = (d.Page && d.Page.characters) || [];
  poolCache.at = Date.now();
  return poolCache.chars;
}
async function blurredCover(url, sigma = 25) {
  const buf = await fetchBufSafe(url);
  if (!buf) return null;
  try { return await sharp(buf).resize({ width: 500 }).blur(sigma).jpeg({ quality: 80 }).toBuffer(); }
  catch { return buf; }
}

// ── Lagu: Jikan themes -> iTunes ────────────────────────────────────────────
async function itunesSearch(term) {
  const j = await fetchJson(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&limit=6&country=US`, { timeout: 12000 });
  return (j.results || []).filter((t) => t.kind === 'song' || t.trackName);
}
async function songFlow(ctx, kind, arg) {
  const m = await resolveMedia(arg, 'ANIME').catch(() => null);
  if (!m) return ctx.reply(`💡 Contoh: *${prefix}${kind} Naruto* atau *${prefix}${kind} <id>* (id dari daftar/detail anime).`), true;
  // 1) Jikan themes bila terjangkau
  if (m.idMal) {
    const th = await jikan(`/anime/${m.idMal}/themes`);
    const list = th && th.data && (kind === 'opening' ? th.data.openings : kind === 'ending' ? th.data.endings : [...(th.data.openings || []), ...(th.data.endings || [])]);
    if (list && list.length) {
      const head = kind === 'opening' ? '🎵 *OPENING*' : kind === 'ending' ? '🎵 *ENDING*' : '🎵 *LAGU TEMA*';
      return ctx.reply([`${head} — *${titleOf(m)}* (Jikan)`, '', ...list.slice(0, 6).map((t) => `• ${t}`)].join('\n')), true;
    }
  }
  // 2) iTunes (ada preview audio 30 detik)
  const titleEn = m.title.english || m.title.romaji;
  const terms = kind === 'opening'
    ? [`${titleEn} opening theme`, `${m.title.romaji} opening`, `${titleEn} opening`]
    : kind === 'ending'
      ? [`${titleEn} ending theme`, `${m.title.romaji} ending`, `${titleEn} ending`]
      : [`${titleEn} anime song`, `${titleEn} theme song`, `${titleEn}`];
  let track = null;
  for (const term of terms) {
    try { const rs = await itunesSearch(term); if (rs.length) { track = rs[0]; break; } } catch {}
  }
  if (!track) return ctx.reply(`😕 Lagu ${kind} untuk *${titleOf(m)}* tidak ditemukan di katalog musik.`), true;
  const artwork = (track.artworkUrl100 || '').replace('100x100bb.jpg', '600x600bb.jpg');
  const head = kind === 'opening' ? '🎵 *OPENING*' : kind === 'ending' ? '🎵 *ENDING*' : '🎵 *ANISONG*';
  const caption = [
    `${head} — *${titleOf(m)}*`,
    '',
    `🎶 *${track.trackName}*`,
    `🎤 ${track.artistName}`,
    track.collectionName ? `💿 Album: ${track.collectionName}` : '',
    '',
    `🎧 Preview 30 detik dikirim di pesan berikutnya.`,
  ].filter(Boolean).join('\n');
  await sendCard(ctx, {
    caption,
    imageUrl: artwork || undefined,
    buttons: [
      { id: `${prefix}${kind === 'opening' ? 'ending' : 'opening'} ${m.id}`, text: kind === 'opening' ? '🎵 Ending' : '🎵 Opening' },
      { id: `${prefix}animeinfo ${m.id}`, text: 'ℹ️ Detail Anime' },
      { id: `${prefix}randomanime`, text: '🎲 Anime Acak' },
    ],
    footer: `Sumber: iTunes Search (Apple Music)\n${config.footer}`,
  });
  if (track.previewUrl) {
    let abuf = null;
    for (let i = 0; i < 2 && !abuf; i++) abuf = await fetchBufSafe(track.previewUrl, 45000);
    if (abuf) {
      await ctx.sock.sendMessage(ctx.from, { audio: abuf, mimetype: 'audio/mp4', ptt: false }, config.quotedReply ? { quoted: ctx.msg } : undefined);
    }
  }
  return true;
}

module.exports = async (ctx) => {
  const { command, args, reply } = ctx;
  const text = clean(ctx.text);
  const quoted = String(ctx.quotedText || '').trim();

  switch (command) {
    // ── Cari & detail ───────────────────────────────────────────────────────
    case 'anime': {
      // ".anime studio <nama>" = pencarian berdasarkan studio
      if (/^studio\b/i.test(text)) {
        const name = clean(text.replace(/^studio\s*/i, ''));
        if (!name) return reply(`💡 Contoh: *${prefix}anime studio MAPPA*`), true;
        return studioFlow(ctx, name);
      }
      try {
        if (!text) {
          const list = await searchMediaList('ANIME', '', 'TRENDING_DESC', 30);
          if (!list.length) throw new Error('daftar kosong');
          return mediaDetailCard(ctx, pick(list));
        }
        const m = await resolveMedia(text, 'ANIME');
        if (!m) return reply(`💡 Anime *${text}* tidak ditemukan. Coba judul lain ya.`), true;
        return mediaDetailCard(ctx, m);
      } catch (e) { return reply(`😕 Maaf, belum berhasil mencari anime: ${e.message}`), true; }
    }
    case 'animeinfo': {
      if (!text) return reply(`💡 Contoh: *${prefix}animeinfo 20* (ID dari daftar) atau *${prefix}animeinfo Naruto*`), true;
      try {
        const m = await resolveMedia(text, 'ANIME');
        if (!m) return reply(`💡 Anime tidak ditemukan untuk *${text}*.`), true;
        return mediaDetailCard(ctx, m);
      } catch (e) { return reply(`😕 Maaf, belum berhasil mengambil detail: ${e.message}`), true; }
    }
    case 'animesearch': {
      if (!text) return reply(`💡 Contoh: *${prefix}animesearch Jujutsu Kaisen*`), true;
      try {
        const list = await searchMediaList('ANIME', text, 'SEARCH_MATCH', 10);
        return mediaListCard(ctx, { list, header: `🔎 *Hasil pencarian:* ${text} (${list.length} anime)` });
      } catch (e) { return reply(`😕 Maaf, belum berhasil mencari: ${e.message}`), true; }
    }
    case 'animelist': {
      try {
        if (text) {
          const list = await searchMediaList('ANIME', text, 'SEARCH_MATCH', 10);
          return mediaListCard(ctx, { list, header: `📀 *Daftar anime:* ${text}` });
        }
        const list = await searchMediaList('ANIME', '', 'TRENDING_DESC', 10);
        return mediaListCard(ctx, { list, header: '🔥 *Anime Trending Saat Ini*' });
      } catch (e) { return reply(`😕 Maaf, belum berhasil memuat daftar: ${e.message}`), true; }
    }
    case 'animetop': {
      try {
        const list = await searchMediaList('ANIME', '', 'SCORE_DESC', 10);
        return mediaListCard(ctx, { list, header: '🏆 *Top Anime Rating Tertinggi*' });
      } catch (e) { return reply(`😕 Maaf, belum berhasil memuat top anime: ${e.message}`), true; }
    }
    case 'animeongoing': {
      try {
        const cur = currentSeason();
        let list = await searchMediaList('ANIME', '', 'POPULARITY_DESC', 10, `season:${cur.season}, seasonYear:${cur.seasonYear}, status:RELEASING`);
        if (!list.length) list = await searchMediaList('ANIME', '', 'TRENDING_DESC', 10);
        return mediaListCard(ctx, { list, header: `📺 *Sedang Tayang* (${SEASON_LABEL[cur.season]} ${cur.seasonYear})` });
      } catch (e) { return reply(`😕 Maaf, belum berhasil memuat: ${e.message}`), true; }
    }
    case 'animeseason': {
      try {
        const ym = text.match(/\b(19|20)\d{2}\b/);
        const low = text.toLowerCase();
        let season = null;
        if (/winter|dingin/.test(low)) season = 'WINTER';
        else if (/spring|semi/.test(low)) season = 'SPRING';
        else if (/summer|panas/.test(low)) season = 'SUMMER';
        else if (/fall|autumn|gugur/.test(low)) season = 'FALL';
        const cur = currentSeason();
        const year = ym ? parseInt(ym[0], 10) : cur.seasonYear;
        if (!season) season = cur.season;
        const list = await searchMediaList('ANIME', '', 'POPULARITY_DESC', 10, `season:${season}, seasonYear:${year}`);
        return mediaListCard(ctx, { list, header: `🗓 *Anime ${SEASON_LABEL[season]} ${year}*` });
      } catch (e) { return reply(`😕 Maaf, belum berhasil memuat musim: ${e.message}`), true; }
    }
    case 'animegenre': {
      const key = text.toLowerCase();
      const genre = D.GENRE_ID_MAP[key] || D.GENRES.find((g) => g.toLowerCase() === key);
      if (!genre) return reply(`💡 Contoh: *${prefix}animegenre Action*\nGenre yang bisa: ${D.GENRES.join(', ')}`), true;
      try {
        const list = await searchMediaList('ANIME', '', 'SCORE_DESC', 10, `genre_in:[${JSON.stringify(genre)}]`);
        return mediaListCard(ctx, { list, header: `🎭 *Genre: ${genre}* (skor tertinggi)` });
      } catch (e) { return reply(`😕 Maaf, belum berhasil memuat genre: ${e.message}`), true; }
    }
    case 'animeyear': {
      const ym = text.match(/\b(19|20)\d{2}\b/);
      const year = ym ? parseInt(ym[0], 10) : NaN;
      if (!year || year < 1900 || year > 2100) return reply(`💡 Contoh: *${prefix}animeyear 2024*`), true;
      try {
        const list = await searchMediaList('ANIME', '', 'POPULARITY_DESC', 10, `seasonYear:${year}`);
        return mediaListCard(ctx, { list, header: `📅 *Anime Tahun ${year}*` });
      } catch (e) { return reply(`😕 Maaf, belum berhasil memuat tahun: ${e.message}`), true; }
    }
    case 'animestudio': {
      if (!text) return reply(`💡 Contoh: *${prefix}animestudio MAPPA*`), true;
      return studioFlow(ctx, text);
    }
    case 'animerecommend': {
      if (!text && !quoted) return reply(`💡 Contoh: *${prefix}animerecommend Naruto* atau *${prefix}animerecommend 20*`), true;
      try {
        const base = await resolveMedia(text || quoted, 'ANIME');
        if (!base) return reply(`💡 Anime tidak ditemukan.`), true;
        const d = await ani(`query{ Media(id:${base.id}){ id title{romaji english} recommendations(perPage:10, sort:RATING_DESC){ nodes{ rating mediaRecommendation{ ${MF_LIST} } } } } }`);
        const recs = ((d.Media && d.Media.recommendations && d.Media.recommendations.nodes) || [])
          .map((n) => n.mediaRecommendation).filter(Boolean);
        const seen = new Set(); const uniq = recs.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
        return mediaListCard(ctx, { list: uniq.slice(0, 10), header: `✨ *Rekomendasi dari:* ${titleOf(base)}` });
      } catch (e) { return reply(`😕 Maaf, belum berhasil memuat rekomendasi: ${e.message}`), true; }
    }
    case 'animetrailer': {
      if (!text) return reply(`💡 Contoh: *${prefix}animetrailer Frieren*`), true;
      try {
        const m = await resolveMedia(text, 'ANIME');
        if (!m) return reply(`💡 Anime tidak ditemukan.`), true;
        if (!m.trailer || !m.trailer.id) {
          await sendCard(ctx, {
            caption: `🎬 *${titleOf(m)}* tidak punya trailer YouTube di AniList.\n\nTapi kamu bisa lihat info lengkap & tautan terkait di halaman AniList:\n${m.siteUrl || '-'}`,
            imageUrl: m.coverImage && m.coverImage.extraLarge,
            buttons: [
              { id: `${prefix}animeinfo ${m.id}`, text: 'ℹ️ Detail Anime' },
              { id: `${prefix}animewatch ${m.id}`, text: '📺 Nonton Resmi' },
            ],
            footer: `Sumber: AniList\n${config.footer}`,
          });
          return true;
        }
        const yt = `https://www.youtube.com/watch?v=${m.trailer.id}`;
        await sendCard(ctx, {
          caption: `🎬 *Trailer — ${titleOf(m)}*\n\n▶️ Tonton di YouTube:\n${yt}\n\n🔗 AniList: ${m.siteUrl || '-'}`,
          imageUrl: m.trailer.thumbnail || (m.coverImage && m.coverImage.extraLarge),
          buttons: [
            { id: `${prefix}animeinfo ${m.id}`, text: 'ℹ️ Detail Anime' },
            { id: `${prefix}animewatch ${m.id}`, text: '📺 Nonton Resmi' },
          ],
          footer: `Sumber: AniList\n${config.footer}`,
        });
        return true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil ambil trailer: ${e.message}`), true; }
    }
    case 'animewatch': {
      if (!text) return reply(`💡 Contoh: *${prefix}animewatch One Piece*`), true;
      try {
        const m = await resolveMedia(text, 'ANIME');
        if (!m) return reply(`💡 Anime tidak ditemukan.`), true;
        const links = (m.externalLinks || []).filter((l) => l.type === 'STREAMING');
        const lines = [`📺 *Tempat Nonton Resmi — ${titleOf(m)}*`, ''];
        if (links.length) {
          links.slice(0, 8).forEach((l) => lines.push(`▸ ${l.site}: ${l.url}`));
        } else {
          lines.push('Tidak ada tautan streaming resmi di AniList untuk anime ini.');
        }
        lines.push('', `🔗 Halaman AniList: ${m.siteUrl || '-'}`);
        if (m.trailer && m.trailer.id) lines.push(`🎬 Trailer: https://www.youtube.com/watch?v=${m.trailer.id}`);
        await sendCard(ctx, {
          caption: lines.join('\n'),
          imageUrl: m.coverImage && m.coverImage.extraLarge,
          buttons: [
            { id: `${prefix}animetrailer ${m.id}`, text: '🎬 Trailer' },
            { id: `${prefix}animeinfo ${m.id}`, text: 'ℹ️ Detail Anime' },
          ],
          footer: `Sumber: AniList • Selalu dukung rilis resmi ya!\n${config.footer}`,
        });
        return true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil ambil info streaming: ${e.message}`), true; }
    }
    case 'animenews': {
      try {
        if (text) {
          const m = await resolveMedia(text, 'ANIME').catch(() => null);
          if (m && m.idMal) {
            const news = await jikan(`/anime/${m.idMal}/news`);
            const items = news && news.data;
            if (items && items.length) {
              const lines = [`📰 *Berita — ${titleOf(m)}*`, ''];
              items.slice(0, 5).forEach((n) => {
                lines.push(`▸ *${n.title}*`);
                if (n.date) lines.push(`  📅 ${String(n.date).slice(0, 10)}`);
                if (n.excerpt) lines.push(`  ${cut(String(n.excerpt).replace(/\s+/g, ' '), 160)}`);
                if (n.url) lines.push(`  ${n.url}`);
                lines.push('');
              });
              return reply(lines.join('\n').trim()), true;
            }
          }
          if (!m) return reply(`💡 Anime *${text}* tidak ditemukan.`), true;
        }
        const nowSec = Math.floor(Date.now() / 1000);
        const d = await ani(`query{ Page(perPage:10){ airingSchedules(sort:TIME_DESC, airingAt_lesser:${nowSec}){ airingAt episode media{ id title{romaji english} } } } }`);
        const sched = (d.Page && d.Page.airingSchedules) || [];
        const trending = await searchMediaList('ANIME', '', 'TRENDING_DESC', 5);
        const lines = ['📰 *Berita Anime Terbaru*', ''];
        if (sched.length) {
          lines.push('📺 *Episode yang baru tayang:*');
          sched.forEach((s) => {
            const t = new Date(s.airingAt * 1000).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
            lines.push(`▸ ${titleOf(s.media)} — Ep ${s.episode} (${t})`);
          });
          lines.push('');
        }
        if (trending.length) {
          lines.push('🔥 *Sedang trending:*');
          trending.forEach((m, i) => lines.push(`${i + 1}. *${titleOf(m)}* ⭐${scoreOf(m)}`));
        }
        lines.push('', `Sumber: AniList (Jikan news per judul: *${prefix}animenews <judul>*)`);
        return reply(lines.join('\n')), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil mengambil berita: ${e.message}`), true; }
    }
    case 'animecalendar': {
      try {
        const nowSec = Math.floor(Date.now() / 1000);
        const d = await ani(`query{ Page(perPage:30){ airingSchedules(sort:TIME, airingAt_greater:${nowSec}){ airingAt episode media{ id title{romaji english} coverImage{large} averageScore } } } }`);
        const sched = (d.Page && d.Page.airingSchedules) || [];
        if (!sched.length) return reply('💡 Tidak ada jadwal tayang dalam waktu dekat.'), true;
        const groups = new Map();
        for (const s of sched) {
          const dt = new Date(s.airingAt * 1000);
          const dayKey = dt.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long' });
          const time = dt.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).replace(':', '.');
          if (!groups.has(dayKey)) groups.set(dayKey, []);
          groups.get(dayKey).push(`${time} — ${titleOf(s.media)} (Ep ${s.episode})`);
        }
        const lines = ['🗓 *Jadwal Tayang Anime* (WIB)', ''];
        for (const [day, items] of groups) {
          lines.push(`📅 *${day}*`);
          items.forEach((it) => lines.push(`▸ ${it}`));
          lines.push('');
        }
        return reply(lines.join('\n').trim()), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil memuat jadwal: ${e.message}`), true; }
    }

    // ── Karakter & seiyuu ───────────────────────────────────────────────────
    case 'animecharacter': {
      if (!text) return reply(`💡 Contoh: *${prefix}animecharacter Gojo*`), true;
      try {
        const d = await ani(`query{ Page(perPage:10){ characters(search:${JSON.stringify(text)}, sort:SEARCH_MATCH){ ${CF_LIST} } } }`);
        const list = (d.Page && d.Page.characters) || [];
        if (!list.length) return reply(`💡 Karakter *${text}* tidak ditemukan.`), true;
        const lines = [`🎭 *Hasil karakter:* ${text} (${list.length})`, ''];
        list.forEach((c, i) => lines.push(`${i + 1}. *${c.name.full}* ❤️ ${(c.favourites || 0).toLocaleString('id-ID')}`));
        lines.push('', '👇 Pencet *🎭 Pilih Karakter* untuk detailnya.');
        const rows = list.map((c) => ({ id: `${prefix}characterinfo ${c.id}`, title: trunc(c.name.full, 38), description: `❤️ ${(c.favourites || 0).toLocaleString('id-ID')} favorit${c.gender ? ` • ${c.gender}` : ''}` }));
        await sendCard(ctx, {
          caption: lines.join('\n'), imageUrl: list[0].image && list[0].image.large, rows, listTitle: '🎭 Pilih Karakter',
          buttons: [{ id: `${prefix}randomcharacter`, text: '🎲 Karakter Acak' }, { id: `${prefix}menu anime`, text: '📋 Menu Anime' }],
          footer: `Sumber: AniList\n${config.footer}`,
        });
        return true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil mencari karakter: ${e.message}`), true; }
    }
    case 'characterinfo': {
      if (!text) return reply(`💡 Contoh: *${prefix}characterinfo Gojo Satoru* atau *${prefix}characterinfo <id>*`), true;
      try {
        const c = await resolveCharacter(text);
        if (!c) return reply(`💡 Karakter tidak ditemukan.`), true;
        const vas = await characterVoiceActors(c.id).catch(() => []);
        return characterCard(ctx, c, vas);
      } catch (e) { return reply(`😕 Maaf, belum berhasil ambil karakter: ${e.message}`), true; }
    }
    case 'charactervoice': {
      if (!text) return reply(`💡 Contoh: *${prefix}charactervoice Gojo* — siapa pengisi suaranya?`), true;
      try {
        const c = await resolveCharacter(text);
        if (!c) return reply(`💡 Karakter tidak ditemukan.`), true;
        const vas = await characterVoiceActors(c.id).catch(() => []);
        if (!vas.length) return reply(`💡 *${c.name.full}* belum punya data pengisi suara di AniList.`), true;
        const lines = [`🎙 *Pengisi Suara — ${c.name.full}*`, ''];
        vas.forEach((v, i) => lines.push(`${i + 1}. *${v.name.full}*${v.name.native ? ` (${v.name.native})` : ''} — ${v.languageV2 || '-'}`));
        await sendCard(ctx, {
          caption: lines.join('\n'), imageUrl: c.image && c.image.large,
          buttons: [
            { id: `${prefix}characterinfo ${c.id}`, text: '🎭 Detail Karakter' },
            { id: `${prefix}seiyuu ${vas[0].id}`, text: `🎙 Tentang ${trunc(vas[0].name.full, 14)}` },
          ],
          footer: `Sumber: AniList\n${config.footer}`,
        });
        return true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil ambil pengisi suara: ${e.message}`), true; }
    }
    case 'seiyuu': {
      try {
        if (/^\d{1,7}$/.test(text)) {
          const SF_FULL = `id name{full native} image{large} description(asHtml:false) gender dateOfBirth{year month day} primaryOccupations favourites staffMedia(perPage:6){ edges{ node{ id title{romaji english} } } }`;
          const d = await ani(`query{ Staff(id:${text}){ ${SF_FULL} } }`);
          const s = d.Staff;
          if (!s) return reply(`💡 Seiyuu (ID ${text}) tidak ditemukan.`), true;
          const lines = [`🎙 *${s.name.full}*`];
          if (s.name.native) lines.push(`🗾 ${s.name.native}`);
          lines.push(`📌 ${[s.gender === 'Female' ? 'Perempuan' : s.gender === 'Male' ? 'Laki-laki' : s.gender, (s.primaryOccupations || []).join(', '), s.dateOfBirth && s.dateOfBirth.month ? `Lahir: ${s.dateOfBirth.day}/${s.dateOfBirth.month}/${s.dateOfBirth.year || ''}` : null].filter(Boolean).join(' • ')}`);
          lines.push(`❤️ Favorit: ${(s.favourites || 0).toLocaleString('id-ID')}`);
          const roles = ((s.staffMedia && s.staffMedia.edges) || []).slice(0, 6);
          if (roles.length) {
            lines.push('', '🎭 *Peran terkenal:*');
            roles.forEach((r) => lines.push(`▸ ${titleOf(r.node)}`));
          }
          if (s.description) lines.push('', `📖 ${cut(decodeEntities(s.description), 500)}`);
          await sendCard(ctx, {
            caption: lines.join('\n'), imageUrl: s.image && s.image.large,
            buttons: [{ id: `${prefix}randomcharacter`, text: '🎲 Karakter Acak' }, { id: `${prefix}animecalendar`, text: '📅 Jadwal Tayang' }],
            footer: `Sumber: AniList (Staff ID ${s.id})\n${config.footer}`,
          });
          return true;
        }
        if (!text) return reply(`💡 Contoh: *${prefix}seiyuu Kana Hanazawa*`), true;
        const d = await ani(`query{ Page(perPage:10){ staff(search:${JSON.stringify(text)}, sort:SEARCH_MATCH){ id name{full native} image{large} favourites primaryOccupations gender } } }`);
        const list = (d.Page && d.Page.staff) || [];
        if (!list.length) return reply(`💡 Seiyuu *${text}* tidak ditemukan.`), true;
        const lines = [`🎙 *Hasil seiyuu:* ${text} (${list.length})`, ''];
        list.forEach((s, i) => lines.push(`${i + 1}. *${s.name.full}*${s.primaryOccupations && s.primaryOccupations.length ? ` — ${s.primaryOccupations.join(', ')}` : ''}`));
        lines.push('', '👇 Pencet *🎙 Pilih Seiyuu* untuk detailnya.');
        const rows = list.map((s) => ({ id: `${prefix}seiyuu ${s.id}`, title: trunc(s.name.full, 38), description: `${(s.primaryOccupations || []).join(', ') || 'Pengisi suara'} • ❤️ ${(s.favourites || 0).toLocaleString('id-ID')}` }));
        await sendCard(ctx, {
          caption: lines.join('\n'), imageUrl: list[0].image && list[0].image.large, rows, listTitle: '🎙 Pilih Seiyuu',
          buttons: [{ id: `${prefix}menu anime`, text: '📋 Menu Anime' }],
          footer: `Sumber: AniList\n${config.footer}`,
        });
        return true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`), true; }
    }
    case 'randomcharacter': {
      try {
        const pool = await charPool();
        if (!pool.length) throw new Error('pool kosong');
        const target = pick(pool);
        const c = await ani(`query{ Character(id:${target.id}){ ${CF_FULL} } }`).then((d) => d.Character).catch(() => target);
        return characterCard(ctx, c);
      } catch (e) { return reply(`😕 Maaf, belum berhasil karakter acak: ${e.message}`), true; }
    }

    // ── Quote ───────────────────────────────────────────────────────────────
    case 'animequote': {
      try {
        const url = text
          ? `https://api.animechan.io/v1/quotes/random?anime=${encodeURIComponent(text)}`
          : 'https://api.animechan.io/v1/quotes/random';
        const j = await fetchJson(url, { timeout: 12000 });
        const d = j && j.data;
        if (d && d.content) {
          return reply(`💬 *ANIME QUOTE*\n\n"${d.content}"\n— *${d.character ? d.character.name : '?'}*\n🎬 ${d.anime ? d.anime.name : '-'}\n\n_Sumber: AnimeChan_` ), true;
        }
        throw new Error('quote kosong');
      } catch {
        const q = pick(D.QUOTES_FALLBACK);
        return reply(`💬 *ANIME QUOTE*\n\n"${q.quote}"\n— *${q.character}*\n🎬 ${q.anime}`), true;
      }
    }

    // ── Gambar: rate / pic / wallpaper / poster ─────────────────────────────
    case 'waifurate':
    case 'husburate': {
      const cat = command === 'waifurate' ? 'waifu' : 'husbando';
      const label = cat === 'waifu' ? 'WAIFU' : 'HUSBU';
      try {
        const r = await nekoImage(cat);
        const pct = seededInt(`rate:${r.artist}:${r.source || r.buf.length}`, 45, 99);
        const verdict = pct >= 90 ? 'LEGENDARIS! 💍' : pct >= 75 ? 'Cantik/ganteng banget! ✨' : pct >= 60 ? 'Lumayan nih~ 👍' : 'B aja sih 😬';
        await sendImageCaption(ctx, r.buf, `⭐ *RATE ${label}*${text ? ` — untuk *${trunc(text, 30)}*` : ''}\n\nSkor: *${pct}/100* — ${verdict}${r.artist ? `\n🎨 oleh: ${r.artist}` : ''}\n_Sumber gambar: nekos.best_`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil mengambil gambar: ${e.message}`); }
      return true;
    }
    case 'waifupic':
    case 'husbupic': {
      const cat = command === 'waifupic' ? 'waifu' : 'husbando';
      try {
        const r = await nekoImage(cat);
        await sendImageCaption(ctx, r.buf, `${cat === 'waifu' ? '🌸' : '🌸'} *${cat === 'waifu' ? 'WAIFU' : 'HUSBU'} RANDOM*${r.artist ? `\n🎨 oleh: ${r.artist}` : ''}\n_Sumber: nekos.best_`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil mengambil gambar: ${e.message}`); }
      return true;
    }
    case 'animewallpaper': {
      try {
        // Wallhaven (keyless works) -> cadangan nekos.best
        let buf = null; let caption = '';
        try {
          const page = 1 + Math.floor(Math.random() * 5);
          const j = await fetchJson(`https://wallhaven.cc/api/v1/search?q=anime&categories=010&purity=100&sorting=toplist&order=desc&page=${page}`, { timeout: 15000 });
          const items = (j && j.data) || [];
          if (items.length) {
            const it = pick(items);
            buf = await fetchBufSafe(it.path);
            if (buf) caption = `🖼️ *WALLPAPER ANIME*\nResolusi: ${it.resolution || '-'} • Ukuran: ${((buf.length || 0) / 1024).toFixed(0)} KB\n_Sumber: wallhaven.cc_`;
          }
        } catch {}
        if (!buf) {
          const r = await nekoImage(pick(['waifu', 'neko']));
          buf = r.buf;
          caption = `🖼️ *WALLPAPER ANIME*${r.artist ? `\n🎨 oleh: ${r.artist}` : ''}\n_Sumber: nekos.best_`;
        }
        await sendImageCaption(ctx, buf, caption);
      } catch (e) { await reply(`😕 Maaf, belum berhasil mengambil wallpaper: ${e.message}`); }
      return true;
    }
    case 'animeposter': {
      try {
        let m = null;
        if (text) m = await resolveMedia(text, 'ANIME');
        else {
          const list = await searchMediaList('ANIME', '', 'TRENDING_DESC', 20);
          m = list.length ? pick(list) : null;
        }
        if (!m) return reply(`💡 Anime tidak ditemukan.`), true;
        const buf = await fetchBufSafe(m.coverImage && (m.coverImage.extraLarge || m.coverImage.large));
        if (!buf) return reply(`😕 Poster *${titleOf(m)}* gagal diambil.`), true;
        await sendImageCaption(ctx, buf, `🎬 *POSTER — ${titleOf(m)}*\n⭐ ${scoreOf(m)}/10 • 📅 ${seasonOf(m)} • ${FORMAT_LABEL[m.format] || m.format || '-'}\n_Sumber: AniList_`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil mengambil poster: ${e.message}`); }
      return true;
    }

    // ── Manga ───────────────────────────────────────────────────────────────
    case 'animemanga': {
      if (!text) return reply(`💡 Contoh: *${prefix}animemanga One Piece*`), true;
      try {
        const list = await searchMediaList('MANGA', text, 'SEARCH_MATCH', 10);
        return mediaListCard(ctx, { list, header: `📚 *Hasil manga:* ${text}`, type: 'MANGA', detailCmd: 'mangainfo' });
      } catch (e) { return reply(`😕 Maaf, belum berhasil mencari manga: ${e.message}`), true; }
    }
    case 'mangainfo': {
      if (!text) return reply(`💡 Contoh: *${prefix}mangainfo 30002* (ID dari daftar) atau *${prefix}mangainfo Berserk*`), true;
      try {
        const m = await resolveMedia(text, 'MANGA');
        if (!m) return reply(`💡 Manga tidak ditemukan.`), true;
        return mediaDetailCard(ctx, m);
      } catch (e) { return reply(`😕 Maaf, belum berhasil ambil manga: ${e.message}`), true; }
    }
    case 'mangarecommend': {
      if (!text) return reply(`💡 Contoh: *${prefix}mangarecommend Berserk*`), true;
      try {
        const base = await resolveMedia(text, 'MANGA');
        if (!base) return reply(`💡 Manga tidak ditemukan.`), true;
        const d = await ani(`query{ Media(id:${base.id}){ recommendations(perPage:10, sort:RATING_DESC){ nodes{ mediaRecommendation{ ${MF_LIST} } } } } }`);
        const recs = ((d.Media && d.Media.recommendations && d.Media.recommendations.nodes) || []).map((n) => n.mediaRecommendation).filter(Boolean);
        const seen = new Set(); const uniq = recs.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
        return mediaListCard(ctx, { list: uniq.slice(0, 10), header: `✨ *Rekomendasi manga dari:* ${titleOf(base)}`, type: 'MANGA', detailCmd: 'mangainfo' });
      } catch (e) { return reply(`😕 Maaf, belum berhasil rekomendasi: ${e.message}`), true; }
    }
    case 'topmanga': {
      try {
        const list = await searchMediaList('MANGA', '', 'SCORE_DESC', 10);
        return mediaListCard(ctx, { list, header: '🏆 *Top Manga Rating Tertinggi*', type: 'MANGA', detailCmd: 'mangainfo' });
      } catch (e) { return reply(`😕 Maaf, belum berhasil memuat top manga: ${e.message}`), true; }
    }

    // ── Lagu ────────────────────────────────────────────────────────────────
    case 'anisong':
    case 'opening':
    case 'ending': {
      if (!text) return reply(`💡 Contoh: *${prefix}${command} Naruto* atau *${prefix}${command} 20* (ID dari daftar).`), true;
      try { return await songFlow(ctx, command, text); }
      catch (e) { return reply(`😕 Maaf, belum berhasil mencari lagu: ${e.message}`), true; }
    }

    // ── Kuis & tebak ────────────────────────────────────────────────────────
    case 'animequiz': {
      const a0 = (args[0] || '').toLowerCase();
      const letterIdx = LETTERS.map((l) => l.toLowerCase()).indexOf(a0);
      let st = quizState.get(ctx.senderJid);
      if (a0 === 'selesai' || a0 === 'stop' || a0 === 'berhenti') {
        if (!st) return reply('💡 Belum ada kuis berjalan. Ketik *.animequiz* untuk mulai.'), true;
        quizState.delete(ctx.senderJid);
        return reply(`🧩 *KUIS SELESAI*\n\nSkor akhir: *${st.score}/${st.total}*${st.total ? ` (${Math.round(st.score / st.total * 100)}%)` : ''}\nKetik *${prefix}animequiz* untuk main lagi!`), true;
      }
      if (letterIdx >= 0 && st && st.pos < st.order.length) {
        const q = D.QUIZ[st.order[st.pos]];
        st.total += 1;
        if (letterIdx === q.answer) {
          st.score += 1;
          await reply(`✅ *Benar!* ${q.explain}`);
        } else {
          await reply(`😕 *Salah!* Jawaban benar: *${LETTERS[q.answer]}. ${q.options[q.answer]}*\n${q.explain}`);
        }
        st.pos += 1;
      } else if (!st || st.pos >= st.order.length) {
        st = { order: shuffle(D.QUIZ.map((_, i) => i)), pos: 0, score: 0, total: 0 };
        quizState.set(ctx.senderJid, st);
        await reply('🧩 *ANIME QUIZ* dimulai! Jawab lewat tombol atau ketik a/b/c/d. Ketik *.animequiz selesai* untuk berhenti.');
      }
      if (st.pos >= st.order.length) {
        quizState.delete(ctx.senderJid);
        return reply(`🏁 *KUIS SELESAI SEMUA!*\n\nSkor: *${st.score}/${st.total}* (${st.total ? Math.round(st.score / st.total * 100) : 0}%)\nKetik *${prefix}animequiz* untuk ronde baru!`), true;
      }
      const q = D.QUIZ[st.order[st.pos]];
      const caption = [
        `🧩 *ANIME QUIZ* — Soal ${st.pos + 1}/${st.order.length} • Skor ${st.score}`,
        '',
        `❔ ${q.q}`,
        '',
        ...q.options.map((o, i) => `${LETTERS[i]}. ${o}`),
        '',
        'Pencet tombol jawaban di bawah ya 👇',
      ].join('\n');
      await sendCard(ctx, {
        caption,
        buttons: q.options.map((o, i) => ({ id: `${prefix}animequiz ${LETTERS[i].toLowerCase()}`, text: `${LETTERS[i]}. ${trunc(o, 20)}` })),
        footer: `Ketik *${prefix}animequiz selesai* untuk berhenti\n${config.footer}`,
      });
      return true;
    }
    case 'guessanime': {
      if (['nyerah', 'batal', 'stop'].includes((args[0] || '').toLowerCase())) {
        const g = guessState.get(ctx.senderJid);
        guessState.delete(ctx.senderJid);
        if (!g || g.kind !== 'anime') return reply('💡 Tidak ada ronde tebak anime yang berjalan.'), true;
        return reply(`🏳️ Nyerah ya? Jawabannya: *${g.answerLabel}*\nKetik *${prefix}guessanime* untuk ronde baru!`), true;
      }
      const letterIdx = LETTERS.map((l) => l.toLowerCase()).indexOf((args[0] || '').toLowerCase());
      let g = guessState.get(ctx.senderJid);
      const answeredByText = text && !/^[abcd]$/i.test(text) && g && text.toLowerCase().includes(g.answerLabel.toLowerCase());
      if (g && g.kind === 'anime' && (letterIdx >= 0 || answeredByText)) {
        if (letterIdx === g.correctIdx || answeredByText) {
          guessState.delete(ctx.senderJid);
          const m = await resolveMedia(String(g.answerId), 'ANIME').catch(() => null);
          if (m) return mediaDetailCard(ctx, m);
          return reply(`🎉 *Betul!* Itu *${g.answerLabel}*!`), true;
        }
        return reply(`🙅 Salah tebakan! Coba huruf lain, atau ketik *${prefix}guessanime nyerah*.`), true;
      }
      try {
        const pool = await animePool();
        if (!pool.length) throw new Error('pool kosong');
        const target = pick(pool);
        const distract = shuffle(pool.filter((m) => m.id !== target.id)).slice(0, 3);
        const options = shuffle([target, ...distract]);
        const correctIdx = options.findIndex((m) => m.id === target.id);
        guessState.set(ctx.senderJid, { kind: 'anime', answerId: target.id, answerLabel: titleOf(target), correctIdx, options: options.map(titleOf) });
        const buf = await blurredCover(target.coverImage && (target.coverImage.extraLarge || target.coverImage.large), 28);
        const clues = [
          '🕵️ *TEBAK ANIME*',
          '',
          `🎭 Genre: ${(target.genres || []).join(', ') || '-'}`,
          `📅 Tahun: ${target.seasonYear || '-'} • ${FORMAT_LABEL[target.format] || target.format || '-'}`,
          `⭐ Skor: ${scoreOf(target)}/10`,
          target.studios && target.studios.nodes && target.studios.nodes[0] ? `🏢 Studio: ${target.studios.nodes[0].name}` : '',
          '',
          'Anime apa ini? Pencet tombol hurufnya (atau ketik jawabannya):',
        ].filter(Boolean).join('\n');
        await sendCard(ctx, {
          caption: clues,
          imageBuf: buf || undefined,
          buttons: options.map((m, i) => ({ id: `${prefix}guessanime ${LETTERS[i].toLowerCase()}`, text: `${LETTERS[i]}. ${trunc(titleOf(m), 20)}` })),
          footer: `Ketik *${prefix}guessanime nyerah* untuk menyerah\n${config.footer}`,
        });
        return true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil ronde tebak: ${e.message}`), true; }
    }
    case 'guesscharacter': {
      if (['nyerah', 'batal', 'stop'].includes((args[0] || '').toLowerCase())) {
        const g = guessState.get(ctx.senderJid);
        guessState.delete(ctx.senderJid);
        if (!g || g.kind !== 'char') return reply('💡 Tidak ada ronde tebak karakter yang berjalan.'), true;
        return reply(`🏳️ Nyerah ya? Jawabannya: *${g.answerLabel}*\nKetik *${prefix}guesscharacter* untuk ronde baru!`), true;
      }
      const letterIdx = LETTERS.map((l) => l.toLowerCase()).indexOf((args[0] || '').toLowerCase());
      let g = guessState.get(ctx.senderJid);
      const answeredByText = text && !/^[abcd]$/i.test(text) && g && text.toLowerCase().includes(g.answerLabel.toLowerCase());
      if (g && g.kind === 'char' && (letterIdx >= 0 || answeredByText)) {
        if (letterIdx === g.correctIdx || answeredByText) {
          guessState.delete(ctx.senderJid);
          const c = await resolveCharacter(String(g.answerId)).catch(() => null);
          if (c) return characterCard(ctx, c);
          return reply(`🎉 *Betul!* Itu *${g.answerLabel}*!`), true;
        }
        return reply(`🙅 Salah tebakan! Coba huruf lain, atau ketik *${prefix}guesscharacter nyerah*.`), true;
      }
      try {
        const pool = await charPool();
        if (!pool.length) throw new Error('pool kosong');
        const target = pick(pool);
        const distract = shuffle(pool.filter((c) => c.id !== target.id)).slice(0, 3);
        const options = shuffle([target, ...distract]);
        const correctIdx = options.findIndex((c) => c.id === target.id);
        guessState.set(ctx.senderJid, { kind: 'char', answerId: target.id, answerLabel: target.name.full, correctIdx, options: options.map((c) => c.name.full) });
        const buf = await blurredCover(target.image && target.image.large, 18);
        const clues = [
          '🕵️ *TEBAK KARAKTER*',
          '',
          `📌 ${[target.gender === 'Female' ? 'Perempuan' : target.gender === 'Male' ? 'Laki-laki' : null, target.age ? `Umur: ${target.age}` : null, target.bloodType ? `Gol. darah: ${target.bloodType}` : null].filter(Boolean).join(' • ') || '-'}`,
          `❤️ Favorit: ${(target.favourites || 0).toLocaleString('id-ID')}`,
          '',
          'Karakter siapa ini? Pencet tombol hurufnya (atau ketik namanya):',
        ].join('\n');
        await sendCard(ctx, {
          caption: clues,
          imageBuf: buf || undefined,
          buttons: options.map((c, i) => ({ id: `${prefix}guesscharacter ${LETTERS[i].toLowerCase()}`, text: `${LETTERS[i]}. ${trunc(c.name.full, 20)}` })),
          footer: `Ketik *${prefix}guesscharacter nyerah* untuk menyerah\n${config.footer}`,
        });
        return true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil ronde tebak: ${e.message}`), true; }
    }

    // ── Fakta & versus ──────────────────────────────────────────────────────
    case 'animefact':
      return reply(`🤯 *FAKTA ANIME*\n\n${pick(D.FACTS)}`), true;
    case 'animevs': {
      const parts = text.split(/\s*\|\s*|\s+vs\.?\s+|\s*&\s*/i).map((s) => clean(s)).filter(Boolean);
      if (parts.length < 2) return reply(`💡 Contoh: *${prefix}animevs Naruto | One Piece*`), true;
      try {
        const [a, b] = await Promise.all([
          resolveMedia(parts[0], 'ANIME').catch(() => null),
          resolveMedia(parts[1], 'ANIME').catch(() => null),
        ]);
        if (!a || !b) return reply(`💡 Salah satu anime tidak ditemukan. Contoh: *${prefix}animevs Naruto | One Piece*`), true;
        const row = (label, va, vb) => `▸ ${label}: *${va}* vs *${vb}*`;
        const winner = (a.averageScore || 0) === (b.averageScore || 0)
          ? ((a.popularity || 0) >= (b.popularity || 0) ? a : b)
          : ((a.averageScore || 0) > (b.averageScore || 0) ? a : b);
        const lines = [
          `⚔️ *ANIME VS*`,
          '',
          `🥊 *${titleOf(a)}*  VS  *${titleOf(b)}*`,
          '',
          row('⭐ Skor', scoreOf(a) + '/10', scoreOf(b) + '/10'),
          row('🔥 Popularitas', (a.popularity || 0).toLocaleString('id-ID'), (b.popularity || 0).toLocaleString('id-ID')),
          row('❤️ Favorit', (a.favourites || 0).toLocaleString('id-ID'), (b.favourites || 0).toLocaleString('id-ID')),
          row('🎞 Episode', a.episodes ?? '-', b.episodes ?? '-'),
          row('📅 Musim', seasonOf(a), seasonOf(b)),
          row('🎭 Genre', (a.genres || []).slice(0, 3).join(', ') || '-', (b.genres || []).slice(0, 3).join(', ') || '-'),
          '',
          `🏆 Unggul sementara: *${titleOf(winner)}*`,
        ];
        await sendCard(ctx, {
          caption: lines.join('\n'),
          imageUrl: a.coverImage && a.coverImage.extraLarge,
          buttons: [
            { id: `${prefix}animeinfo ${a.id}`, text: trunc(titleOf(a), 20) },
            { id: `${prefix}animeinfo ${b.id}`, text: trunc(titleOf(b), 20) },
          ],
          footer: `Sumber: AniList\n${config.footer}`,
        });
        return true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil membandingkan: ${e.message}`), true; }
    }

    default:
      return false;
  }
};

async function studioFlow(ctx, name) {
  try {
    const d = await ani(`query{ Page(perPage:5){ studios(search:${JSON.stringify(name)}, sort:SEARCH_MATCH){ id name favourites } } }`);
    const studio = d.Page.studios[0];
    if (!studio) return ctx.reply(`💡 Studio *${name}* tidak ditemukan. Coba nama lain (misal MAPPA, Ufotable, Bones).`), true;
    const full = await ani(`query{ Studio(id:${studio.id}){ id name media(sort:POPULARITY_DESC, perPage:15){ edges{ node{ ${MF_LIST} } } } } }`);
    const edges = (full.Studio && full.Studio.media && full.Studio.media.edges) || [];
    const seen = new Set();
    const list = edges.map((e) => e.node).filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
    return mediaListCard(ctx, { list: list.slice(0, 10), header: `🏢 *Anime dari studio:* ${studio.name}` });
  } catch (e) { return ctx.reply(`😕 Maaf, belum berhasil mencari studio: ${e.message}`), true; }
}
