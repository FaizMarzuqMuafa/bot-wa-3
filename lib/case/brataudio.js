// BRATAUDIO — reply MP3 dengan .brataudio -> MP4 brat putih teks hitam.
// Alur: audio yang di-reply ditranskrip vokalnya (nyanyian) memakai
// faster-whisper lokal (scripts/transcribe.py), lalu tiap segmen lirik
// dirender jadi slide brat putih/hitam yang tampil sesuai timing vokal,
// dengan musik/audio asli sebagai soundtrack. Hasil dikirim sebagai VIDEO.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const config = require('../../config');
const { getMediaTarget, downloadMedia } = require('../utils');

const prefix = config.prefix;
const ROOT = path.join(__dirname, '..', '..');

const cut = (s, n = 200) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  return t;
};

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: opts.timeout || 120000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        err.stdout = String(stdout || '');
        err.stderr = String(stderr || '');
        reject(err);
        return;
      }
      resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

async function probeDuration(file) {
  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-show_entries', 'stream=codec_type',
    '-of', 'json', file,
  ]);
  const j = JSON.parse(stdout || '{}');
  const dur = Number(j.format?.duration);
  return {
    duration: Number.isFinite(dur) ? dur : 0,
    hasAudio: (j.streams || []).some((s) => s.codec_type === 'audio'),
  };
}

function cleanLyric(text) {
  let t = String(text || '');
  t = t.replace(/[\[\(]\s*(music|instrumental|applause|intro|outro|interlude|noise|silence|♪+)[^\]\)]{0,40}[\]\)]/gi, ' ');
  t = t.replace(/[♪♫♬♩🎵]/g, ' ');
  t = t.replace(/\s+/g, ' ').trim();
  // Buang sisa artefak murni tanda baca/simbol.
  if (!/[\p{L}\p{N}]/u.test(t)) return '';
  return t;
}

// Potong teks lirik jadi beberapa canvas: tiap potongan maksimal maxChars
// (dipotong di batas kata; kata yang kepanjangan dipotong per karakter).
function paginateText(text, maxChars = 56) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const chunks = [];
  let cur = '';
  const push = (w) => {
    if (!cur) { cur = w; return; }
    if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
    else { chunks.push(cur); cur = w; }
  };
  for (let w of words) {
    while (w.length > maxChars) { push(w.slice(0, maxChars)); w = w.slice(maxChars); }
    if (w) push(w);
  }
  if (cur) chunks.push(cur);
  return chunks.length ? chunks : [String(text || '')];
}

// Kelompokkan kata hasil word-timestamps menjadi segmen lirik:
// pecah bila ada jeda >0.45 dtk, segmen >6 dtk, atau >12 kata.
function groupWordsToSegments(words = [], audioDur = 0) {
  const toks = [];
  for (const w of words) {
    const text = cleanLyric(w.word);
    if (!text) continue;
    let start = Math.max(0, Number(w.start) || 0);
    let end = Number(w.end) || 0;
    if (audioDur > 0) { start = Math.min(start, audioDur); end = Math.min(end, audioDur); }
    if (!(end > start)) continue;
    toks.push({ start, end, text });
  }
  toks.sort((a, b) => a.start - b.start);
  const segs = [];
  let cur = null;
  const flush = () => { if (cur) segs.push(cur); cur = null; };
  for (const tok of toks) {
    if (!cur) { cur = { start: tok.start, end: tok.end, text: tok.text, n: 1, words: [{ ...tok }] }; continue; }
    const gap = tok.start - cur.end;
    const dur = tok.end - cur.start;
    if (gap > 0.45 || dur > 6 || cur.n >= 12) {
      flush();
      cur = { start: tok.start, end: tok.end, text: tok.text, n: 1, words: [{ ...tok }] };
    } else {
      cur.end = tok.end;
      cur.text += ' ' + tok.text;
      cur.n += 1;
      cur.words.push({ ...tok });
    }
  }
  flush();
  return segs.map(({ start, end, text, words }) => ({ start, end, text, words }));
}

