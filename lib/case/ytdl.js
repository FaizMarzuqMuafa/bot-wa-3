// Fitur .yt (YouTube) memakai @coflyn/scrapr (bukan savefrom/puppeteer).
// Menampilkan tombol interactive list untuk memilih MP4 (video) atau MP3 (audio).
const config = require('../../config');
const ui = require('../ui');
const { ffmpegPipe } = require('../utils');
const scrapr = require('@coflyn/scrapr');
const { ytdlpGet, ytdlpFetch, UA_DEFAULT } = require('../ytdlp');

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

const CACHE = new Map(); // token -> { at, d }
const TTL = 15 * 60 * 1000; // 15 menit

function token() {
  return Math.random().toString(36).slice(2, 8);
}

function ytLink(ctx) {
  const t = [ctx.args?.join(' '), ctx.quotedText].filter(Boolean).join(' ');
  const m = String(t).match(/https?:\/\/[^\s]+/i);
  if (!m) return null;
  return /youtube\.com|youtu\.be/i.test(m[0]) ? m[0].replace(/[.,!?;:)\]}*]+$/, '') : null;
}

function kartuYt(d) {
  const l = ['╭━━〔 📥 *YOUTUBE* 〕━━⬣'];
  if (d.title) l.push(`┃ 🎬 ${String(d.title).slice(0, 120)}`);
  if (d.video) l.push(`┃ 🎞️ Video : ${d.video.quality || 'tersedia'}`);
  if (d.audio) l.push('┃ 🎵 Audio : tersedia');
  else if (d.video) l.push('┃ 🎵 Audio : konversi dari video');
  l.push('╰━━━━━━━━━━━━━━━━━━⬣');
  return l.join('\n');
}

// Kartu proses bergaya menu (logo + footer + 1 tombol valid).
async function prosesCard(ctx, teks) {
  const { sock, from, msg } = ctx;
  const text = `⟦ 📥 *YOUTUBE* ⟧\n\n${teks}`;
  try {
    await sock.sendMessage(from, {
      nativeFlow: { buttons: [{ text: `🌐 ${config.botName}`, url: config.previewUrl || 'https://github.com/MTS4YOU' }] },
      image: ui.thumb(),
      title: '',
      subtitle: '',
      caption: text,
      footer: config.botName,
    }, { quoted: msg });
  } catch {
    try { await ui.send(sock, from, msg, text); } catch {}
  }
}

// Cobalt (sumber utama) — scrapr ytmp3gg/ytmp3 sudah mati (404).
const COBALT_YT = ['https://cobaltapi.cjs.nz', 'https://co.otomir23.me'];
const UA_YT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
function youtubeId(link) {
  const m = String(link || '').match(/(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  return m ? m[1] : null;
}
function cleanYtTitle(raw) {
  return String(raw || 'YouTube')
    .replace(/\.(mp4|mp3|m4a|webm)$/i, '')
    .replace(/\s*\(\d{3,4}p[^)]*\)\s*$/, '')
    .replace(/\s+-\s+[^-]+$/, '')
    .trim() || 'YouTube';
}

async function ytdlpMeta(link) {
  try {
    const [v, a] = await Promise.all([
      ytdlpGet(link, { audio: false }).catch(() => null),
      ytdlpGet(link, { audio: true }).catch(() => null),
    ]);
    if (!v && !a) return null;
    const id = youtubeId(link);
    return {
      title: cleanYtTitle(v?.title || a?.title),
      thumbnail: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null,
      video: v ? { url: v.url, type: 'video', quality: '720p', _ytdlp: true } : null,
      audio: a ? { url: a.url, type: 'audio', quality: a.ext || 'm4a', _ytdlp: true } : null,
      url: link,
      _ytdlp: true,
    };
  } catch (e) {
    console.log('[yt] ytdlp gagal:', e.message);
    return null;
  }
}

async function cobaltMeta(link) {
  for (const base of COBALT_YT) {
    let host = base;
    try { host = new URL(base).hostname; } catch {}
    try {
      const post = async (mode) => {
        const r = await fetch(`${base.replace(/\/$/, '')}/`, {
          method: 'POST',
          headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': UA_YT },
          body: JSON.stringify({ url: link, downloadMode: mode, videoQuality: '720', filenameStyle: 'basic', youtubeVideoCodec: 'h264' }),
          signal: AbortSignal.timeout(15000),
        });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        if (j.status === 'error') throw new Error((j.error && j.error.code) || 'error');
        let u = j.url;
        if (j.status === 'picker' && Array.isArray(j.picker)) u = j.picker.find((p) => p.type === 'video')?.url || j.picker[0]?.url;
        if (!u) throw new Error('no url');
        return { url: u, filename: j.filename || '' };
      };
      const [v, a] = await Promise.all([post('auto').catch(() => null), post('audio').catch(() => null)]);
      if (!v && !a) continue;
      const rawTitle = (v?.filename || a?.filename || 'YouTube').replace(/\.(mp4|mp3|m4a|webm)$/i, '');
      const title = rawTitle.replace(/\s*\(\d{3,4}p[^)]*\)\s*$/, '').replace(/\s+-\s+[^-]+$/, '').trim() || rawTitle;
      return {
        title,
        thumbnail: null,
        video: v ? { url: v.url, type: 'video', quality: '720p' } : null,
        audio: a ? { url: a.url, type: 'audio', quality: 'mp3' } : null,
        url: link,
      };
    } catch (e) {
      console.log(`[yt] cobalt ${host} gagal: ${e.message}`);
    }
  }
  return ytdlpMeta(link);
}

