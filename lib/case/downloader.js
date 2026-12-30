// Fitur DOWNLOADER: felicia-downloader (TikTok/CapCut) + @coflyn/scrapr (platform lain).
const config = require('../../config');
// Vendor: felicia-downloader sudah dihapus dari npm (404), disalin ke vendor/.
const { feliciadl } = require('../../vendor/felicia-downloader');
// Cobalt instance aktif untuk fallback YouTube/IG/TikTok/dll (ssyoutube mati 404).
try { feliciadl.config({ cobalt_instances: ['https://cobaltapi.cjs.nz'], timeout: 20000 }); } catch {}
const scrapr = require('@coflyn/scrapr');
const ui = require('../ui');

const SIPUT_BASE = 'https://api.siputzx.my.id';
const OMEGA_BASE = 'https://api.omegatech.app';
const UA_FALLBACK = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
async function fetchJsonSafe(url, timeout = 25000) {
  const r = await fetch(url, { headers: { 'user-agent': UA_FALLBACK, accept: 'application/json' }, signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
function providerResult(link, platform, { title = '', author = '', thumbnail = null, downloads = [], audio = null } = {}) {
  const media = downloads.filter((d) => d && d.url).map((d) => ({
    type: d.type || 'video',
    url: String(d.url).replace(/\\\//g, '/'),
    quality: d.quality || '',
    ext: d.ext || (d.type === 'image' ? 'jpg' : d.type === 'audio' ? 'mp3' : 'mp4'),
    filename: d.filename || '',
    size: d.size || '',
  }));
  return { status: media.length > 0, result: { title, author, thumbnail, downloads: media, audio }, _audio: audio };
}
async function siputSocial(link) {
  const j = await fetchJsonSafe(`${SIPUT_BASE}/api/d/socialdl?url=${encodeURIComponent(link)}`);
  const d = j && j.data;
  if (!j || !j.status || !d) throw new Error((j && j.error) || 'socialdl gagal');
  const downloads = [];
  for (const v of d.videos || []) if (v && v.url) downloads.push({ type: 'video', url: v.url, quality: v.quality || '' });
  for (const im of d.images || []) {
    const u = typeof im === 'string' ? im : im && im.url;
    if (u) downloads.push({ type: 'image', url: u });
  }
  const audio = d.music ? { url: typeof d.music === 'string' ? d.music : d.music.url, ext: 'mp3' } : null;
  return providerResult(link, d.platform || 'social', {
    title: d.title || '',
    author: (d.author && (d.author.username || d.author.nickname || d.author.name)) || '',
    thumbnail: d.thumbnail || null,
    downloads,
    audio,
  });
}
async function omegaAppleMusic(link) {
  const j = await fetchJsonSafe(`${OMEGA_BASE}/api/Search/Applemusic?action=download&url=${encodeURIComponent(link)}`, 30000);
  const d = j && j.data;
  if (!j || !j.success || !d || !(d.downloadUrl || d.downloadLink)) throw new Error((j && j.error) || 'applemusic api kosong');
  return providerResult(link, 'applemusic', {
    title: [d.artist, d.title || d.name].filter(Boolean).join(' - '),
    thumbnail: d.thumb || null,
    downloads: [{ type: 'audio', url: d.downloadUrl || d.downloadLink, ext: 'm4a' }],
  });
}
async function siputTwitter(link) {
  const j = await fetchJsonSafe(`${SIPUT_BASE}/api/d/twitter?url=${encodeURIComponent(link)}`);
  const d = j && j.data;
  if (!j || !j.status || !d || !d.downloadLink) throw new Error('twitter api kosong');
  return providerResult(link, 'twitter', {
    title: d.videoTitle || '',
    author: d.videoTitle || '',
    thumbnail: d.imgUrl || null,
    downloads: [{ type: 'video', url: d.downloadLink }],
  });
}
async function siputDouyin(link) {
  const j = await fetchJsonSafe(`${SIPUT_BASE}/api/d/douyin?url=${encodeURIComponent(link)}`, 30000);
  const d = j && j.data;
  if (!j || !d) throw new Error('douyin api kosong');
  const downloads = (d.downloads || []).filter((x) => x && x.url).slice(0, 1).map((x) => ({ type: 'video', url: x.url, quality: x.quality || '' }));
  if (!downloads.length) throw new Error('douyin media kosong');
  return providerResult(link, 'douyin', { title: d.title || '', thumbnail: d.thumbnail || null, downloads });
}
async function btchDouyin(link) {
  let btch;
  try { btch = require('btch-downloader'); } catch { throw new Error('btch-downloader tidak tersedia'); }
  const r = await btch.douyin(link);
  const d = r && r.result && r.result.data;
  const links = (d && d.links) || [];
  const downloads = links.filter((x) => x && x.url).slice(0, 1).map((x) => ({ type: 'video', url: x.url, quality: x.quality || '' }));
  if (!downloads.length) throw new Error('btch douyin kosong');
  return providerResult(link, 'douyin', { title: d.title || '', thumbnail: d.thumbnail || null, downloads });
}
async function omegaThreads(link) {
  const j = await fetchJsonSafe(`${OMEGA_BASE}/api/download/Threads?url=${encodeURIComponent(link)}`);
  if (!j || !j.success) throw new Error((j && j.error) || 'threads api gagal');
  const downloads = [];
  for (const m of j.media || []) {
    if (!m) continue;
    const vids = (m.videos || []).filter((v) => v && v.url);
    if (m.type === 'video' || vids.length) {
      const best = [...vids].sort((a, b) => (Number(b.width) || 0) - (Number(a.width) || 0))[0];
      if (best) downloads.push({ type: 'video', url: best.url });
      continue;
    }
    const imgs = (m.images || []).filter((i) => i && i.url);
    if (imgs.length) downloads.push({ type: 'image', url: imgs[0].url });
    else if (m.url) downloads.push({ type: m.type === 'image' ? 'image' : 'video', url: m.url });
  }
  if (!downloads.length) throw new Error('threads media kosong');
  return providerResult(link, 'threads', { title: j.caption || '', author: j.username || '', thumbnail: j.avatar || null, downloads });
}
async function omegaBilibili(link) {
  const j = await fetchJsonSafe(`${OMEGA_BASE}/api/download/bilidl?url=${encodeURIComponent(link)}`, 30000);
  if (!j || !j.success) throw new Error((j && j.error) || 'bilibili api gagal');
  const all = (j.media || []).filter((m) => m && m.url);
  if (!all.length) throw new Error('bilibili media kosong');
  const best = [...all].sort((a, b) => (parseInt(b.quality) || 0) - (parseInt(a.quality) || 0))[0];
  const downloads = [{ type: 'video', url: best.url, quality: best.quality || '' }];
  const aud = [...(j.audio || [])].filter((a) => a && a.url).sort((a, b) => (Number(b.size) || 0) - (Number(a.size) || 0))[0];
  return providerResult(link, 'bilibili', {
    title: j.title || '',
    thumbnail: j.thumbnail || null,
    downloads,
    audio: aud ? { url: aud.url, ext: 'm4a', quality: aud.quality || '' } : null,
  });
}
async function omegaTerabox(link) {
  const j = await fetchJsonSafe(`${OMEGA_BASE}/api/download/Terabox?url=${encodeURIComponent(link)}`, 35000);
  const files = (j && j.data && j.data.files) || [];
  const downloads = files.filter((f) => f && f.download_url).map((f) => ({
    type: 'file', url: f.download_url, filename: f.name || '', size: f.size || '',
    ext: (String(f.name || '').match(/\.([a-z0-9]+)$/i) || [])[1] || '',
  }));
  if (!downloads.length) throw new Error('link download Terabox tidak tersedia (folder/privat)');
  return providerResult(link, 'terabox', { title: files[0] && files[0].name || 'Terabox', thumbnail: (files[0] && files[0].thumbnail) || null, downloads });
}

// Naikkan timeout axios milik scrapr (axios bukan dependency langsung SC).
try {
  const path = require('node:path');
  const axiosPath = require.resolve('axios', { paths: [path.dirname(require.resolve('@coflyn/scrapr'))] });
  const axios = require(axiosPath);
  axios.interceptors.request.use((cfg) => {
    cfg.timeout = Math.max(cfg.timeout || 0, 25000);
    return cfg;
  });
} catch {}

// command -> mode.
const MODE = {
  dl: 'auto', tiktok: 'tiktok', capcut: 'capcut', audio: 'audio', cover: 'cover',
  instagram: 'instagram', facebook: 'facebook', twitter: 'twitter', mediafire: 'mediafire',
  terabox: 'terabox', spotify: 'spotify', soundcloud: 'soundcloud', applemusic: 'applemusic',
  pinterest: 'pinterest', bilibili: 'bilibili', douyin: 'douyin', bandcamp: 'bandcamp',
  threads: 'threads', pixiv: 'pixiv', rednote: 'rednote', reddit: 'reddit',
  sfile: 'sfile', pixeldrain: 'pixeldrain', catbox: 'catbox', gdrive: 'gdrive',
  krakenfiles: 'krakenfiles', doodstream: 'doodstream', sub2unlock: 'sub2unlock',
  rekonise: 'rekonise', safelinku: 'safelinku', unshorten: 'unshorten',
};

// ── util ─────────────────────────────────────────────────────────────────────
function ambilLink(ctx) {
  const teks = [ctx.args?.join(' '), ctx.quotedText].filter(Boolean).join(' ');
  return feliciadl.extract_url(teks) || null;
}

function hostDari(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function fmtDur(sec) {
  const s = Number(sec);
  if (!Number.isFinite(s) || s <= 0) return null;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const d = Math.floor(s % 60);
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${p(h)}:${p(m)}:${p(d)}` : `${p(m)}:${p(d)}`;
}

function kartu(res) {
  const p = String(res.platform || '').toUpperCase();
  const videos = res.media.filter((m) => m.type === 'video');
  const images = res.media.filter((m) => m.type === 'image');
  const files = res.media.filter((m) => m.type === 'file');
  const audios = res.media.filter((m) => m.type === 'audio');
  const l = [`╭━━〔 📥 *${p} DOWNLOADER* 〕━━⬣`];
  if (res.title) l.push(`┃ 🎬 Judul : ${String(res.title).slice(0, 140)}`);
  if (res.author) l.push(`┃ 👤 Author : ${res.author}`);
  const dur = fmtDur(res.duration);
  if (dur) l.push(`┃ ⏱️ Durasi : ${dur}`);
  if (videos.length) {
    const q = [...new Set(videos.map((v) => v.quality).filter(Boolean))].map((x) => x.toUpperCase());
    l.push(`┃ 🎞️ Video : ${videos.length}${q.length ? ` (${q.join(', ')})` : ''}`);
  }
  if (images.length) l.push(`┃ 🖼️ Foto : ${images.length}`);
  if (files.length) {
    const nm = files[0].filename ? ` — ${String(files[0].filename).slice(0, 40)}` : '';
    l.push(`┃ 📄 File : ${files.length}${nm}`);
  }
  if (audios.length) l.push('┃ 🎵 Audio : tersedia');
  if (res.audio?.url) l.push(`┃ 🎵 Audio : tersedia${res.audio.title ? ` — ${String(res.audio.title).slice(0, 40)}` : ''}`);
  const size = files.find((f) => f.size)?.size || videos.find((v) => v.size)?.size;
  if (size) l.push(`┃ 💾 Ukuran : ${size}`);
  if (res.thumbnail) l.push('┃ 🖼️ Cover : tersedia');
  const host = hostDari(res.url);
  if (host) l.push(`┃ 🔗 Sumber : ${host}`);
  l.push('╰━━━━━━━━━━━━━━━━━━⬣');
  return l.join('\n');
}

function aksiButtons(res) {
  const b = [];
  if (res.audio?.url || res.media.some((m) => m.type === 'audio')) {
    b.push({ text: '🎵 Ambil Audio', id: `.audio ${res.url}` });
  }
  if (res.thumbnail) b.push({ text: '🖼️ Ambil Cover', id: `.cover ${res.url}` });
  b.push({ text: '🔁 Unduh Ulang', id: `.dl ${res.url}` });
  return b;
}

function payloadFor(m, cap) {
  if (m.type === 'video') return { video: m.buf || { url: m.url }, caption: cap, mimetype: 'video/mp4' };
  if (m.type === 'image') return { image: m.buf || { url: m.url }, caption: cap };
  if (m.type === 'audio') return { audio: m.buf || { url: m.url }, mimetype: m.ext === 'm4a' ? 'audio/mp4' : 'audio/mpeg' };
  return {
    document: { url: m.url },
    fileName: m.filename || `file${m.ext ? '.' + m.ext : ''}`,
    mimetype: m.mimetype || 'application/octet-stream',
    caption: cap,
  };
}

async function kirimInteractive(ctx, m, caption, buttons) {
  const { sock, from, msg } = ctx;
  const media = {};
  if (m.type === 'video') {
    media.video = m.buf || { url: m.url };
    media.mimetype = 'video/mp4';
  } else if (m.type === 'image') {
    media.image = m.buf || { url: m.url };
  } else {
    media.document = { url: m.url };
    media.fileName = m.filename || `file${m.ext ? '.' + m.ext : ''}`;
    media.mimetype = m.mimetype || 'application/octet-stream';
  }
  await sock.sendMessage(from, {
    nativeFlow: { buttons },
    ...media,
    caption,
    title: '',
    subtitle: '',
    footer: config.botName,
  }, { quoted: msg });
}

// Carousel: >1 foto dalam satu postingan (IG carousel, TikTok photo, FB/X multi-foto)
// dibungkus jadi SATU pesan carousel yang bisa digeser, bukan banjir pesan terpisah.
// Urutan media asli dipertahankan (video/foto/file). Audio tidak ikut card.
async function kirimCarousel(ctx, items, cap, buttons) {
  const { sock, from, msg } = ctx;
  const total = items.length;
  let terkirim = 0;
  for (let off = 0; off < items.length; off += 10) {
    const potong = items.slice(off, off + 10);
    const cards = potong.map((m, i) => {
      const idx = off + i;
      const base = {
        caption: idx === 0 ? cap : `🖼️ Media ${idx + 1}/${total}`,
        footer: `${config.botName} • ${idx + 1}/${total}`,
      };
      if (i === 0 && buttons?.length) base.nativeFlow = { buttons };
      if (m.type === 'video') return { ...base, video: { url: m.url }, mimetype: 'video/mp4' };
      if (m.type === 'image') return { ...base, image: { url: m.url } };
      return { ...base, document: { url: m.url }, fileName: m.filename || `file${m.ext ? '.' + m.ext : ''}`, mimetype: m.mimetype || 'application/octet-stream' };
    });
    await sock.sendMessage(from, {
      cards,
      text: `🎠 *${total} media* — geser kartu untuk melihat semuanya`,
      footer: config.botName,
    }, { quoted: msg });
    terkirim += potong.length;
  }
  return terkirim;
}

async function kirimMedia(ctx, res) {
  const { sock, from, msg } = ctx;
  const cap = kartu(res);
  const q = { quoted: msg };
  const buttons = aksiButtons(res);
  const videos = res.media.filter((m) => m.type === 'video');
  const images = res.media.filter((m) => m.type === 'image');
  const files = res.media.filter((m) => m.type === 'file');
  const audios = res.media.filter((m) => m.type === 'audio');

  const daftar = [];
  if (videos.length) daftar.push(videos[0], ...images, ...files);
  else if (audios.length) daftar.push(...audios); // audio saja (skip cover)
  else daftar.push(...images, ...files);

  const bisaBungkus = (m) => m.type === 'video' || m.type === 'image' || m.type === 'file';

  // >1 MEDIA (foto/video/file campuran) -> otomatis carousel, audio tidak ikut kartu.
  // Varian kualitas video (HD+SD dari provider yang sama) cukup kirim video terbaik saja.
  const itemsCarousel = res.media.filter((m) => bisaBungkus(m) && !(m.type === 'video' && videos[0] && m !== videos[0]));
  if (itemsCarousel.length > 1) {
    try {
      await kirimCarousel(ctx, itemsCarousel, cap, buttons);
      return;
    } catch (e) {
      console.log('Carousel gagal, fallback kirim satu-satu:', e.message);
    }
  }

  for (let i = 0; i < daftar.length; i++) {
    const m = daftar[i];
    try {
      if (i === 0 && buttons.length && bisaBungkus(m)) {
        await kirimInteractive(ctx, m, cap, buttons);
      } else {
        await sock.sendMessage(from, payloadFor(m, i === 0 ? cap : undefined), q);
      }
    } catch (e) {
      console.log('Interactive gagal, fallback:', e.message);
      try { await sock.sendMessage(from, payloadFor(m, i === 0 ? cap : undefined), q); } catch (e2) {
        console.log('Gagal kirim media:', e2.message);
      }
    }
  }
}

async function kirimAudio(ctx, res) {
  const { sock, from, msg } = ctx;
  const a = res.audio?.url ? res.audio : res.media.find((m) => m.type === 'audio');
  if (!a || (!a.url && !a.buf)) return ctx.reply('😕 Audio tidak tersedia untuk link ini.');
  const mimetype = a.mimetype || ((a.ext || 'mp3') === 'm4a' ? 'audio/mp4' : 'audio/mpeg');
  await sock.sendMessage(from, { audio: a.buf || { url: a.url }, mimetype, ptt: false }, { quoted: msg });
}

async function kirimCover(ctx, res) {
  const { sock, from, msg } = ctx;
  if (!res.thumbnail) return ctx.reply('😕 Cover tidak tersedia untuk link ini.');
  await sock.sendMessage(from, { image: { url: res.thumbnail }, caption: kartu(res) }, { quoted: msg });
}

async function kirimProses(ctx, mode, link) {
  const { sock, from, msg } = ctx;
  const host = hostDari(link) || link;
  const text =
    `⟦ 📥 *${String(mode).toUpperCase()} DOWNLOADER* ⟧\n\n` +
    `⏳ *Sedang memproses…*\n` +
    `🔗 ${host}\n\n` +
    `_Mohon tunggu sebentar, sedang mengambil media._`;
  try {
    await sock.sendMessage(from, {
      nativeFlow: { buttons: [{ text: `🌐 ${config.botName}`, url: config.previewUrl || 'https://github.com/MTS4YOU' }] },
      image: ui.thumb(),
      title: '',
      subtitle: '',
      caption: text,
      footer: config.botName,
    }, { quoted: msg });
  } catch (e) {
    console.log('Kartu proses gagal, fallback teks:', e.message);
    try { await ui.send(sock, from, msg, text); } catch {}
  }
}

// MediaFire: URL /view/ adalah halaman galeri gambar (JS-driven, tanpa tombol
// download klasik) — resolver gagal di situ. Normalkan ke halaman klasik /file/.
function normMediafireUrl(l) {
  try {
    const u = new URL(String(l));
    if (u.pathname.startsWith('/view/')) u.pathname = '/file/' + u.pathname.slice(6);
    return u.toString();
  } catch { return l; }
}
// Fallback langsung: fetch halaman klasik, ambil href download*.mediafire.com.
async function mediafireDirect(l) {
  const url = normMediafireUrl(l);
  const r = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36' },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error('MediaFire HTTP ' + r.status);
  const html = await r.text();
  const m = html.match(/href="(https:\/\/download\d*\.mediafire\.com[^"]+)"/);
  if (!m) throw new Error('Tidak menemukan link download MediaFire');
  const direct = m[1].replace(/&amp;/g, '&');
  let filename = '';
  try { filename = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || ''); } catch {}
  const isImg = /\.(jpe?g|png|webp|gif)$/i.test(filename || direct);
  return {
    status: true,
    result: isImg
      ? { filename, downloads: [{ url: direct, type: 'image' }] }
      : { filename, url: direct },
  };
}

// ── scrapr: rantai provider per platform (tanpa anime) ───────────────────────
const CHAINS = {
  instagram: [
    (l) => scrapr.instagram.direct(l),
    (l) => scrapr.instagram.snapsave(l),
    (l) => scrapr.instagram.indown(l),
    (l) => siputSocial(l),
  ],
  facebook: [
    (l) => scrapr.facebook.snapsave(l),
    (l) => siputSocial(l),
  ],
  twitter: [
    (l) => scrapr.twitter.direct(l),
    (l) => scrapr.twitter.tweeload(l),
    (l) => scrapr.twitter.tvd(l),
    (l) => siputTwitter(l),
    (l) => siputSocial(l),
  ],
  mediafire: [
    (l) => scrapr.resolver.mediafire(normMediafireUrl(l)),
    (l) => mediafireDirect(l),
  ],
  spotify: [
    (l) => scrapr.spotify.spotidown(l),
    (l) => scrapr.spotify.spotmate(l),
    (l) => scrapr.spotify.soundloaders(l),
    (l) => scrapr.spotify.spotisaver(l),
  ],
  soundcloud: [(l) => scrapr.soundcloud.klickaud(l)],
  applemusic: [
    (l) => scrapr.applemusic.aplmate(l),
    (l) => omegaAppleMusic(l),
  ],
  pinterest: [
    (l) => scrapr.pinterest.direct(l),
    (l) => scrapr.pinterest.pindown(l),
  ],
  bilibili: [
    (l) => scrapr.bilibili.direct(l),
    (l) => omegaBilibili(l),
  ],
  douyin: [
    (l) => scrapr.douyin.direct(l),
    (l) => siputDouyin(l),
    (l) => btchDouyin(l),
  ],
  bandcamp: [
    (l) => scrapr.bandcamp.direct(l),
    (l) => scrapr.bandcamp.bandcampdownloader(l),
  ],
  threads: [
    (l) => scrapr.threads.threadster(l),
    (l) => omegaThreads(l),
  ],
  pixiv: [(l) => scrapr.pixiv.ajax(l)],
  rednote: [(l) => scrapr.rednote.direct(l)],
  reddit: [(l) => scrapr.reddit.rapidsave(l)],
  terabox: [
    (l) => scrapr.terabox.sechno(l),
    (l) => omegaTerabox(l),
  ],
  sfile: [(l) => scrapr.resolver.sfile(l)],
  pixeldrain: [(l) => scrapr.resolver.pixeldrain(l)],
  catbox: [(l) => scrapr.resolver.catbox(l)],
  gdrive: [(l) => scrapr.resolver.gdrive(l)],
  krakenfiles: [(l) => scrapr.resolver.krakenfiles(l)],
  doodstream: [(l) => scrapr.resolver.doodstream(l)],
  sub2unlock: [(l) => scrapr.resolver.sub2unlock(l)],
  rekonise: [(l) => scrapr.resolver.rekonise(l)],
  safelinku: [(l) => scrapr.resolver.safelinku(l)],
};

function unescapeUrl(u) { return String(u || '').replace(/\\\//g, '/'); }

function normScrapr(r, platform, url) {
  if (!r || !r.status) {
    return { status: false, platform, url, error: (r && r.message) || 'gagal mengunduh' };
  }
  const res = r.result || {};
  const media = (res.downloads || [])
    .filter((d) => d && d.url && !/cover/i.test(String(d.type || '')))
    .map((d) => {
      const u = unescapeUrl(d.url);
      let t;
      if (d.type === 'photo' || d.type === 'image') t = 'image';
      else if (d.type === 'audio') t = 'audio';
      else if (d.type === 'file') t = 'file';
      else if (/\.(mp3|m4a|ogg|wav|aac)(\?|$)/i.test(u)) t = 'audio';
      else if (/\.(jpe?g|png|webp|gif)(\?|$)/i.test(u)) t = 'image';
      else t = d.type === 'video' ? 'video' : 'video';
      return {
        type: t,
        url: u,
        quality: d.quality || '',
        ext: t === 'image' ? 'jpg' : t === 'file' ? '' : t === 'audio' ? 'mp3' : 'mp4',
        filename: d.filename || res.filename || '',
        size: d.size || res.size || '',
      };
    });
  // Resolver file-host: link tunggal di result.url.
  if (!media.length && res.url) {
    media.push({ type: 'file', url: unescapeUrl(res.url), quality: '', ext: '', filename: res.filename || '', size: res.size || '' });
  }
  return {
    status: media.length > 0,
    platform,
    url,
    title: res.title || '',
    author: res.author || '',
    thumbnail: res.thumbnail || null,
    media,
    audio: r._audio || res.audio || null,
    error: media.length ? undefined : 'media kosong',
  };
}

async function dariScrapr(platform, link) {
  const list = CHAINS[platform] || [];
  let err = `scraper ${platform} tidak tersedia`;
  for (const fn of list) {
    let r = null;
    let lastErr = null;
    for (let i = 0; i < 2; i++) {
      try {
        r = await fn(link);
        lastErr = null;
        if (r && r.status) break;
      } catch (e) {
        lastErr = e;
        r = null;
      }
    }
    if (lastErr && !r) { err = lastErr.message; continue; }
    if (r && r.status) {
      const n = normScrapr(r, platform, link);
      if (n.status) return n;
      err = n.error || err;
    } else {
      err = (r && r.message) || err;
    }
  }
  return { status: false, platform, url: link, error: err };
}

async function jalankan(mode, link) {
  switch (mode) {
    case 'tiktok': {
      const r = await feliciadl.ttdl(link);
      if (r && r.status) return r;
      try {
        const n = normScrapr(await siputSocial(link), 'tiktok', link);
        if (n.status) return n;
      } catch {}
      return r;
    }
    case 'capcut': {
      const r = await feliciadl.ccdl(link);
      if (r && r.status) return r;
      // Fallback link template CapCut (btch provider gagal): ambil video hasil dari halaman template.
      try {
        const cc = require('./cctemp');
        const id = await cc._test.resolveId(link);
        if (id) {
          const info = await cc._test.scrapeTemplate(id);
          if (info?.videoUrl) {
            return {
              status: true, platform: 'capcut', url: link,
              title: info.title || 'CapCut Template', author: info.author || '',
              thumbnail: info.coverUrl || null,
              media: [{ type: 'video', url: info.videoUrl, quality: info.ratio || 'HD', ext: 'mp4' }],
              audio: null,
            };
          }
        }
      } catch (e) { console.log('[downloader] capcut fallback:', e?.message || e); }
      return r;
    }
    case 'audio': return feliciadl.download(link, { audio_only: true });
    case 'cover': return feliciadl.download(link);
    case 'terabox': {
      const a = await dariScrapr('terabox', link);
      return a.status ? a : feliciadl.tbdl(link);
    }
    case 'auto': {
      const p = feliciadl.detect(link);
      if (['tiktok', 'capcut', 'instagram', 'facebook', 'twitter', 'mediafire', 'terabox'].includes(p)) {
        return jalankan(p, link);
      }
      if (CHAINS[p]) return dariScrapr(p, link);
      return feliciadl.download(link);
    }
    default:
      if (CHAINS[mode]) return dariScrapr(mode, link);
      return feliciadl.download(link);
  }
}

module.exports = async (ctx) => {
  const { command, reply } = ctx;
  const mode = MODE[command];
  if (!mode) return false;

  const link = ambilLink(ctx);
  if (!link) {
    await reply(`🔗 Kirim atau balas (reply) sebuah link ya.\nContoh: *${config.prefix}${command} https://...*`);
    return true;
  }

  // .dl pada link YouTube -> alur .yt (savefrom/scrapr dengan pilih MP4/MP3).
  if (mode === 'auto' && feliciadl.detect(link) === 'youtube') {
    const ytdl = require('./ytdl');
    return ytdl({ ...ctx, command: 'yt', args: [link] });
  }

  // Shortlink: cukup tampilkan URL asli (bukan file).
  if (mode === 'unshorten') {
    await kirimProses(ctx, mode, link);
    try {
      const r = await scrapr.resolver.unshorten(link);
      if (r && r.status) await reply(`🔗 *Tautan Asli*\n${r.result.url}`);
      else await reply(`😕 Maaf, belum berhasil membuka shortlink.\n_${r?.message || ''}_`);
    } catch (e) {
      await reply(`😕 ${e.message}`);
    }
    return true;
  }

  await kirimProses(ctx, mode, link);

  let res;
  try {
    res = await jalankan(mode, link);
  } catch (e) {
    await reply(`😕 Terjadi kesalahan: ${e.message}`);
    return true;
  }

  if (!res || !res.status) {
    await reply(`😕 *Gagal mengunduh*\n${res?.error || 'coba lagi nanti'}`);
    return true;
  }

  try {
    if (mode === 'audio') await kirimAudio(ctx, res);
    else if (mode === 'cover') await kirimCover(ctx, res);
    else await kirimMedia(ctx, res);
  } catch (e) {
    await reply(`😕 Maaf, belum berhasil mengirim media: ${e.message}`);
  }
  return true;
};
module.exports._internals = { kirimMedia, kirimCarousel };
module.exports._test = { siputSocial, siputTwitter, siputDouyin, omegaThreads, omegaBilibili, omegaTerabox, omegaAppleMusic, dariScrapr };