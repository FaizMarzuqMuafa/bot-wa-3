// Kategori NEWS/BERITA: 16 kanal berita Indonesia.
// Sumber utama RSS resmi (ANTARA, CNN Indonesia, CNBC Indonesia, detikSport,
// Kontan Investasi) + API api-berita-indonesia.vercel.app (Okezone Bola) +
// Google News RSS untuk kanal yang RSS-nya sudah mati (Republika Bola).
// Setiap kanal punya cadangan otomatis kalau sumber utama gagal/kosong.
const config = require('../../config');

const prefix = config.prefix;
const UA = `Mozilla/5.0 (compatible; ${config.botName || 'Nero-MD'}; +${config.previewUrl || 'https://wa.me'})`;
const API_BASE = 'https://api-berita-indonesia.vercel.app';
const MAX_ITEMS = 8;
const CACHE_TTL = 60 * 1000;
const cache = new Map();

// Urutan percobaan: rss -> api -> news (Google News RSS).
const SOURCES = {
  antara: {
    title: 'ANTARA News', sub: 'Terkini',
    rss: ['https://www.antaranews.com/rss/terkini.xml'],
    api: 'antara/terbaru',
  },
  cnn: {
    title: 'CNN Indonesia', sub: 'Terkini',
    rss: ['https://www.cnnindonesia.com/rss'],
    api: 'cnn/terbaru',
  },
  cnbc: {
    title: 'CNBC Indonesia', sub: 'Terkini',
    rss: ['https://www.cnbcindonesia.com/rss'],
    api: 'cnbc/terbaru',
  },
  nasional: {
    title: 'CNN Indonesia', sub: 'Nasional',
    rss: ['https://www.cnnindonesia.com/nasional/rss'],
    api: 'cnn/nasional',
  },
  dunia: {
    title: 'CNN Indonesia', sub: 'Internasional',
    rss: ['https://www.cnnindonesia.com/internasional/rss'],
    api: 'cnn/internasional',
  },
  ekonomi: {
    title: 'ANTARA News', sub: 'Ekonomi',
    rss: ['https://www.antaranews.com/rss/ekonomi.xml'],
    api: 'antara/ekonomi',
  },
  cnnekonomi: {
    title: 'CNN Indonesia', sub: 'Ekonomi',
    rss: ['https://www.cnnindonesia.com/ekonomi/rss'],
    api: 'cnn/ekonomi',
  },
  market: {
    title: 'CNBC Indonesia', sub: 'Market',
    rss: ['https://www.cnbcindonesia.com/market/rss'],
    api: 'cnbc/market',
  },
  investasi: {
    title: 'Kontan', sub: 'Investasi',
    rss: ['https://investasi.kontan.co.id/rss'],
    news: 'site:investasi.kontan.co.id when:30d',
  },
  bola: {
    title: 'detikSport', sub: 'Bola & Sport',
    rss: ['https://sport.detik.com/rss'],
    news: 'site:sport.detik.com when:30d',
  },
  bolaokezone: {
    title: 'Okezone', sub: 'Bola',
    api: 'okezone/bola',
    news: 'site:bola.okezone.com when:30d',
  },
  bolarepublika: {
    title: 'Republika', sub: 'Sport',
    scrape: 'republikaSport',
    news: ['site:republika.co.id "sepak bola" when:30d', 'site:republika.co.id bola when:30d'],
  },
  olahraga: {
    title: 'CNN Indonesia', sub: 'Olahraga',
    rss: ['https://www.cnnindonesia.com/olahraga/rss'],
    api: 'cnn/olahraga',
  },
  tekno: {
    title: 'CNN Indonesia', sub: 'Teknologi',
    rss: ['https://www.cnnindonesia.com/teknologi/rss'],
    api: 'cnn/teknologi',
  },
  hiburan: {
    title: 'CNN Indonesia', sub: 'Hiburan',
    rss: ['https://www.cnnindonesia.com/hiburan/rss'],
    api: 'cnn/hiburan',
  },
  otomotif: {
    title: 'ANTARA News', sub: 'Otomotif',
    rss: ['https://www.antaranews.com/rss/otomotif.xml'],
    api: 'antara/otomotif',
  },
};

