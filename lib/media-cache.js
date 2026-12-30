// Cache media per chat: mengingat gambar/audio yang baru lewat (tanpa diunduh)
// supaya fitur yang butuh media tidak bergantung pada urutan/penamaan pengirim.
// Dipakai "stickeraudio" (gambar + 1-2 MP3) sebagai sumber cadangan.
const MAX = 60;
const TTL = 15 * 60 * 1000;
const CHATS = new Map();

const numberOf = (jid = '') => String(jid).split('@')[0].split(':')[0];

function unwrap(m) {
  try {
    const B = globalThis.__BAILEYS__;
    if (m && B?.normalizeMessageContent) return B.normalizeMessageContent(m) || m;
  } catch {}
  return m || {};
}

function contentOf(msg) {
  // Terima wrapper pesan ({message:{...}}) maupun isi pesan langsung.
  const inner = msg && msg.message ? unwrap(msg.message) : unwrap(msg || {});
  return inner || {};
}

function kindOf(msg) {
  const inner = contentOf(msg);
  if (inner.imageMessage) return { kind: 'image', message: inner, mime: inner.imageMessage.mimetype || 'image/jpeg' };
  if (inner.stickerMessage) return { kind: 'image', message: inner, mime: 'image/webp' };
  if (inner.videoMessage) return { kind: 'video', message: inner, mime: inner.videoMessage.mimetype || 'video/mp4' };
  if (inner.audioMessage) return { kind: 'audio', message: inner, mime: inner.audioMessage.mimetype || 'audio/mpeg' };
  if (inner.documentMessage) {
    const d = inner.documentMessage;
    if (/^image\//i.test(d.mimetype || '')) return { kind: 'image', message: inner, mime: d.mimetype };
    if (/^video\//i.test(d.mimetype || '')) return { kind: 'video', message: inner, mime: d.mimetype };
    if (/^audio\//i.test(d.mimetype || '')) return { kind: 'audio', message: inner, mime: d.mimetype };
  }
  return null;
}

// Simpan satu pesan kalau isinya gambar/audio (dipanggil untuk setiap pesan masuk).
function remember(chat, msg) {
  if (!chat || !msg?.key) return;
  const k = kindOf(msg);
  if (!k) return;
  const sender = msg.key.fromMe ? 'me' : numberOf(msg.key.participant || msg.key.remoteJid);
  let arr = CHATS.get(chat);
  if (!arr) { arr = []; CHATS.set(chat, arr); }
  let parentId = null;
  try {
    const raw = msg.message || {};
    const assoc = raw?.messageContextInfo?.messageAssociation;
    parentId = assoc?.parentMessageKey?.id || null;
  } catch {}
  arr.push({ at: Date.now(), kind: k.kind, mime: k.mime, key: msg.key, id: msg.key.id, parentId, message: k.message, sender, fromMe: !!msg.key.fromMe });
  if (arr.length > MAX) arr.splice(0, arr.length - MAX);
  if (CHATS.size > 500) {
    for (const [c, list] of CHATS) {
      if (!list.length || Date.now() - (list[list.length - 1]?.at || 0) > TTL) CHATS.delete(c);
      if (CHATS.size <= 400) break;
    }
  }
}

// Ambil media terakhir di sebuah chat (opsional dibatasi pengirim).
function get(chat, senderKey) {
  const arr = (CHATS.get(chat) || []).filter((i) => Date.now() - i.at < TTL);
  if (!senderKey) return arr;
  return arr.filter((i) => i.sender === senderKey);
}

// Hapus semua ingatan media satu chat (dipakai saat sewa grup berakhir).
function forgetChat(chat) {
  CHATS.delete(chat);
}

// Kumpulkan foto terbaru di chat (untuk .spack): utamakan album yang sama
// dengan pesan yang dibalas, lalu foto-foto terakhir dari pengirim yang sama.
function collectImages(chat, { sender = null, quotedId = null, maxAgeMs = 10 * 60 * 1000, limit = 30 } = {}) {
  const now = Date.now();
  const arr = (CHATS.get(chat) || []).filter((i) => i.kind === 'image' && now - (i.at || 0) < maxAgeMs);
  const quoted = quotedId ? arr.find((i) => i.id === quotedId) : null;
  let list;
  if (quoted?.parentId) {
    list = arr.filter((i) => i.parentId === quoted.parentId);
  } else if (sender) {
    list = arr.filter((i) => i.sender === sender);
  } else {
    list = arr;
  }
  if (list.length < 2) {
    // fallback: semua foto terbaru dari pengirim yang sama (kalau album tidak terdeteksi)
    if (sender) {
      const alt = arr.filter((i) => i.sender === sender);
      if (alt.length > list.length) list = alt;
    }
  }
  list.sort((a, b) => (a.at || 0) - (b.at || 0));
  return list.slice(-Math.max(1, limit));
}

module.exports = { remember, get, kindOf, contentOf, forgetChat, collectImages };