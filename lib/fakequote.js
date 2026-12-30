// Fake quoted: pesan dengan kutipan karangan (pesan yang tidak pernah dikirim siapa pun).
// Mekanismenya sesuai jalur kirim Baileys (lib/Utils/messages.js): quoted.message
// dinormalisasi, lalu contextInfo { participant, stanzaId, remoteJid, quotedMessage }
// dibungkus di pesan pengirim. Participant diambil dari quoted.participant /
// key.participant / key.remoteJid (quotedParticipantJid) — boleh JID siapa pun.
// CATATAN: centang verified pada nama pengirim kutipan BUKAN dari field pesan;
// itu datang dari status akun bisnis asli si pemilik JID di mata client WhatsApp.
const crypto = require('node:crypto');

function buildFakeQuoted({ participant, text = '▶ Nero-MD', remoteJid, stanzaId, message } = {}) {
  if (!participant) throw new Error('participant JID wajib diisi');
  const rid = remoteJid || participant;
  return {
    key: {
      remoteJid: rid,
      participant,
      fromMe: false,
      id: stanzaId || crypto.randomBytes(8).toString('hex').toUpperCase(),
    },
    // Default kutipan teks karangan; boleh dioverride (mis. isi contactMessage asli)
    message: message || { conversation: String(text) },
  };
}

async function sendWithFakeQuote(sock, jid, content, opts = {}) {
  const quoted = buildFakeQuoted(opts);
  return sock.sendMessage(jid, content, { quoted });
}

module.exports = { buildFakeQuoted, sendWithFakeQuote };
