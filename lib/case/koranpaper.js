// KORANPAPER — .koranpaper <teks> membuat video halaman depan koran.
// Boleh balas (reply) pesan audio sebagai soundtrack; audio > 21 detik
// dipotong otomatis, video maksimal 21 detik. Tanpa audio tetap jadi (21 dtk).
const config = require('../../config');
const { getContext, getMediaTarget, downloadMedia } = require('../utils');
const koran = require('../koranpaper');

const prefix = config.prefix;
const cut = (s, n = 200) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trim()}…` : t;
};

function findAudio(message) {
  if (!message || typeof message !== 'object') return null;
  if (message.audioMessage) return message;
  if (message.documentMessage && /^audio\//i.test(String(message.documentMessage.mimetype || ''))) return message;
  for (const key of ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'documentWithCaptionMessage']) {
    const inner = message[key] && message[key].message;
    if (inner) {
      const found = findAudio(inner);
      if (found) return found;
    }
  }
  return null;
}

function helpText() {
  return [
    `📰 *KORANPAPER*`,
    '',
    `Ketik: *${prefix}koranpaper <teks>*`,
    'Teks jadi nama berstabilo kuning di video highlight koran viral.',
    '',
    'Boleh pisah nama & teks tambahan dengan |:',
    `*${prefix}koranpaper kureza | is back*`,
    '',
    'Balas (reply) audio opsional kalau mau ada musiknya.',
    '• Video animasi 21 detik: koran berganti cepat lalu berhenti di nama.',
    '• Audio lebih dari 21 detik otomatis dipotong di 21 detik.',
    '• Tanpa audio tetap jadi video 21 detik (tanpa suara).',
  ].join('\n');
}

let queue = Promise.resolve();
function enqueue(fn) {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
}

async function run(ctx, text) {
  const t0 = Date.now();
  const contextInfo = getContext(ctx.msg);
  const quoted = contextInfo.quotedMessage;
  const target = getMediaTarget(ctx.msg, ctx.from);
  const isAudio = !!quoted && !!findAudio(quoted);
  let audioBuf = null;
  if (isAudio) {
    await ctx.reply('📰 Sebentar ya, audio dan korannya lagi disiapkan…');
    audioBuf = await downloadMedia(ctx.sock, target);
  } else {
    await ctx.reply('📰 Sebentar ya, korannya lagi dicetak…');
  }

  const result = await enqueue(() => koran.renderKoranPaper({
    text,
    audioBuf,
    log: (m) => console.log(`[koranpaper] ${m}`),
  }));

  if (result.buffer.length > 64 * 1024 * 1024) {
    throw new Error('Hasil video lebih dari 64 MB');
  }
  const dur = Number(result.duration || 0);
  const audioNote = result.hasAudio
    ? (result.trimmed
      ? `🎵 audio (dipotong dari ${Number(result.audioDuration || 0).toFixed(1)} dtk)`
      : '🎵 audio')
    : 'tanpa audio';
  const caption = [
    '📰 *KORAN PAPER*',
    `📝 ${cut(text, 140)}`,
    `⏱️ ${dur.toFixed(1)} detik • ${audioNote}`,
    `⚙️ render ${Math.round((Date.now() - t0) / 1000)} dtk`,
  ].join('\n');

  await ctx.sock.sendMessage(ctx.from, {
    video: result.buffer,
    mimetype: 'video/mp4',
    caption,
  }, config.quotedReply ? { quoted: ctx.msg } : undefined);
}

module.exports = async (ctx) => {
  const cmd = String(ctx.command || '').toLowerCase();
  if (cmd !== 'koranpaper' && cmd !== 'koran' && cmd !== 'newspaper') return false;
  const text = String(ctx.text || '').trim();
  if (!text) {
    await ctx.reply(helpText());
    return true;
  }
  try {
    await run(ctx, text);
  } catch (e) {
    console.error('[koranpaper] gagal:', (e && e.stack) || e);
    await ctx.reply('Maaf, koranpaper belum berhasil dibuat 🙏 Balas (reply) audio opsional atau coba lagi sebentar ya.');
  }
  return true;
};

module.exports._test = { findAudio, helpText };
