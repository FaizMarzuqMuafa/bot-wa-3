// Sumber lagu rohani aktif:
// - KJ / PKJ / NKB: scrape https://alkitab.mobi/kidung/{kj|pkj|nkb}/
// - Lagu rohani umum: Blogger JSON feed https://lagurohani.id/feeds/posts/default
const UA = 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
const KIDUNG_BOOKS = {
  kj: { code: 'kj', label: 'Kidung Jemaat', short: 'KJ', total: 478 },
  pkj: { code: 'pkj', label: 'Pelengkap Kidung Jemaat', short: 'PKJ', total: 308 },
  nkb: { code: 'nkb', label: 'Nyanyikanlah Kidung Baru', short: 'NKB', total: 230 },
};
const listCache = new Map();
const LIST_TTL = 6 * 60 * 60 * 1000;
const songCache = new Map();

function decodeEntities(s) {
  return String(s ?? '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch { return ''; } })
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch { return ''; } });
}
const clean = (s) => decodeEntities(String(s ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const cut = (s, n) => { s = String(s ?? '').trim(); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; };

async function fetchText(url, timeout = 15000) {
  const r = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

async function getKidungList(code) {
  const meta = KIDUNG_BOOKS[code];
  if (!meta) throw new Error('Koleksi kidung tidak dikenal.');
  const hit = listCache.get(code);
  if (hit && Date.now() - hit.at < LIST_TTL) return hit.list;
  const html = await fetchText(`https://alkitab.mobi/kidung/${code}/`);
  const seen = new Set();
  const list = [];
  const re = new RegExp(`href="https?://alkitab\\.mobi/kidung/${code}/(\\d+)/?"[^>]*>([\\s\\S]*?)<\\/a>`, 'gi');
  let m;
  while ((m = re.exec(html))) {
    const id = Number(m[1]);
    const title = clean(m[2]);
    if (!id || !title || seen.has(id)) continue;
    seen.add(id);
    list.push({ id, title });
  }
  list.sort((a, b) => a.id - b.id);
  if (!list.length) throw new Error('Daftar kidung kosong.');
  listCache.set(code, { at: Date.now(), list });
  return list;
}

function parseKidungHtml(html, meta, id) {
  const titleTag = clean((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '');
  let title = titleTag.replace(/\s*[-|]\s*https?:\/\/alkitab\.mobi.*$/i, '').trim();
  if (!title) title = `${meta.short} ${id}`;
  const start = html.indexOf('<p class="paragraphtitle">');
  if (start < 0) throw new Error('Lagu tidak ditemukan.');
  let end = html.indexOf('<p><strong><u><a', start);
  if (end < 0) end = html.indexOf('<div style="padding-bottom', start);
  if (end < 0) end = html.indexOf('<hr', start + 40);
  const body = html.slice(start, end > start ? end : start + 8000);
  const paras = [...body.matchAll(/<p[\s>]([\s\S]*?)<\/p>/gi)]
    .map((x) => x[1])
    .filter((inner) => !/class="paragraphtitle"/i.test(inner));
  const lines = [];
  for (const inner of paras) {
    let s = inner
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<i>\s*(?:<strong>)?\s*Reff\s*:?\s*(?:<\/strong>)?\s*<\/i>/gi, '\n*Reff:*\n')
      .replace(/<i>\s*<strong>\s*(\d+[a-zA-Z]?)\s*<\/strong>\s*\.\s*<\/i>/gi, '\n*$1.*\n')
      .replace(/<i>\s*<strong>\s*(\d+[a-zA-Z]?)\s*<\/strong>\s*<\/i>/gi, '\n*$1.*\n')
      .replace(/<[^>]+>/g, '');
    s = decodeEntities(s).replace(/\u00a0/g, ' ').replace(/\r/g, '');
    for (const rawLine of s.split('\n')) {
      const line = rawLine.replace(/\s+/g, ' ').trim();
      if (!line || /^Play$/i.test(line) || /^Kembali ke Reff\.?$/i.test(line)) {
        if (/^Kembali ke Reff\.?$/i.test(line)) lines.push('_Kembali ke Reff._');
        continue;
      }
      lines.push(line);
    }
  }
  const lyrics = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!lyrics) throw new Error('Lirik lagu kosong.');
  return { id, title, lyrics: lyrics.slice(0, 4000) };
}

async function getKidungSong(code, id) {
  const meta = KIDUNG_BOOKS[code];
  if (!meta) throw new Error('Koleksi kidung tidak dikenal.');
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1) throw new Error('Nomor lagu tidak valid.');
  if (meta.total && n > meta.total) throw new Error(`Lagu ${meta.short} ${n} tidak ditemukan.`);
  const key = `${code}:${n}`;
  const hit = songCache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.song;
  let html;
  try {
    html = await fetchText(`https://alkitab.mobi/kidung/${code}/${n}/`);
  } catch (e) {
    if (/HTTP 404/.test(e.message)) throw new Error(`Lagu ${meta.short} ${n} tidak ditemukan.`);
    throw e;
  }
  let song;
  try { song = parseKidungHtml(html, meta, n); }
  catch (e) { throw new Error(e.message === 'Lirik lagu kosong.' ? `Lagu ${meta.short} ${n} tidak ditemukan.` : e.message); }
  songCache.set(key, { at: Date.now(), song });
  if (songCache.size > 80) songCache.delete(songCache.keys().next().value);
  return song;
}

async function searchKidung(code, query) {
  const meta = KIDUNG_BOOKS[code];
  if (!meta) throw new Error('Koleksi kidung tidak dikenal.');
  const q = String(query || '').trim();
  if (!q) return { matches: [], list: [] };
  const numeric = q.match(new RegExp(`^(?:${meta.short}\\s*)?(\\d+)$`, 'i'));
  if (numeric) {
    const id = Number(numeric[1]);
    if (meta.total && (id < 1 || id > meta.total)) return { matches: [], list: [], exact: null };
    return { exact: id, matches: [{ id, title: `${meta.short} ${id}` }], list: [] };
  }
  const list = await getKidungList(code);
  const low = q.toLowerCase();
  let text = low.replace(new RegExp(`^${meta.short}\\s+`, 'i'), '').replace(/^\d+\s*[-.]?\s*/, '').trim();
  const tokens = text.split(/\s+/).filter(Boolean);
  let matches = list.filter((s) => tokens.every((t) => s.title.toLowerCase().includes(t)));
  if (!matches.length) matches = list.filter((s) => s.title.toLowerCase().includes(text) || text.includes(s.title.toLowerCase().replace(/^[a-z]+\s*\d+\s*-\s*/i, '')));
  return { matches, list };
}

// ── Lagu rohani umum (lagurohani.id / Blogger) ─────────────────────────────
const LR_FEED = 'https://lagurohani.id/feeds/posts/default?alt=json';
function cleanLrTitle(title) {
  return clean(title).replace(/\s*\|\s*Lirik Lagu Rohani.*$/i, '').replace(/^Lirik Lagu Rohani\s*[":-]?\s*/i, '').replace(/[":]+$/g, '').trim();
}

async function fetchLrFeed({ q = '', max = 8 } = {}) {
  const url = `${LR_FEED}${q ? `&q=${encodeURIComponent(q)}` : ''}&max-results=${Math.max(1, Math.min(15, max))}`;
  const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  const entries = (j && j.feed && j.feed.entry) || [];
  return entries.map((e) => {
    const title = cleanLrTitle(e.title && e.title.$t);
    const link = (e.link || []).find((l) => l.rel === 'alternate')?.href || '';
    const summary = clean(e.summary && e.summary.$t);
    return { title, link, summary };
  }).filter((e) => e.title && e.link);
}

function parseLrPage(html) {
  let start = html.search(/<div[^>]+id=['"]body-post-it['"]/i);
  if (start < 0) start = html.search(/<div[^>]+class=['"][^'"]*post-body[^'"]*['"]/i);
  if (start < 0) return '';
  let end = html.indexOf("id='share-container'", start);
  if (end < 0) end = html.indexOf('id="share-container"', start);
  if (end < 0) end = html.indexOf("class='post-footer'", start);
  if (end < 0) end = html.indexOf('class="post-footer"', start);
  if (end < 0) end = html.indexOf("id='comments'", start);
  if (end < 0) end = start + 20000;
  let s = html.slice(start, end);
  s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li|h[1-6])>/gi, '\n').replace(/<[^>]+>/g, '');
  s = decodeEntities(s).replace(/\u00a0/g, ' ').replace(/\r/g, '');
  const lines = s.split('\n').map((l) => l.replace(/\s+/g, ' ').trim());
  const out = [];
  for (const line of lines) {
    if (!line) { if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

async function getLrSong(entry) {
  const html = await fetchText(entry.link, 20000);
  const lyrics = parseLrPage(html);
  return { title: entry.title, link: entry.link, lyrics: cut(lyrics || entry.summary || 'Lirik belum tersedia.', 2600) };
}

module.exports = {
  KIDUNG_BOOKS, getKidungList, getKidungSong, searchKidung,
  fetchLrFeed, getLrSong, cleanLrTitle,
};