// Ambil metadata + media: cobalt dulu, fallback yt-dlp, terakhir scrapr.
async function analisa(link) {
  const co = await cobaltMeta(link);
  if (co && (co.video || co.audio)) return co;
  let r = null;
  try { r = await scrapr.youtube.ytmp3gg(link); } catch {}
  if (!r || !r.status) {
    try { r = await scrapr.youtube.ytmp3(link); } catch {}
  }
  if (!r || !r.status) throw new Error((r && r.message) || 'gagal mengambil data YouTube');

  const res = r.result || {};
  const downloads = (res.downloads || [])
    .filter((d) => d && d.url)
    .map((d) => ({ url: d.url, type: d.type || '', quality: d.quality || '' }));

  const video = downloads.find((d) => d.type === 'video' || /\.mp4(\?|$)/i.test(d.url)) || null;
  const audio = downloads.find((d) => d.type === 'audio' || /\.mp3(\?|$)/i.test(d.url)) || null;
  if (!video && !audio) throw new Error('tidak ada media pada link ini');

  return { title: res.title || '', thumbnail: res.thumbnail || null, video, audio, url: link };
}

async function kirimHasil(ctx, d, tok) {
  const { sock, from, msg } = ctx;
  const rows = [];
  if (d.video) rows.push({ id: `.ytget ${tok} mp4`, title: '🎬 YouTube Video (MP4)', description: d.video.quality || 'kualitas terbaik' });
  rows.push({ id: `.ytget ${tok} mp3`, title: '🎵 YouTube Audio (MP3)', description: d.audio ? 'audio asli' : 'konversi dari video' });

  const content = {
    nativeFlow: { buttons: [{ text: '📥 Pilih Format', sections: [{ title: '🎚️ Format Unduhan', rows }] }] },
    title: '',
    subtitle: '',
    caption: kartuYt(d),
    footer: config.botName,
  };
  try {
    content.image = d.thumbnail ? { url: d.thumbnail } : ui.thumb();
    await sock.sendMessage(from, content, { quoted: msg });
  } catch (e) {
    console.log('Kartu yt gagal, fallback:', e.message);
    try {
      content.image = ui.thumb();
      await sock.sendMessage(from, content, { quoted: msg });
    } catch {
      try { await ui.send(sock, from, msg, kartuYt(d)); } catch {}
    }
  }
}

