// PRESETFINDER — cari link preset Alight Motion di komentar pembuat video TikTok.
// Alur: resolve link TikTok -> ambil info video & kreator -> scan komentar + balasan
// -> filter komentar milik kreator -> ekstrak link alight.link / alightcreative AM -> kirim.
const config = require('../../config');

const prefix = config.prefix;
const UA_POOL = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
];
const UA = (i = 0) => UA_POOL[Math.abs(i) % UA_POOL.length];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const COMMENT_API = 'https://www.tiktok.com/api/comment/list/';
const REPLY_API = 'https://www.tiktok.com/api/comment/list/reply/';
const PAGE_SIZE = 50;
const MAX_ROOT_PAGES = 24;
const MAX_REPLY_THREADS = 40;
const MAX_REPLY_PAGES = 2;
const MAX_LINKS = 1;
const BUDGET_MS = 45000;

function box(title, lines) {
  return `╭┈┈⬡「 ${title} 」\n${lines.filter(Boolean).map((l) => `┃ ✧ ${l}`).join('\n')}\n╰┈┈┈┈┈┈┈┈⬡`;
}
async function react(ctx, emoji) {
  try { await ctx.sock.sendMessage(ctx.from, { react: { text: emoji, key: ctx.msg.key } }); } catch {}
}
async function fetchJson(url, { headers = {}, timeout = 18000 } = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': UA(), Accept: 'application/json, text/plain, */*', 'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8', ...headers }, signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
function extractVideoId(str) {
  const patterns = [/\/video\/(\d{6,})/, /\/photo\/(\d{6,})/, /[?&](?:item_id|aweme_id)=(\d{6,})/, /\/(\d{15,})/];
  for (const p of patterns) { const m = String(str || '').match(p); if (m) return m[1]; }
  return null;
}
function normalizeLink(raw) {
  let u = String(raw || '').replace(/[)\].,!?;:'"]+$/g, '').trim();
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  return u;
}
function extractPresetLinks(text) {
  const s = String(text || '');
  const out = [];
  const re = /(?:https?:\/\/)?(?:www\.)?(?:alight\.link\/[A-Za-z0-9_\-]+|alightcreative\.com\/am\/share\/[^\s]+)/gi;
  for (const m of s.matchAll(re)) out.push(normalizeLink(m[0]));
  if (!out.length && /drive\.google\.com\/file\/d\//i.test(s) && /(preset|alight|am|xml)/i.test(s)) {
    for (const m of s.matchAll(/https?:\/\/drive\.google\.com\/file\/d\/[^\s]+/gi)) out.push(normalizeLink(m[0]));
  }
  return [...new Set(out)];
}
function cleanText(t) {
  return String(t || '').replace(/\s+/g, ' ').trim();
}
function fmtTime(sec) {
  try { return new Date(Number(sec) * 1000).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }); }
  catch { return '-'; }
}

async function resolveTikTok(input) {
  let url = String(input || '').trim();
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  let host = '';
  try { host = new URL(url).hostname; } catch {}
  if (!/(?:^|\.)tiktok\.com$/i.test(host) && !/tiktok\.com/i.test(url)) throw new Error('Link harus link TikTok.');
  // tikwm bisa resolve short link sekaligus kasih info video + kreator
  try {
    const j = await fetchJson(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}&hd=0`, { timeout: 20000 });
    if (j?.code === 0 && j.data) {
      const d = j.data;
      return {
        videoId: String(d.id || extractVideoId(url) || ''),
        title: cleanText(d.title || ''),
        author: d.author || {},
        uniqueId: String(d.author?.unique_id || '').replace(/^@/, ''),
        uid: String(d.author?.id || ''),
        nickname: cleanText(d.author?.nickname || ''),
        canonical: d.author?.unique_id && d.id ? `https://www.tiktok.com/@${d.author.unique_id}/video/${d.id}` : url,
        stats: { plays: d.play_count, likes: d.digg_count, comments: d.comment_count, duration: d.duration },
      };
    }
  } catch {}
  // fallback: ikuti redirect lalu oembed
  let finalUrl = url;
  try {
    const r = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': UA() }, signal: AbortSignal.timeout(15000) });
    finalUrl = r.url || url;
  } catch {}
  const vid = extractVideoId(finalUrl) || extractVideoId(url);
  if (!vid) throw new Error('Video ID tidak ditemukan dari link itu.');
  let title = '', nickname = '', uniqueId = '';
  try {
    const o = await fetchJson(`https://www.tiktok.com/oembed?url=${encodeURIComponent(finalUrl)}`);
    title = cleanText(o.title || '');
    nickname = cleanText(o.author_name || '');
    uniqueId = cleanText(o.author_url || '').split('@').pop().replace(/\/.*$/, '');
  } catch {}
  return { videoId: vid, title, author: {}, uniqueId, uid: '', nickname, canonical: finalUrl, stats: {} };
}

async function fetchComments(kind, params, referer, attempts = 3) {
  const base = kind === 'reply' ? REPLY_API : COMMENT_API;
  const qs = new URLSearchParams({ aid: '1988', ...params }).toString();
  for (let i = 0; i < attempts; i++) {
    try {
      const j = await fetchJson(`${base}?${qs}`, { headers: { Referer: referer, Origin: 'https://www.tiktok.com' }, timeout: 20000 });
      if (j && (Array.isArray(j.comments) || 'has_more' in j || 'status_code' in j)) return j;
    } catch {}
    if (i < attempts - 1) await sleep(700 * (i + 1));
  }
  return null;
}

function isCreatorComment(c, info) {
  const u = c?.user || {};
  const uniq = String(u.unique_id || '').replace(/^@/, '').toLowerCase();
  const uid = String(u.uid || u.id || '');
  if (info.uniqueId && uniq && uniq === info.uniqueId.toLowerCase()) return true;
  if (info.uid && uid && uid === info.uid) return true;
  if (!info.uniqueId && !info.uid && info.nickname) {
    return cleanText(u.nickname || '').toLowerCase() === info.nickname.toLowerCase();
  }
  return false;
}

async function findPresets(inputUrl, onProgress) {
  const t0 = Date.now();
  const timeUp = () => Date.now() - t0 > BUDGET_MS;
  const info = await resolveTikTok(inputUrl);
  if (!info.videoId) throw new Error('Video ID tidak ditemukan.');
  if (!info.uniqueId) {
    // coba ambil unique_id dari komentar? fallback nickname sudah dipakai matching
  }

  const found = new Map();
  const seen = new Set();
  let scanned = 0, creatorComments = 0, pages = 0, rootTotal = 0, replyScanned = 0;
  const threads = [];

  const inspect = (c, where, parentText = '') => {
    if (!c || c.cid == null) return;
    const cid = String(c.cid);
    if (seen.has(cid)) return;
    seen.add(cid);
    scanned++;
    if (!isCreatorComment(c, info)) return;
    creatorComments++;
    const text = cleanText(c.text || c.share_info?.share_desc || '');
    const links = extractPresetLinks(text);
    for (const link of links) {
      if (found.has(link) || found.size >= MAX_LINKS) continue;
      found.set(link, {
        link,
        text,
        where,
        parentText: parentText ? cleanText(parentText).slice(0, 120) : '',
        at: fmtTime(c.create_time),
      });
    }
  };

  let cursor = 0, hasMore = true, fail = 0;
  while (hasMore && pages < MAX_ROOT_PAGES && !timeUp() && found.size < MAX_LINKS) {
    const page = await fetchComments('root', { aweme_id: info.videoId, count: String(PAGE_SIZE), cursor: String(cursor) }, info.canonical);
    if (!page) {
      if (++fail >= 3) break;
      cursor += PAGE_SIZE;
      continue;
    }
    fail = 0;
    const list = Array.isArray(page.comments) ? page.comments : [];
    if (typeof page.total === 'number') rootTotal = Math.max(rootTotal, page.total);
    for (const c of list) {
      inspect(c, 'komentar');
      if (found.size >= MAX_LINKS) break;
      if (Number(c.reply_comment_total) > 0 && threads.length < MAX_REPLY_THREADS) {
        threads.push({ cid: String(c.cid), text: c.text || '' });
      }
    }
    if (found.size >= MAX_LINKS) break;
    pages++;
    const nc = Number(page.cursor);
    cursor = Number.isFinite(nc) && nc > cursor ? nc : cursor + PAGE_SIZE;
    hasMore = page.has_more === 1 || page.has_more === true;
    if (!list.length) break;
    await sleep(180);
  }

  // scan balasan (tempat kreator sering kasih link preset) — berhenti begitu ketemu
  for (const th of threads) {
    if (found.size >= MAX_LINKS) break;
    if (found.size >= MAX_LINKS || timeUp()) break;
    let rc = 0, more = true, rp = 0;
    while (more && rp < MAX_REPLY_PAGES && !timeUp() && found.size < MAX_LINKS) {
      const page = await fetchComments('reply', { item_id: info.videoId, comment_id: th.cid, count: String(PAGE_SIZE), cursor: String(rc) }, info.canonical, 2);
      if (!page) break;
      const list = Array.isArray(page.comments) ? page.comments : [];
      for (const c of list) { replyScanned++; inspect(c, 'balasan komentar', th.text); if (found.size >= MAX_LINKS) break; }
      if (found.size >= MAX_LINKS) break;
      const nc = Number(page.cursor);
      rc = Number.isFinite(nc) && nc > rc ? nc : rc + PAGE_SIZE;
      more = page.has_more === 1 || page.has_more === true;
      rp++;
      await sleep(140);
    }
  }

  return {
    info,
    links: [...found.values()],
    stats: { scanned, replyScanned, creatorComments, threads: threads.length, pages, rootTotal, ms: Date.now() - t0 },
  };
}

function helpText() {
  return box('PRESETFINDER', [
    `Perintah : ${prefix}presetfinder <link tiktok>`,
    'Cari komentar pembuat video yang berisi link preset Alight Motion.',
    `Contoh   : ${prefix}presetfinder https://vt.tiktok.com/xxxx`,
  ]) + '\n\nBot menganalisis video → mengenali kreator → memindai komentar + balasan → mengirim link preset (alight.link / alightcreative.com/am/share).';
}

module.exports = async (ctx) => {
  const { command, text = '', reply } = ctx;
  if (command !== 'presetfinder') return false;
  const url = (String(text || '').match(/https?:\/\/[^\s]+|(?:vt|vm|www)\.tiktok\.com\/[^\s]+/i) || [])[0];
  if (!url) return reply(helpText()), true;
  await react(ctx, '⏳');
  try {
    const { links } = await findPresets(url);
    if (!links.length) {
      await react(ctx, '😕');
      return reply('❌ Tidak ada link preset Alight Motion di komentar kreator video ini.'), true;
    }
    await react(ctx, '✅');
    return reply(`✅ Preset ditemukan, berikut linknya:\n${links[0].link}`), true;
  } catch (e) {
    console.error('[presetfinder]', e?.stack || e);
    await react(ctx, '❌');
    return reply(`❌ Gagal mencari preset: ${e.message}`), true;
  }
};

module.exports._test = { resolveTikTok, findPresets, extractPresetLinks, isCreatorComment };
