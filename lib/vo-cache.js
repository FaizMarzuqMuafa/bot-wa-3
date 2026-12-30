// Penyimpanan pesan VIEW-ONCE asli yang diterima bot.
//
// Kenapa perlu: salinan pesan view-once yang ikut di-QUOTE (contextInfo) oleh
// WhatsApp SENGAJA dikosongkan — tidak ada url/directPath/mediaKey sama sekali
// (hanya annotations/mimetype). Jadi .rvo TIDAK bisa mengunduh dari kutipan.
// Satu-satunya salinan lengkap adalah pesan aslinya saat masuk ke bot, dan
// salinan itulah yang disimpan di sini (persisten di disk, tidak hilang saat
// bot restart — media-cache biasa hanya di memori dan cuma 15 menit).
//
// Disimpan di sessions/viewonce.json (buffer mediaKey/sha disimpan apa adanya
// lewat format {type:'Buffer',data:[...]} bawaan Buffer JSON, lalu di-revive).
// Selain metadata, media yang terunduh saat pesan MASUK disimpan sebagai file
// di data/vo-cache/<id>.bin (+<id>.json) supaya .rvo tinggal membaca file itu —
// kutipan view-once tidak membawa apa pun yang bisa diunduh.
const fs = require('node:fs');
const path = require('node:path');
const config = require('../config.js');

// Log debug vo/vo-cache sangat berisik (dipanggil untuk hampir setiap media
// masuk). Simpan hanya untuk mode diagnosa: NERO_LOG_VERBOSE=1 / consoleUi.verbose.
const VERBOSE = process.env.NERO_LOG_VERBOSE === '1' || !!config.consoleUi?.verbose;
const dbg = (...a) => { if (VERBOSE) console.log(...a); };

const DIR = path.join(__dirname, '..', 'sessions');
const FILE = path.join(DIR, 'viewonce.json');
const VO_DIR = path.join(__dirname, '..', 'data', 'vo-cache');
fs.mkdirSync(DIR, { recursive: true });
fs.mkdirSync(VO_DIR, { recursive: true });

const MAX_ITEMS = 300;               // jumlah pesan view-once yang disimpan
const MAX_AGE_MS = 7 * 24 * 3600 * 1000; // dibuang setelah 7 hari
const MAX_FILES = 100;               // jumlah file media vo-cache

const WRAPPERS = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'ephemeralMessage', 'documentWithCaptionMessage', 'associatedChildMessage', 'botForwardedMessage', 'editedMessage'];

function reviveBuffers(value) {
  if (value && typeof value === 'object') {
    if (value.type === 'Buffer' && Array.isArray(value.data)) return Buffer.from(value.data);
    if (Array.isArray(value)) return value.map(reviveBuffers);
    const out = {};
    for (const k of Object.keys(value)) out[k] = reviveBuffers(value[k]);
    return out;
  }
  return value;
}

// Buka wrapper view-once/ephemeral; kembalikan { inner, wasViewOnce }.
function unwrapViewOnce(message) {
  let inner = message || {};
  let wasViewOnce = false;
  for (let depth = 0; depth < 6; depth++) {
    const key = WRAPPERS.find((w) => inner[w]?.message);
    if (!key) break;
    if (/^viewOnce/i.test(key)) wasViewOnce = true;
    inner = inner[key].message || {};
  }
  const media = inner.imageMessage || inner.videoMessage || inner.audioMessage || inner.documentMessage;
  if (media && media.viewOnce === true) wasViewOnce = true;
  return { inner, wasViewOnce };
}

function mediaKind(m) {
  if (m.imageMessage) return 'image';
  if (m.videoMessage) return 'video';
  if (m.audioMessage) return 'audio';
  if (m.documentMessage) return 'document';
  if (m.stickerMessage) return 'sticker';
  return null;
}

// Bentuk pesan sebagai daftar path field (tanpa nilai) — untuk bukti di log
// apakah mediaKey/directPath/url ikut terkirim atau tidak.
function shape(o, p = '') {
  if (!o || typeof o !== 'object') return [p.slice(0, -1)];
  if (o instanceof Uint8Array) return [p.slice(0, -1)];
  return Object.entries(o).flatMap(([k, v]) => shape(v, p + k + '.'));
}

// ── File cache media yang diunduh saat pesan masuk ──────────────────────────
const safeId = (id) => String(id || '').replace(/[^A-Za-z0-9_-]/g, '');
const binPath = (id) => path.join(VO_DIR, `${safeId(id)}.bin`);
const metaPath = (id) => path.join(VO_DIR, `${safeId(id)}.json`);