// Pecah segmen panjang -> potongan kata proporsional; gabung segmen rapat pendek.
function normalizeSegments(rawSegments = [], audioDur = 0) {
  const allWords = (rawSegments || []).flatMap((s) => (Array.isArray(s.words) ? s.words : []));
  if (allWords.length >= 2) {
    const grouped = groupWordsToSegments(allWords, audioDur);
    if (grouped.length) return grouped;
  }
  const segs = [];
  for (const s of rawSegments) {
    let start = Math.max(0, Number(s.start) || 0);
    let end = Number(s.end) || 0;
    if (audioDur > 0) { start = Math.min(start, audioDur); end = Math.min(end, audioDur); }
    const text = cleanLyric(s.text);
    if (!text || !(end > start + 0.12)) continue;
    const chunks = paginateText(text, 56);
    if (chunks.length === 1) {
      segs.push({ start, end, text });
      continue;
    }
    let cursor = start;
    chunks.forEach((chunk, idx) => {
      const share = text.length ? chunk.length / text.length : 0;
      const cEnd = idx === chunks.length - 1 ? end : Math.min(end, cursor + (end - start) * share);
      segs.push({ start: cursor, end: Math.max(cursor + 0.2, cEnd), text: chunk });
      cursor = cEnd;
    });
  }
  segs.sort((a, b) => a.start - b.start);
  const merged = [];
  for (const seg of segs) {
    const last = merged[merged.length - 1];
    if (last && seg.start - last.end < 0.45 && seg.end - last.start <= 8 && (last.text + ' ' + seg.text).length <= 56) {
      last.end = seg.end;
      last.text = `${last.text} ${seg.text}`;
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

// Slide: teks kumulatif per kata dalam tiap segmen; canvas penuh -> reset ke canvas baru; celah = slide ♪.
function buildSlides(segments, audioDur) {
  // Karaoke kumulatif: slide berikutnya memuat kata-kata sebelumnya + kata baru
  // ("gawe" -> "gawe loro" -> ...). Batas waktu tiap slide memakai waktu mulai
  // kata ASLI dari word-timestamps Whisper (bukan tebakan proporsional), jadi
  // teks muncul tepat saat kata itu dinyanyikan. Bila akumulasi melewati
  // 56 karakter, mulai canvas baru dari kata berikutnya (reset akumulasi).
  const slides = [];
  let cursor = 0;
  for (const seg of segments) {
    // Semua jeda antar-segmen wajib masuk timeline; kalau tidak, slide
    // berikutnya mulai terlalu awal dan drift-nya menumpuk makin jauh.
    const gap = seg.start - cursor;
    if (gap > 0.3) slides.push({ text: '♪ ♪ ♪', dur: gap });
    else if (gap > 0 && slides.length) slides[slides.length - 1].dur += gap;
    else if (gap > 0) slides.push({ text: '♪ ♪ ♪', dur: gap });
    const segDur = Math.max(0.3, seg.end - seg.start);
    // Token kata bertiming: dari Whisper bila ada, fallback proporsional.
    let toks = (Array.isArray(seg.words) ? seg.words : [])
      .map((w) => ({ text: cleanLyric(w.word ?? w.text), start: Number(w.start) || seg.start, end: Number(w.end) || seg.end }))
      .filter((w) => w.text);
    if (!toks.length) {
      const ws = String(seg.text || '').split(/\s+/).filter(Boolean);
      toks = ws.map((text, i) => ({
        text,
        start: seg.start + segDur * (i / Math.max(1, ws.length)),
        end: seg.start + segDur * ((i + 1) / Math.max(1, ws.length)),
      }));
    }
    if (!toks.length) {
      slides.push({ text: '♪ ♪ ♪', dur: segDur });
      cursor = seg.end;
      continue;
    }
    // Akumulasi per kata, reset bila melewati kapasitas satu canvas (56 char).
    const cum = [];
    let line = [];
    for (const tok of toks) {
      const cand = line.length ? [...line, tok.text] : [tok.text];
      if (cand.join(' ').length > 56 && line.length) line = [tok.text];
      else line = cand;
      cum.push(line.join(' '));
    }
    // Kelompokkan kata jadi langkah: slide baru mulai saat kata pertamanya
    // dinyanyikan; langkah berikutnya mulai >=0.3 dtk setelahnya (atau kata
    // terakhir). Durasi slide = sampai langkah berikutnya mulai / segmen habis.
    let stepFirst = 0;
    for (let i = 0; i < toks.length; i++) {
      const isLast = i === toks.length - 1;
      const nextStart = isLast ? seg.end : toks[i + 1].start;
      if (isLast || nextStart - toks[stepFirst].start >= 0.3) {
        slides.push({ text: cum[i], dur: Math.max(0.12, nextStart - toks[stepFirst].start) });
        stepFirst = i + 1;
      }
    }
    cursor = seg.end;
  }
  if (audioDur - cursor > 0.4) slides.push({ text: '♪ ♪ ♪', dur: audioDur - cursor });
  if (!slides.length && audioDur > 0) slides.push({ text: '♪ ♪ ♪', dur: audioDur });
  return slides;
}

async function mapPool(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return out;
}

async function transcribe(pythonBin, wavFile, outJson, { model, lang, timeoutMs }) {
  const script = path.join(ROOT, 'scripts', 'transcribe.py');
  const args = [script, wavFile, outJson, '--model', model];
  if (lang) args.push('--lang', lang);
  try {
    await run(pythonBin, args, { timeout: timeoutMs });
  } catch (e) {
    const blob = `${e.stderr || ''} ${e.stdout || ''} ${e.message || ''}`;
    if (/WHISPER_MISSING|No module named 'faster_whisper'|ModuleNotFoundError/i.test(blob)) {
      throw new Error('Transkripsi belum siap di server ini: faster-whisper tidak terpasang. Jalankan: pip install faster-whisper (model Whisper diunduh otomatis saat pemakaian pertama).');
    }
    if (/ENOENT/i.test(String(e.code || '')) || /ENOENT/i.test(blob)) {
      throw new Error(`Python tidak ditemukan (${pythonBin}). Pasang python3 + faster-whisper: pip install faster-whisper`);
    }
    throw new Error(`Transkripsi gagal: ${cut(e.stderr || e.message, 180)}`);
  }
  return JSON.parse(fs.readFileSync(outJson, 'utf8'));
}

async function renderVideo({ slides, audioFile, work, audioDur }) {
  const { bratGen } = require('brat-canvas/image');
  const sharp = require('sharp');
  const files = await mapPool(slides, 4, async (slide, i) => {
    const file = path.join(work, `seg${String(i).padStart(3, '0')}.png`);
    if (slide.text) {
      let buf;
      try {
        buf = await bratGen(slide.text, { theme: 'white', W: 1024, H: 1024, BOX_W: 880, BOX_H: 900, FS_MAX: 84, FS_MIN: 18, ALIGN: 'center', VALIGN: 'center' });
      } catch {
        buf = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: '#ffffff' } }).png().toBuffer();
      }
      fs.writeFileSync(file, buf);
    } else {
      const buf = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: '#ffffff' } }).png().toBuffer();
      fs.writeFileSync(file, buf);
    }
    return file;
  });
  const listFile = path.join(work, 'list.txt');
  const lines = [];
  files.forEach((f, i) => {
    lines.push(`file '${f}'`);
    if (i < files.length - 1) lines.push(`duration ${Math.max(0.2, slides[i].dur).toFixed(3)}`);
  });
  lines.push(`file '${files[files.length - 1]}'`);
  fs.writeFileSync(listFile, lines.join('\n') + '\n');
  const outFile = path.join(work, 'out.mp4');
  const renderTimeout = Math.max(300000, Math.min(1800000, Math.round((audioDur || 60) * 2000)));
  await run('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'concat', '-safe', '0', '-i', listFile,
    '-i', audioFile,
    '-map', '0:v:0', '-map', '1:a:0',
    '-vf', 'scale=720:720:flags=lanczos,fps=30',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k',
    ...(audioDur > 0 ? ['-t', audioDur.toFixed(3)] : []),
    '-movflags', '+faststart',
    outFile,
  ], { timeout: renderTimeout });
  return fs.readFileSync(outFile);
}

