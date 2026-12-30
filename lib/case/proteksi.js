// Fitur PROTEKSI GRUP (toggle anti-*). Khusus admin grup + bot harus admin.
const config = require('../../config');
const sessions = require('../sessions');
const { getMediaTarget, hasMedia, downloadMedia, numberOf } = require('../utils');

const TOGGLES = {
  antisticker: 'Anti stiker (hapus otomatis)',
  antistickerjomok: 'Anti stiker 18+ (hapus + warn)',
  antibot: 'Anti bot lain (auto kick)',
  antivirtex: 'Anti virtex/bug (hapus + kick)',
  antiaudio: 'Anti audio',
  antidocument: 'Anti dokumen',
  antiimage: 'Anti gambar',
  antivideo: 'Anti video',
  antinfsw: 'Anti gambar 18+ (warn)',
  antitagall: 'Anti tagall (warn)',
  antispam: 'Anti spam (warn/kick)',
  antibahasakasar: 'Anti bahasa kasar (warn)',
  antikabur: 'Anti keluar-masuk (auto kick)',
  antiedit: 'Anti edit pesan (kirim pesan lama)',
  antiapus: 'Anti hapus pesan (kirim pesan lama)',
};

function guard(ctx) {
  if (!ctx.isGroup) return '😕 Perintah ini hanya bisa dipakai di grup.';
  if (!ctx.isOwner && !ctx.isSelfAdminGc) return '😕 Khusus *admin grup*.';
  if (!ctx.isBotAdminGc) return '😕 *Bot harus dijadikan admin* grup dulu untuk mengaktifkan proteksi.';
  return null;
}

function onOff(b) { return b ? 'AKTIF' : 'NONAKTIF'; }

module.exports = async (ctx) => {
  const { command, args, reply, sock, from, msg } = ctx;

  if (TOGGLES[command]) {
    const gErr = guard(ctx); if (gErr) return reply(gErr), true;
    const gs = sessions.getGroup(from);
    const arg = (args[0] || '').toLowerCase();
    if (arg === 'on') gs[command] = true;
    else if (arg === 'off') gs[command] = false;
    else gs[command] = !gs[command]; // toggle
    sessions.saveSettings();
    return reply(`${gs[command] ? '✅' : '🚫'} *${command}* ${gs[command] ? 'diaktifkan' : 'dimatikan'}.\n_${TOGGLES[command]}_`), true;
  }

  if (command === 'setjadwalgc') {
    const gErr = guard(ctx); if (gErr) return reply(gErr), true;
    const gs = sessions.getGroup(from);
    if (!args[0]) {
      return reply(
        `⏰ *Jadwal buka/tutup grup*\nBuka: ${gs.openTime || '-'}\nTutup: ${gs.closeTime || '-'}\n\n` +
        `• *${config.prefix}setjadwalgc 07:00 22:00* (WIB)\n• *${config.prefix}setjadwalgc off*`
      ), true;
    }
    if (args[0].toLowerCase() === 'off') {
      gs.openTime = null; gs.closeTime = null; sessions.saveSettings();
      return reply('🚫 Jadwal buka/tutup grup dimatikan.'), true;
    }
    const re = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!re.test(args[0] || '') || !re.test(args[1] || '')) {
      return reply(`💡 Format: *${config.prefix}setjadwalgc 07:00 22:00*`), true;
    }
    gs.openTime = args[0]; gs.closeTime = args[1]; gs._lastSet = null; sessions.saveSettings();
    return reply(`✅ Jadwal disimpan.\n🔓 Buka: *${gs.openTime}*\n🔒 Tutup: *${gs.closeTime}* (WIB)\n_Grup akan diatur otomatis tiap menit._`), true;
  }

  if (command === 'setppgc') {
    const gErr = guard(ctx); if (gErr) return reply(gErr), true;
    const target = getMediaTarget(msg, from);
    if (!hasMedia(target.message)) {
      return reply('💡 Balas (reply) sebuah *foto* dengan perintah .setppgc.'), true;
    }
    try {
      const buf = await downloadMedia(sock, target);
      await sock.updateProfilePicture(from, buf);
      return reply('✅ Foto profil grup diperbarui.'), true;
    } catch (e) {
      return reply(`😕 Maaf, belum berhasil mengubah foto grup: ${e.message}`), true;
    }
  }

  return false;
};

module.exports.TOGGLES = TOGGLES;