function pruneFiles() {
  try {
    const bins = fs.readdirSync(VO_DIR).filter((f) => f.endsWith('.bin'));
    const withAt = bins.map((f) => {
      const id = f.slice(0, -4);
      let at = 0;
      try { at = JSON.parse(fs.readFileSync(metaPath(id), 'utf8')).at || 0; } catch {}
      return { id, at };
    }).sort((a, b) => a.at - b.at);
    const now = Date.now();
    for (const { id, at } of withAt) {
      const tooMany = withAt.length > MAX_FILES;
      if (now - at > MAX_AGE_MS || tooMany) {
        try { fs.unlinkSync(binPath(id)); } catch {}
        try { fs.unlinkSync(metaPath(id)); } catch {}
        if (tooMany) withAt.splice(withAt.indexOf(withAt.find((x) => x.id === id)), 1);
      }
    }
  } catch {}
}

function saveFile(id, buf, meta) {
  const sid = safeId(id);
  if (!sid || !buf?.length) return false;
  fs.writeFileSync(binPath(sid), buf);
  fs.writeFileSync(metaPath(sid), JSON.stringify({ ...meta, at: Date.now() }));
  pruneFiles();
  return true;
}

function readFile(id) {
  const sid = safeId(id);
  if (!sid) return null;
  try {
    const buf = fs.readFileSync(binPath(sid));
    const meta = JSON.parse(fs.readFileSync(metaPath(sid), 'utf8'));
    if (Date.now() - (meta.at || 0) > MAX_AGE_MS) return null;
    return { buf, ...meta };
  } catch {
    return null;
  }
}

// Unduh media VO saat pesan MASUK (selagi URL-nya segar) lalu simpan sebagai
// file. Dipanggil fire-and-forget dari loop upsert di index.mjs.
async function captureFile(sock, chat, msg) {
  try {
    if (!msg?.key?.id || !msg?.message) return false;
    const { inner, wasViewOnce } = unwrapViewOnce(msg.message);
    if (!wasViewOnce) return false;
    const kind = mediaKind(inner);
    if (!kind) return false;
    const media = inner[`${kind}Message`] || {};
    dbg(`[vo] bentuk masuk id=${msg.key.id}: ${shape(msg.message).join(' ').slice(0, 300)}`);
    if (!media.mediaKey || !(media.directPath || media.url)) {
      dbg(`[vo] masuk tanpa mediaKey/url id=${msg.key.id} — tidak ada yang bisa diunduh`);
      return false;
    }
    if (readFile(msg.key.id)) return true; // sudah tersimpan
    const { downloadMedia } = require('./utils');
    const buf = await downloadMedia(sock, msg);
    if (!buf?.length) return false;
    const ok = saveFile(msg.key.id, buf, {
      kind, chat: chat || msg.key.remoteJid || '',
      mimetype: media.mimetype || '', caption: String(media.caption || ''),
      fileName: media.fileName || '', seconds: Number(media.seconds) || 0,
      ptt: !!media.ptt, gif: /gif/i.test(media.mimetype || ''),
    });
    if (ok) dbg(`[vo] tersimpan id=${msg.key.id} ${kind} (${(buf.length / 1024).toFixed(0)} KB)`);
    return ok;
  } catch (e) {
    console.log(`[PERINGATAN] vo capture gagal id=${msg?.key?.id}: ${e?.message || e}`);
    return false;
  }
}

// Cari jejak view-once bentuk apa pun (untuk diagnostik bila wrapper tak dikenal).
function findVOKey(obj, path = '', depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 5) return null;
  for (const k of Object.keys(obj)) {
    if (/viewonce/i.test(k)) return `${path}${k}`;
    if (k === 'viewOnce' && obj[k] === true) return `${path}${k}`;
    const sub = findVOKey(obj[k], `${path}${k}.`, depth + 1);
    if (sub) return sub;
  }
  return null;
}

// Salin pesan media seperlunya saja: buang thumbnail & contextInfo (besar/mentah),
// buffer lain (mediaKey, sha) dipertahankan karena wajib untuk unduh.
function slimMessage(inner, kind) {
  const media = { ...(inner[`${kind}Message`] || {}) };
  delete media.jpegThumbnail;
  delete media.contextInfo;
  delete media.thumbnailDirectPath;
  delete media.thumbnailSha256;
  delete media.thumbnailEncSha256;
  // Decode Baileys fork ini menghasilkan Buffer, tapi pastikan: Uint8Array polos
  // akan rusak saat ditulis ke JSON (jadi objek {"0":...}) dan gagal dimuat ulang.
  for (const k of Object.keys(media)) {
    const v = media[k];
    if (v instanceof Uint8Array && !Buffer.isBuffer(v)) media[k] = Buffer.from(v);
  }
  return { [`${kind}Message`]: media };
}

