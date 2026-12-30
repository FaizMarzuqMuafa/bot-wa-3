// STATUS HD (.swhd): olah foto/video mengikuti aturan README status HD.
// - mp4 H.264 + AAC & foto JPG/PNG : apa adanya (tanpa re-encode)
// - mov/mkv H.264                  : remux -c:v copy
// - HEVC/VP9/AV1 & foto HEIC/WebP  : konversi sekali (libx264 CRF 15 / jpg -q:v 1)
// - Resolusi & FPS asli dipertahankan; klip < 15,4 MB; <=29 dtk (1080p) / <=59 dtk (720p)
// - Kirim via status@broadcast + statusJidList dari privasi akun.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const TMP_ROOT = '/tmp/opencode';
const LIMITS = {
  maxBytes: Math.floor(15.4 * 1024 * 1024), // 15,4 MB
  maxDur1080: 29,
  maxDur720: 59,
  crf: 15,
  statusLimit: 999,
};
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mb = (n) => `${(n / 1048576).toFixed(2)} MB`;
const secs = (n) => `${n.toFixed(1)} dtk`;

// ── kontak & privasi status (diisi hook index.mjs) ──────────────────────────
const contacts = new Map(); // id -> { id, phoneNumber, lid, ... }
let statusPrivacyAction = null;

function rememberContacts(list) {
  if (!Array.isArray(list)) return;
  for (const c of list) {
    if (!c || !c.id) continue;
    const id = String(c.id);
    const prev = contacts.get(id) || {};
    contacts.set(id, { ...prev, ...c, id });
    if (c.lid && c.phoneNumber) {
      const lid = String(c.lid);
      contacts.set(lid, { ...(contacts.get(lid) || {}), lid, phoneNumber: String(c.phoneNumber), id: lid });
    }
  }
}

function rememberMsg(msg) {
  const k = (msg && msg.key) || {};
  const jids = [k.participant, k.remoteJid, k.participantAlt, k.remoteJidAlt].filter((j) => typeof j === 'string');
  const pn = jids.find((j) => j.endsWith('@s.whatsapp.net'));
  const lid = jids.find((j) => j.endsWith('@lid'));
  if (pn) rememberContacts([{ id: pn, phoneNumber: pn, ...(lid ? { lid } : {}) }]);
  else if (lid) rememberContacts([{ id: lid, lid }]);
}

function rememberStatusPrivacy(value) {
  if (value && typeof value === 'object') statusPrivacyAction = value;
}

function normalizePrivacyAction(v) {
  if (!v || typeof v !== 'object') return null;
  const names = { ALLOW_LIST: 0, DENY_LIST: 1, CONTACTS: 2, CLOSE_FRIENDS: 3 };
  let mode;
  if (typeof v.mode === 'string' && names[v.mode] !== undefined) mode = names[v.mode];
  else mode = Number(v.mode);
  if (!Number.isFinite(mode)) mode = null;
  const rawList = Array.isArray(v.userJid) ? v.userJid : Array.isArray(v.jids) ? v.jids : [];
  return { mode, userJid: rawList.map(String).filter(Boolean) };
}

const numOf = (jid) => String(jid || '').split('@')[0].split(':')[0];
const cleanJid = (jid) => {
  const s = String(jid || '').trim();
  if (!s) return '';
  const [userPart, server] = s.split('@');
  if (!server) return '';
  return `${userPart.split(':')[0]}@${server}`;
};

async function toPn(sock, jid) {
  const c = cleanJid(jid);
  if (!c) return '';
  if (c.endsWith('@s.whatsapp.net')) return c;
  if (c.endsWith('@lid')) {
    try {
      if (typeof sock.getPNForLID === 'function') {
        const pn = await sock.getPNForLID(c);
        if (pn && String(pn).endsWith('@s.whatsapp.net')) return cleanJid(pn);
      }
    } catch {}
  }
  return '';
}