// Render slide brat jadi WebP animasi 512x512 untuk stiker bersuara.
async function renderWebpSlides({ slides, work, audioDur }) {
  const { bratGen } = require('brat-canvas/image');
  const sharp = require('sharp');
  const files = await mapPool(slides, 4, async (slide, i) => {
    const file = path.join(work, `wseg${String(i).padStart(3, '0')}.png`);
    try {
      const buf = await bratGen(slide.text, { theme: 'white', W: 1024, H: 1024, BOX_W: 880, BOX_H: 900, FS_MAX: 84, FS_MIN: 18, ALIGN: 'center', VALIGN: 'center' });
      fs.writeFileSync(file, buf);
    } catch {
      const buf = await sharp({ create: { width: 1024, height: 1024, channels: 3, background: '#ffffff' } }).png().toBuffer();
      fs.writeFileSync(file, buf);
    }
    return file;
  });
  const listFile = path.join(work, 'wlist.txt');
  const lines = [];
  files.forEach((f, i) => {
    lines.push(`file '${f}'`);
    if (i < files.length - 1) lines.push(`duration ${Math.max(0.2, slides[i].dur).toFixed(3)}`);
  });
  lines.push(`file '${files[files.length - 1]}'`);
  fs.writeFileSync(listFile, lines.join('\n') + '\n');
  const outFile = path.join(work, 'out.webp');
  const webpTimeout = Math.max(300000, Math.min(1800000, Math.round((audioDur || 60) * 2000)));
  await run('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'concat', '-safe', '0', '-i', listFile,
    '-vf', 'scale=512:512:flags=lanczos',
    '-c:v', 'libwebp', '-lossless', '0', '-q:v', '78', '-loop', '0',
    outFile,
  ], { timeout: webpTimeout });
  return fs.readFileSync(outFile);
}

