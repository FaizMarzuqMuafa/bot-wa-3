// Penjaga grup: anti stiker/media, anti NSFW, anti tagall, anti spam,
// anti bahasa kasar, anti virtex, anti bot. Hanya aktif bila bot admin grup.
const config = require('../config');
const { numberOf, downloadMedia } = require('./utils');
const { analyze } = require('@sideid/id-profanity-filter');
const { checkNsfw } = require('./nsfw');

// Heuristik id pesan yang biasanya dihasilkan bot lain (Baileys).
const BOT_ID_RE = /^BAE5/i;

const spamMap = new Map(); // `${group}:${sender}` -> { times: [] }
const SPAM_WINDOW = 6000;

function del(sock, from, msg) {
  return sock.sendMessage(from, { delete: msg.key }).catch(() => {});
}
async function warn(sock, from, msg, jid, text) {
  try {
    await sock.sendMessage(from, { text, mentions: [jid] }, config.quotedReply ? { quoted: msg } : undefined);
  } catch {}
}

function zeroWidthCount(t) {
  return (String(t).match(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g) || []).length;
}
function repeatRun(t) {
  return /(.)\1{80,}/.test(String(t));
}

function mediaKind(m) {
  if (!m) return null;
  if (m.stickerMessage) return 'sticker';
  if (m.audioMessage) return 'audio';
  if (m.imageMessage) return 'image';
  if (m.videoMessage) return 'video';
  if (m.documentMessage) return 'document';
  return null;
}

function mentionCount(m) {
  return (
    (m.extendedTextMessage?.contextInfo?.mentionedJid || []).length ||
    (m.imageMessage?.contextInfo?.mentionedJid || []).length ||
    (m.videoMessage?.contextInfo?.mentionedJid || []).length ||
    (m.documentMessage?.contextInfo?.mentionedJid || []).length
  );
}

function rawTextOf(m) {
  return m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.videoMessage?.caption || '';
}

// return true kalau pesan sudah ditangani (jangan dilanjutkan).
async function onGroupMessage({ sock, msg, from, senderJid, isOwner, isSelfAdminGc, isBotAdminGc, g, text }) {
  // Admin/owner bebas; butuh bot admin untuk menindak.
  if (isOwner || isSelfAdminGc || !isBotAdminGc) return false;

  const m = msg.message || {};
  const kind = mediaKind(m);
  const rawText = text || rawTextOf(m);
  const mentions = mentionCount(m);

  // ANTI BOT (heuristik)
  if (g.antibot && BOT_ID_RE.test(String(msg.key?.id || ''))) {
    await del(sock, from, msg);
    await sock.groupParticipantsUpdate(from, [senderJid], 'remove').catch(() => {});
    await warn(sock, from, msg, senderJid, `🤖 Bot lain terdeteksi, @${numberOf(senderJid)} dikeluarkan.`);
    return true;
  }

  // ANTI STIKER
  if (g.antisticker && kind === 'sticker') {
    await del(sock, from, msg);
    await warn(sock, from, msg, senderJid, `🚫 Stiker tidak diizinkan. (@${numberOf(senderJid)})`);
    return true;
  }

  // ANTI STIKER 18+
  if (g.antistickerjomok && kind === 'sticker') {
    try {
      const buf = await downloadMedia(sock, msg);
      const r = await checkNsfw(buf);
      if (r && r.isNSFW) {
        await del(sock, from, msg);
        await warn(sock, from, msg, senderJid, `🔞 Stiker 18+ dari @${numberOf(senderJid)} dihapus.`);
        return true;
      }
    } catch {}
  }

  // ANTI MEDIA (audio/document/image/video)
  if (kind && ((kind === 'audio' && g.antiaudio) || (kind === 'document' && g.antidocument) || (kind === 'image' && g.antiimage) || (kind === 'video' && g.antivideo))) {
    await del(sock, from, msg);
    await warn(sock, from, msg, senderJid, `🚫 Media (${kind}) tidak diizinkan. (@${numberOf(senderJid)})`);
    return true;
  }

  // ANTI NSFW (gambar) — warn
  if (g.antinfsw && kind === 'image') {
    try {
      const buf = await downloadMedia(sock, msg);
      const r = await checkNsfw(buf);
      if (r && r.isNSFW) {
        await warn(sock, from, msg, senderJid, `🔞 @${numberOf(senderJid)} terdeteksi mengirim gambar 18+. Jangan ulangi!`);
      }
    } catch {}
  }

  // ANTI VIRTEX / BUG
  if (g.antivirtex) {
    const bad = mentions > 30 || zeroWidthCount(rawText) > 15 || String(rawText).length > 5000 || repeatRun(rawText);
    if (bad) {
      await del(sock, from, msg);
      await sock.groupParticipantsUpdate(from, [senderJid], 'remove').catch(() => {});
      await warn(sock, from, msg, senderJid, `💡 @${numberOf(senderJid)} dikeluarkan (terdeteksi virtex/bug).`);
      return true;
    }
  }

  // ANTI TAGALL
  if (g.antitagall && mentions >= 5) {
    await warn(sock, from, msg, senderJid, `💡 @${numberOf(senderJid)} jangan tag banyak orang sekaligus.`);
    return true;
  }

  // ANTI BAHASA KASAR
  if (g.antibahasakasar && rawText) {
    try {
      const a = analyze(rawText);
      if (a && a.hasProfanity) {
        await warn(sock, from, msg, senderJid, `🚫 @${numberOf(senderJid)} jangan berkata kasar.`);
      }
    } catch {}
  }

  // ANTI SPAM
  if (g.antispam && rawText) {
    const key = `${from}:${senderJid}`;
    const now = Date.now();
    const rec = spamMap.get(key) || { times: [] };
    rec.times = rec.times.filter((t) => now - t < SPAM_WINDOW);
    rec.times.push(now);
    spamMap.set(key, rec);
    const n = rec.times.length;
    if (n >= 8) {
      rec.times = [];
      await del(sock, from, msg);
      await sock.groupParticipantsUpdate(from, [senderJid], 'remove').catch(() => {});
      await warn(sock, from, msg, senderJid, `💡 @${numberOf(senderJid)} dikeluarkan (spam berat).`);
      return true;
    } else if (n >= 5) {
      await warn(sock, from, msg, senderJid, `💡 @${numberOf(senderJid)} jangan spam (${n}/8).`);
    }
  }

  return false;
}

module.exports = { onGroupMessage, mediaKind, BOT_ID_RE };