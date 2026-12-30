// Kategori TOOLS: media, dokumen, jaringan, generator.
const crypto = require('node:crypto');
const dns = require('node:dns').promises;
const config = require('../../config');
const { getMediaTarget, downloadMedia, ffmpegPipe, numberOf } = require('../utils');
const ui = require('../ui');

const PDF_MERGE = new Map(); // from -> [buffers]

async function ambilMedia(ctx) {
  const target = getMediaTarget(ctx.msg, ctx.from);
  const m = target.message || {};
  const kind = m.imageMessage ? 'image' : m.videoMessage ? 'video' : m.audioMessage ? 'audio' : m.documentMessage ? 'document' : m.stickerMessage ? 'sticker' : null;
  if (!kind) return null;
  const buf = await downloadMedia(ctx.sock, target);
  const doc = m.documentMessage || {};
  return { buf, kind, fileName: doc.fileName || `${kind}.bin`, mimetype: doc.mimetype || '' };
}

function sendDoc(ctx, buf, fileName, mimetype) {
  return ctx.sock.sendMessage(ctx.from, { document: buf, fileName, mimetype }, config.quotedReply ? { quoted: ctx.msg } : undefined);
}
function sendImg(ctx, buf, caption) {
  return ctx.sock.sendMessage(ctx.from, { image: buf, caption }, config.quotedReply ? { quoted: ctx.msg } : undefined);
}

// Unggah buffer ke litterbox.catbox.moe -> URL publik (tanpa API key, kadaluarsa 24 jam).
// Dipakai .smeme supaya gambar reply bisa dipakai sebagai background memegen.
async function uploadLitterbox(buf, filename = 'img.png') {
  try {
    const fd = new FormData();
    fd.append('reqtype', 'fileupload');
    fd.append('fileToUpload', new Blob([buf], { type: 'image/png' }), filename);
    const r = await fetch('https://catbox.moe/user/api.php', { method: 'POST', body: fd, signal: AbortSignal.timeout(30000) });
    const url = (await r.text()).trim();
    if (r.ok && /^https?:\/\//.test(url)) return url;
  } catch {}
  const fd = new FormData();
  fd.append('file', new Blob([buf], { type: 'image/png' }), filename);
  const r = await fetch('https://cdn.zass.in/upload', { method: 'POST', body: fd, signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.url) throw new Error('unggah gagal: HTTP ' + r.status);
  return j.url;
}
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const cut = (s, n = 3500) => (s.length > n ? s.slice(0, n) + '\n… (dipotong)' : s);

// Batas HD (Real-ESRGAN lokal, CPU ~0.1 MPix/s)
const HDFOTO_MAX_PIXELS = 2500000; // maks input foto (~2.5 MP)
const HDVID_FPS = 8;
const HDVID_MAX_DUR = 5;
const HDVID_MAX_FRAMES = 48;
const HDVID_FRAME_PIXELS = 200000; // maks piksel per frame setelah dikecilkan

// Kirim pesan teks yang bisa diedit sebagai progress. Kembalikan fn(teks, force).
async function startProgress(ctx, text) {
  try {
    const sent = await ctx.sock.sendMessage(ctx.from, { text }, config.quotedReply ? { quoted: ctx.msg } : undefined);
    const key = sent && sent.key;
    let last = 0;
    return async (t, force) => {
      if (!key) return;
      const now = Date.now();
      if (!force && now - last < 5000) return;
      last = now;
      try { await ctx.sock.sendMessage(ctx.from, { text: t, edit: key }); } catch {}
    };
  } catch { return async () => {}; }
}

function parseTime(s) {
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return String(Number(s));
  const p = s.split(':').map(Number);
  if (p.some((x) => Number.isNaN(x))) return null;
  let sec = 0;
  for (const x of p) sec = sec * 60 + x;
  return String(sec);
}

// ── Enkripsi file (AES-256-GCM + kunci scrypt, kelas BitLocker) ──────────────
const ENC_MAGIC = Buffer.from('NEROENC1');
function randPass(n) {
  const cs = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?';
  let s = '';
  for (let i = 0; i < n; i++) s += cs[crypto.randomInt(0, cs.length)];
  return s;
}
function deriveKey(pass, salt) {
  // scrypt N=2^15, r=8, p=1 → tahan brute-force; butuh memori besar.
  return crypto.scryptSync(Buffer.from(String(pass), 'utf8'), salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
}
function encryptBuf(buf, pass, name) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(pass, salt), iv);
  const ct = Buffer.concat([cipher.update(buf), cipher.final()]);
  const tag = cipher.getAuthTag();
  const nameBuf = Buffer.from(String(name || 'file'), 'utf8').subarray(0, 65535);
  const nameLen = Buffer.alloc(2);
  nameLen.writeUInt16BE(nameBuf.length);
  return Buffer.concat([ENC_MAGIC, nameLen, nameBuf, salt, iv, tag, ct]);
}
function decryptBuf(buf, pass) {
  if (buf.length < 8 + 2 + 16 + 12 + 16 || !buf.subarray(0, 8).equals(ENC_MAGIC)) throw new Error(`bukan file .enc ${config.botName}`);
  let o = 8;
  const nameLen = buf.readUInt16BE(o); o += 2;
  const name = buf.subarray(o, o + nameLen).toString('utf8'); o += nameLen;
  const salt = buf.subarray(o, o + 16); o += 16;
  const iv = buf.subarray(o, o + 12); o += 12;
  const tag = buf.subarray(o, o + 16); o += 16;
  const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(pass, salt), iv);
  decipher.setAuthTag(tag);
  return { name, data: Buffer.concat([decipher.update(buf.subarray(o)), decipher.final()]) };
}

