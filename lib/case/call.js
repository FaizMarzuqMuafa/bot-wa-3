// FITUR GROUP MENU: .joincall / .playcall / .leavecall / .stopcall / .playlist / .durasi
// Memakai baileys-voip (socket utama @japofc) lewat lib/call-voip.js.
const config = require('../../config');
const callVoip = require('../call-voip');

const prefix = config.prefix;

function guard(ctx) {
  if (!ctx.isGroup) return '😕 Perintah ini hanya bisa dipakai di grup.';
  if (!ctx.isOwner && !ctx.isSelfAdminGc) return '😕 Khusus *admin grup*.';
  return null;
}
function fmtDur(sec) {
  const m = Math.floor(sec / 60), s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

module.exports = async (ctx) => {
  const { command, text = '', reply, from } = ctx;
  if (!['joincall', 'playcall', 'leavecall', 'stopcall', 'playlist', 'durasi'].includes(command)) return false;

  const err = guard(ctx);
  if (err) return reply(err), true;

  if (command === 'joincall') {
    try {
      const res = await callVoip.joinGroup(from);
      if (res.already) return reply('✅ Bot sudah berada di panggilan grup ini. Ketik *.playcall <judul lagu>* untuk memutar lagu.'), true;
      return reply(
        `✅ *Bot masuk ke panggilan grup!* (call aktif)\n\n` +
        `Admin bisa memutar lagu:\n• *${prefix}playcall <judul lagu>* — cari & putar seperti ${prefix}play\n` +
        `• *${prefix}leavecall* / *${prefix}stopcall* — keluar dari panggilan\n\n` +
        `Lagu diputar sampai habis, setelah itu baru bisa playcall lagi.`
      ), true;
    } catch (e) { return reply(`😕 Gagal join panggilan: ${e.message}`), true; }
  }

  if (command === 'playcall') {
    const query = String(text || '').trim();
    if (!query) return reply(`🎵 Format: *${prefix}playcall <judul lagu>*\nContoh: *${prefix}playcall lagu indonesia*`), true;
    let key = null;
    const prog = async (body) => {
      try {
        if (!key) {
          const sent = await ctx.sock.sendMessage(from, { text: body }, config.quotedReply ? { quoted: ctx.msg } : undefined);
          key = sent?.key || null;
        } else await ctx.sock.sendMessage(from, { text: body, edit: key });
      } catch {}
    };
    await prog(`⏳ *PLAYCALL*\n\n🎵 ${query.slice(0, 100)}\n⏳ Mencari lagu...`);
    try {
      const r = await callVoip.playCall(from, query, (stage) => prog(`⏳ *PLAYCALL*\n\n🎵 ${query.slice(0, 100)}\n⏳ ${stage}`));
      await prog(
        `▶️ *Memutar di panggilan grup:*\n\n🎵 ${r.title}\n\n` +
        `Setelah lagu habis, admin bisa *${prefix}playcall* lagi.`
      );
      return true;
    } catch (e) {
      console.error(`[call] playcall error: ${e?.stack || e?.message || e}`);
      await prog(`😕 Gagal playcall: ${e.message}`);
      return true;
    }
  }

  if (command === 'stopcall' || command === 'leavecall') {
    const ok = await callVoip.leave(from);
    return reply(ok ? '🛑 Bot keluar dari panggilan grup.' : '💡 Bot tidak sedang berada di panggilan grup ini.'), true;
  }

  if (command === 'playlist') {
    const info = callVoip.info(from);
    if (!info.inCall) return reply('💤 Bot belum ada di panggilan grup ini. Mulai Voice Call lalu *.joincall*.'), true;
    return reply(`🎵 *PLAYLIST CALL*\n\nStatus : ${info.playing ? `▶️ Memutar *${info.title || '-'}*` : '⏸️ Tidak ada lagu diputar'}\nCall : ${info.state || '-'}\n\nRequest: *${prefix}playcall <judul lagu>*`), true;
  }

  if (command === 'durasi') {
    const info = callVoip.info(from);
    if (!info.inCall) return reply('💤 Bot belum ada di panggilan grup ini.'), true;
    const s = Math.floor(info.ms / 1000), m = Math.floor(s / 60);
    return reply(`⏱️ Bot sudah berada di panggilan grup ini selama *${m} menit ${s % 60} detik*.`), true;
  }
  return false;
};