function load() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (!j || !Array.isArray(j.items)) return [];
    const now = Date.now();
    return j.items.filter((i) => i && i.id && i.message && now - (i.at || 0) < MAX_AGE_MS);
  } catch {
    return [];
  }
}

let items = load().map((i) => ({ ...i, key: reviveBuffers(i.key), message: reviveBuffers(i.message) }));
let timer = null;

function flush() {
  clearTimeout(timer);
  timer = null;
  try { fs.writeFileSync(FILE, JSON.stringify({ items }, null, 2)); } catch {}
}
function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 800);
  if (timer.unref) timer.unref();
}
process.on('exit', flush);

// Simpan satu pesan masuk kalau ternyata view-once berisi media.
function remember(chat, msg) {
  if (!msg?.key?.id || !msg?.message) return false;
  try {
    const { inner, wasViewOnce } = unwrapViewOnce(msg.message);
    if (!wasViewOnce) {
      const hit = findVOKey(msg.message);
      // Abaikan VO yang hanya ada di dalam kutipan (pesan perintah .rvo sendiri).
      // Media biasa (gambar/stiker/video) bukan urusan vo-cache — jangan dicatat.
      if (hit && !hit.includes('quotedMessage')) {
        dbg(`[vo-cache] VO bentuk tak dikenal id=${msg.key.id} path=${hit} topKeys=[${Object.keys(msg.message).join(',')}]`);
      }
      return false;
    }
    const kind = mediaKind(inner);
    if (!kind) {
      dbg(`[vo-cache] VO terdeteksi id=${msg.key.id} tapi jenis media tidak dikenal keys=[${Object.keys(inner).join(',')}]`);
      return false;
    }
    const media = inner[`${kind}Message`] || {};
    dbg(`[vo-cache] VO ${kind} id=${msg.key.id} mediaKey=${media.mediaKey ? 'Y' : '-'} url=${media.url ? 'Y' : '-'} directPath=${media.directPath ? 'Y' : '-'} keys=[${Object.keys(media).join(',')}]`);
    if (!media.mediaKey && !media.url && !media.directPath) {
      dbg(`[vo-cache] VO ${kind} id=${msg.key.id} tanpa mediaKey/url/directPath — tidak disimpan (salinan kosong)`);
      return false;
    }
    const entry = { id: msg.key.id, chat: chat || msg.key.remoteJid || '', at: Date.now(), kind, key: msg.key, message: slimMessage(inner, kind) };
    items = items.filter((i) => i.id !== entry.id && Date.now() - i.at < MAX_AGE_MS);
    items.push(entry);
    if (items.length > MAX_ITEMS) items = items.slice(-MAX_ITEMS);
    save();
    dbg(`[vo-cache] simpan view-once ${kind} id=${entry.id} di ${String(entry.chat).split('@')[0]}`);
    return true;
  } catch (e) {
    console.log(`[PERINGATAN] vo-cache remember gagal id=${msg.key?.id}: ${e?.message || e}`);
    return false;
  }
}

// Ambil salinan asli berdasarkan id pesan (stanzaId dari kutipan .rvo).
function getById(id) {
  if (!id) return null;
  return items.find((i) => i.id === id) || null;
}

function count() { return items.length; }

// Hapus semua entri + file view-once milik satu chat (sewa berakhir).
function purgeChat(chat) {
  const before = items.length;
  const gone = items.filter((i) => i.chat === chat);
  items = items.filter((i) => i.chat !== chat);
  if (items.length !== before) save();
  try {
    for (const f of fs.readdirSync(VO_DIR)) {
      if (!f.endsWith('.json')) continue;
      try {
        const meta = JSON.parse(fs.readFileSync(path.join(VO_DIR, f), 'utf8'));
        if (meta.chat === chat) {
          const id = f.slice(0, -5);
          try { fs.unlinkSync(path.join(VO_DIR, id + '.bin')); } catch {}
          try { fs.unlinkSync(path.join(VO_DIR, id + '.json')); } catch {}
        }
      } catch {}
    }
  } catch {}
  for (const g of gone) { /* metadata items ter-filter di atas */ }
}

module.exports = { remember, getById, count, flush, shape, captureFile, saveFile, readFile, purgeChat, _items: () => items };