const { launchBrowser } = require('../chrome-launch');
async function browser() {
  return launchBrowser();
}

module.exports = async (ctx) => {
  const { command, args, reply, sock, from, msg } = ctx;
  const text = ctx.text || '';

  switch (command) {
    // ── MEDIA (reply video/audio) ──────────────────────────────────────────
    case 'videogif': {
      const md = await ambilMedia(ctx); if (!md || md.kind !== 'video') return reply('💡 Balas (reply) sebuah *video* dengan .videogif.'), true;
      await reply('⏳ Membuat GIF…');
      try {
        const out = await ffmpegPipe(md.buf, ['-t', '8', '-vf', 'fps=12,scale=480:-1:flags=lanczos', '-loop', '0', '-f', 'gif']);
        await sendDoc(ctx, out, 'video.gif', 'image/gif');
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'tomp3': {
      const md = await ambilMedia(ctx); if (!md || md.kind !== 'video') return reply('💡 Balas sebuah *video* dengan .tomp3.'), true;
      await reply('⏳ Ekstrak audio…');
      try {
        const out = await ffmpegPipe(md.buf, ['-vn', '-acodec', 'libmp3lame', '-b:a', '192k', '-f', 'mp3']);
        await sock.sendMessage(from, { audio: out, mimetype: 'audio/mpeg', ptt: false }, config.quotedReply ? { quoted: msg } : undefined);
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'videotrim': {
      const md = await ambilMedia(ctx); if (!md || md.kind !== 'video') return reply('💡 Balas video, contoh: .videotrim 0:05 0:20'), true;
      const start = parseTime(args[0]); const end = parseTime(args[1]);
      if (start === null || end === null) return reply('💡 Format: .videotrim <mulai> <selesai> (detik atau mm:ss)'), true;
      await reply('⏳ Memotong video…');
      try {
        const out = await ffmpegPipe(md.buf, ['-ss', start, '-to', end, '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'aac', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4']);
        await sock.sendMessage(from, { video: out, caption: `✂️ ${start}s – ${end}s`, mimetype: 'video/mp4' }, config.quotedReply ? { quoted: msg } : undefined);
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'audioinfo': {
      const md = await ambilMedia(ctx); if (!md || (md.kind !== 'audio' && md.kind !== 'video')) return reply('💡 Balas file *audio* dengan .audioinfo.'), true;
      try {
        const mm = await import('music-metadata');
        const meta = await mm.parseBuffer(md.buf, { mimeType: md.mimetype || undefined });
        const f = meta.format || {};
        const c = meta.common || {};
        await reply(
          `🎵 *INFO AUDIO*\n` +
          `┃ Judul : ${c.title || '-'}\n` +
          `┃ Artis : ${c.artist || '-'}\n` +
          `┃ Album : ${c.album || '-'}\n` +
          `┃ Durasi : ${f.duration ? Math.round(f.duration) + ' dtk' : '-'}\n` +
          `┃ Bitrate : ${f.bitrate ? Math.round(f.bitrate / 1000) + ' kbps' : '-'}\n` +
          `┃ Format : ${f.codec || f.container || '-'}\n` +
          `┃ Sample : ${f.sampleRate ? f.sampleRate + ' Hz' : '-'}`
        );
      } catch (e) { await reply(`😕 Maaf, belum berhasil baca audio: ${e.message}`); }
      return true;
    }
    case 'sticker': {
      const md = await ambilMedia(ctx); if (!md || !['image', 'video', 'sticker'].includes(md.kind)) return reply('💡 Balas gambar/video dengan .sticker.'), true;
      try {
        const { Sticker, StickerTypes } = require('wa-sticker-formatter');
        const s = new Sticker(md.buf, { pack: 'Nero MD', author: 'Nero MD', type: StickerTypes.FULL, quality: 80 });
        const out = await s.toBuffer();
        await sock.sendMessage(from, { sticker: out }, config.quotedReply ? { quoted: msg } : undefined);
      } catch (e) { await reply(`😕 Maaf, belum berhasil buat stiker: ${e.message}`); }
      return true;
    }
    case 'toimg': {
      const md = await ambilMedia(ctx); if (!md || md.kind !== 'sticker') return reply('💡 Balas sebuah *stiker* dengan .toimg.'), true;
      try {
        const sharp = require('sharp');
        const out = await sharp(md.buf).png().toBuffer();
        await sendImg(ctx, out, '✅ Stiker → gambar');
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'ocr': {
      const md = await ambilMedia(ctx); if (!md || md.kind !== 'image') return reply('💡 Balas sebuah *gambar* dengan .ocr.'), true;
      await reply('⏳ Membaca teks (OCR)…');
      try {
        const { createWorker } = require('tesseract.js');
        const worker = await createWorker(args[0] || 'eng');
        const { data } = await worker.recognize(md.buf);
        await worker.terminate();
        await reply(`📄 *HASIL OCR*\n\n${cut((data.text || '').trim() || '(tidak ada teks)')}`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil OCR: ${e.message}`); }
      return true;
    }

    // ── PDF / DOKUMEN ──────────────────────────────────────────────────────
    case 'pdfreader': {
      const md = await ambilMedia(ctx); if (!md || md.kind !== 'document') return reply('💡 Balas file *PDF* dengan .pdfreader.'), true;
      try {
        // pdf-parse v2: deep-require v1 ('pdf-parse/lib/...') diblokir exports map.
        const { PDFParse } = require('pdf-parse');
        const parser = new PDFParse({ data: new Uint8Array(md.buf) });
        try {
          const data = await parser.getText();
          await reply(`📄 *PDF: ${md.fileName}*\nHalaman: ${data.total ?? data.pages?.length ?? '-'}\n\n${cut((data.text || '').trim() || '(kosong)')}`);
        } finally {
          if (parser.destroy) await parser.destroy().catch(() => {});
        }
      } catch (e) { await reply(`😕 Maaf, belum berhasil baca PDF: ${e.message}`); }
      return true;
    }
    case 'pdfmerge': {
      const md = await ambilMedia(ctx);
      const key = from;
      const list = PDF_MERGE.get(key) || [];
      if (md && md.kind === 'document' && /pdf/i.test(md.mimetype) && !/^(done|selesai)$/i.test(args[0] || '')) {
        list.push(md.buf); PDF_MERGE.set(key, list);
        return reply(`✅ PDF ditambahkan (${list.length}). Kirim PDF lain dengan .pdfmerge, lalu *.pdfmerge done*.`), true;
      }
      if (/^(done|selesai)$/i.test(args[0] || '') || list.length) {
        if (list.length < 2) return reply('💡 Butuh minimal 2 PDF. Balas tiap PDF dengan .pdfmerge lalu .pdfmerge done.'), true;
        try {
          const { PDFDocument } = require('pdf-lib');
          const out = await PDFDocument.create();
          for (const b of list) { const d = await PDFDocument.load(b); const pages = await out.copyPages(d, d.getPageIndices()); pages.forEach((p) => out.addPage(p)); }
          const bytes = Buffer.from(await out.save());
          PDF_MERGE.delete(key);
          await sendDoc(ctx, bytes, 'merged.pdf', 'application/pdf');
        } catch (e) { await reply(`😕 Maaf, belum berhasil merge: ${e.message}`); }
        return true;
      }
      return reply('💡 Balas PDF dengan .pdfmerge (ulangi untuk tiap file), lalu .pdfmerge done.'), true;
    }
    case 'pdfsplit': {
      const md = await ambilMedia(ctx); if (!md || md.kind !== 'document') return reply('💡 Balas PDF, contoh: .pdfsplit 1-3'), true;
      try {
        const { PDFDocument } = require('pdf-lib');
        const src = await PDFDocument.load(md.buf);
        const total = src.getPageCount();
        const range = (args[0] || `1-${total}`).split('-').map(Number);
        const a = clamp(range[0] || 1, 1, total);
        const b = clamp(range[1] || a, a, total);
        const out = await PDFDocument.create();
        const idx = []; for (let i = a; i <= b; i++) idx.push(i - 1);
        const pages = await out.copyPages(src, idx); pages.forEach((p) => out.addPage(p));
        const bytes = Buffer.from(await out.save());
        await sendDoc(ctx, bytes, `split_${a}-${b}.pdf`, 'application/pdf');
      } catch (e) { await reply(`😕 Maaf, belum berhasil split: ${e.message}`); }
      return true;
    }
    case 'docx': {
      const md = await ambilMedia(ctx); if (!md || md.kind !== 'document') return reply('💡 Balas file *DOCX* dengan .docx.'), true;
      try {
        const mammoth = require('mammoth');
        const r = await mammoth.extractRawText({ buffer: md.buf });
        await reply(`📝 *DOCX: ${md.fileName}*\n\n${cut((r.value || '').trim() || '(kosong)')}`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil baca DOCX: ${e.message}`); }
      return true;
    }
    case 'excel': {
      try {
        const ExcelJS = require('exceljs');
        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet('Data');
        let rows = null;
        try { rows = JSON.parse(text); } catch {}
        if (Array.isArray(rows) && rows.length && typeof rows[0] === 'object') {
          const keys = Object.keys(rows[0]);
          ws.columns = keys.map((k) => ({ header: k, key: k, width: 20 }));
          rows.forEach((r) => ws.addRow(r));
        } else {
          ws.columns = [{ header: 'No', key: 'no', width: 8 }, { header: 'Nama', key: 'nama', width: 28 }, { header: 'Keterangan', key: 'ket', width: 40 }];
          ws.addRow({ no: 1, nama: 'Contoh', ket: 'Ganti dengan data kamu (kirim JSON array)' });
        }
        const buf = Buffer.from(await wb.xlsx.writeBuffer());
        await sendDoc(ctx, buf, 'data.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      } catch (e) { await reply(`😕 Maaf, belum berhasil buat Excel: ${e.message}`); }
      return true;
    }
    case 'zip': {
      try {
        const { ZipArchive } = await import('archiver');
        const md = await ambilMedia(ctx);
        const out = [];
        const ar = new ZipArchive({ zlib: { level: 9 } });
        const done = new Promise((res, rej) => { ar.on('data', (d) => out.push(d)); ar.on('end', res); ar.on('error', rej); });
        if (md) {
          ar.append(md.buf, { name: md.fileName || 'file.bin' });
        } else {
          const name = (args[0] || 'catatan').replace(/[^\w.-]/g, '') + '.txt';
          ar.append(text || config.botName, { name });
        }
        await ar.finalize(); await done;
        await sendDoc(ctx, Buffer.concat(out), 'arsip.zip', 'application/zip');
      } catch (e) { await reply(`😕 Maaf, belum berhasil buat ZIP: ${e.message}`); }
      return true;
    }
    case 'unzip': {
      const md = await ambilMedia(ctx); if (!md || md.kind !== 'document') return reply('💡 Balas file *ZIP* dengan .unzip.'), true;
      try {
        const unzipper = require('unzipper');
        const dir = await unzipper.Open.buffer(md.buf);
        const files = dir.files.filter((f) => f.type === 'File');
        if (!files.length) return reply('Kosong / bukan ZIP valid.'), true;
        const list = files.slice(0, 40).map((f) => `• ${f.path} (${Math.round((f.uncompressedSize || 0) / 1024)} KB)`).join('\n');
        const first = files[0];
        const data = await first.buffer();
        await sock.sendMessage(from, {
          document: data,
          fileName: first.path.split('/').pop() || 'file',
          mimetype: 'application/octet-stream',
          caption: `📦 *Isi ZIP (${files.length} file)*\n${list}`,
        }, config.quotedReply ? { quoted: msg } : undefined);
      } catch (e) { await reply(`😕 Maaf, belum berhasil ekstrak: ${e.message}`); }
      return true;
    }

    // ── WEB / JARINGAN ─────────────────────────────────────────────────────
    case 'webshot': {
      const url = (args[0] || '').startsWith('http') ? args[0] : null;
      if (!url) return reply('💡 Contoh: .webshot https://example.com'), true;
      await reply('⏳ Mengambil screenshot…');
      try {
        const b = await browser(); const p = await b.newPage();
        try {
          await p.setViewport({ width: 1280, height: 900 });
          await p.goto(url, { waitUntil: 'networkidle2', timeout: 45000 });
          const buf = await p.screenshot({ type: 'png', fullPage: true });
          await sendImg(ctx, buf, `📸 ${url}`);
        } finally { await p.close().catch(() => {}); }
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'linkpreview': {
      const url = (args[0] || '').startsWith('http') ? args[0] : null;
      if (!url) return reply('💡 Contoh: .linkpreview https://example.com'), true;
      try {
        const { getLinkPreview } = require('link-preview-js');
        const d = await getLinkPreview(url, { timeout: 15000, headers: { 'user-agent': 'Mozilla/5.0' } });
        const img = Array.isArray(d.images) ? d.images[0] : d.images;
        const txt = `🔗 *LINK PREVIEW*\n┃ Judul : ${d.title || '-'}\n┃ Situs : ${d.siteName || '-'}\n┃ URL : ${d.url || url}\n┃ Deskripsi : ${d.description || '-'}`;
        if (img) { try { const r = await fetch(img, { signal: AbortSignal.timeout(8000) }); if (r.ok) return sendImg(ctx, Buffer.from(await r.arrayBuffer()), txt); } catch {} }
        return reply(txt), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil preview: ${e.message}`), true; }
    }
    case 'dns': {
      const dom = (args[0] || '').replace(/^https?:\/\//, '').split('/')[0];
      if (!dom) return reply('💡 Contoh: .dns example.com'), true;
      const get = async (fn) => { try { return await fn(); } catch { return null; } };
      const A = await get(() => dns.resolve4(dom));
      const AAAA = await get(() => dns.resolve6(dom));
      const MX = await get(() => dns.resolveMx(dom));
      const NS = await get(() => dns.resolveNs(dom));
      const TXT = await get(() => dns.resolveTxt(dom));
      await reply(
        `🌐 *DNS ${dom}*\n` +
        `┃ A : ${A ? A.join(', ') : '-'}\n` +
        `┃ AAAA : ${AAAA ? AAAA.join(', ') : '-'}\n` +
        `┃ NS : ${NS ? NS.join(', ') : '-'}\n` +
        `┃ MX : ${MX ? MX.map((m) => `${m.priority} ${m.exchange}`).join(', ') : '-'}\n` +
        `┃ TXT : ${TXT ? cut(TXT.map((t) => t.join('')).join(' | '), 500) : '-'}`
      );
      return true;
    }
    case 'whois': {
      const dom = (args[0] || '').replace(/^https?:\/\//, '').split('/')[0];
      if (!dom) return reply('💡 Contoh: .whois example.com'), true;
      try {
        const whois = require('whois-json');
        const d = await whois(dom);
        const pick = ['domainName', 'registrar', 'creationDate', 'updatedDate', 'expirationDate', 'nameServers', 'status'];
        const lines = pick.map((k) => `┃ ${k} : ${Array.isArray(d[k]) ? d[k].join(', ') : (d[k] || '-')}`).join('\n');
        await reply(`🔎 *WHOIS ${dom}*\n${lines}`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil whois: ${e.message}`); }
      return true;
    }

    // ── GENERATOR ──────────────────────────────────────────────────────────
    case 'uuid': {
      const { v4 } = await import('uuid');
      await reply(`🆔 *UUID v4*\n\`${v4()}\``);
      return true;
    }
    case 'json': {
      if (!text) return reply('💡 Contoh: .json {"a":1, b:2}');
      try {
        const json5 = require('json5');
        const obj = json5.parse(text);
        await reply(`🧾 *JSON rapi*\n\`\`\`\n${cut(JSON.stringify(obj, null, 2), 3000)}\n\`\`\``);
      } catch (e) { await reply(`😕 JSON tidak valid: ${e.message}`); }
      return true;
    }
    case 'passwordgen': {
      const len = clamp(parseInt(args[0], 10) || 16, 6, 64);
      const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?';
      let out = '';
      for (let i = 0; i < len; i++) out += charset[crypto.randomInt(0, charset.length)];
      await reply(`🔐 *Password (${len})*\n\`${out}\``);
      return true;
    }
    case 'qr': {
      if (!text) return reply('💡 Contoh: .qr https://example.com');
      try {
        const QRCode = require('qrcode');
        const buf = await QRCode.toBuffer(text, { width: 640, margin: 2 });
        await sendImg(ctx, buf, `🔳 QR: ${cut(text, 80)}`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'barcode': {
      if (!text) return reply('💡 Contoh: .barcode 1234567890');
      try {
        const bwipjs = require('bwip-js');
        const buf = await bwipjs.toBuffer({ bcid: 'code128', text, scale: 3, height: 12, includetext: true, textxalign: 'center' });
        await sendImg(ctx, buf, `📊 Barcode: ${cut(text, 60)}`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'meme': {
      const tpl = (args[0] || '').trim();
      if (!tpl) return reply(`💡 Contoh: *${config.prefix}meme drake Atas|Bawah*\n\nKetik *${config.prefix}memelist* untuk daftar template populer.`), true;
      const rest = args.slice(1).join(' ');
      const parts = rest.split('|');
      const top = encodeURIComponent((parts[0] || '_').trim()).replace(/%20/g, '_');
      const bottom = encodeURIComponent((parts[1] || '_').trim()).replace(/%20/g, '_');
      const url = `https://api.memegen.link/images/${encodeURIComponent(tpl)}/${top}/${bottom}.png`;
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
        if (!r.ok) return reply(`😕 Template *${tpl}* tidak ada. Ketik *${config.prefix}memelist* untuk lihat daftar yang tersedia.`), true;
        await sendImg(ctx, Buffer.from(await r.arrayBuffer()), `😂 ${tpl}`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }

    case 'memelist': {
      const popular = [
        ['drake', 'Drakeposting (2 baris)'],
        ['db', 'Distracted Boyfriend (3 baris)'],
        ['dg', 'Distracted Girlfriend (3 baris)'],
        ['spongebob', 'Mocking Spongebob (2 baris)'],
        ['woman-cat', 'Woman Yelling at Cat (2 baris)'],
        ['gb', 'Galaxy Brain (4 baris)'],
        ['success', 'Success Kid (2 baris)'],
        ['fine', 'This is Fine (2 baris)'],
        ['cryingfloor', 'Crying on Floor (2 baris)'],
        ['panik-kalm-panik', 'Panik Kalm Panik (3 baris)'],
        ['pigeon', 'Is This a Pigeon? (3 baris)'],
        ['doge', 'Doge (2 baris)'],
        ['grumpycat', 'Grumpy Cat (2 baris)'],
        ['yuno', 'Y U NO Guy (2 baris)'],
        ['joker', 'It\'s Simple, Kill the Batman (2 baris)'],
        ['mouth', 'Woman Holding Dog Mouth (2 baris)'],
      ];
      const lines = popular.map(([id, name]) => `┃ • ${id} — ${name}`);
      return reply([
        `╭━━〔 😂 *MEME TEMPLATE POPULER* 〕━━⬣`,
        lines.join('\n'),
        `╰━━━━━━━━━━━━━━━━━━⬣`,
        '',
        `📝 Format: *${config.prefix}meme <id> Atas|Bawah*`,
        `Contoh: *${config.prefix}meme drake Mau tidur|Mau main HP*`,
        `📋 Total di API: 209+ template (https://api.memegen.link/templates/)`,
      ].join('\n')), true;
    }

    case 'smeme': {
      const parts = args.join(' ').split('|');
      const top = encodeURIComponent((parts[0] || '_').trim()).replace(/%20/g, '_');
      const bottom = encodeURIComponent((parts[1] || '_').trim()).replace(/%20/g, '_');

      let bgUrl = (parts[2] || '').trim();
      if (!bgUrl) {
        // Tidak ada URL -> pakai gambar yang dibalas (reply).
        const target = getMediaTarget(ctx.msg, ctx.from);
        const m = target.message || {};
        if (!m.imageMessage) {
          return reply(`💡 Format: *${config.prefix}smeme Atas|Bawah* sambil *reply (balas) gambar*,\natau *${config.prefix}smeme Atas|Bawah|https://linkgambar.jpg*`), true;
        }
        await reply('⏳ Mengunggah gambar…');
        const buf = await downloadMedia(ctx.sock, target);
        bgUrl = await uploadLitterbox(buf, 'smeme.png');
      }

      // Validasi background bisa diakses
      try {
        const br = await fetch(bgUrl, { signal: AbortSignal.timeout(15000) });
        if (!br.ok) return reply(`😕 Maaf, belum berhasil mengambil background: HTTP ${br.status}`), true;
      } catch (e) { return reply(`😕 Background tidak bisa diakses: ${e.message}`), true; }

      try {
        const memeUrl = `https://api.memegen.link/images/custom/${top}/${bottom}.png?background=${encodeURIComponent(bgUrl)}`;
        const r = await fetch(memeUrl, { signal: AbortSignal.timeout(25000) });
        const buf = Buffer.from(await r.arrayBuffer());
        const hex = buf.subarray(0, 4).toString('hex');
        const isPng = hex.startsWith('89504e47');
        if (!r.ok || !isPng || buf.length < 1000) {
          return reply(`😕 Maaf, belum berhasil membuat meme stiker (status ${r.status}). Pastikan background berupa gambar yang bisa diakses publik.`), true;
        }

        const { Sticker, StickerTypes } = require('wa-sticker-formatter');
        const s = new Sticker(buf, { pack: 'Nero MD', author: 'Nero MD', type: StickerTypes.FULL, quality: 80 });
        const out = await s.toBuffer();
        await sock.sendMessage(from, { sticker: out }, config.quotedReply ? { quoted: ctx.msg } : undefined);
      } catch (e) {
        await reply(`😕 Maaf, belum berhasil: ${e.message}`);
      }
      return true;
    }

    case 'enc': {
      const md = await ambilMedia(ctx);
      if (!md) return reply(`💡 Balas (reply) sebuah *file* dengan *${config.prefix}enc <password>* (atau tanpa password → bot buatkan).`), true;
      let pass = args.join(' ').trim();
      let generated = false;
      if (!pass) { pass = randPass(28); generated = true; }
      try {
        const enc = encryptBuf(md.buf, pass, md.fileName || 'file.bin');
        await sock.sendMessage(from, {
          document: enc,
          fileName: (md.fileName || 'file') + '.enc',
          mimetype: 'application/octet-stream',
          caption: generated
            ? `🔐 *Terenkripsi* (AES-256-GCM + scrypt)\n🔑 Password (SIMPAN, tak bisa dipulihkan):\n\`${pass}\``
            : '🔐 *Terenkripsi* (AES-256-GCM + scrypt). Simpan passwordnya!',
        }, config.quotedReply ? { quoted: msg } : undefined);
      } catch (e) { await reply(`😕 Maaf, belum berhasil enkripsi: ${e.message}`); }
      return true;
    }
    case 'dec': {
      const md = await ambilMedia(ctx);
      if (!md) return reply(`💡 Balas file *.enc* dengan *${config.prefix}dec <password>*.`), true;
      const pass = args.join(' ').trim();
      if (!pass) return reply(`💡 Password wajib: *${config.prefix}dec <password>*`), true;
      try {
        const { name, data } = decryptBuf(md.buf, pass);
        await sendDoc(ctx, data, name || 'hasil', 'application/octet-stream');
      } catch (e) { await reply(`😕 Maaf, belum berhasil dekripsi (password salah / file rusak): ${e.message}`); }
      return true;
    }

    // ── HD UPSCALE (Real-ESRGAN lokal, tanpa API key) ──────────────────────
    case 'hdfoto': {
      const scale = /^4$/.test((args[0] || '').trim()) ? 4 : 2;
      const hdCost = ctx.creditCost || (scale === 4 ? 5 : 3);
      const md = await ambilMedia(ctx);
      if (!md || md.kind !== 'image') return reply(`💡 Balas (reply) sebuah *gambar* dengan *${config.prefix}hdfoto [2|4]*. (2x=3 ✦, 4x=5 ✦)`), true;
      const up = require('../upscale');
      if (!up.modelReady()) return reply('😕 Model HD (Real-ESRGAN) belum terpasang.'), true;
      try {
        const sharp = require('sharp');
        const meta = await sharp(md.buf).rotate().metadata();
        const px = (meta.width || 0) * (meta.height || 0);
        if (!px) return reply('😕 Maaf, belum berhasil membaca dimensi gambar.'), true;
        if (px > HDFOTO_MAX_PIXELS) {
          return reply([`💡 Gambar terlalu besar (${(px / 1e6).toFixed(1)} MP).`, `Batas ${(HDFOTO_MAX_PIXELS / 1e6).toFixed(1)} MP — kirim versi lebih kecil dulu.`].join(String.fromCharCode(10))), true;
        }
        const est = up.estimateSeconds(meta.width, meta.height, scale);
        const prog = await startProgress(ctx, `⏳ HD Foto ${scale}x (~${est}s)… 0% • -${hdCost} ✦`);
        const t0 = Date.now();
        const r = await up.upscaleImage(md.buf, {
          scale, format: 'png',
          onProgress: (p) => prog(`⏳ HD Foto ${scale}x (~${est}s)… ${Math.round(p * 100)}% • -${hdCost} ✦`),
        });
        const dur = ((Date.now() - t0) / 1000).toFixed(1);
        const cap = `✅ *HD Foto* ${r.width}x${r.height} (${scale}x) • ${dur}s • -${hdCost} ✦`;
        await prog(`✅ HD Foto selesai (${dur}s)`, true);
        if (r.buffer.length > 9e6 || r.width > 4096 || r.height > 4096) {
          await sendDoc(ctx, r.buffer, `hdfoto_${r.width}x${r.height}.png`, 'image/png');
        } else {
          await sendImg(ctx, r.buffer, cap);
        }
      } catch (e) { await reply(`😕 Maaf, belum berhasil upscale foto: ${e.message}`); }
      return true;
    }
    case 'hdvid': {
      const md = await ambilMedia(ctx);
      if (!md || md.kind !== 'video') return reply(`💡 Balas (reply) sebuah *video* dengan *${config.prefix}hdvid [2|4] [durasi_dtk] [fps]*. (2x=10 ✦, 4x=15 ✦)`), true;
      const up = require('../upscale');
      if (!up.modelReady()) return reply('😕 Model HD (Real-ESRGAN) belum terpasang.'), true;
      const fs = require('node:fs');
      const os = require('node:os');
      const path = require('node:path');
      const { spawn } = require('node:child_process');
      const scale = /^4$/.test((args[0] || '').trim()) ? 4 : 2;
      const hdVidCost = ctx.creditCost || (scale === 4 ? 15 : 10);
      const maxDur = clamp(parseFloat(args[1]) || HDVID_MAX_DUR, 1, 15);
      let fps = clamp(parseInt(args[2], 10) || HDVID_FPS, 4, 24);

      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hdvid-'));
      const inFile = path.join(dir, 'in.mp4');
      const outFile = path.join(dir, 'out.mp4');
      const runFf = (a) => new Promise((res, rej) => {
        const p = spawn('ffmpeg', a);
        let err = '';
        p.stderr.on('data', (d) => (err += d));
        p.on('error', rej);
        p.on('close', (c) => (c === 0 ? res() : rej(new Error(err.slice(-220) || 'ffmpeg gagal'))));
      });
      let prog = null;
      try {
        fs.writeFileSync(inFile, md.buf);
        const info = await up.probe(inFile);
        const dur = Math.min(info.duration || maxDur, maxDur);
        let frames = Math.max(1, Math.round(dur * fps));
        if (frames > HDVID_MAX_FRAMES) { frames = HDVID_MAX_FRAMES; fps = Math.max(4, Math.floor(frames / dur)); }
        // kecilkan frame kalau terlalu besar (biar waktu wajar)
        const curPix = (info.width || 0) * (info.height || 0);
        const ds = curPix > HDVID_FRAME_PIXELS ? Math.sqrt(HDVID_FRAME_PIXELS / curPix) : 1;
        const fw = Math.max(2, Math.round((info.width || 320) * ds / 2) * 2);
        const fh = Math.max(2, Math.round((info.height || 240) * ds / 2) * 2);
        const outW = fw * scale, outH = fh * scale;
        const estPer = up.estimateSeconds(fw, fh, 4);
        const estTotal = Math.round(estPer * frames);

        prog = await startProgress(ctx, `⏳ HD Video ${scale}x • ${frames} frame (~${estTotal}s)… • -${hdVidCost} ✦\nMengekstrak frame…`);
        // 1) ekstrak frame
        await runFf(['-y', '-loglevel', 'error', '-i', inFile, '-t', String(dur),
          '-vf', `fps=${fps},scale=${fw}:${fh}:flags=lanczos`, '-frames:v', String(frames),
          path.join(dir, 'f_%05d.jpg')]);
        const files = fs.readdirSync(dir).filter((f) => f.startsWith('f_') && f.endsWith('.jpg')).sort();
        if (!files.length) throw new Error('tidak ada frame yang bisa diekstrak');

        // 2) upscale tiap frame
        const t0 = Date.now();
        for (let i = 0; i < files.length; i++) {
          const sharp = require('sharp');
          const raw = await sharp(path.join(dir, files[i])).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
          const r = await up.upscaleRGB(raw.data, raw.info.width, raw.info.height, { scale });
          await sharp(r.data, { raw: { width: r.width, height: r.height, channels: 3 } })
            .jpeg({ quality: 92 }).toFile(path.join(dir, files[i]));
          const el = ((Date.now() - t0) / 1000).toFixed(0);
          prog(`⏳ HD Video ${scale}x • frame ${i + 1}/${files.length}\n${outW}x${outH} • ${el}s`, i + 1 === files.length);
        }

        // 3) rangkai + audio
        await runFf(['-y', '-loglevel', 'error', '-framerate', String(fps),
          '-i', path.join(dir, 'f_%05d.jpg'), '-i', inFile,
          '-map', '0:v', '-map', '1:a?', '-t', String(files.length / fps),
          '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'veryfast',
          '-c:a', 'aac', '-shortest', '-movflags', '+faststart', outFile]);
        const out = fs.readFileSync(outFile);
        const dur2 = ((Date.now() - t0) / 1000).toFixed(1);
        await prog(`✅ HD Video selesai (${dur2}s)`, true);
        const cap = `✅ *HD Video* ${outW}x${outH} (${scale}x) • ${(out.length / 1048576).toFixed(1)} MB • -${hdVidCost} ✦`;
        if (out.length > 15e6) await sendDoc(ctx, out, `hdvid_${outW}x${outH}.mp4`, 'video/mp4');
        else await sock.sendMessage(from, { video: out, mimetype: 'video/mp4', caption: cap }, config.quotedReply ? { quoted: msg } : undefined);
      } catch (e) {
        if (prog) await prog(`😕 Maaf, belum berhasil HD Video: ${e.message}`, true);
        else await reply(`😕 Maaf, belum berhasil HD video: ${e.message}`);
      } finally {
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
      }
      return true;
    }

    // ── SWHD: kirim foto/video ke status WhatsApp (khusus owner) ──────────
    case 'swhd': {
      if (!ctx.isOwner) return reply('🔒 Perintah ini khusus owner bot.'), true;
      const md = await ambilMedia(ctx);
      if (!md) return reply(`💡 Balas (reply) sebuah *foto* atau *video* dengan *${config.prefix}swhd*.`), true;
      const statusHd = require('../status-hd');
      try {
        const target = getMediaTarget(ctx.msg, ctx.from);
        const m = target.message || {};
        const origCaption = (m.imageMessage && m.imageMessage.caption) || (m.videoMessage && m.videoMessage.caption) || '';
        const caption = String(ctx.text || '').trim() || String(origCaption).trim();
        await reply('⏳ Menyiapkan media status HD…');
        const prepared = await statusHd.prepareMedia({ buf: md.buf, kind: md.kind, mimetype: md.mimetype, fileName: md.fileName });
        await statusHd.postStatus(sock, prepared, caption);
        await reply('✅ Berhasil mengirim status WhatsApp dengan kualitas HD');
      } catch (e) {
        await reply(`😕 Maaf, belum berhasil SWHD: ${String((e && e.message) || e).slice(0, 260)}`);
      }
      return true;
    }

    // ── LIVE PHOTO: reply video → Live/Motion Photo (cover + video) ────────
    case 'livephoto':
    case 'photolive': {
      const target = getMediaTarget(ctx.msg, ctx.from);
      const qm = target.message || {};
      const isVideo = !!qm.videoMessage || (!!qm.documentMessage && /^video\//i.test(String(qm.documentMessage.mimetype || '')));
      if (!isVideo) return reply('Reply video dengan .livephoto'), true;
      const vm = qm.videoMessage || qm.documentMessage || {};
      if (Number(vm.seconds || 0) > 15) return reply('Maksimal video 15 detik'), true;
      try { await sock.sendMessage(from, { react: { text: '⏳', key: msg.key } }); } catch {}
      try {
        const lp = require('../livephoto');
        const buf = await downloadMedia(sock, target);
        const prepared = await lp.prepareLivePhoto({
          buf,
          mimetype: vm.mimetype || 'video/mp4',
          fileName: vm.fileName || '',
          seconds: vm.seconds,
        });
        await lp.sendLivePhoto(sock, from, prepared);
      } catch (e) {
        console.error('[livephoto] gagal:', (e && e.stack) || e);
        if (e && e.code === 'MAX_DURATION') return reply('Maksimal video 15 detik'), true;
        return reply('Gagal membuat foto live'), true;
      }
      return true;
    }

    // ── GFX ANIME 1: reply foto → latar belakang GFX Anime MLBB ─────────────
    case 'gfxanime1':
    case 'gfxanime': {
      const target = getMediaTarget(ctx.msg, ctx.from);
      const m = target.message || {};
      const isImg = !!m.imageMessage || (!!m.documentMessage && /^image\//i.test(String(m.documentMessage.mimetype || '')));
      if (!isImg) return reply(`Belum ada foto latarnya nih 😊\nTinggal balas foto yang mau dipakai, lalu ketik *${config.prefix}gfxanime1* ya~`), true;
      await reply('Sebentar ya, lagi cantikin GFX-nya ✨');
      try {
        const buf = await downloadMedia(sock, target);
        const r = await require('../gfx-anime').renderGfxAnime1({ background: buf });
        await sock.sendMessage(from, {
          video: r.buffer,
          mimetype: 'video/mp4',
          caption: '✨ *GFX ANIME*\nLatar dari foto kamu~',
        }, config.quotedReply ? { quoted: msg } : undefined);
      } catch (e) {
        console.error('[gfxanime1] gagal:', (e && e.stack) || e);
        await reply('Ups, belum berhasil bikin GFX-nya 🙏 Coba pakai foto lain atau ulangi sebentar ya.');
      }
      return true;
    }

    default:
      return false;
  }
};

module.exports.encryptBuf = encryptBuf;
module.exports.decryptBuf = decryptBuf;