// Sub-perintah RPG yang memakai nama yang sama (.market sell/buy/cancel/list)
// diteruskan ke handler RPG; .market tanpa argumen = berita pasar.
const RPG_MARKET_SUBS = new Set(['sell', 'buy', 'cancel', 'list']);

const cut = (s, n) => {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1).trim() + '…' : s;
};

function decodeEntities(s) {
  return String(s ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch { return ''; } })
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch { return ''; } })
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&middot;/g, '·').replace(/&ndash;/g, '–').replace(/&mdash;/g, '—')
    .replace(/&hellip;/g, '…').replace(/&rsaquo;/g, '›').replace(/&lsaquo;/g, '‹')
    .replace(/&laquo;/g, '«').replace(/&raquo;/g, '»');
}

function cleanText(raw) {
  let s = String(raw ?? '');
  s = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  s = decodeEntities(s);
  s = s.replace(/<[^>]*>/g, ' ');
  s = decodeEntities(s);
  return s.replace(/\s+/g, ' ').trim();
}

function xmlTag(block, name) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i'));
  return m ? m[1] : '';
}

function itemLink(block) {
  const m = block.match(/<link>([\s\S]*?)<\/link>/i);
  if (m) return cleanText(m[1]);
  const a = block.match(/<link[^>]+href=["']([^"']+)["']/i);
  return a ? decodeEntities(a[1]) : '';
}

function parseRss(xml) {
  const blocks = String(xml ?? '').match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  return blocks.map((b) => ({
    title: cleanText(xmlTag(b, 'title')),
    link: itemLink(b),
    description: cleanText(xmlTag(b, 'description') || xmlTag(b, 'content:encoded')),
    pubDate: cleanText(xmlTag(b, 'pubDate') || xmlTag(b, 'published') || xmlTag(b, 'updated')),
    source: cleanText(xmlTag(b, 'source')),
  })).filter((x) => x.title && x.link);
}