// Satu proses transkrip/render dalam satu waktu (CPU berat) + lock per user.
let queue = Promise.resolve();
function enqueue(fn) {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
}
const busyUsers = new Set();

async function prepareSlides(audioBuf, lang = '') {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nero-brataudio-'));
  try {
    const inputFile = path.join(work, 'input.audio');
    fs.writeFileSync(inputFile, audioBuf);
    const info = await probeDuration(inputFile);
    if (!info.duration || info.duration < 1) throw new Error('Durasi audio tidak terbaca. Coba file MP3 lain.');
    if (!info.hasAudio) throw new Error('File yang di-reply tidak punya audio.');
    const maxDur = Math.max(30, Number(config.whisper?.maxDurationSec) || 600);
    if (info.duration > maxDur) throw new Error(`Audio ${Math.round(info.duration)} detik melebihi batas ${maxDur} detik.`);
    const model = process.env.NERO_WHISPER_MODEL || config.whisper?.model || 'base';
    const pythonBin = process.env.NERO_WHISPER_PYTHON || config.whisper?.python || 'python3';
    // Pisahkan vokal dari musik dulu (UVR MDX via sherpa-onnx) bila tersedia;
    // bila gagal/tidak terpasang, lanjut transkrip dari mix asli.
    const mixWav = path.join(work, 'mix44.wav');
    await run('ffmpeg', [
      '-y', '-loglevel', 'error', '-i', inputFile, '-vn', '-ac', '2', '-ar', '44100',
      '-c:a', 'pcm_s16le', mixWav,
    ]);
    let whisperSource = mixWav;
    let usedVocalSep = false;
    if (config.whisper?.vocalSep !== false && process.env.NERO_DISABLE_VOCAL_SEP !== '1') {
      try {
        const vocalsWav = path.join(work, 'vocals44.wav');
        const sepTimeout = Math.max(120000, Math.min(900000, Math.round(info.duration * 3000)));
        await run(pythonBin, [path.join(ROOT, 'scripts', 'separate.py'), mixWav, vocalsWav], { timeout: sepTimeout });
        if (fs.existsSync(vocalsWav) && fs.statSync(vocalsWav).size > 1000) {
          whisperSource = vocalsWav;
          usedVocalSep = true;
        }
      } catch (e) {
        console.log(`[brataudio] vocal sep gagal, lanjut dari mix asli: ${cut(e.stderr || e.message, 160)}`);
      }
    }
    const wavFile = path.join(work, 'voice.wav');
    await run('ffmpeg', [
      '-y', '-loglevel', 'error', '-i', whisperSource, '-vn', '-ac', '1', '-ar', '16000',
      '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', wavFile,
    ]);
    const timeoutMs = Math.max(60000, Number(config.whisper?.timeoutMs) || 600000);
    const effLang = lang || config.whisper?.lang || 'id';
    const result = await transcribe(pythonBin, wavFile, path.join(work, 'out.json'), { model, lang: effLang, timeoutMs });
    const segments = normalizeSegments(result.segments || [], info.duration);
    if (!segments.length) {
      throw new Error('Vokal/nyanyian tidak terdeteksi dari audio ini (mungkin musik/instrumental saja). Coba lagu dengan vokal yang jelas.');
    }
    const slides = buildSlides(segments, info.duration);
    return {
      work, inputFile, slides, segments,
      language: result.language || '', duration: info.duration,
      usedVocalSep, model,
      cleanup() { try { fs.rmSync(work, { recursive: true, force: true }); } catch {} },
    };
  } catch (e) {
    try { fs.rmSync(work, { recursive: true, force: true }); } catch {}
    throw e;
  }
}

