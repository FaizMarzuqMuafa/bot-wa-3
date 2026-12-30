// LIVE PHOTO (.livephoto / .photolive): kirim video sebagai Live/Motion Photo.
// Parent = cover JPG (imageMessage), child = video MP4 di-associate via proto.
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const execFileAsync = promisify(execFile);

const TMP_ROOT = '/tmp/opencode';
const MAX_DURATION_SEC = 15;

function baileysContext() {
  const B = globalThis.__BAILEYS__;
  if (!B || typeof B.generateWAMessage !== 'function' || !B.proto) {
    throw new Error('Baileys (globalThis.__BAILEYS__) belum siap');
  }
  const paired = B.proto.ContextInfo && B.proto.ContextInfo.PairedMediaType;
  const assoc = B.proto.MessageAssociation && B.proto.MessageAssociation.AssociationType;
  const parentType = paired && paired.MOTION_PHOTO_PARENT;
  const childType = paired && paired.MOTION_PHOTO_CHILD;
  const assocType = assoc && assoc.MOTION_PHOTO;
  if (parentType == null || childType == null || assocType == null) {
    throw new Error('Enum MOTION_PHOTO_PARENT/MOTION_PHOTO_CHILD/MOTION_PHOTO tidak ada di proto Baileys');
  }
  return { B, parentType, childType, assocType };
}

async function ffprobeJson(file) {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file,
  ], { maxBuffer: 8 * 1024 * 1024 });
  return JSON.parse(stdout);
}

async function ffmpegRun(args) {
  await execFileAsync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { maxBuffer: 16 * 1024 * 1024 });
}

function guessExt(mimetype, fileName) {
  const ext = path.extname(String(fileName || '')).replace('.', '').toLowerCase();
  if (/^[a-z0-9]{2,5}$/.test(ext)) return ext;
  const mt = String(mimetype || '').toLowerCase();
  if (mt.includes('mp4')) return 'mp4';
  if (mt.includes('quicktime')) return 'mov';
  if (mt.includes('matroska')) return 'mkv';
  if (mt.includes('webm')) return 'webm';
  if (mt.includes('3gpp')) return '3gp';
  return 'mp4';
}

// Cek container MP4 asli via brand ftyp (qt = MOV bukan MP4).
function looksLikeMp4(buf, ext) {
  if (buf.length > 12 && buf.subarray(4, 8).toString('latin1') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('latin1').toLowerCase();
    if (brand === 'qt  ') return false;
    if (/^(mp41|mp42|isom|iso2|avc1|m4v |dash|msnv|iso5|iso6)$/.test(brand)) return true;
    return ext === 'mp4' || ext === 'm4v';
  }
  return ext === 'mp4' || ext === 'm4v';
}

// Olah video: validasi durasi, pastikan MP4 H.264+AAC (convert bila perlu),
// ambil frame pertama jadi cover.jpg. Folder temp unik selalu dihapus.
async function prepareLivePhoto({ buf, mimetype, fileName, seconds }) {
  if (!buf || !buf.length) throw new Error('Video kosong / gagal diunduh.');
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  const dir = fs.mkdtempSync(path.join(TMP_ROOT, 'livephoto-'));
  try {
    const inExt = guessExt(mimetype, fileName);
    const inFile = path.join(dir, `in.${inExt}`);
    fs.writeFileSync(inFile, buf);

    const info = await ffprobeJson(inFile);
    const streams = info.streams || [];
    const v = streams.find((s) => s.codec_type === 'video');
    const a = streams.find((s) => s.codec_type === 'audio');
    if (!v) throw new Error('File tidak punya stream video.');
    const vcodec = String(v.codec_name || '').toLowerCase();
    const acodec = a ? String(a.codec_name || '').toLowerCase() : '';
    let duration = parseFloat((info.format && info.format.duration) || v.duration || '0');
    if (!Number.isFinite(duration) || duration <= 0) duration = Number(seconds) || 0;

    if (duration > MAX_DURATION_SEC + 0.05) {
      const err = new Error('Maksimal video 15 detik');
      err.code = 'MAX_DURATION';
      throw err;
    }

    const mp4 = looksLikeMp4(buf, inExt);
    const compliant = mp4 && vcodec === 'h264' && acodec === 'aac';
    let finalFile = inFile;

    if (!compliant) {
      finalFile = path.join(dir, 'final.mp4');
      const args = ['-i', inFile];
      if (!a) args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
      args.push('-map', '0:v:0');
      if (a) args.push('-map', '0:a:0');
      else args.push('-map', '1:a:0', '-shortest');
      args.push(
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', finalFile,
      );
      await ffmpegRun(args);
    }

    const coverFile = path.join(dir, 'cover.jpg');
    await ffmpegRun(['-i', finalFile, '-frames:v', '1', '-q:v', '2', coverFile]);
    if (!fs.existsSync(coverFile) || fs.statSync(coverFile).size < 100) {
      throw new Error('Gagal mengambil cover dari frame pertama.');
    }

    return {
      cover: fs.readFileSync(coverFile),
      video: compliant ? buf : fs.readFileSync(finalFile),
      duration,
      converted: !compliant,
      sourceVideoCodec: vcodec,
      sourceAudioCodec: acodec || '-',
    };
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}

// Kirim parent (image cover) lalu child (video) via relayMessage.
async function sendLivePhoto(sock, jid, { cover, video }) {
  const { B, parentType, childType, assocType } = baileysContext();
  if (!sock || typeof sock.relayMessage !== 'function') throw new Error('socket.relayMessage tidak tersedia');
  if (typeof sock.waUploadToServer !== 'function') throw new Error('socket.waUploadToServer tidak tersedia');
  const userJid = sock.user && sock.user.id;
  const makeOpts = () => ({ upload: sock.waUploadToServer, userJid });

  const parent = await B.generateWAMessage(jid, { image: cover, mimetype: 'image/jpeg' }, makeOpts());
  const parentImg = parent && parent.message && parent.message.imageMessage;
  if (!parentImg) throw new Error('imageMessage parent gagal dibuat');
  parentImg.contextInfo = { ...(parentImg.contextInfo || {}), pairedMediaType: parentType };
  await sock.relayMessage(jid, parent.message, { messageId: parent.key.id });

  const child = await B.generateWAMessage(jid, { video, mimetype: 'video/mp4' }, makeOpts());
  const childVid = child && child.message && child.message.videoMessage;
  if (!childVid) throw new Error('videoMessage child gagal dibuat');
  childVid.contextInfo = { ...(childVid.contextInfo || {}), pairedMediaType: childType };
  child.message.messageContextInfo = {
    ...(child.message.messageContextInfo || {}),
    messageAssociation: { associationType: assocType, parentMessageKey: parent.key },
  };
  await sock.relayMessage(jid, child.message, { messageId: child.key.id });
  return { parent, child, parentType, childType, assocType };
}

module.exports = { prepareLivePhoto, sendLivePhoto, baileysContext, MAX_DURATION_SEC };
