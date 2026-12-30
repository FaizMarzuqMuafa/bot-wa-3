// Kategori CONVERT: konversi media/dokumen/gambar/teks (46 perintah di menu).
// Perintah yang sudah ada sebelumnya memakai nama lain dirutekan lewat ALIASES
// di lib/menu.js: tosticker->sticker, toimage->toimg, togif->videogif,
// toaudio->tomp3, toqr->qr, stickerinfo->getexif, upscale->hdfoto.
// File ini menangani sisanya dan berjalan SEBELUM tools/sticker supaya
// .tomp3 menerima audio juga, dan .crop/.flip/.rotate mengembalikan GAMBAR
// untuk input gambar (khusus input stiker tetap jadi stiker, seperti dulu).
const { spawn } = require('node:child_process');
const sharp = require('sharp');
const config = require('../../config');
const { getMediaTarget, downloadMedia, ffmpegPipe } = require('../utils');

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const cut = (s, n = 3500) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n) + '\n… (dipotong)' : s; };
const fmtSize = (n) => (n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const MIME_BY_FORMAT = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', tiff: 'image/tiff' };

async function ambilMedia(ctx) {
  const target = getMediaTarget(ctx.msg, ctx.from);
  const m = target.message || {};
  const kind = m.imageMessage ? 'image' : m.videoMessage ? 'video' : m.audioMessage ? 'audio' : m.documentMessage ? 'document' : m.stickerMessage ? 'sticker' : null;
  if (!kind) return null;
  const buf = await downloadMedia(ctx.sock, target);
  const doc = m.documentMessage || {};
  return { buf, kind, fileName: doc.fileName || `${kind}.bin`, mimetype: doc.mimetype || '' };
}
const isDocImage = (md) => md && md.kind === 'document' && /^image\//i.test(md.mimetype);
const isImageLike = (md) => md && (md.kind === 'image' || md.kind === 'sticker' || isDocImage(md));
const isAudioLike = (md) => md && (md.kind === 'audio' || md.kind === 'video' || (md.kind === 'document' && /audio|video/i.test(md.mimetype)));

function sendDoc(ctx, buf, fileName, mimetype) {
  return ctx.sock.sendMessage(ctx.from, { document: buf, fileName, mimetype }, config.quotedReply ? { quoted: ctx.msg } : undefined);
}
function sendImg(ctx, buf, caption) {
  return ctx.sock.sendMessage(ctx.from, { image: buf, caption }, config.quotedReply ? { quoted: ctx.msg } : undefined);
}
async function sendStickerBuf(ctx, buf) {
  const { Sticker, StickerTypes } = require('wa-sticker-formatter');
  const s = new Sticker(buf, { pack: 'Nero MD', author: 'Nero MD', type: StickerTypes.FULL, quality: 80 });
  const out = await s.toBuffer();
  return ctx.sock.sendMessage(ctx.from, { sticker: out }, config.quotedReply ? { quoted: ctx.msg } : undefined);
}
async function sendAsEdited(ctx, md, pngBuf, caption) {
  // Input stiker -> stiker hasil edit (perilaku lama MENU STICKER);
  // input gambar -> gambar hasil edit (perilaku CONVERT).
  if (md.kind === 'sticker') return sendStickerBuf(ctx, pngBuf);
  return sendImg(ctx, pngBuf, caption);
}

function sniffType(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { ext: 'png', mime: 'image/png', kind: 'image' };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg', kind: 'image' };
  if (buf.length >= 6 && buf.subarray(0, 4).toString() === 'GIF8') return { ext: 'gif', mime: 'image/gif', kind: 'image' };
  if (buf.length >= 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return { ext: 'webp', mime: 'image/webp', kind: 'image' };
  if (buf.length >= 12 && buf.subarray(4, 8).toString() === 'ftyp') return { ext: 'mp4', mime: 'video/mp4', kind: 'video' };
  if (buf.length >= 5 && buf.subarray(0, 5).toString() === '%PDF-') return { ext: 'pdf', mime: 'application/pdf', kind: 'document' };
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b) return { ext: 'zip', mime: 'application/zip', kind: 'document' };
  if (buf.length >= 12 && buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WAVE') return { ext: 'wav', mime: 'audio/wav', kind: 'audio' };
  if (buf.length >= 4 && buf.subarray(0, 4).toString() === 'OggS') return { ext: 'ogg', mime: 'audio/ogg', kind: 'audio' };
  if (buf.length >= 3 && (buf.subarray(0, 3).toString() === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0))) return { ext: 'mp3', mime: 'audio/mpeg', kind: 'audio' };
  return { ext: 'bin', mime: 'application/octet-stream', kind: 'document' };
}

// ── Ekstraksi teks dari dokumen/gambar ──────────────────────────────────────
async function pdfText(buf) {
  // pdf-parse v2: API kelas PDFParse (deep-require v1 diblokir exports map).
  const { PDFParse } = require('pdf-parse');
  const parser = new PDFParse({ data: new Uint8Array(buf) });
  try {
    const [t, infoRes] = await Promise.all([parser.getText(), parser.getInfo().catch(() => null)]);
    const text = (t.text || '').replace(/^-- \d+ of \d+ --\s*$/gm, '').trim();
    return { text, pages: t.total ?? (t.pages ? t.pages.length : 0), info: (infoRes && infoRes.info) || {} };
  } finally {
    if (parser.destroy) await parser.destroy().catch(() => {});
  }
}
async function docxText(buf) {
  const mammoth = require('mammoth');
  const r = await mammoth.extractRawText({ buffer: buf });
  return { text: (r.value || '').trim() };
}
async function extractTextFromMd(md) {
  if (md.kind === 'document') {
    const name = (md.fileName || '').toLowerCase();
    if (/pdf/i.test(md.mimetype) || name.endsWith('.pdf')) return pdfText(md.buf);
    if (/word|docx/i.test(md.mimetype) || name.endsWith('.docx')) return docxText(md.buf);
    if (/text|csv|plain/i.test(md.mimetype) || /\.(txt|csv|md|json)$/i.test(name)) {
      return { text: md.buf.toString('utf8').trim() };
    }
    if (/spreadsheet|excel|xlsx/i.test(md.mimetype) || name.endsWith('.xlsx')) {
      const ExcelJS = require('exceljs');
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(md.buf);
      const ws = wb.worksheets[0];
      const lines = [];
      if (ws) ws.eachRow((row) => lines.push(row.values.slice(1).map((v) => (v == null ? '' : String(v.text ?? v))).join('\t')));
      return { text: lines.join('\n') };
    }
    throw new Error('format dokumen tidak didukung (pakai PDF/DOCX/TXT/XLSX)');
  }
  if (isImageLike(md)) {
    const { createWorker } = require('tesseract.js');
    const worker = await createWorker('eng');
    try {
      const { data } = await worker.recognize(md.buf);
      return { text: (data.text || '').trim(), ocr: true };
    } finally { await worker.terminate().catch(() => {}); }
  }
  throw new Error('balas dokumen/gambar terlebih dahulu');
}
// Teks sumber: media yang dibalas > argumen > teks pesan yang dikutip.
async function sourceText(ctx, md) {
  if (md && (md.kind === 'document' || isImageLike(md))) {
    try { const r = await extractTextFromMd(md); if (r.text) return r.text; } catch {}
  }
  const t = String(ctx.text || '').trim() || String(ctx.quotedText || '').trim();
  return t || null;
}

// ── Pembuat dokumen ─────────────────────────────────────────────────────────
function wrapLines(text, maxChars = 92) {
  const out = [];
  for (const para of String(text || '').split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let line = '';
    for (const w of words) {
      if ((line + ' ' + w).trim().length > maxChars && line) { out.push(line); line = w; }
      else line = (line + ' ' + w).trim();
    }
    if (line) out.push(line);
  }
  return out;
}
async function makeTextPdf(text) {
  const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
  const cleanText = String(text || '').replace(/[^\x09\x0A\x20-\x7E\xA0-\xFF]/g, '');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const W = 595, H = 842, margin = 48, size = 11, lh = 15;
  const lines = wrapLines(cleanText, 92);
  const perPage = Math.floor((H - margin * 2) / lh);
  for (let i = 0; i < Math.max(1, Math.ceil(lines.length / perPage)); i++) {
    const page = doc.addPage([W, H]);
    lines.slice(i * perPage, (i + 1) * perPage).forEach((ln, j) => {
      page.drawText(ln, { x: margin, y: H - margin - j * lh, size, font, color: rgb(0.1, 0.1, 0.12) });
    });
  }
  return Buffer.from(await doc.save());
}
async function makeImagePdf(imgBuf) {
  const { PDFDocument } = require('pdf-lib');
  let jpg;
  try { jpg = await sharp(imgBuf).flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer(); }
  catch { jpg = await sharp(imgBuf).png().toBuffer(); }
  const meta = await sharp(jpg).metadata();
  const doc = await PDFDocument.create();
  const img = meta.format === 'jpeg' ? await doc.embedJpg(jpg) : await doc.embedPng(jpg);
  const maxW = 595, maxH = 842;
  const scale = Math.min(maxW / meta.width, maxH / meta.height, 1);
  const page = doc.addPage([meta.width * scale || maxW, meta.height * scale || maxH]);
  page.drawImage(img, { x: 0, y: 0, width: meta.width * scale, height: meta.height * scale });
  return Buffer.from(await doc.save());
}
async function makeDocx(text) {
  const { Document, Packer, Paragraph, TextRun } = require('docx');
  const paras = String(text || '').split(/\r?\n/).map((l) => new Paragraph({ children: [new TextRun(l || ' ')] }));
  const doc = new Document({ sections: [{ children: paras.length ? paras : [new Paragraph('')] }] });
  return Packer.toBuffer(doc);
}
async function makePptx(text) {
  const PptxGenJS = require('pptxgenjs');
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  const lines = String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const title = (lines[0] || 'Presentasi').slice(0, 90);
  const body = lines.slice(1);
  const s0 = pptx.addSlide();
  s0.background = { color: '1F2937' };
  s0.addText(title, { x: 0.7, y: 2.2, w: 11.9, h: 1.6, fontSize: 40, bold: true, color: 'FFFFFF', align: 'center' });
  if (body[0]) s0.addText(body[0].slice(0, 160), { x: 0.7, y: 4.1, w: 11.9, h: 0.9, fontSize: 20, color: 'D1D5DB', align: 'center' });
  const chunk = 6;
  for (let i = 0; i < body.length; i += chunk) {
    const items = body.slice(i, i + chunk).map((t) => ({ text: t.slice(0, 180) }));
    const slide = pptx.addSlide();
    slide.background = { color: 'F8FAFC' };
    slide.addText(items, { x: 0.7, y: 0.6, w: 11.9, h: 6.2, fontSize: 22, color: '111827', valign: 'top', bullet: true, lineSpacingMultiple: 1.3 });
  }
  if (!body.length) {
    const s1 = pptx.addSlide();
    s1.addText('Tidak ada isi', { x: 0.7, y: 2.5, w: 11.9, h: 1, fontSize: 32, align: 'center' });
  }
  pptx.title = title;
  return pptx.write({ outputType: 'nodebuffer' });
}
function parseTable(text) {
  let parsed = null;
  try { parsed = JSON.parse(String(text)); } catch {}
  if (Array.isArray(parsed) && parsed.length) {
    if (parsed.every((r) => Array.isArray(r))) return { rows: parsed.map((r) => r.map((c) => String(c ?? ''))) };
    if (typeof parsed[0] === 'object' && parsed[0] !== null) {
      const keys = Object.keys(parsed[0]);
      return { rows: [keys, ...parsed.map((r) => keys.map((k) => String(r[k] ?? '')))] };
    }
  }
  const lines = String(text || '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (!lines.length) return { rows: [] };
  const delim = lines[0].includes('\t') ? '\t' : (lines[0].split(';').length > lines[0].split(',').length ? ';' : ',');
  return { rows: lines.map((l) => l.split(delim).map((c) => c.trim())) };
}
async function makeXlsx(rows) {
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Data');
  rows.forEach((r) => ws.addRow(r));
  ws.columns.forEach((c) => { c.width = 20; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function tableToCsv(rows) { return rows.map((r) => r.map(csvCell).join(',')).join('\n'); }
async function xlsxToCsv(buf) {
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  const rows = [];
  if (ws) ws.eachRow((row) => rows.push(row.values.slice(1).map((v) => {
    if (v == null) return '';
    if (typeof v === 'object') return String(v.text ?? v.result ?? '');
    return String(v);
  })));
  return tableToCsv(rows);
}

// ── Konversi audio (ffmpeg) ─────────────────────────────────────────────────
async function convertAudio(ctx, md, fmt) {
  const jobs = {
    mp3: { args: ['-vn', '-acodec', 'libmp3lame', '-b:a', '192k', '-f', 'mp3'], file: 'audio.mp3', mime: 'audio/mpeg' },
    wav: { args: ['-vn', '-acodec', 'pcm_s16le', '-f', 'wav'], file: 'audio.wav', mime: 'audio/wav' },
    ogg: { args: ['-vn', '-acodec', 'libopus', '-b:a', '64k', '-application', 'voip', '-f', 'ogg'], file: 'audio.ogg', mime: 'audio/ogg; codecs=opus' },
    m4a: { args: ['-vn', '-acodec', 'aac', '-b:a', '192k', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4'], file: 'audio.m4a', mime: 'audio/mp4' },
  };
  const job = jobs[fmt];
  const out = await ffmpegPipe(md.buf, job.args);
  if (fmt === 'ogg') {
    await ctx.sock.sendMessage(ctx.from, { audio: out, mimetype: job.mime, ptt: true }, config.quotedReply ? { quoted: ctx.msg } : undefined);
  } else {
    await ctx.sock.sendMessage(ctx.from, { audio: out, mimetype: job.mime, ptt: false }, config.quotedReply ? { quoted: ctx.msg } : undefined);
  }
  return out.length;
}
async function mediaToMp4(ctx, md) {
  // Output MP4 wajib fragmented: muxer mp4 biasa butuh seek (pipe tidak bisa).
  // Stiker WebP animasi tidak ter-decode ffmpeg dengan benar -> lewat GIF via sharp dulu.
  let inputBuf = md.buf;
  if (md.kind === 'sticker') inputBuf = await sharp(md.buf, { animated: true }).gif().toBuffer();
  const out = await ffmpegPipe(inputBuf, ['-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4']);
  await ctx.sock.sendMessage(ctx.from, { video: out, mimetype: 'video/mp4', caption: '✅ Berhasil dikonversi ke MP4' }, config.quotedReply ? { quoted: ctx.msg } : undefined);
  return out.length;
}

// ── Konversi format gambar (sharp) ──────────────────────────────────────────
async function imageToFormat(ctx, md, fmt) {
  const meta = await sharp(md.buf).metadata().catch(() => ({}));
  const animated = (meta.pages || 1) > 1;
  const base = sharp(md.buf, animated && fmt === 'webp' ? { animated: true } : {});
  let out; let file; let mime; let asDoc = false;
  if (fmt === 'jpg' || fmt === 'jpeg') { out = await base.flatten({ background: '#ffffff' }).jpeg({ quality: 92 }).toBuffer(); file = 'hasil.jpg'; mime = 'image/jpeg'; }
  else if (fmt === 'png') { out = await base.png().toBuffer(); file = 'hasil.png'; mime = 'image/png'; }
  else if (fmt === 'webp') { out = await base.webp({ quality: 90 }).toBuffer(); file = 'hasil.webp'; mime = 'image/webp'; }
  else if (fmt === 'avif') { out = await base.avif({ quality: 60 }).toBuffer(); file = 'hasil.avif'; mime = 'image/avif'; asDoc = true; }
  else if (fmt === 'bmp') { out = await toBmp(md.buf); file = 'hasil.bmp'; mime = 'image/bmp'; asDoc = true; }
  else if (fmt === 'ico') { out = await toIco(md.buf); file = 'favicon.ico'; mime = 'image/x-icon'; asDoc = true; }
  else throw new Error('format tidak dikenal: ' + fmt);
  if (asDoc) await sendDoc(ctx, out, file, mime);
  else await sendImg(ctx, out, `✅ Berhasil dikonversi ke ${fmt.toUpperCase()} (${fmtSize(out.length)})`);
  return out.length;
}
async function toBmp(buf) {
  const { data, info } = await sharp(buf).flatten({ background: '#ffffff' }).raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels } = info;
  const rowSize = Math.floor((24 * w + 31) / 32) * 4;
  const imgSize = rowSize * h;
  const fileSize = 54 + imgSize;
  const out = Buffer.alloc(fileSize);
  out.write('BM', 0, 2, 'ascii');
  out.writeUInt32LE(fileSize, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(w, 18);
  out.writeInt32LE(h, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  out.writeUInt32LE(imgSize, 34);
  out.writeInt32LE(2835, 38);
  out.writeInt32LE(2835, 42);
  for (let y = h - 1; y >= 0; y--) {
    const rowOff = 54 + (h - 1 - y) * rowSize;
    for (let x = 0; x < w; x++) {
      const si = (y * w + x) * channels;
      const di = rowOff + x * 3;
      out[di] = data[si + 2]; out[di + 1] = data[si + 1]; out[di + 2] = data[si];
    }
  }
  return out;
}
async function toIco(buf) {
  const png = await sharp(buf).resize(256, 256, { fit: 'cover' }).png().toBuffer();
  const head = Buffer.alloc(22);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(1, 4);
  head[6] = 0; head[7] = 0; // 256x256
  head.writeUInt16LE(1, 8);
  head.writeUInt16LE(32, 10);
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}
async function stickerFromMd(ctx, md) {
  if (!['image', 'video', 'sticker'].includes(md.kind) && !isDocImage(md)) throw new Error('balas gambar/video/stiker terlebih dahulu');
  await sendStickerBuf(ctx, md.buf);
}
function probeMedia(buf) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', 'pipe:0']);
    const out = []; let err = '';
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error('ffprobe gagal'));
      try { resolve(JSON.parse(Buffer.concat(out).toString())); } catch (e) { reject(e); }
    });
    p.stdin.on('error', () => {});
    p.stdin.end(buf);
  });
}

const MORSE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---',
  K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-',
  U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', _: '..--.-', '"': '.-..-.', '$': '...-..-',
};

module.exports = async (ctx) => {
  const { command, args, reply } = ctx;
  const prefix = config.prefix;

  switch (command) {
    // ── Otomatis ────────────────────────────────────────────────────────────
    case 'convert': {
      const md = await ambilMedia(ctx).catch(() => null);
      const target = (args[0] || '').toLowerCase();
      const needMd = () => { if (!md) { reply(`💡 Balas media/dokumen dulu, atau sebutkan targetnya.\nContoh: *${prefix}convert* (balas stiker/gambar/video)\natau *${prefix}convert mp3* sambil balas video/audio.`); return false; } return true; };
      try {
        if (target) {
          if (!needMd()) return true;
          if (target === 'sticker') await stickerFromMd(ctx, md);
          else if (target === 'image' || target === 'gambar' || target === 'png') {
            if (!isImageLike(md)) return reply('💡 Target gambar butuh input gambar/stiker.'), true;
            await imageToFormat(ctx, md, 'png');
          } else if (['mp3', 'wav', 'ogg', 'm4a'].includes(target)) {
            if (!isAudioLike(md)) return reply('💡 Target audio butuh input audio/video.'), true;
            await reply('⏳ Mengonversi audio…');
            await convertAudio(ctx, md, target);
          } else if (target === 'gif') {
            await reply('⏳ Membuat GIF…');
            const out = await ffmpegPipe(md.buf, ['-t', '8', '-vf', 'fps=12,scale=480:-1:flags=lanczos', '-loop', '0', '-f', 'gif']);
            await sendDoc(ctx, out, 'hasil.gif', 'image/gif');
          } else if (target === 'video' || target === 'mp4') {
            await reply('⏳ Mengonversi ke MP4…');
            await mediaToMp4(ctx, md);
          } else if (['jpg', 'jpeg', 'webp', 'avif', 'bmp', 'ico'].includes(target)) {
            if (!isImageLike(md)) return reply('💡 Target gambar butuh input gambar/stiker.'), true;
            await imageToFormat(ctx, md, target);
          } else if (target === 'pdf') {
            await reply('⏳ Membuat PDF…');
            if (isImageLike(md)) await sendDoc(ctx, await makeImagePdf(md.buf), 'hasil.pdf', 'application/pdf');
            else { const t = await sourceText(ctx, md); if (!t) return reply('💡 Tidak ada teks/gambar untuk dijadikan PDF.'), true; await sendDoc(ctx, await makeTextPdf(t), 'hasil.pdf', 'application/pdf'); }
          } else if (target === 'txt' || target === 'teks') {
            await reply('⏳ Mengambil teks…');
            const r = await extractTextFromMd(md);
            if (!r.text) return reply('😕 Teks tidak ditemukan di file ini.'), true;
            await sendDoc(ctx, Buffer.from(r.text, 'utf8'), 'hasil.txt', 'text/plain');
          } else if (target === 'docx') {
            await reply('⏳ Membuat DOCX…');
            const t = await sourceText(ctx, md); if (!t) return reply('💡 Tidak ada teks untuk dijadikan DOCX.'), true;
            await sendDoc(ctx, await makeDocx(t), 'hasil.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
          } else if (target === 'xlsx' || target === 'excel') {
            await reply('⏳ Membuat Excel…');
            const t = await sourceText(ctx, md); if (!t) return reply('💡 Tidak ada data untuk dijadikan Excel.'), true;
            await sendDoc(ctx, await makeXlsx(parseTable(t).rows), 'hasil.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
          } else if (target === 'csv') {
            await reply('⏳ Membuat CSV…');
            let csv;
            if (md.kind === 'document' && /xlsx|spreadsheet|excel/i.test(md.mimetype + md.fileName)) csv = await xlsxToCsv(md.buf);
            else { const t = await sourceText(ctx, md); if (!t) return reply('💡 Tidak ada data untuk dijadikan CSV.'), true; csv = tableToCsv(parseTable(t).rows); }
            await sendDoc(ctx, Buffer.from(csv, 'utf8'), 'hasil.csv', 'text/csv');
          } else if (target === 'pptx' || target === 'powerpoint') {
            await reply('⏳ Membuat PowerPoint…');
            const t = await sourceText(ctx, md); if (!t) return reply('💡 Tidak ada teks untuk dijadikan PPT.'), true;
            await sendDoc(ctx, await makePptx(t), 'hasil.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
          } else if (target === 'base64') {
            const b64 = md.buf.toString('base64');
            await sendDoc(ctx, Buffer.from(b64, 'utf8'), 'base64.txt', 'text/plain');
          } else {
            return reply(`💡 Target *${target}* tidak dikenal.\nTarget yang bisa: sticker, image/png, mp3, wav, ogg, m4a, gif, video/mp4, jpg, webp, avif, bmp, ico, pdf, txt, docx, xlsx, csv, pptx, base64.`), true;
          }
          return true;
        }
        // Tanpa target: deteksi otomatis dari jenis media yang dibalas.
        if (!needMd()) return true;
        await reply('⏳ Mengonversi otomatis…');
        if (md.kind === 'sticker') {
          const meta = await sharp(md.buf).metadata().catch(() => ({}));
          if ((meta.pages || 1) > 1) await mediaToMp4(ctx, md);
          else await imageToFormat(ctx, md, 'png');
        } else if (isImageLike(md)) {
          await stickerFromMd(ctx, md);
        } else if (md.kind === 'video') {
          await stickerFromMd(ctx, md);
        } else if (md.kind === 'audio') {
          await convertAudio(ctx, md, 'mp3');
        } else if (md.kind === 'document') {
          const name = (md.fileName || '').toLowerCase();
          if (/xlsx|spreadsheet|excel/i.test(md.mimetype + name)) {
            await sendDoc(ctx, Buffer.from(await xlsxToCsv(md.buf), 'utf8'), 'hasil.csv', 'text/csv');
          } else if (/audio|video/i.test(md.mimetype)) {
            await convertAudio(ctx, md, 'mp3');
          } else if (/gif/i.test(md.mimetype + name)) {
            await mediaToMp4(ctx, md);
          } else {
            const r = await extractTextFromMd(md);
            if (!r.text) return reply('😕 Belum bisa mengonversi file ini secara otomatis.'), true;
            await sendDoc(ctx, Buffer.from(r.text, 'utf8'), 'hasil.txt', 'text/plain');
          }
        } else {
          return reply('💡 Balas stiker/gambar/video/audio/dokumen untuk konversi otomatis.'), true;
        }
      } catch (e) { await reply(`😕 Maaf, belum berhasil konversi: ${e.message}`); }
      return true;
    }

    // ── Video / GIF ─────────────────────────────────────────────────────────
    case 'tovideo': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md || !['video', 'document', 'sticker'].includes(md.kind)) return reply(`💡 Balas *GIF* (atau stiker animasi) dengan *${prefix}tovideo* untuk jadi MP4.`), true;
      await reply('⏳ Mengonversi ke MP4…');
      try { await mediaToMp4(ctx, md); } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'tomedia': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md || md.kind !== 'sticker') return reply(`💡 Balas *stiker animasi* dengan *${prefix}tomedia* untuk jadi media video.`), true;
      await reply('⏳ Mengonversi stiker…');
      try {
        const meta = await sharp(md.buf).metadata().catch(() => ({}));
        if ((meta.pages || 1) > 1) await mediaToMp4(ctx, md);
        else {
          const out = await sharp(md.buf).png().toBuffer();
          await sendImg(ctx, out, '✅ Stiker ini statis — dikirim sebagai gambar PNG');
        }
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }

    // ── Audio ───────────────────────────────────────────────────────────────
    case 'tomp3':
    case 'toaudio':
    case 'towav':
    case 'toogg':
    case 'tom4a': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md || !isAudioLike(md)) return reply(`💡 Balas *audio/video* dengan *${prefix}${command}* untuk dikonversi.`), true;
      const fmt = command === 'toaudio' || command === 'tomp3' ? 'mp3' : command.slice(2);
      await reply('⏳ Mengonversi audio…');
      try { await convertAudio(ctx, md, fmt); } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }

    // ── Dokumen ─────────────────────────────────────────────────────────────
    case 'topdf': {
      const md = await ambilMedia(ctx).catch(() => null);
      await reply('⏳ Membuat PDF…');
      try {
        if (md && isImageLike(md)) { await sendDoc(ctx, await makeImagePdf(md.buf), 'hasil.pdf', 'application/pdf'); return true; }
        const t = await sourceText(ctx, md);
        if (!t) return reply(`💡 Balas gambar/dokumen, atau tulis teksnya: *${prefix}topdf Isi dokumen di sini*`), true;
        await sendDoc(ctx, await makeTextPdf(t), 'hasil.pdf', 'application/pdf');
      } catch (e) { await reply(`😕 Maaf, belum berhasil buat PDF: ${e.message}`); }
      return true;
    }
    case 'totxt': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md) return reply(`💡 Balas *dokumen* (PDF/DOCX/TXT/XLSX) atau *gambar* (OCR) dengan *${prefix}totxt*.`), true;
      await reply('⏳ Mengambil teks…');
      try {
        const r = await extractTextFromMd(md);
        if (!r.text) return reply('😕 Teks tidak ditemukan di file ini.'), true;
        const base = (md.fileName || 'teks').replace(/\.[^.]+$/, '');
        await sendDoc(ctx, Buffer.from(r.text, 'utf8'), `${base}.txt`, 'text/plain');
      } catch (e) { await reply(`😕 Maaf, belum berhasil ambil teks: ${e.message}`); }
      return true;
    }
    case 'todocx': {
      const md = await ambilMedia(ctx).catch(() => null);
      await reply('⏳ Membuat DOCX…');
      try {
        const t = await sourceText(ctx, md);
        if (!t) return reply(`💡 Balas dokumen/teks, atau tulis langsung: *${prefix}todocx Isi dokumen di sini*`), true;
        await sendDoc(ctx, await makeDocx(t), 'hasil.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      } catch (e) { await reply(`😕 Maaf, belum berhasil buat DOCX: ${e.message}`); }
      return true;
    }
    case 'toxlsx': {
      const md = await ambilMedia(ctx).catch(() => null);
      await reply('⏳ Membuat Excel…');
      try {
        const t = await sourceText(ctx, md);
        if (!t) return reply(`💡 Contoh: *${prefix}toxlsx* sambil balas file data, atau ketik datanya (pisah koma/baris):\nNama,Nilai\nBudi,90\nAni,85`), true;
        const { rows } = parseTable(t);
        if (!rows.length) return reply('💡 Data kosong.'), true;
        await sendDoc(ctx, await makeXlsx(rows), 'hasil.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      } catch (e) { await reply(`😕 Maaf, belum berhasil buat Excel: ${e.message}`); }
      return true;
    }
    case 'tocsv': {
      const md = await ambilMedia(ctx).catch(() => null);
      await reply('⏳ Membuat CSV…');
      try {
        let csv;
        if (md && md.kind === 'document' && /xlsx|spreadsheet|excel/i.test(md.mimetype + md.fileName)) {
          csv = await xlsxToCsv(md.buf);
        } else {
          const t = await sourceText(ctx, md);
          if (!t) return reply(`💡 Balas file *XLSX*, atau ketik datanya:\nNama,Nilai\nBudi,90`), true;
          csv = tableToCsv(parseTable(t).rows);
        }
        if (!csv.trim()) return reply('💡 Data kosong.'), true;
        await sendDoc(ctx, Buffer.from(csv, 'utf8'), 'hasil.csv', 'text/csv');
      } catch (e) { await reply(`😕 Maaf, belum berhasil buat CSV: ${e.message}`); }
      return true;
    }
    case 'topptx': {
      const md = await ambilMedia(ctx).catch(() => null);
      await reply('⏳ Membuat PowerPoint…');
      try {
        const t = await sourceText(ctx, md);
        if (!t) return reply(`💡 Balas dokumen/teks, atau tulis langsung:\n*${prefix}topptx Judul Presentasi*\nIsi baris pertama jadi judul slide, baris berikutnya jadi poin-poin.`), true;
        await sendDoc(ctx, await makePptx(t), 'hasil.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
      } catch (e) { await reply(`😕 Maaf, belum berhasil buat PPT: ${e.message}`); }
      return true;
    }

    // ── Format gambar ───────────────────────────────────────────────────────
    case 'tojpg':
    case 'tojpeg':
    case 'topng':
    case 'towebp':
    case 'toavif':
    case 'tobmp':
    case 'toico': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md || !isImageLike(md)) return reply(`💡 Balas *gambar/stiker* dengan *${prefix}${command}*.`), true;
      const fmt = command === 'tojpeg' ? 'jpeg' : command.slice(2);
      try { await imageToFormat(ctx, md, fmt); } catch (e) { await reply(`😕 Maaf, belum berhasil konversi gambar: ${e.message}`); }
      return true;
    }

    // ── Ukuran & efek gambar ────────────────────────────────────────────────
    case 'compress': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md) return reply(`💡 Balas *gambar/video/audio* dengan *${prefix}compress [kualitas 5-95]*.`), true;
      const q = clamp(parseInt(args[0], 10) || 72, 5, 95);
      await reply('⏳ Mengompres…');
      try {
        if (isImageLike(md)) {
          const meta = await sharp(md.buf).metadata().catch(() => ({}));
          let pipe = sharp(md.buf);
          if ((meta.width || 0) > 2000) pipe = pipe.resize({ width: 2000 });
          const out = meta.hasAlpha
            ? await pipe.webp({ quality: q }).toBuffer()
            : await pipe.flatten({ background: '#ffffff' }).jpeg({ quality: q }).toBuffer();
          await sendImg(ctx, out, `🗜️ *TERKOMPRES* (kualitas ${q})\n${fmtSize(md.buf.length)} → ${fmtSize(out.length)}`);
        } else if (md.kind === 'video') {
          const crf = clamp(28 + Math.round((90 - q) / 8), 23, 40);
          const out = await ffmpegPipe(md.buf, ['-vf', 'scale=min(1280\\,iw):-2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf), '-c:a', 'aac', '-b:a', '96k', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4']);
          await ctx.sock.sendMessage(ctx.from, { video: out, mimetype: 'video/mp4', caption: `🗜️ *TERKOMPRES* (CRF ${crf})\n${fmtSize(md.buf.length)} → ${fmtSize(out.length)}` }, config.quotedReply ? { quoted: ctx.msg } : undefined);
        } else if (isAudioLike(md)) {
          const out = await ffmpegPipe(md.buf, ['-vn', '-acodec', 'libmp3lame', '-b:a', `${clamp(Math.round(q * 1.6), 64, 192)}k`, '-f', 'mp3']);
          await ctx.sock.sendMessage(ctx.from, { audio: out, mimetype: 'audio/mpeg', ptt: false }, config.quotedReply ? { quoted: ctx.msg } : undefined);
          await reply(`🗜️ *TERKOMPRES* ${fmtSize(md.buf.length)} → ${fmtSize(out.length)}`);
        } else {
          return reply('💡 Kompres hanya untuk gambar, video, atau audio.'), true;
        }
      } catch (e) { await reply(`😕 Maaf, belum berhasil kompres: ${e.message}`); }
      return true;
    }
    case 'resize': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md || !isImageLike(md)) return reply(`💡 Balas *gambar/stiker*, contoh: *${prefix}resize 800* / *${prefix}resize 800x600* / *${prefix}resize 50%*`), true;
      const a = String(args[0] || '').toLowerCase();
      let opts = null;
      if (/^\d+%$/.test(a)) { const p = clamp(parseInt(a, 10), 1, 400); opts = { width: null, height: null, percent: p }; }
      else {
        const m = a.match(/^(\d*)x(\d*)$/);
        if (m && (m[1] || m[2])) opts = { width: m[1] ? clamp(+m[1], 1, 10000) : undefined, height: m[2] ? clamp(+m[2], 1, 10000) : undefined };
        else if (/^\d+$/.test(a)) opts = { width: clamp(+a, 1, 10000) };
      }
      if (!opts) return reply(`💡 Contoh: *${prefix}resize 800* / *${prefix}resize 800x600* / *${prefix}resize 50%*`), true;
      try {
        const meta = await sharp(md.buf).metadata().catch(() => ({}));
        const animated = (meta.pages || 1) > 1;
        let pipe = sharp(md.buf, animated ? { animated: true } : {});
        if (opts.percent) {
          const w = Math.max(1, Math.round((meta.width || 100) * opts.percent / 100));
          const h = Math.max(1, Math.round((meta.height || 100) * opts.percent / 100));
          pipe = pipe.resize({ width: w, height: h });
        } else if (opts.width && opts.height) {
          pipe = pipe.resize({ width: opts.width, height: opts.height, fit: 'cover', position: 'centre' });
        } else {
          pipe = pipe.resize({ width: opts.width, height: opts.height });
        }
        const out = await pipe.png().toBuffer();
        await sendImg(ctx, out, `✅ Berhasil diubah ukurannya (${fmtSize(md.buf.length)} → ${fmtSize(out.length)})`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil resize: ${e.message}`); }
      return true;
    }
    case 'crop':
    case 'flip':
    case 'rotate': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md || !isImageLike(md)) return reply(`💡 Balas *gambar/stiker* dengan *${prefix}${command}*${command === 'rotate' ? ` (contoh: *${prefix}rotate 90*)` : command === 'crop' ? ` (persegi, atau *${prefix}crop 300x200*)` : ''}.`), true;
      try {
        let out;
        if (command === 'flip') {
          out = await sharp(md.buf).flop().png().toBuffer();
        } else if (command === 'rotate') {
          const deg = args[0] === undefined || args[0] === '' ? 90 : Number(args[0]);
          if (!Number.isFinite(deg) || deg === 0) return reply(`💡 Contoh: *${prefix}rotate 90* (45/90/180/270).`), true;
          out = await sharp(md.buf).rotate(clamp(deg, -360, 360), { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
        } else {
          const m = String(args[0] || '').match(/^(\d+)x(\d+)$/);
          const meta = await sharp(md.buf).metadata().catch(() => ({}));
          if (m) {
            out = await sharp(md.buf).resize({ width: clamp(+m[1], 1, 8000), height: clamp(+m[2], 1, 8000), fit: 'cover', position: 'centre' }).png().toBuffer();
          } else {
            const size = /^\d+$/.test(args[0] || '') ? clamp(+args[0], 1, 8000) : Math.min(meta.width || 512, meta.height || 512);
            out = await sharp(md.buf).resize({ width: size, height: size, fit: 'cover', position: 'centre' }).png().toBuffer();
          }
        }
        await sendAsEdited(ctx, md, out, `✅ ${command === 'flip' ? 'Dibalik horizontal' : command === 'rotate' ? 'Diputar' : 'Dipotong'} (${fmtSize(out.length)})`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'mirror': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md || !isImageLike(md)) return reply(`💡 Balas *gambar/stiker* dengan *${prefix}mirror* untuk efek cermin.`), true;
      try {
        const meta = await sharp(md.buf).metadata();
        const w = meta.width, h = meta.height, half = Math.floor(w / 2);
        const left = await sharp(md.buf).extract({ left: 0, top: 0, width: half, height: h }).flop().png().toBuffer();
        const out = await sharp(md.buf).composite([{ input: left, left: w - half, top: 0 }]).png().toBuffer();
        await sendImg(ctx, out, '🪞 *Efek cermin* (setengah gambar dicerminkan)');
      } catch (e) { await reply(`😕 Maaf, belum berhasil mirror: ${e.message}`); }
      return true;
    }
    case 'blur': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md || !isImageLike(md)) return reply(`💡 Balas *gambar/stiker* dengan *${prefix}blur [1-20]*.`), true;
      const sigma = clamp(parseFloat(args[0]) || 3, 0.3, 30);
      try {
        const out = await sharp(md.buf).blur(sigma).png().toBuffer();
        await sendAsEdited(ctx, md, out, `✅ Gambar di-blur (sigma ${sigma})`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil blur: ${e.message}`); }
      return true;
    }
    case 'sharpen': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md || !isImageLike(md)) return reply(`💡 Balas *gambar/stiker* dengan *${prefix}sharpen [0.5-5]*.`), true;
      const sigma = clamp(parseFloat(args[0]) || 1.5, 0.1, 10);
      try {
        const out = await sharp(md.buf).sharpen({ sigma }).png().toBuffer();
        await sendAsEdited(ctx, md, out, `✅ Gambar dipertajam (sigma ${sigma})`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil sharpen: ${e.message}`); }
      return true;
    }
    case 'grayscale': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md || !isImageLike(md)) return reply(`💡 Balas *gambar/stiker* dengan *${prefix}grayscale*.`), true;
      try {
        const out = await sharp(md.buf).grayscale().png().toBuffer();
        await sendAsEdited(ctx, md, out, '⚫ *Hitam-putih*');
      } catch (e) { await reply(`😕 Maaf, belum berhasil grayscale: ${e.message}`); }
      return true;
    }
    case 'removebg': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md || !isImageLike(md)) return reply(`💡 Balas *gambar* dengan *${prefix}removebg* untuk menghapus background-nya.`), true;
      await reply('⏳ Menghapus background… (butuh beberapa detik)');
      try {
        const meta = await sharp(md.buf).metadata().catch(() => ({}));
        const mime = MIME_BY_FORMAT[meta.format] || 'image/jpeg';
        const animated = (meta.pages || 1) > 1;
        const srcBuf = animated ? await sharp(md.buf).png().toBuffer() : md.buf;
        const { removeBackground } = require('@imgly/background-removal-node');
        let outBlob;
        try {
          outBlob = await removeBackground(new Blob([srcBuf], { type: animated ? 'image/png' : mime }));
        } catch {
          // Format tidak dikenali dari Blob type -> coba lagi sebagai PNG bersih hasil sharp.
          const pngBuf = await sharp(md.buf).png().toBuffer();
          outBlob = await removeBackground(new Blob([pngBuf], { type: 'image/png' }));
        }
        const out = Buffer.isBuffer(outBlob) ? outBlob : Buffer.from(await outBlob.arrayBuffer());
        await sendImg(ctx, out, '✂️ *Background dihapus* — PNG transparan (2 ✦)');
      } catch (e) { await reply(`😕 Maaf, belum berhasil hapus background: ${e.message}`); }
      return true;
    }

    // ── Teks / encoding ─────────────────────────────────────────────────────
    case 'tobase64': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md) return reply(`💡 Balas *file/media* apa pun dengan *${prefix}tobase64* untuk jadi teks Base64.`), true;
      if (md.buf.length > 8 * 1024 * 1024) return reply(`💡 File terlalu besar (${fmtSize(md.buf.length)}). Maksimal 8 MB untuk Base64.`), true;
      try {
        const b64 = md.buf.toString('base64');
        if (b64.length <= 6000) return reply(`🔡 *BASE64* (${md.fileName || md.kind}, ${fmtSize(md.buf.length)})\n\n\`\`\`\n${b64}\n\`\`\``), true;
        await sendDoc(ctx, Buffer.from(b64, 'utf8'), 'base64.txt', 'text/plain');
        await reply(`🔡 Base64 dari *${md.fileName || md.kind}* (${fmtSize(md.buf.length)}) dikirim sebagai file *base64.txt* karena panjang (${b64.length.toLocaleString('id-ID')} karakter).`);
      } catch (e) { await reply(`😕 Maaf, belum berhasil encode: ${e.message}`); }
      return true;
    }
    case 'frombase64': {
      let src = String(ctx.text || '').trim() || String(ctx.quotedText || '').trim();
      src = src.replace(/```/g, '').replace(/\s+/g, '');
      if (!src) return reply(`💡 Contoh: *${prefix}frombase64 iVBORw0KGgo...* (atau balas pesan berisi Base64).`), true;
      if (!/^[A-Za-z0-9+/=_-]+$/.test(src)) return reply('💡 Itu bukan teks Base64 yang valid.'), true;
      try {
        const buf = Buffer.from(src.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
        if (!buf.length) return reply('💡 Base64 kosong/tidak valid.'), true;
        if (buf.length > 16 * 1024 * 1024) return reply('💡 Hasil terlalu besar (maksimal 16 MB).'), true;
        const t = sniffType(buf);
        const file = `hasil.${t.ext}`;
        if (t.kind === 'image') await sendImg(ctx, buf, `✅ Base64 → ${t.ext.toUpperCase()} (${fmtSize(buf.length)})`);
        else if (t.kind === 'audio') await ctx.sock.sendMessage(ctx.from, { audio: buf, mimetype: t.mime, ptt: false }, config.quotedReply ? { quoted: ctx.msg } : undefined);
        else if (t.kind === 'video') await ctx.sock.sendMessage(ctx.from, { video: buf, mimetype: t.mime }, config.quotedReply ? { quoted: ctx.msg } : undefined);
        else await sendDoc(ctx, buf, file, t.mime);
      } catch (e) { await reply(`😕 Maaf, belum berhasil decode Base64: ${e.message}`); }
      return true;
    }
    case 'tobinary':
    case 'tohex':
    case 'tomorse':
    case 'touppercase':
    case 'tolowercase': {
      let src = String(ctx.text || '').trim() || String(ctx.quotedText || '').trim();
      if (!src) return reply(`💡 Contoh: *${prefix}${command} halo dunia* (atau balas pesan teksnya).`), true;
      if ((command === 'tobinary' || command === 'tohex') && src.length > 1000) src = src.slice(0, 1000);
      let out; let title;
      if (command === 'tobinary') {
        title = 'BINER';
        out = [...Buffer.from(src, 'utf8')].map((b) => b.toString(2).padStart(8, '0')).join(' ');
      } else if (command === 'tohex') {
        title = 'HEKSA';
        out = [...Buffer.from(src, 'utf8')].map((b) => b.toString(16).padStart(2, '0')).join(' ');
      } else if (command === 'tomorse') {
        title = 'MORSE';
        out = src.toUpperCase().split('').map((ch) => (ch === ' ' ? '/' : (MORSE[ch] || ''))).filter(Boolean).join(' ');
      } else if (command === 'touppercase') {
        title = 'KAPITAL';
        out = src.toUpperCase();
      } else {
        title = 'kecil';
        out = src.toLowerCase();
      }
      return reply(`🔤 *${title}*\n\n\`\`\`\n${cut(out, 3400)}\n\`\`\``), true;
    }

    // ── Info file ───────────────────────────────────────────────────────────
    case 'exif': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md || !isImageLike(md)) return reply(`💡 Balas *foto* dengan *${prefix}exif* untuk melihat metadata EXIF-nya.`), true;
      try {
        const exifr = require('exifr');
        let data = null;
        try { data = await exifr.parse(md.buf, { gps: true, mergeOutput: true }); } catch {}
        const meta = await sharp(md.buf).metadata().catch(() => ({}));
        const lines = [`🔎 *EXIF* — ${md.fileName || 'gambar'}`];
        const fmtVal = (v) => {
          if (v == null || v === '') return null;
          if (v instanceof Date) return v.toISOString().slice(0, 19).replace('T', ' ');
          if (typeof v === 'object') return null;
          return String(v);
        };
        const rows = [
          ['Kamera', [data?.Make, data?.Model].filter(Boolean).join(' ') || null],
          ['Software', fmtVal(data?.Software)],
          ['Diambil', fmtVal(data?.DateTimeOriginal || data?.CreateDate || data?.ModifyDate)],
          ['Exposure', data?.ExposureTime != null ? `${data.ExposureTime} dtk` : null],
          ['Aperture (ƒ)', data?.FNumber != null ? `ƒ/${data.FNumber}` : null],
          ['ISO', fmtVal(data?.ISO)],
          ['Focal length', data?.FocalLength != null ? `${data.FocalLength} mm` : null],
          ['Lensa', fmtVal(data?.LensModel)],
          ['GPS', (data?.GPSLatitude != null && data?.GPSLongitude != null) ? `${Number(data.GPSLatitude).toFixed(6)}, ${Number(data.GPSLongitude).toFixed(6)}` : null],
          ['Dimensi file', meta.width && meta.height ? `${meta.width}×${meta.height} (${meta.format})` : null],
          ['Ukuran', fmtSize(md.buf.length)],
        ];
        for (const [k, v] of rows) if (v) lines.push(`┃ ${k} : ${v}`);
        if (rows.every((r) => !r[1])) lines.push('┃ (tidak ada data EXIF — hanya info gambar di atas)');
        return reply(lines.join('\n')), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil baca EXIF: ${e.message}`), true; }
    }
    case 'metadata': {
      const md = await ambilMedia(ctx).catch(() => null);
      if (!md) return reply(`💡 Balas *file/media* apa pun dengan *${prefix}metadata* untuk info detailnya.`), true;
      const lines = [`🗂️ *METADATA FILE*`, `┃ Nama : ${md.fileName || '-'}`, `┃ Jenis : ${md.kind}${md.mimetype ? ' (' + md.mimetype + ')' : ''}`, `┃ Ukuran : ${fmtSize(md.buf.length)} (${md.buf.length.toLocaleString('id-ID')} byte)`];
      try {
        if (isImageLike(md)) {
          const meta = await sharp(md.buf).metadata();
          lines.push(`┃ Dimensi : ${meta.width}×${meta.height}`);
          lines.push(`┃ Format : ${meta.format}${meta.hasAlpha ? ' • alpha' : ''}${meta.pages > 1 ? ` • ${meta.pages} frame` : ''}`);
          if (meta.orientation && meta.orientation !== 1) lines.push(`┃ Orientasi EXIF : ${meta.orientation}`);
          if (meta.density) lines.push(`┃ DPI : ${Math.round(meta.density)}`);
        } else if (md.kind === 'audio' || md.kind === 'video') {
          try {
            const mm = await import('music-metadata');
            const m = await mm.parseBuffer(md.buf, { mimeType: md.mimetype || undefined });
            const f = m.format || {}, c = m.common || {};
            if (c.title) lines.push(`┃ Judul : ${c.title}`);
            if (c.artist) lines.push(`┃ Artis : ${c.artist}`);
            if (c.album) lines.push(`┃ Album : ${c.album}`);
            if (f.duration) lines.push(`┃ Durasi : ${Math.floor(f.duration / 60)}:${String(Math.floor(f.duration % 60)).padStart(2, '0')}`);
            if (f.bitrate) lines.push(`┃ Bitrate : ${Math.round(f.bitrate / 1000)} kbps`);
            if (f.codec || f.container) lines.push(`┃ Codec : ${f.codec || f.container}`);
            if (f.sampleRate) lines.push(`┃ Sample rate : ${f.sampleRate} Hz`);
            if (f.width || f.height) lines.push(`┃ Dimensi : ${f.width}×${f.height}`);
          } catch {}
          try {
            const pr = await probeMedia(md.buf);
            const vs = (pr.streams || []).find((s) => s.codec_type === 'video');
            if (vs && vs.width && !lines.some((l) => l.includes('Dimensi'))) lines.push(`┃ Dimensi : ${vs.width}×${vs.height} (${vs.codec_name})`);
          } catch {}
        } else if (md.kind === 'document') {
          const name = (md.fileName || '').toLowerCase();
          if (/pdf/i.test(md.mimetype) || name.endsWith('.pdf')) {
            const r = await pdfText(md.buf).catch(() => null);
            if (r) {
              lines.push(`┃ Halaman : ${r.pages}`);
              const info = r.info || {};
              const title = info.Title || info.title;
              if (title) lines.push(`┃ Judul PDF : ${title}`);
              if (info.Author || info.author) lines.push(`┃ Penulis : ${info.Author || info.author}`);
              lines.push(`┃ Karakter teks : ${(r.text || '').length.toLocaleString('id-ID')}`);
            }
          } else if (/word|docx/i.test(md.mimetype) || name.endsWith('.docx')) {
            const r = await docxText(md.buf).catch(() => null);
            if (r) lines.push(`┃ Karakter teks : ${(r.text || '').length.toLocaleString('id-ID')}`);
          } else if (/text|csv|plain/i.test(md.mimetype) || /\.(txt|csv|md)$/i.test(name)) {
            const txt = md.buf.toString('utf8');
            lines.push(`┃ Baris : ${txt.split(/\r?\n/).length.toLocaleString('id-ID')} • Karakter : ${txt.length.toLocaleString('id-ID')}`);
          }
        }
      } catch (e) {
        lines.push(`┃ (sebagian detail gagal dibaca: ${e.message})`);
      }
      return reply(lines.join('\n')), true;
    }

    default:
      return false;
  }
};