// Client API pusat: bila config.bratApiUrl terisi (build public), audio
// dikirim ke server developer untuk diproses, lalu hasilnya diunduh ke sini.
async function processViaApi(ctx, audioBuf, lang, mode, audioMime) {
  const base = String(config.bratApiUrl || '').replace(/\/+$/, '');
  if (!base) return false;
  const type = mode === 'sticker' ? 'bratstickeraudio' : 'brataudio';
  let created;
  try {
    const form = new FormData();
    form.append('file', new Blob([audioBuf], { type: audioMime || 'audio/mpeg' }), 'audio.mp3');
    if (lang) form.append('lang', lang);
    const res = await fetch(`${base}/api/${type}`, { method: 'POST', body: form });
    const body = await res.json().catch(() => ({}));
    if (res.status !== 202 || !body.id) throw new Error(body.error || `API balas HTTP ${res.status}`);
    created = body;
  } catch (e) {
    console.log(`[brataudio] API pusat tidak tercapai, fallback proses lokal: ${e?.message || e}`);
    return false;
  }
  const deadline = Date.now() + Math.max(300000, Number(config.bratApiTimeoutMs) || 1800000);
  let status = null;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 3000));
    const r = await fetch(`${base}/api/jobs/${created.id}`);
    const j = await r.json().catch(() => ({}));
    if (r.status === 404) throw new Error('Job di API pusat kedaluwarsa sebelum selesai. Coba lagi.');
    status = j;
    if (j.status === 'done') break;
    if (j.status === 'error') throw new Error(j.error || 'API pusat gagal memproses audio.');
  }
  if (!status || status.status !== 'done') throw new Error('API pusat timeout menunggu proses selesai.');

  if (mode === 'sticker') {
    try {
      const webpBuf = Buffer.from(await (await fetch(`${base}/api/jobs/${created.id}/files/sticker.webp`)).arrayBuffer());
      const oggBuf = Buffer.from(await (await fetch(`${base}/api/jobs/${created.id}/files/audio.ogg`)).arrayBuffer());
      const { sendSoundSticker } = require('../sound-sticker');
      await sendSoundSticker(ctx.sock, ctx.from, {
        sticker: webpBuf, audio: oggBuf,
        durationMs: Math.round((status.duration || 0) * 1000), isAnimated: true,
        quoted: config.quotedReply ? ctx.msg : undefined,
      });
      console.log('[bratstickeraudio] sound sticker via API terkirim');
      return true;
    } catch (e) {
      console.log(`[bratstickeraudio] sound sticker via API gagal (${e?.message || e}) — fallback PTV dari API`);
      const mp4Buf = Buffer.from(await (await fetch(`${base}/api/jobs/${created.id}/files/result.mp4`)).arrayBuffer());
      if (!mp4Buf.length) throw e;
      await ctx.sock.sendMessage(ctx.from, { video: mp4Buf, ptv: true }, config.quotedReply ? { quoted: ctx.msg } : undefined);
      return true;
    }
  }

  const videoBuf = Buffer.from(await (await fetch(`${base}/api/jobs/${created.id}/download`)).arrayBuffer());
  if (!videoBuf.length) throw new Error('Hasil dari API pusat kosong.');
  const caption = [
    '🎬 *BRAT AUDIO*',
    `📝 ${status.segmentsCount || '-'} segmen lirik • 🌐 ${status.language || '-'} • via API pusat`,
    `⏱️ ${Number(status.duration || 0).toFixed(1)} detik • 720×720${status.usedVocalSep ? ' • 🎚️ vokal dipisah dari musik' : ''}`,
    '',
    `_Transkrip otomatis dari vokal; teks bisa sedikit meleset untuk lagu._`,
  ].join('\n');
  await ctx.sock.sendMessage(ctx.from, { video: videoBuf, mimetype: 'video/mp4', caption },
    config.quotedReply ? { quoted: ctx.msg } : undefined);
  return true;
}

