// Cache pesan grup terakhir (untuk fitur antiedit / antiapus).
const RECENT = new Map();
const MAX = 1000;

function remember(msg) {
  const id = msg && msg.key && msg.key.id;
  if (!id) return;
  const m = msg.message || {};
  const text = m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.videoMessage?.caption || '';
  RECENT.set(id, {
    group: msg.key.remoteJid,
    sender: msg.key.participant || msg.key.remoteJid,
    text,
    kind: Object.keys(m)[0] || '',
    ts: Date.now(),
  });
  if (RECENT.size > MAX) {
    const k = RECENT.keys().next().value;
    RECENT.delete(k);
  }
}

function recall(id) { return RECENT.get(id); }
function forget(id) { RECENT.delete(id); }

module.exports = { remember, recall, forget };