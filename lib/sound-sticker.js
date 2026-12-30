// SOUND STICKER (stiker WhatsApp asli yang punya suara) — via protobuf field 134.
//
// Struktur yang dipakai WhatsApp (hasil reverse engineering, dipakai juga oleh
// bot komunitas whatsapp-figurinhas-com-som):
//   Message
//    └─ 134 FutureProofMessage
//         └─ 1 Message
//              └─ 26 StickerMessage (WebP 512x512)
//                   └─ 26 AudioMessage (Ogg/Opus + streamingSidecar)
//
// Proto Baileys tidak punya field 134 (Message) maupun field 26 di StickerMessage,
// jadi kita TIDAK mengedit node_modules: proto.Message.encode ditambal saat runtime.
// Untuk pesan yang ditandai (Symbol), field stickerMessage biasa dibuang dan
// envelope 134 ditulis sebagai gantinya.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const B = globalThis.__BAILEYS__ || {};
const { proto, prepareWAMessageMedia, generateWAMessageFromContent, getMediaKeys } = B;

const FIELD_STICKER = 26;        // Message.stickerMessage
const FIELD_STICKER_AUDIO = 26;  // StickerMessage.<audio> (tidak ada di proto)
const FIELD_WRAPPER = 134;       // Message.<FutureProofMessage stiker bersuara>
const FIELD_FUTURE = 1;          // FutureProofMessage.message
const SIDECAR_CHUNK = 64 * 1024;
const ASSOCIATION_STICKER_ANNOTATION = 11; // proto.MessageAssociation.AssociationType.STICKER_ANNOTATION

const MARK = Symbol.for('nero-md.sound-sticker.wrapper');
const TMP = path.join(os.tmpdir(), 'nero-soundsticker');
fs.mkdirSync(TMP, { recursive: true });

function varint(value) {
  const bytes = [];
  do {
    let byte = value % 128;
    value = Math.floor(value / 128);
    if (value) byte |= 0x80;
    bytes.push(byte);
  } while (value);
  return Buffer.from(bytes);
}
function lenField(field, payload) {
  return Buffer.concat([varint(field * 8 + 2), varint(payload.length), payload]);
}

// Envelope 134 -> 1 -> 26(sticker) -> 26(audio)
function buildWrapper(sticker, audio) {
  const stickerBytes = Buffer.concat([
    proto.Message.StickerMessage.encode(sticker).finish(),
    lenField(FIELD_STICKER_AUDIO, proto.Message.AudioMessage.encode(audio).finish()),
  ]);
  const inner = lenField(FIELD_STICKER, stickerBytes);
  return lenField(FIELD_FUTURE, inner);
}

let encoderInstalled = false;
function installEncoder() {
  if (encoderInstalled) return;
  const original = proto.Message.encode;
  const patched = function encode(message, writer) {
    const wrapper = message && message[MARK];
    if (!wrapper) return original.call(proto.Message, message, writer);
    // stickerMessage hanya dipakai Baileys untuk menandai mediatype=sticker.
    const rest = { ...message };
    delete rest.stickerMessage;
    const out = original.call(proto.Message, rest, writer);
    out.uint32(FIELD_WRAPPER * 8 + 2).bytes(wrapper);
    return out;
  };
  proto.Message.encode = patched;
  encoderInstalled = true;
}

// streamingSidecar: 10 byte pertama HMAC-SHA256 tiap blok 64 KiB dari file
// terenkripsi, dirantai dengan 16 byte sebelumnya (IV di blok pertama).
async function createStreamingSidecar(audio, mediaKey, fileEncSha256) {
  const { iv, cipherKey, macKey } = await getMediaKeys(Buffer.from(mediaKey), 'audio');
  if (!iv || !cipherKey || !macKey) throw new Error('kunci media audio tidak ditemukan');
  const cipher = crypto.createCipheriv('aes-256-cbc', cipherKey, iv);
  const encrypted = Buffer.concat([cipher.update(audio), cipher.final()]);
  const mac = crypto.createHmac('sha256', macKey).update(iv).update(encrypted).digest().subarray(0, 10);
  const hash = crypto.createHash('sha256').update(encrypted).update(mac).digest();
  if (hash.length !== fileEncSha256.length || !crypto.timingSafeEqual(hash, Buffer.from(fileEncSha256))) {
    throw new Error('streamingSidecar tidak cocok dengan file yang di-upload');
  }
  const parts = [];
  for (let start = 0; start < encrypted.length; start += SIDECAR_CHUNK) {
    const prev = start === 0 ? iv : encrypted.subarray(start - 16, start);
    const chunk = encrypted.subarray(start, start + SIDECAR_CHUNK);
    parts.push(crypto.createHmac('sha256', macKey).update(prev).update(chunk).digest().subarray(0, 10));
  }
  return Buffer.concat(parts);
}