async function processAudio(ctx, audioBuf, lang, mode = 'video', audioMime = 'audio/mpeg') {
  if (config.bratApiUrl) {
    const handled = await processViaApi(ctx, audioBuf, lang, mode, audioMime);
    if (handled) return { segments: 0, duration: 0, bytes: 0, viaApi: true };
  }
  const prep = await prepareSlides(audioBuf, lang);
  const { work, inputFile, slides, segments, duration: audioDur, usedVocalSep, model, language } = prep;
  const info = { duration: audioDur };
  try {
    if (mode === 'sticker') {
      try {
        const { sendSoundSticker, mergeToOpus } = require('../sound-sticker');
        const webpBuf = await enqueue(() => renderWebpSlides({ slides, work, audioDur: info.duration }));
        const { buf: opus, durationMs } = await mergeToOpus([{ buf: audioBuf, mime: audioMime }], false, Math.max(1, Math.ceil(info.duration)));
        await sendSoundSticker(ctx.sock, ctx.from, {
          sticker: webpBuf, audio: opus, durationMs, isAnimated: true,
          quoted: config.quotedReply ? ctx.msg : undefined,
        });
        console.log(`[bratstickeraudio] sound sticker terkirim (webp ${(webpBuf.length / 1024).toFixed(0)}KB, opus ${(opus.length / 1024).toFixed(0)}KB, ${durationMs}ms)`);
        return { segments: segments.length, duration: info.duration, bytes: webpBuf.length, sticker: true };
      } catch (e) {
        console.log(`[bratstickeraudio] sound sticker gagal (${e?.message || e}) — fallback ke video note`);
      }
      const fbBuf = await enqueue(() => renderVideo({ slides, audioFile: inputFile, work, audioDur: info.duration }));
      if (!fbBuf.length) throw new Error('Hasil video kosong.');
      await ctx.sock.sendMessage(ctx.from, { video: fbBuf, ptv: true }, config.quotedReply ? { quoted: ctx.msg } : undefined);
      return { segments: segments.length, duration: info.duration, bytes: fbBuf.length, sticker: false };
    }
    const videoBuf = await enqueue(() => renderVideo({ slides, audioFile: inputFile, work, audioDur: info.duration }));
    if (!videoBuf.length) throw new Error('Hasil video kosong.');
    if (videoBuf.length > 64 * 1024 * 1024) throw new Error('Hasil video lebih dari 64 MB. Coba audio yang lebih pendek.');
    const caption = [
      '🎬 *BRAT AUDIO*',
      `📝 ${segments.length} segmen lirik • 🌐 ${language || '-'} • model ${model}`,
      `⏱️ ${info.duration.toFixed(1)} detik • 720×720${usedVocalSep ? ' • 🎚️ vokal dipisah dari musik' : ''}`,
      '',
      `_Transkrip otomatis dari vokal; teks bisa sedikit meleset untuk lagu._`,
    ].join('\n');
    await ctx.sock.sendMessage(ctx.from, { video: videoBuf, mimetype: 'video/mp4', caption },
      config.quotedReply ? { quoted: ctx.msg } : undefined);
    return { segments: segments.length, duration: info.duration, bytes: videoBuf.length };
  } finally {
    prep.cleanup();
  }
}