// Penerima status = kontak yang diketahui disaring privasi status akun.
async function resolveStatusAudience(sock) {
  const knownPn = new Map(); // nomor -> jid PN
  const knownLid = new Map(); // nomor -> jid LID
  const selfIds = new Set();
  for (const x of [sock.user && sock.user.id, sock.user && sock.user.phoneNumber, sock.user && sock.user.lid]) {
    if (x) selfIds.add(numOf(x));
  }
  const addKnown = (obj) => {
    if (!obj) return;
    const pn = cleanJid(obj.phoneNumber || '');
    const id = cleanJid(obj.id || '');
    const lid = cleanJid(obj.lid || '');
    const pnJid = pn.endsWith('@s.whatsapp.net') ? pn : (id.endsWith('@s.whatsapp.net') ? id : '');
    const lidJid = lid.endsWith('@lid') ? lid : (id.endsWith('@lid') ? id : '');
    if (pnJid && !selfIds.has(numOf(pnJid))) knownPn.set(numOf(pnJid), pnJid);
    if (lidJid && !selfIds.has(numOf(lidJid))) knownLid.set(numOf(lidJid), lidJid);
  };

  for (const c of contacts.values()) addKnown(c);
  try {
    const sessions = require('./sessions');
    for (const jid of sessions.users()) {
      const c = cleanJid(jid);
      if (c.endsWith('@s.whatsapp.net')) addKnown({ id: c, phoneNumber: c });
    }
  } catch {}
  try {
    if (typeof sock.groupFetchAllParticipating === 'function') {
      const groups = await sock.groupFetchAllParticipating();
      for (const g of Object.values(groups || {})) {
        for (const p of (g && g.participants) || []) addKnown(p);
      }
    }
  } catch {}

  let privacy = {};
  try { privacy = (await sock.fetchPrivacySettings(true)) || {}; } catch {}
  const setting = String(privacy.status || 'contacts').toLowerCase();
  const action = normalizePrivacyAction(statusPrivacyAction);
  let recipients = [];
  let rule = setting;

  const resolveList = async (jids) => {
    const out = [];
    const seen = new Set();
    for (const j of jids || []) {
      let target = cleanJid(j);
      if (!target) continue;
      if (target.endsWith('@lid')) {
        const pn = await toPn(sock, target);
        if (pn) target = pn;
      }
      if (!(target.endsWith('@s.whatsapp.net') || target.endsWith('@lid'))) continue;
      const n = numOf(target);
      if (selfIds.has(n) || seen.has(n)) continue;
      seen.add(n);
      out.push(target);
    }
    return out;
  };

  const allKnown = async () => resolveList([...knownPn.values(), ...knownLid.values()]);

  if (action && (action.mode === 0 || action.mode === 3) && action.userJid.length) {
    recipients = await resolveList(action.userJid);
    rule = action.mode === 3 ? 'close_friends' : 'allowlist';
  } else if (setting === 'none' && !(action && (action.mode === 0 || action.mode === 3))) {
    throw new Error("Privasi status akun disetel *none* — tidak ada yang bisa melihat status.");
  } else if (action && action.mode === 1) {
    const denied = new Set();
    for (const j of action.userJid || []) {
      const c = cleanJid(j);
      if (!c) continue;
      denied.add(numOf(c));
      if (c.endsWith('@lid')) {
        const pn = await toPn(sock, c);
        if (pn) denied.add(numOf(pn));
      }
    }
    recipients = (await allKnown()).filter((j) => !denied.has(numOf(j)));
    rule = 'contacts_except';
  } else {
    recipients = await allKnown();
    if (setting === 'contact_blacklist' && action) rule = 'contacts_except';
  }

  if (recipients.length > LIMITS.statusLimit) recipients = recipients.slice(0, LIMITS.statusLimit);
  return { recipients, rule, setting, privacy };
}

// ── utils ffmpeg/ffprobe ────────────────────────────────────────────────────
function run(bin, args, stdin) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args);
    const out = [];
    let err = '';
    p.stdout.on('data', (d) => { if (!stdin) out.push(d); });
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => {
      if (code === 0) resolve({ stdout: Buffer.concat(out), stderr: err });
      else reject(new Error(`${bin} gagal: ${err.trim().slice(-260) || `kode ${code}`}`));
    });
    if (stdin) {
      p.stdin.on('error', () => {});
      p.stdin.end(stdin);
    }
  });
}