async function download(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

async function fetchMediaBuffer(item) {
  if (item?._ytdlp) return ytdlpFetch(item.url, UA_DEFAULT);
  const r = await fetch(item.url, {
    headers: { 'user-agent': UA_YT },
    redirect: 'follow',
    signal: AbortSignal.timeout(180000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (!buf.length) throw new Error('file kosong');
  return buf;
}

function sniffAudioExt(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return 'mp3';
  if (buf.toString('latin1', 0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return 'mp3';
  if (buf.toString('latin1', 4, 8) === 'ftyp') return 'm4a';
  if (buf.toString('latin1', 0, 4) === 'OggS') return 'ogg';
  return 'mp3';
}

function namaFile(title, ext = 'mp3') {
  const base = (title || 'audio').replace(/[\\/:*?"<>|]/g, '').slice(0, 60);
  return `${base}.${ext}`;
}

// ── perintah ──────────────────────────────────────────────────────────────
async function yt(ctx) {
  const { command, reply } = ctx;
  const link = ytLink(ctx);
  if (!link) {
    await reply(`🔗 Kirim atau balas (reply) link YouTube.\nContoh: *${config.prefix}${command} https://youtu.be/...*`);
    return true;
  }

  await prosesCard(ctx, '⏳ *Sedang menganalisis link…*');

  let d;
  try {
    d = await analisa(link);
  } catch (e) {
    await reply(`😕 Maaf, belum berhasil mengambil data YouTube.\n_${e.message}_`);
    return true;
  }

  const tok = token();
  CACHE.set(tok, { at: Date.now(), d });
  for (const [k, v] of CACHE) if (Date.now() - v.at > TTL) CACHE.delete(k);

  await kirimHasil(ctx, d, tok);
  return true;
}

async function kirimFormat(ctx, d, fmt) {
  const { reply, sock, from, msg } = ctx;
  try {
    if (fmt === 'mp4') {
      if (!d.video || !d.video.url) { await reply('😕 Video tidak tersedia untuk link ini.'); return true; }
      await prosesCard(ctx, '⏳ *Menyiapkan video…*');
      const buf = await fetchMediaBuffer(d.video);
      await sock.sendMessage(from, { video: buf, caption: kartuYt(d), mimetype: 'video/mp4', fileName: namaFile(d.title, 'mp4') }, { quoted: msg });
    } else if (fmt === 'mp3') {
      await prosesCard(ctx, '⏳ *Menyiapkan audio…*');
      if (d.audio?.url) {
        const buf = await fetchMediaBuffer(d.audio);
        const ext = sniffAudioExt(buf);
        const mimetype = ext === 'm4a' ? 'audio/mp4' : ext === 'ogg' ? 'audio/ogg' : 'audio/mpeg';
        await sock.sendMessage(from, { audio: buf, mimetype, ptt: false, fileName: namaFile(d.title, ext) }, { quoted: msg });
      } else if (d.video?.url) {
        const buf = await fetchMediaBuffer(d.video);
        const mp3 = await ffmpegPipe(buf, ['-vn', '-acodec', 'libmp3lame', '-b:a', '128k', '-f', 'mp3']);
        await sock.sendMessage(from, { audio: mp3, mimetype: 'audio/mpeg', ptt: false, fileName: namaFile(d.title, 'mp3') }, { quoted: msg });
      } else {
        await reply('😕 Audio tidak tersedia.');
      }
    } else {
      await reply('❓ Format tidak dikenal.');
    }
  } catch (e) {
    await reply(`😕 Maaf, belum berhasil: ${e.message}`);
  }
  return true;
}

async function ytget(ctx) {
  const { args, reply } = ctx;
  const [tok, fmt] = args;
  const entry = tok && CACHE.get(tok);
  if (!entry || Date.now() - entry.at > TTL) {
    await reply(`⌛ Sesi kadaluarsa. Ketik ulang *${config.prefix}yt <link>*.`);
    return true;
  }
  return kirimFormat(ctx, entry.d, fmt);
}

async function ytDirect(ctx, fmt) {
  const { command, reply } = ctx;
  const link = ytLink(ctx);
  if (!link) {
    await reply(`🔗 Kirim atau balas (reply) link YouTube.\nContoh: *${config.prefix}${command} https://youtu.be/...*`);
    return true;
  }
  await prosesCard(ctx, `⏳ *Mengambil ${fmt.toUpperCase()}…*`);
  let d;
  try {
    d = await analisa(link);
  } catch (e) {
    await reply(`😕 Maaf, belum berhasil mengambil data YouTube.\n_${e.message}_`);
    return true;
  }
  return kirimFormat(ctx, d, fmt);
}

module.exports = async (ctx) => {
  if (ctx.command === 'yt') return yt(ctx);
  if (ctx.command === 'ytget') return ytget(ctx);
  if (ctx.command === 'ytmp3') return ytDirect(ctx, 'mp3');
  if (ctx.command === 'ytmp4') return ytDirect(ctx, 'mp4');
  return false;
};
module.exports._test = { analisa, cobaltMeta, ytdlpMeta };