function audioKindOf(message) {
  const m = message || {};
  if (m.audioMessage) return true;
  const doc = m.documentMessage;
  if (doc && (/^audio\//i.test(doc.mimetype || '') || /\.(mp3|m4a|ogg|wav|opus)$/i.test(doc.fileName || ''))) return true;
  return false;
}

module.exports = async (ctx) => {
  const cmd = String(ctx.command || '').toLowerCase();
  if (cmd !== 'brataudio' && cmd !== 'bratstickeraudio') return false;
  const mode = cmd === 'bratstickeraudio' ? 'sticker' : 'video';
  const target = getMediaTarget(ctx.msg, ctx.from);
  if (!audioKindOf(target.message)) {
    await ctx.reply([
      `🎬 *${mode === 'sticker' ? 'BRAT STICKER AUDIO' : 'BRAT AUDIO'}*`,
      '',
      mode === 'sticker'
        ? `Balas (reply) sebuah *MP3/audio* dengan *${prefix}bratstickeraudio* — bot akan mentranskrip nyanyian/vokalnya, lalu membuat stiker bersuara animasi brat putih teks hitam yang teksnya mengikuti timing lirik, dengan musik aslinya.`
        : `Balas (reply) sebuah *MP3/audio* dengan *${prefix}brataudio* — bot akan mentranskrip nyanyian/vokalnya, lalu membuat MP4 brat putih teks hitam yang teksnya mengikuti timing lirik, dengan musik aslinya.`,
      '',
      `Opsional bahasa: *${prefix}${cmd} id* / *${prefix}${cmd} en*`,
    ].join('\n'));
    return true;
  }
  const key = String(ctx.senderJid || '');
  if (busyUsers.has(key)) {
    await ctx.reply('⏳ Kamu masih punya proses Brat Audio yang berjalan. Tunggu selesai dulu ya.');
    return true;
  }
  busyUsers.add(key);
  try {
    // Proses tidak dikirim sebagai teks; cukup react 🗻 di pesan command.
    try { await ctx.sock.sendMessage(ctx.from, { react: { text: '🗻', key: ctx.msg.key } }); } catch {}
    const langArg = String((ctx.args || [])[0] || '').toLowerCase();
    const lang = /^[a-z]{2}(-[a-z]{2})?$/.test(langArg) ? langArg.split('-')[0] : '';
    const audioMime = target.message?.audioMessage?.mimetype || target.message?.documentMessage?.mimetype || 'audio/mpeg';
    const buf = await downloadMedia(ctx.sock, target);
    if (!buf?.length) throw new Error('Audio gagal diunduh dari pesan yang di-reply.');
    await processAudio(ctx, buf, lang, mode, audioMime);
  } catch (e) {
    console.log(`[brataudio] gagal: ${e?.message || e}`);
    await ctx.reply(`😕 Brat Audio gagal: ${cut(e?.message || e, 220)}`);
  } finally {
    busyUsers.delete(key);
  }
  return true;
};

module.exports._test = { cleanLyric, paginateText, groupWordsToSegments, normalizeSegments, buildSlides, audioKindOf, renderWebpSlides };
module.exports._core = { prepareSlides, renderVideo, renderWebpSlides, normalizeSegments, buildSlides, enqueue };