function ffprobeFile(file) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file]);
    const out = [];
    let err = '';
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffprobe gagal: ${err.trim().slice(-200)}`));
      try { resolve(JSON.parse(Buffer.concat(out).toString('utf8'))); } catch (e) { reject(e); }
    });
  });
}

function sniff(buf, mimetype = '', fileName = '') {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.alloc(0);
  if (b.length > 12) {
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
    if (b.subarray(0, 8).equals(PNG_SIG)) return 'png';
    if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
    if (b.subarray(4, 8).toString('latin1') === 'ftyp') {
      const brand = b.subarray(8, 12).toString('latin1').toLowerCase();
      if (/^(heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1|heif)$/.test(brand)) return 'heic';
      if (/^(avif|avis)$/.test(brand)) return 'avif';
      if (/^(mp41|mp42|isom|iso2|avc1|m4v |dash)$/.test(brand)) return 'mp4';
      if (/^qt  $/.test(brand)) return 'mov';
    }
  }
  const mt = String(mimetype || '').toLowerCase();
  const ext = (String(fileName || '').split('.').pop() || '').toLowerCase();
  if (mt.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'avif'].includes(ext)) {
    if (mt.includes('jpeg') || mt.includes('jpg') || ['jpg', 'jpeg'].includes(ext)) return 'jpg';
    if (mt.includes('png') || ext === 'png') return 'png';
    if (mt.includes('webp') || ext === 'webp') return 'webp';
    if (mt.includes('heic') || mt.includes('heif') || ['heic', 'heif'].includes(ext)) return 'heic';
    if (mt.includes('avif') || ext === 'avif') return 'avif';
  }
  if (mt.startsWith('video/') || ['mp4', 'mov', 'mkv', 'm4v', 'webm', 'avi', '3gp'].includes(ext)) {
    if (['mp4', 'm4v', 'mov', 'mkv', 'webm', 'avi', '3gp'].includes(ext)) return ext;
    if (mt.includes('mp4')) return 'mp4';
    if (mt.includes('quicktime')) return 'mov';
    if (mt.includes('matroska')) return 'mkv';
    return 'video';
  }
  return null;
}

function maxDurationFor(width, height) {
  const shortSide = Math.min(Number(width) || 0, Number(height) || 0);
  return shortSide > 720 ? LIMITS.maxDur1080 : LIMITS.maxDur720;
}

function parseFps(rate) {
  const s = String(rate || '');
  if (!s) return 0;
  const [a, b] = s.split('/').map(Number);
  if (!b) return a || 0;
  return b ? a / b : 0;
}

function ensureTmpDir() {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  return fs.mkdtempSync(path.join(TMP_ROOT, 'swhd-'));
}

// ── FOTO ────────────────────────────────────────────────────────────────────
async function convertImageToJpg(buf, fmt, dir) {
  const inFile = path.join(dir, `in.${fmt === 'heic' ? 'heic' : fmt}`);
  fs.writeFileSync(inFile, buf);
  const outFile = path.join(dir, 'out.jpg');

  // 1) ffmpeg (webp/avif/png/jpg) dengan -q:v 1 (kualitas tertinggi)
  try {
    await run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', inFile, '-frames:v', '1', '-q:v', '1', outFile]);
    if (fs.existsSync(outFile) && fs.statSync(outFile).size > 100) return fs.readFileSync(outFile);
  } catch {}

  // 2) heif-convert (libheif) untuk HEIC/HEIF — kualitas 100, tanpa resize
  if (fmt === 'heic' || fmt === 'heif') {
    try {
      const outDir = path.join(dir, 'heif');
      fs.mkdirSync(outDir, { recursive: true });
      await run('heif-convert', ['-q', '100', '-o', path.join(outDir, 'img.jpg'), inFile]);
      const files = fs.readdirSync(outDir).filter((f) => /\.jpe?g$/i.test(f)).sort();
      if (files.length) return fs.readFileSync(path.join(outDir, files[0]));
    } catch {}
    // 3) cadangan: heif-convert gaya output bernomor tanpa -o
    try {
      const outBase = path.join(dir, 'heif2.jpg');
      await run('heif-convert', ['-q', '100', inFile, outBase]);
      const files = fs.readdirSync(dir).filter((f) => /^heif2.*\.jpe?g$/i.test(f)).sort();
      if (files.length) return fs.readFileSync(path.join(dir, files[0]));
    } catch {}
  }

  // 4) sharp (jika libvips mendukung HEIF/AVIF)
  try {
    const sharp = require('sharp');
    return await sharp(buf, { failOn: 'none' }).jpeg({ quality: 100 }).toBuffer();
  } catch (e) {
    throw new Error(`Gagal konversi foto ${fmt.toUpperCase()} → JPG: ${e.message.slice(0, 120)}`);
  }
}

async function prepareImage(buf, fmt, dir) {
  fmt = fmt || 'img';
  if (fmt === 'jpg' || fmt === 'jpeg') {
    return {
      kind: 'image',
      parts: [{ buffer: buf, mimetype: 'image/jpeg', ext: 'jpg', mode: 'passthrough', label: 'JPG apa adanya' }],
      meta: { sourceType: 'jpg', outType: 'jpg', mode: 'passthrough' },
    };
  }
  if (fmt === 'png') {
    return {
      kind: 'image',
      parts: [{ buffer: buf, mimetype: 'image/png', ext: 'png', mode: 'passthrough', label: 'PNG apa adanya' }],
      meta: { sourceType: 'png', outType: 'png', mode: 'passthrough' },
    };
  }
  const jpg = await convertImageToJpg(buf, fmt, dir);
  return {
    kind: 'image',
    parts: [{ buffer: jpg, mimetype: 'image/jpeg', ext: 'jpg', mode: 'convert', label: `${fmt.toUpperCase()} → JPG (-q:v 1)` }],
    meta: { sourceType: fmt, outType: 'jpg', mode: 'convert' },
  };
}

// ── VIDEO ───────────────────────────────────────────────────────────────────
function ffmpegVideoArgs({ inFile, outFile, start, dur, mode, audioCopy, videoKbps }) {
  const args = ['-y', '-hide_banner', '-loglevel', 'error'];
  // -ss sebelum -i (akurat untuk transcode; untuk copy dipilih di keyframe).
  if (start > 0) args.push('-ss', String(start));
  args.push('-i', inFile, '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn');
  // -t wajib SETELAH -i supaya jadi durasi output, bukan durasi input.
  if (dur > 0) args.push('-t', String(dur));
  if (mode === 'copy') {
    args.push('-c:v', 'copy');
  } else if (mode === 'bitrate') {
    const k = Math.max(150, Math.min(30000, Math.round(videoKbps || 800)));
    args.push('-c:v', 'libx264', '-preset', 'medium', '-b:v', `${k}k`, '-maxrate', `${k}k`, '-bufsize', `${k * 2}k`, '-pix_fmt', 'yuv420p');
  } else {
    args.push('-c:v', 'libx264', '-preset', 'medium', '-crf', String(LIMITS.crf), '-pix_fmt', 'yuv420p');
  }
  if (mode === 'copy' && audioCopy) args.push('-c:a', 'copy');
  else args.push('-c:a', 'aac', '-b:a', '128k');
  args.push('-movflags', '+faststart', '-avoid_negative_ts', 'make_zero', outFile);
  return args;
}

function ffprobeKeyframes(file) {
  return new Promise((resolve) => {
    const p = spawn('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time,flags', '-of', 'csv=p=0', file]);
    const out = [];
    p.stdout.on('data', (d) => out.push(d));
    p.on('error', () => resolve([]));
    p.on('close', () => {
      const times = [];
      for (const line of Buffer.concat(out).toString('utf8').split('\n')) {
        const [t, flags] = line.trim().split(',');
        if (!flags || !flags.includes('K')) continue;
        const v = parseFloat(t);
        if (Number.isFinite(v)) times.push(v);
      }
      resolve([...new Set(times)].sort((a, b) => a - b));
    });
  });
}

function fixedRanges(totalDur, maxDur) {
  if (!(totalDur > 0)) return [{ start: 0, dur: 0 }];
  const n = totalDur > maxDur + 0.05 ? Math.ceil(totalDur / maxDur - 1e-6) : 1;
  const out = [];
  for (let i = 0; i < n; i++) {
    const start = i * maxDur;
    out.push({ start, dur: n > 1 ? Math.min(maxDur, Math.max(0.1, totalDur - start)) : totalDur });
  }
  return out;
}

// Rencana potongan copy: selalu mulai/berhenti di keyframe agar isi tidak
// terduplikasi / hilang. Kalau GOP terlalu jarang, fallback ke encode presisi.
async function copyRanges(inFile, totalDur, maxDur) {
  if (!(totalDur > maxDur + 0.05)) return [{ start: 0, dur: totalDur || 0 }];
  const kfs = await ffprobeKeyframes(inFile);
  const internal = kfs.filter((t) => t > 0.05 && t < totalDur - 0.05);
  const ranges = [];
  let start = 0;
  while (start < totalDur - 0.05) {
    if (totalDur - start <= maxDur + 0.05) { ranges.push({ start, dur: totalDur - start }); start = totalDur; break; }
    const target = start + maxDur;
    const cand = internal.filter((t) => t > start + 0.2 && t <= target + 0.001);
    if (!cand.length) return null;
    const end = cand[cand.length - 1];
    if (end - start > maxDur + 0.05 || end <= start + 0.05) return null;
    ranges.push({ start, dur: end - start });
    start = end;
  }
  return ranges.length ? ranges : null;
}

async function prepareVideo(buf, extHint, dir) {
  const inExt = ['mp4', 'mov', 'mkv', 'm4v', 'webm', 'avi', '3gp'].includes(extHint) ? extHint : 'mp4';
  const inFile = path.join(dir, `in.${inExt}`);
  fs.writeFileSync(inFile, buf);
  const info = await ffprobeFile(inFile);
  const streams = info.streams || [];
  const v = streams.find((s) => s.codec_type === 'video');
  if (!v) throw new Error('File video tidak memiliki stream gambar.');
  const a = streams.find((s) => s.codec_type === 'audio');
  const vcodec = String(v.codec_name || '').toLowerCase();
  const acodec = a ? String(a.codec_name || '').toLowerCase() : '';
  const width = Number(v.width) || 0;
  const height = Number(v.height) || 0;
  const fps = parseFps(v.avg_frame_rate) || parseFps(v.r_frame_rate) || 0;
  let duration = parseFloat((info.format && info.format.duration) || v.duration || '0');
  if (!Number.isFinite(duration) || duration < 0) duration = 0;
  const fmtName = String((info.format && info.format.format_name) || '').toLowerCase();
  const container = inExt === 'm4v' ? 'mp4' : inExt;
  const videoOk = vcodec === 'h264';
  const audioOk = !a || acodec === 'aac';
  const maxDur = maxDurationFor(width, height);
  const origSize = buf.length;

  // 1) mp4 H.264 + AAC, sudah dalam batas → apa adanya.
  if (container === 'mp4' && videoOk && audioOk && origSize < LIMITS.maxBytes && duration > 0 && duration <= maxDur + 0.05) {
    return {
      kind: 'video',
      parts: [{ buffer: buf, mimetype: 'video/mp4', ext: 'mp4', mode: 'passthrough', duration, width, height, fps, label: 'MP4 H.264+AAC apa adanya' }],
      meta: { sourceType: container, sourceCodec: vcodec, sourceAudio: acodec, width, height, fps, duration, maxDur, mode: 'passthrough' },
    };
  }

  // 2) Tentukan jalur: copy video (mp4/mov/mkv H.264) atau encode libx264 CRF 15.
  const copyAllowed = videoOk && (fmtName.includes('mp4') || fmtName.includes('mov') || fmtName.includes('matroska') || ['mp4', 'mov', 'mkv', 'm4v'].includes(inExt));
  const baseMode = copyAllowed ? 'copy' : 'encode';
  const audioCopy = acodec === 'aac';
  const labelBase = baseMode === 'copy'
    ? (container === 'mp4' ? 'MP4 H.264 remux/pecah (-c:v copy)' : `${container.toUpperCase()} → MP4 remux (-c:v copy)`)
    : `${container.toUpperCase()} ${vcodec.toUpperCase()} → H.264 CRF ${LIMITS.crf}`;

  const totalDur = duration > 0 ? duration : 0;
  let ranges = null;
  let planMode = baseMode;
  if (baseMode === 'copy') {
    ranges = await copyRanges(inFile, totalDur, maxDur);
    if (!ranges) { planMode = 'encode'; ranges = fixedRanges(totalDur, maxDur); }
  } else {
    ranges = fixedRanges(totalDur, maxDur);
  }

  const parts = [];
  let counter = 0;

  async function encodeAttempt(start, dur, mode, ratio = 1) {
    const outFile = path.join(dir, `seg-${++counter}.mp4`);
    let kbps = 800;
    if (mode === 'bitrate') {
      const targetBits = LIMITS.maxBytes * 8 * 0.88 * ratio;
      const audioKbps = a ? 128 : 0;
      const d = Math.max(0.5, dur || totalDur || maxDur);
      kbps = Math.max(150, Math.floor((targetBits / d - audioKbps * 1000) / 1000));
    }
    await run('ffmpeg', ffmpegVideoArgs({ inFile, outFile, start, dur, mode, audioCopy, videoKbps: kbps }));
    const out = fs.readFileSync(outFile);
    let outDur = dur || totalDur;
    try {
      const pi = await ffprobeFile(outFile);
      const d = parseFloat((pi.format && pi.format.duration) || (pi.streams && pi.streams[0] && pi.streams[0].duration));
      if (Number.isFinite(d) && d > 0) outDur = d;
    } catch {}
    try { fs.unlinkSync(outFile); } catch {}
    return { buffer: out, duration: outDur, mode, kbps };
  }

  async function processRange(start, dur, mode, depth = 0) {
    const res = await encodeAttempt(start, dur, mode);
    // Potongan copy kosong / terpotong jauh (GOP jarang) → encode ulang presisi.
    if (mode === 'copy' && (res.buffer.length < 1024 || (dur > 0 && res.duration < dur * 0.5))) {
      return processRange(start, dur, 'encode', depth + 1);
    }
    // Potongan copy yang ternyata lebih panjang dari batas → encode ulang presisi.
    if (mode === 'copy' && res.duration > maxDur + 0.6 && dur > 0) {
      return processRange(start, dur, 'encode', depth + 1);
    }
    if (res.buffer.length < LIMITS.maxBytes) return [res];
    if (mode === 'copy') return processRange(start, dur, 'encode', depth + 1);
    if (mode === 'encode') return processRange(start, dur, 'bitrate', depth + 1);
    // mode bitrate masih terlalu besar → belah dua bila cukup panjang, atau turunkan bitrate.
    if (dur > 2 && depth < 4) {
      const half = dur / 2;
      const left = await processRange(start, half, 'bitrate', depth + 1);
      const right = await processRange(start + half, dur - half, 'bitrate', depth + 1);
      return [...left, ...right];
    }
    if (depth < 5) {
      const res2 = await encodeAttempt(start, dur, 'bitrate', 0.7);
      return res2.buffer.length < LIMITS.maxBytes ? [res2] : [res2];
    }
    return [res];
  }

  for (const rg of ranges) {
    const chunks = await processRange(rg.start, rg.dur, planMode);
    for (const c of chunks) {
      const modeLabel = c.mode === 'copy' ? 'remux -c:v copy' : c.mode === 'bitrate' ? `H.264 bitrate ${c.kbps}k` : `H.264 CRF ${LIMITS.crf}`;
      parts.push({
        buffer: c.buffer,
        mimetype: 'video/mp4',
        ext: 'mp4',
        mode: c.mode,
        duration: c.duration,
        width,
        height,
        fps,
        label: planMode === 'copy' && c.mode === 'copy' ? labelBase : `${labelBase.split(' → ')[0]} → ${modeLabel}`,
      });
    }
  }

  return {
    kind: 'video',
    parts,
    meta: {
      sourceType: container,
      sourceCodec: vcodec,
      sourceAudio: acodec,
      width,
      height,
      fps,
      duration: totalDur,
      maxDur,
      mode: planMode,
      container: fmtName,
    },
  };
}

// Entry: olah buffer media dari reply (foto/video).
async function prepareMedia({ buf, kind, mimetype, fileName }) {
  if (!buf || !buf.length) throw new Error('Media kosong / gagal diunduh.');
  const extHint = (String(fileName || '').split('.').pop() || '').toLowerCase();
  let fmt = sniff(buf, mimetype, fileName);
  const mt = String(mimetype || '').toLowerCase();
  const IMG_FMTS = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'avif'];
  const VID_FMTS = ['mp4', 'mov', 'mkv', 'm4v', 'webm', 'avi', '3gp', 'video'];
  const IMG_EXT = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'avif', 'gif'];
  const VID_EXT = ['mp4', 'mov', 'mkv', 'm4v', 'webm', 'avi', '3gp'];
  let looksVideo;
  if (VID_FMTS.includes(fmt)) looksVideo = true;
  else if (IMG_FMTS.includes(fmt)) looksVideo = false;
  else looksVideo = kind === 'video' || mt.startsWith('video/') || VID_EXT.includes(extHint);
  const looksImage = !looksVideo && (kind === 'image' || kind === 'sticker' || mt.startsWith('image/') || IMG_EXT.includes(extHint) || IMG_FMTS.includes(fmt));
  if (!looksImage && !looksVideo) throw new Error(`Jenis file tidak didukung (${mimetype || extHint || 'tidak dikenal'}). Balas foto atau video.`);

  const dir = ensureTmpDir();
  try {
    if (looksImage) return await prepareImage(buf, fmt, dir);
    const vidExt = ['mp4', 'mov', 'mkv', 'm4v', 'webm', 'avi', '3gp'].includes(extHint) ? extHint : (fmt || 'mp4');
    return await prepareVideo(buf, vidExt, dir);
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}

// Kirim hasil olahan ke status@broadcast memakai audience dari privasi akun.
async function postStatus(sock, prepared, caption = '') {
  const aud = await resolveStatusAudience(sock);
  if (!aud.recipients.length) {
    throw new Error('Tidak ada penerima status yang bisa dipakai (kontak kosong / dibatasi privasi status).');
  }
  const opts = { statusJidList: aud.recipients, broadcast: true };
  const sent = [];
  for (let i = 0; i < prepared.parts.length; i++) {
    const p = prepared.parts[i];
    const cap = i === 0 ? String(caption || '') : '';
    const content = p.mimetype.startsWith('video/')
      ? { video: p.buffer, mimetype: p.mimetype, caption: cap, gifPlayback: false }
      : { image: p.buffer, mimetype: p.mimetype, caption: cap };
    sent.push(await sock.sendMessage('status@broadcast', content, opts));
    if (i < prepared.parts.length - 1) await sleep(1200);
  }
  return { sent, audience: aud };
}

module.exports = {
  prepareMedia,
  postStatus,
  resolveStatusAudience,
  rememberContacts,
  rememberMsg,
  rememberStatusPrivacy,
  sniff,
  maxDurationFor,
  LIMITS,
  _test: { contacts, normalizePrivacyAction, mb, secs, getStatusPrivacy: () => statusPrivacyAction, reset: () => { contacts.clear(); statusPrivacyAction = null; } },
};