function run(cmd, args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args);
    let err = '';
    const t = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} reject(new Error('ffmpeg timeout')); }, timeoutMs);
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    p.on('error', (e) => { clearTimeout(t); reject(e); });
    p.on('close', (code) => {
      clearTimeout(t);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg (${code}): ${err.split('\n').filter(Boolean).slice(-2).join(' ')}`));
    });
  });
}

async function probeDuration(file) {
  try {
    const out = await new Promise((resolve, reject) => {
      const p = spawn('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file]);
      let s = '';
      p.stdout.on('data', (d) => { s += d; });
      p.on('error', reject);
      p.on('close', () => resolve(s.trim()));
    });
    const n = Number(out);
    return Number.isFinite(n) ? n : 0;
  } catch { return 0; }
}

// Gambar -> stiker WebP 512x512 (latar transparan, tidak gepeng).
async function imageToStickerWebp(imageBuf) {
  const sharp = require('sharp');
  return sharp(imageBuf)
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 88 })
    .toBuffer();
}

// Satu/dua audio -> Ogg Opus (format yang diminta WhatsApp untuk stiker bersuara).
async function mergeToOpus(audios, mix = false, maxSec = 30) {
  const dir = fs.mkdtempSync(path.join(TMP, 'aud-'));
  try {
    const inputs = audios.map((a, i) => {
      const ext = /ogg|opus/i.test(a.mime || '') ? 'ogg' : /wav/i.test(a.mime || '') ? 'wav' : 'mp3';
      const p = path.join(dir, `in${i + 1}.${ext}`);
      fs.writeFileSync(p, a.buf);
      return p;
    });
    const out = path.join(dir, 'out.ogg');
    const args = ['-y', '-loglevel', 'error'];
    for (const p of inputs) args.push('-i', p);
    if (inputs.length >= 2) {
      const filter = [
        '[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono[a0]',
        '[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono[a1]',
        mix
          ? '[a0][a1]amix=inputs=2:duration=longest:normalize=0[aout]'
          : '[a0][a1]concat=n=2:v=0:a=1[aout]',
      ].join(';');
      args.push('-filter_complex', filter, '-map', '[aout]');
    }
    args.push('-c:a', 'libopus', '-b:a', '48k', '-ac', '1', '-ar', '48000', '-t', String(maxSec), '-f', 'ogg', out);
    await run('ffmpeg', args);
    const durationMs = Math.round((await probeDuration(out)) * 1000);
    return { buf: fs.readFileSync(out), durationMs };
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}

async function uploadAudio(sock, audio) {
  const media = await prepareWAMessageMedia(
    { audio, mimetype: 'audio/ogg; codecs=opus', seconds: 1 },
    { upload: sock.waUploadToServer, mediaUploadTimeoutMs: 60000 },
  );
  const audioMessage = media.audioMessage;
  if (!audioMessage?.mediaKey || !audioMessage.fileEncSha256) throw new Error('gagal menyiapkan audio');
  audioMessage.streamingSidecar = await createStreamingSidecar(audio, audioMessage.mediaKey, audioMessage.fileEncSha256);
  return audioMessage;
}

// Kirim pesan stiker (WebP). Bisa:
//  - stiker biasa,
//  - stiker bersuara (kalau `audio` diisi -> envelope field 134),
//  - "stiker reaksi" (kalau `parentKey` diisi -> messageAssociation tipe 11).
async function sendStickerMessage(sock, jid, { sticker, audio, durationMs = 0, quoted, isAnimated = false, parentKey = null, associationType = ASSOCIATION_STICKER_ANNOTATION, seconds = 0 }) {
  if (!sock?.user?.id) throw new Error('socket belum siap');
  const [visual, audioMessage] = await Promise.all([
    prepareWAMessageMedia(
      { sticker, isAnimated, width: 512, height: 512 },
      { upload: sock.waUploadToServer, mediaUploadTimeoutMs: 60000 },
    ),
    audio && audio.length ? uploadAudio(sock, audio) : Promise.resolve(null),
  ]);
  if (!visual?.stickerMessage) throw new Error('gagal menyiapkan stiker');
  if (audioMessage) audioMessage.seconds = Math.max(1, Math.ceil((durationMs || seconds * 1000 || 1000) / 1000));

  const message = generateWAMessageFromContent(jid, visual, { userJid: sock.user.id, quoted });
  const content = message.message;
  if (!content?.stickerMessage || !message.key?.id) throw new Error('gagal menyusun pesan stiker');
  content.stickerMessage.isAnimated = !!isAnimated;
  // Stiker reaksi: tempelkan ke pesan induk lewat messageAssociation (album
  // memakai mekanisme yang sama). Tipe 11 = STICKER_ANNOTATION di WAProto.
  if (parentKey?.id) {
    content.messageContextInfo = {
      ...(content.messageContextInfo || {}),
      messageSecret: crypto.randomBytes(32),
      messageAssociation: {
        associationType: Number(associationType) || ASSOCIATION_STICKER_ANNOTATION,
        parentMessageKey: parentKey,
      },
    };
  }
  if (audioMessage) {
    content[MARK] = buildWrapper(content.stickerMessage, audioMessage);
    installEncoder();
  }
  // Daftarkan penunggu ack SEBELUM kirim (ack cepat bisa hilang kalau setelah).
  const canAck = typeof sock.waitForMessageAck === 'function';
  const ackPromise = canAck ? sock.waitForMessageAck(message.key.id, 12000) : null;
  ackPromise?.catch(() => {});
  await sock.relayMessage(jid, content, { messageId: message.key.id });
  if (ackPromise) {
    try {
      await ackPromise;
    } catch (e) {
      const timedOut = e?.output?.statusCode === 408 || /Timed out/i.test(e?.message || '');
      if (!timedOut) throw new Error(`server menolak stiker bersuara: ${e?.message || e}`);
    }
  }
  return message.key.id;
}

// Stiker bersuara (envelope 134) — dipakai .stickeraudio.
const sendSoundSticker = (sock, jid, opts) => sendStickerMessage(sock, jid, opts);

// Stiker reaksi: stiker (opsional bersuara) ditempel ke pesan yang direply.
const sendStickerReaction = (sock, jid, { parentKey, ...opts }) => {
  if (!parentKey?.id) throw new Error('parentKey (pesan induk) wajib diisi');
  return sendStickerMessage(sock, jid, { ...opts, parentKey });
};

// ── DECODER: terima stiker bersuara yang masuk ──────────────────────────────
// Baileys membuang field yang tidak dikenal, jadi stiker bersuara yang MASUK
// akan tampak kosong. Patch proto.Message.decode: kalau byte-nya punya tag
// field 134, baca envelope-nya dan kembalikan sebagai stiker biasa + audio.
const SOUND_STICKER_AUDIO = 'soundStickerAudio'; // properti teks (bukan Symbol) supaya aman di-copy
const SOUND_TAG = Buffer.from([0xb2, 0x08]); // tag field 134 (134*8+2 = 0x432 -> varint b2 08)

function lengthFields(data) {
  const out = [];
  let pos = 0;
  const varintAt = () => {
    let result = 0, shift = 0, byte;
    do {
      if (pos >= data.length) throw new Error('protobuf terpotong');
      byte = data[pos++];
      result += (byte & 0x7f) * 2 ** shift;
      shift += 7;
    } while (byte & 0x80);
    return result;
  };
  while (pos < data.length) {
    const tag = varintAt(), field = Math.floor(tag / 8), wire = tag % 8;
    if (wire === 0) varintAt();
    else if (wire === 1) pos += 8;
    else if (wire === 5) pos += 4;
    else if (wire === 2) { const size = varintAt(); out.push([field, data.subarray(pos, pos + size)]); pos += size; }
    else throw new Error(`wire type ${wire} tidak didukung`);
    if (pos > data.length) throw new Error('protobuf terpotong');
  }
  return out;
}
const fieldBytes = (data, field) => lengthFields(data).find(([n]) => n === field)?.[1];

// Baca Message.134 -> 1 -> 26 (stiker) -> 26 (audio). undefined kalau bukan.
function readSoundSticker(bytes) {
  try {
    const wrapper = fieldBytes(bytes, FIELD_WRAPPER);
    const inner = wrapper && fieldBytes(wrapper, FIELD_FUTURE);
    const stickerBytes = inner && fieldBytes(inner, FIELD_STICKER);
    if (!stickerBytes) return undefined;
    const audioBytes = fieldBytes(stickerBytes, FIELD_STICKER_AUDIO);
    return {
      sticker: proto.Message.StickerMessage.decode(stickerBytes),
      audio: audioBytes ? proto.Message.AudioMessage.decode(audioBytes) : undefined,
    };
  } catch { return undefined; }
}

// Audio yang menempel pada stiker bersuara (hasil decoder) — undefined kalau stiker biasa.
function stickerAudio(sticker) {
  return sticker?.[SOUND_STICKER_AUDIO];
}

let decoderInstalled = false;
function installDecoder() {
  if (decoderInstalled || !proto?.Message?.decode) return;
  const original = proto.Message.decode;
  const patched = function decode(...args) {
    const [source, length] = args;
    let bytes;
    if (source instanceof Uint8Array) bytes = source;
    else if (source && typeof length === 'number' && source.buf) bytes = source.buf.subarray(source.pos, source.pos + length);
    const message = original.apply(proto.Message, args);
    try {
      if (bytes && !message.stickerMessage) {
        const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        if (view.indexOf(SOUND_TAG) >= 0) {
          const sound = readSoundSticker(bytes);
          if (sound?.sticker) {
            if (sound.audio) sound.sticker[SOUND_STICKER_AUDIO] = sound.audio;
            message.stickerMessage = sound.sticker;
          }
        }
      }
    } catch {}
    return message;
  };
  proto.Message.decode = patched;
  decoderInstalled = true;
}

module.exports = {
  sendSoundSticker, sendStickerReaction, sendStickerMessage,
  imageToStickerWebp, mergeToOpus, installEncoder, installDecoder,
  buildWrapper, readSoundSticker, stickerAudio, SOUND_STICKER_AUDIO,
};