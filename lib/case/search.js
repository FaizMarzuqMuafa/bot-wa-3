// Kategori SEARCH: pencarian lengkap (YouTube, musik, lirik, gambar,
// wallpaper, web, Wikipedia, berita, cuaca, gempa, film, GitHub, NPM, resep).
// API ber-key (Spotify/Google/Brave/TMDB/GNews/NewsAPI) opsional di config.search;
// semua punya cadangan keyless yang sudah diuji dari server.
const config = require('../../config');
const sharp = require('sharp');
const scrapr = require('@coflyn/scrapr');
const { ytdlpDownload } = require('../ytdlp');

const prefix = config.prefix;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const UA_API = `${config.botName || 'Nero-MD'}/1.0 (https://wa.me/${config.botNumber || '628123456789'})`;
const SEARCH = config.search || {};

// ── util ─────────────────────────────────────────────────────────────────────
function decodeEntities(s) {
  return String(s ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}
function cleanText(s) {
  return decodeEntities(decodeEntities(String(s ?? '').replace(/<[^>]*>/g, ' ')))
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const cut = (s, n = 200) => {
  const t = String(s ?? '').trim();
  return t.length > n ? `${t.slice(0, n - 1).trim()}…` : t;
};
const fmtNum = (n) => (n == null || Number.isNaN(Number(n)) ? '-' : Number(n).toLocaleString('id-ID'));
function fmtDur(sec) {
  const s = Math.round(Number(sec) || 0);
  if (s <= 0) return '';
  const m = Math.floor(s / 60);
  const d = s % 60;
  return `${m}:${String(d).padStart(2, '0')}`;
}
function fmtNewsDate(v) {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

async function fetchJson(url, { headers = {}, timeout = 20000, ua = UA } = {}) {
  const r = await fetch(url, {
    headers: { 'user-agent': ua, accept: 'application/json', ...headers },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
async function fetchText(url, { headers = {}, timeout = 20000, ua = UA } = {}) {
  const r = await fetch(url, {
    headers: { 'user-agent': ua, accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', ...headers },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}
async function fetchBuf(url, { headers = {}, timeout = 20000, maxBytes = 0, ua = UA } = {}) {
  const r = await fetch(url, {
    headers: { 'user-agent': ua, ...headers },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const len = Number(r.headers.get('content-length') || 0);
  if (maxBytes && len > maxBytes) throw new Error('ukuran file terlalu besar');
  return Buffer.from(await r.arrayBuffer());
}
function rssItems(xml, max = 6) {
  const blocks = String(xml || '').match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  const tag = (b, name) => {
    const m = b.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i'));
    return m ? m[1] : '';
  };
  return blocks.slice(0, max).map((b) => ({
    title: cleanText(tag(b, 'title')),
    link: cleanText(tag(b, 'link')),
    description: cleanText(tag(b, 'description')),
    pubDate: tag(b, 'pubDate') || tag(b, 'published') || '',
    source: cleanText(tag(b, 'source')),
  })).filter((x) => x.title && x.link);
}
async function usage(ctx, cmd, hint) {
  await ctx.reply(`🔎 *${cmd.toUpperCase()}*\n\nKetik: *${prefix}${cmd} ${hint}*`);
}

// ── YouTube search (scrape halaman hasil, tanpa paket tambahan) ─────────────
function parseYouTubeVideos(html, limit = 5) {
  const m = html.match(/(?:var\s+)?ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (!m) return [];
  let data;
  try { data = JSON.parse(m[1]); } catch { return []; }
  const out = [];
  const seen = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object' || out.length >= limit) return;
    if (Array.isArray(o)) { for (const x of o) walk(x); return; }
    if (o.videoRenderer) {
      const v = o.videoRenderer;
      const id = v.videoId || v.navigationEndpoint?.watchEndpoint?.videoId;
      const title = ((v.title?.runs || []).map((x) => x.text).join('') || v.title?.simpleText || '').trim();
      if (id && title && !seen.has(id)) {
        seen.add(id);
        out.push({
          id,
          title,
          channel: v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || '',
          duration: v.lengthText?.simpleText || '',
          views: v.viewCountText?.simpleText || v.shortViewCountText?.simpleText || '',
          thumb: v.thumbnail?.thumbnails?.slice(-1)?.[0]?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        });
      }
    }
    if (out.length >= limit) return;
    for (const k of Object.keys(o)) walk(o[k]);
  };
  walk(data);
  return out;
}
async function ytSearch(q, limit = 5) {
  try {
    const html = await fetchText(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=id&gl=ID`, {
      headers: { 'accept-language': 'id-ID,id;q=0.9,en;q=0.8' },
      timeout: 25000,
    });
    const items = parseYouTubeVideos(html, limit);
    if (items.length) return items;
  } catch {}
  const j = await fetchJson(`https://api.siputzx.my.id/api/s/youtube?query=${encodeURIComponent(q)}`);
  return (j?.data || []).slice(0, limit).map((x) => ({
    id: x.videoId || (String(x.url || '').match(/[?&]v=([\w-]{11})/) || [])[1] || '',
    title: cleanText(x.title || ''),
    channel: cleanText(x.author || ''),
    duration: x.duration || '',
    views: x.views || '',
    thumb: x.thumbnail || '',
  })).filter((x) => x.id && x.title);
}
function ytVideoId(input) {
  const s = String(input || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'youtu.be') return (u.pathname.split('/').filter(Boolean)[0] || '').slice(0, 11) || null;
    if (host.endsWith('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return v.slice(0, 11);
      const m = u.pathname.match(/\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})/);
      if (m) return m[1];
    }
  } catch {}
  const m = s.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?[^#]*v=|shorts\/|live\/|embed\/))([A-Za-z0-9_-]{11})/i);
  return m ? m[1] : null;
}
async function ytOembed(id) {
  try {
    return await fetchJson(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`);
  } catch { return null; }
}

async function cmdYtSearch(ctx) {
  const q = ctx.text.trim();
  if (!q) return usage(ctx, 'ytsearch', '<judul video>');
  const items = await ytSearch(q, 5);
  if (!items.length) return ctx.reply(`🔎 Tidak ada hasil YouTube untuk *${cut(q, 60)}*.`);
  const lines = [`🔎 *YOUTUBE — ${cut(q, 80)}*`, ''];
  items.forEach((v, i) => {
    lines.push(`${i + 1}. *${cut(v.title, 110)}*`);
    const meta = [v.channel ? `📺 ${cut(v.channel, 40)}` : '', v.duration ? `⏱️ ${v.duration}` : '', v.views ? `👁️ ${v.views}` : ''].filter(Boolean).join(' • ');
    if (meta) lines.push(`   ${meta}`);
    lines.push(`   🔗 https://youtu.be/${v.id}`);
    if (i < items.length - 1) lines.push('');
  });
  lines.push('', `▶️ Putar MP3: *${prefix}play <judul atau link>*`);
  await ctx.reply(lines.join('\n'));
}

// ── Play YouTube -> MP3 (Cobalt instances + fallback scrapr) ────────────────
const COBALT = [
  'https://cobaltapi.cjs.nz',
  'https://co.otomir23.me',
];
function safeFileName(name) {
  const n = String(name || 'audio').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 110);
  return /\.mp3$/i.test(n) ? n : `${n}.mp3`;
}
async function cobaltOne(base, videoUrl, title, timeout = 12000) {
  const body = JSON.stringify({ url: videoUrl, downloadMode: 'audio', audioFormat: 'mp3' });
  const r = await fetch(`${base}/`, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': UA },
    body,
    signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  if (j.status === 'error') throw new Error(j.error || 'error');
  let url = j.url;
  if (j.status === 'picker') url = j.picker?.[0]?.url;
  if (!url) throw new Error('no url');
  const rr = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(45000) });
  if (!rr.ok) throw new Error('HTTP ' + rr.status);
  const len = Number(rr.headers.get('content-length') || 0);
  if (len > 30 * 1024 * 1024) throw new Error('audio lebih dari 30 MB');
  const buf = Buffer.from(await rr.arrayBuffer());
  if (buf.length < 5000 || /^\s*<(!doctype|html)/i.test(buf.slice(0, 64).toString())) throw new Error('invalid audio');
  const ctype = String(rr.headers.get('content-type') || '').toLowerCase();
  const mimetype = ctype.includes('mp4') || /\.m4a(\?|$)/i.test(j.filename || '') ? 'audio/mp4' : 'audio/mpeg';
  return { buf, mimetype, filename: safeFileName(j.filename || `${title}.mp3`) };
}
async function cobaltAudio(videoUrl, title) {
  try {
    return await Promise.any(COBALT.map((base) => cobaltOne(base, videoUrl, title)));
  } catch { return null; }
}
async function scraprAudio(videoUrl, title) {
  for (const fn of ['ytmp3gg', 'ytmp3']) {
    try {
      const r = await scrapr.youtube[fn](videoUrl);
      const dl = r?.status && (r.result?.downloads || []).find((d) => d && d.url && (d.type === 'audio' || /\.mp3(\?|$)/i.test(d.url)));
      if (!dl) continue;
      const buf = await fetchBuf(dl.url, { timeout: 120000, maxBytes: 30 * 1024 * 1024 });
      if (buf.length > 5000) return { buf, mimetype: 'audio/mpeg', filename: safeFileName(`${title}.mp3`) };
    } catch {}
  }
  return null;
}
async function ytdlpAudio(videoUrl, title) {
  const info = await ytdlpDownload(videoUrl, { audio: true });
  if (!info?.buf?.length) return null;
  const ext = info.ext === 'm4a' ? 'm4a' : 'mp3';
  const base = String(title || info.title || 'audio').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 100) || 'audio';
  return {
    buf: info.buf,
    mimetype: ext === 'm4a' ? 'audio/mp4' : 'audio/mpeg',
    filename: `${base}.${ext}`,
  };
}
async function cmdPlay(ctx) {
  const raw = ctx.text.trim();
  if (!raw) return usage(ctx, 'play', '<judul lagu atau link YouTube>');
  let id = ytVideoId(raw);
  let title = '';
  let channel = '';
  if (!id) {
    const results = await ytSearch(raw, 1);
    if (!results.length) return ctx.reply(`🎵 Lagu *${cut(raw, 60)}* tidak ditemukan di YouTube.`);
    id = results[0].id;
    title = results[0].title;
    channel = results[0].channel;
  }
  if (!id) return ctx.reply(`🔗 Link YouTube tidak valid.\nContoh: *${prefix}play https://youtu.be/...*`);
  const videoUrl = `https://www.youtube.com/watch?v=${id}`;
  if (!title) {
    const meta = await ytOembed(id);
    title = meta?.title || `YouTube ${id}`;
    channel = meta?.author_name || '';
  }
  await ctx.reply(`⏳ Menyiapkan MP3: *${cut(title, 100)}*${channel ? ` — ${cut(channel, 40)}` : ''}…`);
  let audio = null;
  try {
    audio = await Promise.any([
      cobaltAudio(videoUrl, title),
      scraprAudio(videoUrl, title),
      ytdlpAudio(videoUrl, title),
    ].map((p) => p.then((a) => a || Promise.reject(new Error('empty')))));
  } catch {}
  if (!audio) throw new Error('semua penyedia MP3 gagal');
  await ctx.sock.sendMessage(ctx.from, {
    audio: audio.buf,
    mimetype: audio.mimetype,
    ptt: false,
    fileName: audio.filename,
  }, { quoted: ctx.msg });
}

// Cari & unduh audio lagu (dipakai .play dan .playcall).
async function findSongAudio(query, onProgress) {
  const prog = (s) => { try { onProgress?.(s); } catch {} };
  const raw = String(query || '').trim();
  if (!raw) throw new Error('Judul lagu kosong');
  prog('Mencari judul lagu...');
  let id = ytVideoId(raw);
  let title = '';
  let channel = '';
  if (!id) {
    const results = await ytSearch(raw, 1);
    if (!results.length) throw new Error(`Lagu "${cut(raw, 60)}" tidak ditemukan di YouTube`);
    id = results[0].id;
    title = results[0].title;
    channel = results[0].channel;
  }
  if (!id) throw new Error('Link YouTube tidak valid');
  const videoUrl = `https://www.youtube.com/watch?v=${id}`;
  prog('Mengunduh audio (paralel)...');
  let audio = null;
  try {
    audio = await Promise.any([
      cobaltAudio(videoUrl, title),
      scraprAudio(videoUrl, title),
      ytdlpAudio(videoUrl, title),
    ].map((p) => p.then((a) => a || Promise.reject(new Error('empty')))));
  } catch {}
  prog('Audio didapat, menyiapkan WAV...');
  if (!audio) throw new Error('semua penyedia MP3 gagal');
  if (!title) {
    const meta = await ytOembed(id);
    title = meta?.title || `YouTube ${id}`;
    channel = meta?.author_name || '';
  }
  return { ...audio, title, channel, url: videoUrl };
}

// ── Spotify search (Web API bila key ada, fallback Deezer keyless) ───────────
let spotifyTok = null;
let spotifyTokExp = 0;
async function spotifySearch(q) {
  const id = SEARCH.spotifyClientId;
  const secret = SEARCH.spotifyClientSecret;
  if (!id || !secret) return null;
  if (!spotifyTok || Date.now() > spotifyTokExp - 60000) {
    const r = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error(`token HTTP ${r.status}`);
    const j = await r.json();
    if (!j.access_token) throw new Error('token kosong');
    spotifyTok = j.access_token;
    spotifyTokExp = Date.now() + Number(j.expires_in || 3600) * 1000;
  }
  const market = SEARCH.spotifyMarket ? `&market=${encodeURIComponent(SEARCH.spotifyMarket)}` : '';
  const j = await fetchJson(`https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=track&limit=5${market}`, {
    headers: { authorization: `Bearer ${spotifyTok}` },
  });
  return (j.tracks?.items || []).map((t) => ({
    title: t.name,
    artist: (t.artists || []).map((a) => a.name).join(', '),
    album: t.album?.name || '',
    url: t.external_urls?.spotify || '',
    dur: t.duration_ms ? Math.round(t.duration_ms / 1000) : null,
  }));
}
async function deezerSearch(q) {
  const j = await fetchJson(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=5`);
  return (j.data || []).map((t) => ({
    title: t.title,
    artist: t.artist?.name || '',
    album: t.album?.title || '',
    url: t.link || '',
    dur: t.duration || null,
  }));
}
async function cmdSpotifySearch(ctx) {
  const q = ctx.text.trim();
  if (!q) return usage(ctx, 'spotifysearch', '<judul lagu / artis>');
  let items = null;
  let src = 'Spotify Web API';
  try { items = await spotifySearch(q); } catch { items = null; }
  if (!items || !items.length) {
    items = await deezerSearch(q);
    src = 'Deezer (fallback keyless)';
  }
  if (!items.length) return ctx.reply(`🎧 Lagu *${cut(q, 60)}* tidak ditemukan.`);
  const lines = [`🎧 *SPOTIFY — ${cut(q, 80)}*`, ''];
  items.slice(0, 5).forEach((t, i) => {
    lines.push(`${i + 1}. *${cut(cleanText(t.title), 90)}* — ${cut(cleanText(t.artist), 60)}`);
    const meta = [t.album ? `💿 ${cut(cleanText(t.album), 60)}` : '', t.dur ? `⏱️ ${fmtDur(t.dur)}` : ''].filter(Boolean).join(' • ');
    if (meta) lines.push(`   ${meta}`);
    if (t.url) lines.push(`   🔗 ${t.url}`);
    if (i < items.slice(0, 5).length - 1) lines.push('');
  });
  lines.push('', `_Sumber: ${src}_`);
  if (src !== 'Spotify Web API') lines.push(`🔎 Spotify: https://open.spotify.com/search/${encodeURIComponent(q)}`);
  await ctx.reply(lines.join('\n'));
}

// ── iTunes Search API (.lagu) ───────────────────────────────────────────────
async function cmdLagu(ctx) {
  const q = ctx.text.trim();
  if (!q) return usage(ctx, 'lagu', '<judul lagu / artis>');
  let items = [];
  for (const country of ['ID', 'US']) {
    try {
      const j = await fetchJson(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&limit=5&country=${country}`);
      if ((j.results || []).length) { items = j.results; break; }
    } catch {}
  }
  if (!items.length) return ctx.reply(`🎵 Lagu *${cut(q, 60)}* tidak ditemukan di iTunes.`);
  const lines = [`🎵 *LAGU — ${cut(q, 80)}*`, ''];
  items.slice(0, 5).forEach((t, i) => {
    lines.push(`${i + 1}. *${cut(cleanText(t.trackName || '-'), 90)}*`);
    lines.push(`   👤 ${cut(cleanText(t.artistName || '-'), 60)} • 💿 ${cut(cleanText(t.collectionName || '-'), 60)}`);
    if (t.trackTimeMillis) lines.push(`   ⏱️ ${fmtDur(t.trackTimeMillis / 1000)}`);
    if (t.trackViewUrl) lines.push(`   🔗 ${t.trackViewUrl}`);
    if (i < items.slice(0, 5).length - 1) lines.push('');
  });
  lines.push('', '_Sumber: iTunes Search API_');
  await ctx.reply(lines.join('\n'));
}

// ── LRCLIB (.lyrics) ────────────────────────────────────────────────────────
async function cmdLyrics(ctx) {
  const q = ctx.text.trim();
  if (!q) return usage(ctx, 'lyrics', '<judul lagu> [artis]');
  const j = await fetchJson(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, { ua: UA_API });
  const list = Array.isArray(j) ? j : [];
  const hit = list.find((x) => (x.plainLyrics && x.plainLyrics.trim()) || (x.syncedLyrics && x.syncedLyrics.trim()));
  if (!hit) return ctx.reply(`🎤 Lirik untuk *${cut(q, 60)}* tidak ditemukan di LRCLIB.`);
  let lyr = hit.plainLyrics && hit.plainLyrics.trim()
    ? hit.plainLyrics.trim()
    : String(hit.syncedLyrics || '').replace(/^\[[^\]]+\]\s?/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  lyr = cut(lyr, 3000);
  const lines = [
    `🎤 *LIRIK — ${cut(cleanText(hit.trackName || q), 90)}*`,
    `👤 ${cut(cleanText(hit.artistName || '-'), 60)}${hit.albumName ? ` • 💿 ${cut(cleanText(hit.albumName), 60)}` : ''}`,
  ];
  if (hit.duration) lines.push(`⏱️ ${fmtDur(hit.duration)}`);
  lines.push('', lyr, '', '_Sumber: LRCLIB (lrclib.net)_');
  await ctx.reply(lines.join('\n'));
}

// ── Openverse image search -> carousel 4 gambar (.pinsearch / .gimage) ──────
const imageCache = new Map();
async function openverseSearch(q) {
  const key = q.toLowerCase();
  const hit = imageCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.items;
  const urls = [
    `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=4&mature=false`,
    `https://api.openverse.engineering/v1/images/?q=${encodeURIComponent(q)}&page_size=4&mature=false`,
  ];
  for (const url of urls) {
    try {
      const j = await fetchJson(url, { ua: UA_API, headers: { accept: 'application/json' } });
      const items = (j.results || []).filter((x) => x.url || x.thumbnail).map((x) => ({
        title: cleanText(x.title || q),
        creator: cleanText(x.creator || 'Unknown'),
        image: x.url || x.thumbnail,
        thumb: x.thumbnail || x.url,
        landing: x.foreign_landing_url || x.url || '',
      }));
      if (items.length) {
        imageCache.set(key, { at: Date.now(), items });
        return items;
      }
    } catch {}
  }
  return [];
}
async function wikimediaSearch(q) {
  try {
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrnamespace=6&gsrlimit=8&prop=imageinfo&iiprop=url%7Cextmetadata%7Cmime&iiurlwidth=1024&format=json`;
    const j = await fetchJson(url, { ua: UA_API });
    return Object.values(j?.query?.pages || {}).map((p) => {
      const ii = p.imageinfo?.[0] || {};
      return {
        title: cleanText(String(p.title || q).replace(/^File:/i, '')),
        creator: cleanText(ii.extmetadata?.Artist?.value || 'Wikimedia Commons'),
        image: ii.url,
        thumb: ii.thumburl || ii.url,
        landing: ii.descriptionurl || ii.url || '',
        mime: ii.mime || '',
      };
    }).filter((x) => x.image && !/svg/i.test(x.mime) && !/\.svg(\?|$)/i.test(x.image));
  } catch { return []; }
}
async function siputPinterestImages(q) {
  try {
    const j = await fetchJson(`https://api.siputzx.my.id/api/s/pinterest?query=${encodeURIComponent(q)}&type=image`);
    return (j?.data || []).filter((x) => x && x.image_url).map((x) => ({
      title: cleanText(x.grid_title || x.description || x.title || q),
      creator: cleanText(x.pinner?.username || x.pinner?.full_name || 'Pinterest'),
      image: x.image_url,
      thumb: x.image_url,
      landing: x.id ? `https://www.pinterest.com/pin/${x.id}/` : (x.pin_url || x.image_url),
    }));
  } catch { return []; }
}
async function cardImage(it) {
  for (const u of [it.thumb, it.image]) {
    if (!u) continue;
    try {
      const raw = await fetchBuf(u, { timeout: 15000 });
      if (raw.length < 100) continue;
      try {
        return await sharp(raw).rotate().resize({ width: 900, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
      } catch { return raw; }
    } catch {}
  }
  return null;
}
async function cmdPin(ctx) {
  const q = ctx.text.trim();
  if (!q) return usage(ctx, ctx.command, '<kata kunci gambar>');
  let items = await openverseSearch(q);
  let src = 'Openverse';
  if (items.length < 4) {
    const extra = await wikimediaSearch(q);
    const seen = new Set(items.map((x) => x.image));
    for (const it of extra) {
      if (items.length >= 4) break;
      if (!seen.has(it.image)) { seen.add(it.image); items.push(it); }
    }
    if (extra.length && !items.length) src = 'Wikimedia Commons';
    else if (extra.length) src = 'Openverse + Wikimedia Commons';
  }
  if (items.length < 4) {
    const extra2 = await siputPinterestImages(q);
    const seen = new Set(items.map((x) => x.image));
    for (const it of extra2) {
      if (items.length >= 4) break;
      if (!seen.has(it.image)) { seen.add(it.image); items.push(it); }
    }
    if (extra2.length && !items.length) src = 'Pinterest';
    else if (extra2.length) src = src ? `${src} + Pinterest` : 'Pinterest';
  }
  items = items.slice(0, 4);
  if (!items.length) return ctx.reply(`🖼️ Gambar untuk *${cut(q, 60)}* tidak ditemukan.`);
  const prepared = await Promise.all(items.map(async (it) => ({ it, buf: await cardImage(it) })));
  const valid = prepared.filter((x) => x.buf);
  if (!valid.length) return ctx.reply(`🖼️ Gambar untuk *${cut(q, 60)}* gagal diunduh.`);
  const cards = valid.map(({ it, buf }, i) => ({
    image: buf,
    caption: `🖼️ *${cut(it.title || q, 70)}* (${i + 1}/${valid.length})\n👤 ${cut(it.creator || 'Unknown', 60)}${it.landing ? `\n🔗 ${it.landing}` : ''}`,
    footer: `${config.botName} • ${i + 1}/${valid.length}`,
  }));
  try {
    await ctx.sock.sendMessage(ctx.from, {
      cards,
      text: `🖼️ *GAMBAR — ${cut(q, 80)}*\nGeser kartu untuk melihat ${valid.length} gambar.`,
      footer: `Sumber: ${src} • ${config.botName}`,
    }, { quoted: ctx.msg });
  } catch (e) {
    console.log('[search:pinsearch] carousel gagal, kirim satu-satu:', e.message);
    for (const c of cards) {
      try { await ctx.sock.sendMessage(ctx.from, { image: c.image, caption: c.caption }, { quoted: ctx.msg }); } catch {}
    }
  }
}

// ── Wallhaven SFW (.wallpaper) ──────────────────────────────────────────────
async function cmdWallpaper(ctx) {
  const q = ctx.text.trim();
  if (!q) return usage(ctx, 'wallpaper', '<kata kunci>');
  const j = await fetchJson(`https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(q)}&categories=111&purity=100&sorting=relevance&order=desc&page=1`);
  const w = (j.data || [])[0];
  if (!w) return ctx.reply(`🖼️ Wallpaper *${cut(q, 60)}* tidak ditemukan di Wallhaven.`);
  const preview = w.thumbs?.large || w.thumbs?.original || w.thumbs?.small || w.path;
  const caption = [
    `🖼️ *WALLPAPER — ${cut(q, 80)}*`,
    '',
    `📐 Resolusi: ${w.resolution || '-'}`,
    `🗂️ Kategori: ${w.category || '-'}`,
    `👁️ ${fmtNum(w.views)} dilihat • ❤️ ${fmtNum(w.favorites)}`,
    `🔗 ${w.url}`,
    '',
    '_Sumber: Wallhaven (SFW / purity 100)_',
  ].join('\n');
  let buf = null;
  try { buf = await fetchBuf(preview, { timeout: 15000 }); } catch {}
  try {
    await ctx.sock.sendMessage(ctx.from, {
      ...(buf ? { image: buf } : { image: { url: preview } }),
      caption,
    }, { quoted: ctx.msg });
  } catch {
    await ctx.reply(`${caption}\n🖼️ ${w.path || preview}`);
  }
}

// ── Web search (.google): Google CSE / Brave API / fallback Bing RSS ────────
async function cmdGoogle(ctx) {
  const q = ctx.text.trim();
  if (!q) return usage(ctx, 'google', '<kata kunci>');
  let items = [];
  let src = '';
  if (SEARCH.googleApiKey && SEARCH.googleCx) {
    try {
      const u = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(SEARCH.googleApiKey)}&cx=${encodeURIComponent(SEARCH.googleCx)}&q=${encodeURIComponent(q)}&num=5&hl=id`;
      const j = await fetchJson(u);
      items = (j.items || []).map((x) => ({ title: cleanText(x.title), link: x.link, description: cleanText(x.snippet), source: x.displayLink || '' }));
      if (items.length) src = 'Google Custom Search';
    } catch {}
  }
  if (!items.length && SEARCH.braveApiKey) {
    try {
      const u = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=5&country=id&search_lang=id`;
      const j = await fetchJson(u, { headers: { 'x-subscription-token': SEARCH.braveApiKey, accept: 'application/json' } });
      items = (j.web?.results || []).map((x) => ({ title: cleanText(x.title), link: x.url, description: cleanText(x.description), source: cleanText(x.meta_url?.hostname || '') }));
      if (items.length) src = 'Brave Search API';
    } catch {}
  }
  if (!items.length) {
    const xml = await fetchText(`https://www.bing.com/search?format=rss&q=${encodeURIComponent(q)}&cc=US&setlang=en`, {
      headers: { accept: 'application/rss+xml, application/xml, text/xml, */*' },
    });
    items = rssItems(xml, 5).map((x) => ({ title: x.title, link: x.link, description: x.description, source: '' }));
    src = 'Bing (fallback keyless)';
  }
  if (!items.length) return ctx.reply(`🔎 Tidak ada hasil pencarian untuk *${cut(q, 60)}*.`);
  const lines = [`🔎 *GOOGLE — ${cut(q, 80)}*`, ''];
  items.slice(0, 5).forEach((it, i) => {
    lines.push(`${i + 1}. *${cut(it.title, 110)}*`);
    if (it.description) lines.push(`   ${cut(it.description, 200)}`);
    lines.push(`   🔗 ${it.link}`);
    if (i < items.slice(0, 5).length - 1) lines.push('');
  });
  lines.push('', `_Sumber: ${src}_`);
  await ctx.reply(lines.join('\n'));
}

// ── Wikipedia (.wiki) ───────────────────────────────────────────────────────
async function cmdWiki(ctx) {
  const q = ctx.text.trim();
  if (!q) return usage(ctx, 'wiki', '<topik>');
  const search = async (lang) => {
    const u = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&format=json&srlimit=5&utf8=1`;
    const j = await fetchJson(u, { ua: UA_API });
    return { lang, items: j?.query?.search || [], total: j?.query?.searchinfo?.totalhits || 0 };
  };
  let res = await search('id');
  if (!res.items.length) res = await search('en');
  if (!res.items.length) return ctx.reply(`🔎 Artikel *${cut(q, 60)}* tidak ditemukan di Wikipedia.`);
  const lines = [`🔎 *WIKIPEDIA — ${cut(q, 80)}*`, ''];
  res.items.forEach((it, i) => {
    lines.push(`${i + 1}. *${cleanText(it.title)}*`);
    if (it.snippet) lines.push(`   ${cut(cleanText(it.snippet), 180)}`);
    lines.push(`   🔗 https://${res.lang}.wikipedia.org/wiki/${encodeURIComponent(String(it.title).replace(/ /g, '_'))}`);
    if (i < res.items.length - 1) lines.push('');
  });
  if (res.total) lines.push('', `_${fmtNum(res.total)} artikel • Wikipedia ${res.lang.toUpperCase()}_`);
  await ctx.reply(lines.join('\n'));
}

// ── Berita (.berita): GNews/NewsAPI atau fallback Google News RSS ───────────
function sendNewsList(ctx, q, items, src) {
  const lines = [`📰 *BERITA — ${q ? cut(q, 70) : 'Terkini'}*`, `_Sumber: ${src}_`, ''];
  items.slice(0, 6).forEach((it, i) => {
    let title = it.title;
    if (it.source && title.endsWith(` - ${it.source}`)) title = title.slice(0, -(it.source.length + 3)).trim();
    lines.push(`${i + 1}. *${cut(title, 120)}*`);
    const meta = [it.source ? `🗞️ ${cut(it.source, 40)}` : '', fmtNewsDate(it.pub)].filter(Boolean).join(' • ');
    if (meta) lines.push(`   ${meta}`);
    if (it.description) lines.push(`   ${cut(it.description, 140)}`);
    lines.push(`   🔗 ${it.link}`);
    if (i < items.slice(0, 6).length - 1) lines.push('');
  });
  lines.push('', `_Ketik ${prefix}menu news untuk 16 kanal berita._`);
  return ctx.reply(lines.join('\n'));
}
async function cmdBerita(ctx) {
  const q = ctx.text.trim();
  if (SEARCH.gnewsApiKey) {
    try {
      const base = q
        ? `https://gnews.io/api/v4/search?q=${encodeURIComponent(q)}&lang=id&country=id&max=6&apikey=`
        : `https://gnews.io/api/v4/top-headlines?category=general&lang=id&country=id&max=6&apikey=`;
      const j = await fetchJson(`${base}${encodeURIComponent(SEARCH.gnewsApiKey)}`);
      const items = (j.articles || []).map((a) => ({ title: cleanText(a.title), link: a.url, description: cleanText(a.description), source: cleanText(a.source?.name || ''), pub: a.publishedAt }));
      if (items.length) return sendNewsList(ctx, q, items, 'GNews API');
    } catch {}
  }
  if (SEARCH.newsApiKey) {
    try {
      const u = q
        ? `https://newsapi.org/v2/everything?q=${encodeURIComponent(q)}&language=id&sortBy=publishedAt&pageSize=6&apiKey=${encodeURIComponent(SEARCH.newsApiKey)}`
        : `https://newsapi.org/v2/top-headlines?country=id&pageSize=6&apiKey=${encodeURIComponent(SEARCH.newsApiKey)}`;
      const j = await fetchJson(u);
      const items = (j.articles || []).map((a) => ({ title: cleanText(a.title), link: a.url, description: cleanText(a.description), source: cleanText(a.source?.name || ''), pub: a.publishedAt }));
      if (items.length) return sendNewsList(ctx, q, items, 'NewsAPI');
    } catch {}
  }
  const url = q
    ? `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=id&gl=ID&ceid=ID:id`
    : 'https://news.google.com/rss?hl=id&gl=ID&ceid=ID:id';
  const xml = await fetchText(url, { headers: { accept: 'application/rss+xml, application/xml, text/xml, */*' } });
  const items = rssItems(xml, 6).map((x) => ({ title: x.title, link: x.link, description: x.description, source: x.source, pub: x.pubDate }));
  if (!items.length) return ctx.reply(`📰 Belum ada berita untuk *${cut(q || 'terkini', 60)}*.`);
  await sendNewsList(ctx, q, items, 'Google News RSS');
}

// ── Cuaca (.cuaca) via Open-Meteo ───────────────────────────────────────────
const WMO = {
  0: 'Cerah', 1: 'Cerah berawan', 2: 'Berawan', 3: 'Mendung',
  45: 'Kabut', 48: 'Kabut beku', 51: 'Gerimis ringan', 53: 'Gerimis', 55: 'Gerimis lebat',
  56: 'Gerimis beku ringan', 57: 'Gerimis beku lebat', 61: 'Hujan ringan', 63: 'Hujan', 65: 'Hujan lebat',
  66: 'Hujan beku ringan', 67: 'Hujan beku lebat', 71: 'Salju ringan', 73: 'Salju', 75: 'Salju lebat',
  77: 'Butiran salju', 80: 'Hujan lokal ringan', 81: 'Hujan lokal', 82: 'Hujan lokal lebat',
  85: 'Hujan salju ringan', 86: 'Hujan salju lebat', 95: 'Badai petir', 96: 'Badai petir + hujan es ringan', 99: 'Badai petir + hujan es lebat',
};
const weatherDesc = (c) => WMO[c] || `Kode ${c ?? '-'}`;
function fmtDay(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return String(iso || '-');
  return d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}
async function cmdCuaca(ctx) {
  const q = ctx.text.trim();
  if (!q) return usage(ctx, 'cuaca', '<nama kota>');
  const geo = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=id&format=json`);
  const place = geo.results?.[0];
  if (!place) return ctx.reply(`🌤️ Kota *${cut(q, 60)}* tidak ditemukan.`);
  const { latitude: lat, longitude: lon } = place;
  const j = await fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`);
  const cur = j.current || {};
  const d = j.daily || {};
  const lines = [
    `🌤️ *CUACA — ${cleanText(place.name)}*`,
    `📍 ${[place.admin1, place.country].filter(Boolean).join(', ')}`,
    '',
    `🌡️ Suhu: *${cur.temperature_2m ?? '-'}°C* (terasa ${cur.apparent_temperature ?? '-'}°C)`,
    `☁️ Kondisi: ${weatherDesc(cur.weather_code)}`,
    `💧 Kelembapan: ${cur.relative_humidity_2m ?? '-'}%`,
    `🌬️ Angin: ${cur.wind_speed_10m ?? '-'} km/j`,
    `🌧️ Curah hujan: ${cur.precipitation ?? 0} mm`,
    '',
    '📅 *3 HARI KE DEPAN*',
  ];
  for (let i = 0; i < (d.time || []).length; i++) {
    lines.push(`• ${fmtDay(d.time[i])}: ${d.temperature_2m_min?.[i] ?? '-'}–${d.temperature_2m_max?.[i] ?? '-'}°C • ${weatherDesc(d.weather_code?.[i])} • 💧${d.precipitation_probability_max?.[i] ?? 0}%`);
  }
  lines.push('', `_Sumber: Open-Meteo • ${Number(lat).toFixed(3)}, ${Number(lon).toFixed(3)}_`);
  await ctx.reply(lines.join('\n'));
}

// ── Gempa terkini (.gempa) via BMKG (fallback USGS) ─────────────────────────
async function bmkgGempa() {
  const j = await fetchJson('https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json');
  const g = j?.Infogempa?.gempa;
  if (!g) throw new Error('data BMKG kosong');
  const coords = String(g.Coordinates || '').split(',').map((x) => x.trim());
  const map = coords.length === 2 && coords[0] && coords[1] ? `https://www.google.com/maps?q=${coords[0]},${coords[1]}` : '';
  const lines = [
    '🌍 *GEMPA TERKINI — BMKG*',
    '',
    `💥 Magnitudo: *${g.Magnitude || '-'} SR*`,
    `📍 ${g.Wilayah || '-'}`,
    `🗺️ Koordinat: ${g.Lintang || '-'}, ${g.Bujur || '-'}`,
    `⛰️ Kedalaman: ${g.Kedalaman || '-'}`,
    `🕒 ${g.Tanggal || '-'} • ${g.Jam || '-'}`,
  ];
  if (g.Dirasakan) lines.push(`📳 Dirasakan: ${cut(g.Dirasakan, 220)}`);
  if (g.Potensi) lines.push(`📢 Potensi: ${cut(g.Potensi, 220)}`);
  if (map) lines.push(`🗺️ Peta: ${map}`);
  lines.push('', '_Sumber: BMKG (data.bmkg.go.id)_');
  return lines.join('\n');
}
async function usgsGempa() {
  const j = await fetchJson('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson');
  const list = (j.features || []).filter((f) => {
    const [lon, lat] = f.geometry?.coordinates || [];
    return lat >= -12 && lat <= 8 && lon >= 94 && lon <= 143;
  }).sort((a, b) => (b.properties?.time || 0) - (a.properties?.time || 0));
  const f = list[0];
  if (!f) throw new Error('data USGS kosong');
  const p = f.properties || {};
  const [lon, lat, depth] = f.geometry?.coordinates || [];
  const time = fmtNewsDate(p.time) || '-';
  return [
    '🌍 *GEMPA TERKINI — USGS*',
    '',
    `💥 Magnitudo: *${p.mag ?? '-'} SR*`,
    `📍 ${p.place || '-'}`,
    `🗺️ Koordinat: ${Number(lat).toFixed(2)}, ${Number(lon).toFixed(2)}`,
    `⛰️ Kedalaman: ${depth != null ? `${Number(depth).toFixed(0)} km` : '-'}`,
    `🕒 ${time} WIB`,
    `🔗 ${p.url || 'https://earthquake.usgs.gov/'}`,
    '',
    '_Fallback: USGS (BMKG sedang gagal diakses)_',
  ].join('\n');
}
async function cmdGempa(ctx) {
  let text;
  try { text = await bmkgGempa(); }
  catch { text = await usgsGempa(); }
  await ctx.reply(text);
}

// ── Film (.film): TMDB API bila key ada, fallback IMDb suggestion ───────────
async function cmdFilm(ctx) {
  const q = ctx.text.trim();
  if (!q) return usage(ctx, 'film', '<judul film>');
  let items = [];
  let src = '';
  if (SEARCH.tmdbApiKey) {
    try {
      const j = await fetchJson(`https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(SEARCH.tmdbApiKey)}&query=${encodeURIComponent(q)}&language=id-ID&page=1`);
      items = (j.results || []).slice(0, 5).map((m) => ({
        title: m.title || m.original_title || '-',
        year: m.release_date ? String(m.release_date).slice(0, 4) : '',
        type: 'Film',
        info: [m.vote_average ? `⭐ ${Number(m.vote_average).toFixed(1)}` : '', m.original_language ? `🌐 ${String(m.original_language).toUpperCase()}` : ''].filter(Boolean).join(' • '),
        desc: m.overview || '',
        link: `https://www.themoviedb.org/movie/${m.id}`,
      }));
      if (items.length) src = 'TMDB API';
    } catch {}
  }
  if (!items.length) {
    const first = (q.toLowerCase().match(/[a-z0-9]/) || ['x'])[0];
    const j = await fetchJson(`https://v3.sg.media-imdb.com/suggestion/${encodeURIComponent(first)}/${encodeURIComponent(q.toLowerCase())}.json`);
    const TYPES = { movie: 'Film', tvSeries: 'Serial TV', tvMiniSeries: 'Mini Seri', tvMovie: 'Film TV', short: 'Film pendek', video: 'Video', videoGame: 'Game', tvSpecial: 'Spesial TV' };
    items = (j.d || []).filter((x) => x.id && /^tt/.test(x.id) && x.l).slice(0, 5).map((x) => ({
      title: x.l,
      year: x.y ? String(x.y) : '',
      type: TYPES[x.qid] || x.q || 'Film',
      info: x.s ? `⭐ ${x.s}` : '',
      desc: '',
      link: `https://www.imdb.com/title/${x.id}/`,
    }));
    if (items.length) src = 'IMDb (fallback keyless)';
  }
  if (!items.length) return ctx.reply(`🎬 Film *${cut(q, 60)}* tidak ditemukan.`);
  const lines = [`🎬 *FILM — ${cut(q, 80)}*`, ''];
  items.forEach((m, i) => {
    lines.push(`${i + 1}. *${cut(cleanText(m.title), 100)}*${m.year ? ` (${m.year})` : ''}${m.type ? ` • ${m.type}` : ''}`);
    if (m.info) lines.push(`   ${m.info}`);
    if (m.desc) lines.push(`   ${cut(cleanText(m.desc), 180)}`);
    lines.push(`   🔗 ${m.link}`);
    if (i < items.length - 1) lines.push('');
  });
  lines.push('', `_Sumber: ${src}_`);
  await ctx.reply(lines.join('\n'));
}

// ── GitHub repo search (.github): API token / scrape web ────────────────────
function parseGithubHtml(html, max = 5) {
  const re = /class="search-title[^"]*"[\s\S]{0,400}?href="\/([^/"\s]+)\/([^/"\s]+)"/g;
  const matches = [...String(html || '').matchAll(re)];
  const skip = new Set(['topics', 'login', 'search', 'features', 'about', 'pricing', 'sponsors', 'settings', 'marketplace', 'collections', 'orgs', 'enterprise', 'team', 'security', 'explore']);
  const out = [];
  const seen = new Set();
  for (let i = 0; i < matches.length && out.length < max; i++) {
    const [, owner, repo] = matches[i];
    if (skip.has(owner.toLowerCase())) continue;
    const full = `${owner}/${repo}`;
    if (seen.has(full)) continue;
    const start = matches[i].index;
    const end = i + 1 < matches.length ? matches[i + 1].index : Math.min(html.length, start + 5000);
    const block = html.slice(start, end);
    const stars = (block.match(/aria-label="(\d[\d,]*) stars"/) || [])[1];
    const lang = (block.match(/aria-label="([^"]+) language"/) || [])[1];
    const descM = block.match(/<div class="Content__[^"]*"[^>]*>([\s\S]*?)<\/div>/)
      || block.match(/Content__[^"]*"[^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/);
    seen.add(full);
    out.push({
      full_name: full,
      html_url: `https://github.com/${full}`,
      description: descM ? cleanText(descM[1]) : '',
      stargazers_count: stars ? Number(stars.replace(/,/g, '')) : 0,
      language: lang || '',
    });
  }
  return out;
}
async function cmdGithub(ctx) {
  const q = ctx.text.trim();
  if (!q) return usage(ctx, 'github', '<kata kunci repositori>');
  let items = [];
  let src = '';
  const authHeaders = SEARCH.githubToken ? { authorization: `Bearer ${SEARCH.githubToken}`, accept: 'application/vnd.github+json' } : { accept: 'application/vnd.github+json' };
  if (SEARCH.githubToken) {
    try {
      const j = await fetchJson(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&per_page=5&sort=stars`, { headers: authHeaders });
      items = (j.items || []).slice(0, 5).map((r) => ({ full_name: r.full_name, html_url: r.html_url, description: r.description || '', stargazers_count: r.stargazers_count, language: r.language || '' }));
      if (items.length) src = 'GitHub API';
    } catch {}
  }
  if (!items.length) {
    try {
      const html = await fetchText(`https://github.com/search?q=${encodeURIComponent(q)}&type=repositories`, {
        headers: { accept: 'text/html', 'accept-language': 'en-US,en;q=0.9' },
        timeout: 25000,
      });
      items = parseGithubHtml(html, 5);
      if (items.length) src = 'GitHub (web)';
    } catch {}
  }
  if (!items.length) {
    try {
      const j = await fetchJson(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&per_page=5&sort=stars`, { headers: authHeaders });
      items = (j.items || []).slice(0, 5).map((r) => ({ full_name: r.full_name, html_url: r.html_url, description: r.description || '', stargazers_count: r.stargazers_count, language: r.language || '' }));
      if (items.length) src = 'GitHub API';
    } catch {}
  }
  if (!items.length) return ctx.reply(`🐙 Repositori *${cut(q, 60)}* tidak ditemukan di GitHub.`);
  const lines = [`🐙 *GITHUB — ${cut(q, 80)}*`, ''];
  items.forEach((r, i) => {
    lines.push(`${i + 1}. *${cleanText(r.full_name)}*`);
    if (r.description) lines.push(`   📝 ${cut(cleanText(r.description), 150)}`);
    const meta = [r.language ? `💻 ${cleanText(r.language)}` : '', r.stargazers_count ? `⭐ ${fmtNum(r.stargazers_count)}` : ''].filter(Boolean).join(' • ');
    if (meta) lines.push(`   ${meta}`);
    lines.push(`   🔗 ${r.html_url}`);
    if (i < items.length - 1) lines.push('');
  });
  lines.push('', `_Sumber: ${src}_`);
  await ctx.reply(lines.join('\n'));
}

// ── NPM package search (.npm) ───────────────────────────────────────────────
async function cmdNpm(ctx) {
  const q = ctx.text.trim();
  if (!q) return usage(ctx, 'npm', '<nama package / kata kunci>');
  const j = await fetchJson(`https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(q)}&size=5`);
  const items = j.objects || [];
  if (!items.length) return ctx.reply(`📦 Package *${cut(q, 60)}* tidak ditemukan di NPM.`);
  const lines = [`📦 *NPM — ${cut(q, 80)}*`, ''];
  items.slice(0, 5).forEach((o, i) => {
    const p = o.package || {};
    lines.push(`${i + 1}. *${cleanText(p.name || '-')}*${p.version ? ` \`v${cleanText(p.version)}\`` : ''}`);
    if (p.description) lines.push(`   📝 ${cut(cleanText(p.description), 150)}`);
    const meta = [p.publisher?.username ? `👤 ${cleanText(p.publisher.username)}` : '', o.score?.final ? `⭐ ${o.score.final.toFixed(2)}` : ''].filter(Boolean).join(' • ');
    if (meta) lines.push(`   ${meta}`);
    lines.push(`   🔗 ${p.links?.npm || `https://www.npmjs.com/package/${encodeURIComponent(p.name || '')}`}`);
    if (i < items.slice(0, 5).length - 1) lines.push('');
  });
  lines.push('', '_Sumber: registry.npmjs.org_');
  await ctx.reply(lines.join('\n'));
}

// ── Resep masakan (.resep) via TheMealDB ────────────────────────────────────
async function mealSearch(q) {
  const j = await fetchJson(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`);
  if (j.meals?.[0]) return j.meals[0];
  const f = await fetchJson(`https://www.themealdb.com/api/json/v1/1/filter.php?i=${encodeURIComponent(q)}`);
  const id = f.meals?.[0]?.idMeal;
  if (id) {
    const l = await fetchJson(`https://www.themealdb.com/api/json/v1/1/lookup.php?i=${encodeURIComponent(id)}`);
    if (l.meals?.[0]) return l.meals[0];
  }
  const first = q.split(/\s+/)[0];
  if (first && first.toLowerCase() !== q.toLowerCase()) {
    const j2 = await fetchJson(`https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(first)}`);
    if (j2.meals?.[0]) return j2.meals[0];
  }
  return null;
}
async function cmdResep(ctx) {
  const q = ctx.text.trim();
  if (!q) return usage(ctx, 'resep', '<nama masakan>');
  const m = await mealSearch(q);
  if (!m) return ctx.reply(`🍳 Resep *${cut(q, 60)}* tidak ditemukan di TheMealDB.\nCoba kata kunci lain (contoh: chicken, beef, rice, cake).`);
  const ingredients = [];
  for (let i = 1; i <= 20; i++) {
    const ing = String(m[`strIngredient${i}`] || '').trim();
    const mea = String(m[`strMeasure${i}`] || '').trim();
    if (ing) ingredients.push(`${mea ? `${mea} ` : ''}${ing}`);
  }
  const inst = String(m.strInstructions || '').replace(/\r/g, '').trim();
  const lines = [
    `🍳 *RESEP — ${cleanText(m.strMeal || q)}*`,
    '',
    `🌍 Asal: ${cleanText(m.strArea || '-')} • 🗂️ ${cleanText(m.strCategory || '-')}`,
  ];
  if (m.strTags) lines.push(`🏷️ ${cut(cleanText(m.strTags), 120)}`);
  lines.push('', '🧾 *BAHAN*');
  if (ingredients.length) ingredients.slice(0, 20).forEach((x) => lines.push(`• ${cleanText(x)}`));
  else lines.push('• -');
  lines.push('', '👨‍🍳 *CARA MEMBUAT*', cut(inst || '-', 1700));
  if (m.strYoutube) lines.push('', `▶️ Video: ${m.strYoutube}`);
  if (m.strSource) lines.push(`🔗 Sumber: ${m.strSource}`);
  if (m.strMealThumb) lines.push(`🖼️ Foto: ${m.strMealThumb}`);
  lines.push('', '_Sumber: TheMealDB_');
  await ctx.reply(lines.join('\n'));
}

// ── dispatch ────────────────────────────────────────────────────────────────
const HANDLERS = {
  ytsearch: cmdYtSearch,
  play: cmdPlay,
  spotifysearch: cmdSpotifySearch,
  lagu: cmdLagu,
  lyrics: cmdLyrics,
  pinsearch: cmdPin,
  gimage: cmdPin,
  wallpaper: cmdWallpaper,
  google: cmdGoogle,
  wiki: cmdWiki,
  berita: cmdBerita,
  cuaca: cmdCuaca,
  gempa: cmdGempa,
  film: cmdFilm,
  github: cmdGithub,
  npm: cmdNpm,
  resep: cmdResep,
};

module.exports = async (ctx) => {
  const fn = HANDLERS[String(ctx.command || '').toLowerCase()];
  if (!fn) return false;
  try {
    await fn(ctx);
  } catch (e) {
    console.error(`[search:${ctx.command}]`, (e && e.stack) || e);
    try {
      await ctx.reply(`🔎 Maaf, *${ctx.command}* gagal dijalankan: ${cut((e && e.message) || e, 120)}`);
    } catch {}
  }
  return true;
};

module.exports.findSongAudio = findSongAudio;
module.exports._test = {
  parseYouTubeVideos,
  parseGithubHtml,
  ytVideoId,
  cleanText,
  rssItems,
  openverseSearch,
  wikimediaSearch,
  cobaltAudio,
  ytdlpAudio,
  spotifySearch,
  deezerSearch,
  ytSearch,
  siputPinterestImages,
};