async function fetchText(url, timeout = 15000) {
  const r = await fetch(url, {
    headers: { 'user-agent': UA, accept: 'application/rss+xml, application/xml, text/xml, */*' },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

async function fetchRss(url) {
  return parseRss(await fetchText(url));
}

async function fetchApi(path) {
  const url = `${API_BASE}/${String(path).replace(/^\/|\/$/g, '')}`;
  const r = await fetch(url, {
    headers: { 'user-agent': UA, accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  if (!j || j.success === false || !j.data) throw new Error('respons API tidak valid');
  const posts = Array.isArray(j.data.posts) ? j.data.posts : [];
  return posts.map((p) => ({
    title: cleanText(p.title),
    link: String(p.link || '').trim(),
    description: cleanText(p.description),
    pubDate: p.pubDate || '',
    source: cleanText(j.data.title),
  })).filter((x) => x.title && x.link);
}

function parseRepublikaBlock(b) {
  const lm = b.match(/href=["'](https?:\/\/(?:news\.)?republika\.co\.id\/berita\/[^"']+)["']/i);
  if (!lm) return null;
  const link = decodeEntities(lm[1]);
  const title = cleanText((b.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/i) || [])[1] || '');
  if (!title) return null;
  const desc = cleanText((b.match(/<p[^>]*>([\s\S]*?)<\/p>/i) || [])[1] || '');
  const meta = cleanText((b.match(/<div[^>]*class=["'][^"']*(?:hl-meta|meta)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) || [])[1] || '');
  const timeText = meta.replace(/^[^·•|]*[·•|]\s*/, '').trim();
  return { title, link, description: desc, pubDate: '', timeText, source: 'Republika' };
}

async function fetchRepublikaSport() {
  const html = await fetchText('https://news.republika.co.id/sport', 20000);
  const blocks = [
    ...(html.match(/<article[\s>][\s\S]*?<\/article>/gi) || []),
    ...html.split(/<div class="li-card">/).slice(1),
  ];
  const items = [];
  for (const b of blocks) {
    const it = parseRepublikaBlock(b);
    if (it) items.push(it);
  }
  return dedupe(items);
}

function sortByDateDesc(items) {
  const ts = (x) => { const t = Date.parse(x.pubDate); return Number.isFinite(t) ? t : 0; };
  return items.slice().sort((a, b) => ts(b) - ts(a));
}

async function fetchGoogleNews(query) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=id&gl=ID&ceid=ID:id`;
  const items = parseRss(await fetchText(url));
  const now = Date.now();
  const mapped = [];
  for (const x of items) {
    let title = x.title;
    if (/^[A-Za-z .]{2,25} - [A-Za-z .]{2,30}$/.test(title)) continue;
    if (x.source && title.endsWith(` - ${x.source}`)) title = title.slice(0, -(x.source.length + 3)).trim();
    if (title.length < 12) continue;
    mapped.push({ ...x, title, description: '' });
  }
  const ts = (x) => { const t = Date.parse(x.pubDate); return Number.isFinite(t) ? t : 0; };
  const recent = mapped.filter((x) => { const t = ts(x); return !t || now - t <= 45 * 86400000; });
  return sortByDateDesc(recent.length ? recent : mapped);
}

function dedupe(items) {
  const seen = new Set();
  return items.filter((x) => {
    const key = String(x.title || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 80);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function getNews(key) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.data;
  const src = SOURCES[key];
  const errors = [];
  for (const url of src.rss || []) {
    try {
      const items = await fetchRss(url);
      if (items.length) {
        const data = { src, items: dedupe(items) };
        cache.set(key, { at: Date.now(), data });
        return data;
      }
      errors.push('RSS kosong');
    } catch (e) { errors.push(e.message || String(e)); }
  }
  if (src.api) {
    try {
      const items = await fetchApi(src.api);
      if (items.length) {
        const data = { src, items: dedupe(items) };
        cache.set(key, { at: Date.now(), data });
        return data;
      }
      errors.push('API kosong');
    } catch (e) { errors.push(e.message || String(e)); }
  }
  if (src.scrape === 'republikaSport') {
    try {
      const items = await fetchRepublikaSport();
      if (items.length) {
        const data = { src, items };
        cache.set(key, { at: Date.now(), data });
        return data;
      }
      errors.push('halaman kosong');
    } catch (e) { errors.push(e.message || String(e)); }
  }
  if (src.news) {
    const queries = Array.isArray(src.news) ? src.news : [src.news];
    for (const q of queries) {
      try {
        const items = await fetchGoogleNews(q);
        if (items.length) {
          const data = { src, items: dedupe(items) };
          cache.set(key, { at: Date.now(), data });
          return data;
        }
        errors.push('Google News kosong');
      } catch (e) { errors.push(e.message || String(e)); }
    }
  }
  throw new Error(errors[0] || 'sumber tidak tersedia');
}

function fmtDate(pubDate) {
  if (!pubDate) return '';
  const d = new Date(pubDate);
  if (Number.isNaN(d.getTime())) return '';
  const s = d.toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
  return `${s} WIB`;
}

function fmtLinkDate(link) {
  const m = String(link || '').match(/\/(\d{4})\/(\d{1,2})\/(\d{1,2})\//);
  if (!m) return '';
  const d = new Date(`${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}T12:00:00+07:00`);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric' })}`;
}

function formatNews(src, items) {
  const list = items.slice(0, MAX_ITEMS);
  const lines = [`📰 *${src.title} — ${src.sub}*`, ''];
  list.forEach((it, i) => {
    lines.push(`${i + 1}. *${cut(it.title, 180)}*`);
    const dt = fmtDate(it.pubDate) || it.timeText || fmtLinkDate(it.link);
    if (dt) lines.push(`   🕒 ${dt}`);
    if (it.description) lines.push(`   📝 ${cut(it.description, 150)}`);
    lines.push(`   🔗 ${it.link}`);
    if (i < list.length - 1) lines.push('');
  });
  lines.push('', `_Ketik ${prefix}menu news untuk daftar kanal berita._`);
  return lines.join('\n');
}

module.exports = async (ctx) => {
  const { command, args, reply } = ctx;
  const src = SOURCES[command];
  if (!src) return false;
  if (command === 'market' && args.length && RPG_MARKET_SUBS.has(String(args[0]).toLowerCase())) return false;
  try {
    const data = await getNews(command);
    await reply(formatNews(data.src, data.items));
  } catch (e) {
    console.error(`[news:${command}] gagal:`, (e && e.message) || e);
    await reply(`😕 Belum bisa mengambil berita *${command}*: ${cut((e && e.message) || e, 120)}`);
  }
  return true;
};
