// Fitur ADMINISTRASI GRUP (khusus admin grup; sebagian butuh bot jadi admin).
const config = require('../../config');
const sessions = require('../sessions');
const { numberOf, getContext } = require('../utils');

function normalizeNumber(x) {
  let n = String(x || '').replace(/\D/g, '');
  if (n.startsWith('0')) n = '62' + n.slice(1);
  return n;
}

// Guard izin. return pesan error atau null (boleh).
function guard(ctx, { botAdmin = false } = {}) {
  if (!ctx.isGroup) return '😕 Perintah ini hanya bisa dipakai di grup.';
  if (!ctx.isOwner && !ctx.isSelfAdminGc) return '😕 Khusus *admin grup*.';
  if (botAdmin && !ctx.isBotAdminGc) return '😕 *Bot harus dijadikan admin* grup dulu untuk aksi ini.';
  return null;
}

function targetJid(ctx) {
  const m = (ctx.mentioned && ctx.mentioned.length) ? ctx.mentioned[0] : null;
  if (m) return m;
  const ci = getContext(ctx.msg);
  if (ci && ci.participant) return ci.participant;
  return null;
}

async function allParticipants(ctx) {
  const gm = ctx.groupMeta || await ctx.sock.groupMetadata(ctx.from);
  return gm.participants.map((p) => p.id);
}

async function sendMention(ctx, text, jids) {
  return ctx.sock.sendMessage(
    ctx.from,
    { text, mentions: jids },
    config.quotedReply ? { quoted: ctx.msg } : undefined
  );
}

module.exports = async (ctx) => {
  const { command, args, reply, sock, from, msg, text, isGroup } = ctx;
  const SUB = (args[0] || '').toLowerCase();

  switch (command) {
    case 'add': {
      const g = guard(ctx, { botAdmin: true }); if (g) return reply(g), true;
      const target = (ctx.mentioned && ctx.mentioned[0]) || (args[0] ? `${normalizeNumber(args[0])}@s.whatsapp.net` : null);
      if (!target) return reply(`💡 Contoh: *${config.prefix}add 628123456789* atau tag orangnya.`), true;
      try {
        await sock.groupParticipantsUpdate(from, [target], 'add');
        return reply(`✅ Berhasil menambahkan *${numberOf(target)}*.`), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil menambah: ${e.message}`), true; }
    }

    case 'kick': {
      const g = guard(ctx, { botAdmin: true }); if (g) return reply(g), true;
      const target = targetJid(ctx);
      if (!target) return reply('💡 Tag atau balas pesan anggota yang mau dikeluarkan.'), true;
      try {
        await sock.groupParticipantsUpdate(from, [target], 'remove');
        return reply(`✅ *${numberOf(target)}* dikeluarkan.`), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil mengeluarkan: ${e.message}`), true; }
    }

    case 'promote': {
      const g = guard(ctx, { botAdmin: true }); if (g) return reply(g), true;
      const target = targetJid(ctx);
      if (!target) return reply('💡 Tag atau balas pesan anggota yang mau dijadikan admin.'), true;
      try {
        await sock.groupParticipantsUpdate(from, [target], 'promote');
        return reply(`✅ *${numberOf(target)}* sekarang admin.`), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil promote: ${e.message}`), true; }
    }

    case 'demote': {
      const g = guard(ctx, { botAdmin: true }); if (g) return reply(g), true;
      const target = targetJid(ctx);
      if (!target) return reply('💡 Tag atau balas pesan admin yang mau diturunkan.'), true;
      try {
        await sock.groupParticipantsUpdate(from, [target], 'demote');
        return reply(`✅ *${numberOf(target)}* bukan admin lagi.`), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil demote: ${e.message}`), true; }
    }

    case 'open':
    case 'close': {
      const g = guard(ctx, { botAdmin: true }); if (g) return reply(g), true;
      try {
        const setting = command === 'open' ? 'not_announcement' : 'announcement';
        await sock.groupSettingUpdate(from, setting);
        return reply(command === 'open' ? '🔓 Grup dibuka untuk semua anggota.' : '🔒 Grup ditutup (khusus admin).'), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`), true; }
    }

    case 'tagall': {
      const g = guard(ctx); if (g) return reply(g), true;
      const jids = await allParticipants(ctx);
      const list = jids.map((j) => `@${numberOf(j)}`).join(' ');
      const header = text ? `📢 ${text}` : '📢 *Panggilan untuk semua anggota*';
      await sendMention(ctx, `${header}\n\n${list}`, jids);
      return true;
    }

    case 'hidetag': {
      const g = guard(ctx); if (g) return reply(g), true;
      const jids = await allParticipants(ctx);
      await sendMention(ctx, text || '📢 Panggilan untuk semua anggota', jids);
      return true;
    }

    case 'totag': {
      const g = guard(ctx); if (g) return reply(g), true;
      const ci = getContext(msg);
      const target = ci && ci.participant;
      if (!target) return reply('💡 Balas pesan orang yang mau di-tag, lalu ketik .totag <teks>.'), true;
      await sendMention(ctx, `@${numberOf(target)} ${text || ''}`.trim(), [target]);
      return true;
    }

    case 'groupinfo': {
      const g = guard(ctx); if (g) return reply(g), true;
      const gm = ctx.groupMeta || await sock.groupMetadata(from);
      const admins = gm.participants.filter((p) => p.admin);
      const created = gm.creation ? new Date(gm.creation * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-';
      await reply(
        `╭━━〔 👥 *INFO GRUP* 〕━━⬣\n` +
        `┃ 📛 Nama : ${gm.subject || '-'}\n` +
        `┃ 🆔 ID : ${from}\n` +
        `┃ 👥 Anggota : ${gm.participants.length}\n` +
        `┃ 👑 Admin : ${admins.length}\n` +
        `┃ 📅 Dibuat : ${created}\n` +
        `┃ 📝 Deskripsi : ${gm.desc || '-'}\n` +
        `╰━━━━━━━━━━━━━━━⬣`
      );
      return true;
    }

    case 'listadmin': {
      const g = guard(ctx); if (g) return reply(g), true;
      const gm = ctx.groupMeta || await sock.groupMetadata(from);
      const admins = gm.participants.filter((p) => p.admin).map((p) => p.id);
      if (!admins.length) return reply('Belum ada admin.'), true;
      await sendMention(ctx, `👑 *Daftar Admin (${admins.length})*\n${admins.map((j) => `• @${numberOf(j)}`).join('\n')}`, admins);
      return true;
    }

    case 'linkgroup': {
      const g = guard(ctx); if (g) return reply(g), true;
      try {
        const code = await sock.groupInviteCode(from);
        return reply(`🔗 *Link grup*\nhttps://chat.whatsapp.com/${code}`), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil ambil link: ${e.message}`), true; }
    }

    case 'revoke': {
      const g = guard(ctx, { botAdmin: true }); if (g) return reply(g), true;
      try {
        const code = await sock.groupRevokeInvite(from);
        return reply(`♻️ Link lama direset.\n🔗 Link baru:\nhttps://chat.whatsapp.com/${code}`), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil reset link: ${e.message}`), true; }
    }

    case 'setname': {
      const g = guard(ctx, { botAdmin: true }); if (g) return reply(g), true;
      if (!text) return reply(`💡 Contoh: *${config.prefix}setname Nama Grup Baru*`), true;
      try { await sock.groupUpdateSubject(from, text); return reply('✅ Nama grup diubah.'), true; }
      catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`), true; }
    }

    case 'setdesc': {
      const g = guard(ctx, { botAdmin: true }); if (g) return reply(g), true;
      if (!text) return reply(`💡 Contoh: *${config.prefix}setdesc Deskripsi baru*`), true;
      try { await sock.groupUpdateDescription(from, text); return reply('✅ Deskripsi grup diubah.'), true; }
      catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`), true; }
    }

    case 'welcome':
    case 'goodbye': {
      const g = guard(ctx); if (g) return reply(g), true;
      const gs = sessions.getGroup(from);
      const key = command; // 'welcome' | 'goodbye'
      const textKey = command === 'welcome' ? 'welcomeText' : 'goodbyeText';
      if (!SUB) {
        return reply(
          `⚙️ *${command.toUpperCase()}*: ${gs[key] ? 'AKTIF' : 'NONAKTIF'}\n` +
          `Teks: ${gs[textKey] || '(default)'}\n\n` +
          `• *${config.prefix}${command} on* — aktifkan\n` +
          `• *${config.prefix}${command} off* — matikan\n` +
          `• *${config.prefix}${command} set <teks>* — atur pesan\n` +
          `   (pakai @user untuk tag anggota)`
        ), true;
      }
      if (SUB === 'on') { gs[key] = true; sessions.saveSettings(); return reply(`✅ ${command} diaktifkan.`), true; }
      if (SUB === 'off') { gs[key] = false; sessions.saveSettings(); return reply(`✅ ${command} dimatikan.`), true; }
      if (SUB === 'set') {
        const t = args.slice(1).join(' ');
        if (!t) return reply(`💡 Contoh: *${config.prefix}${command} set Selamat datang @user 👋*`), true;
        gs[textKey] = t; sessions.saveSettings();
        return reply(`✅ Teks ${command} disimpan.`), true;
      }
      return reply(`💡 Pilihan: *on / off / set <teks>*`), true;
    }

    case 'antilink': {
      const g = guard(ctx); if (g) return reply(g), true;
      const gs = sessions.getGroup(from);
      if (!SUB) {
        const cur = Number(gs.antilinkMode || 0);
        const label = { 0: 'NONAKTIF', 1: 'Hapus + Kick (setelah 3x)', 2: 'Hapus saja', 3: 'Hapus + Kick langsung' }[cur] || 'NONAKTIF';
        const botStat = ctx.isBotAdminGc ? '✅ Ya' : '😕 Belum (jadikan bot admin!)';
        const buttons = [
          { text: '1️⃣ Hapus + Kick (3x)', id: `.antilink 1` },
          { text: '2️⃣ Hapus saja', id: `.antilink 2` },
          { text: '3️⃣ Hapus + Kick', id: `.antilink 3` },
          { text: '🚫 Matikan', id: `.antilink off` },
        ];
        try {
          await sock.sendMessage(from, {
            nativeFlow: { buttons },
            text: `🛡️ *ANTILINK* — mode: *${label}*\n🤖 Bot admin: ${botStat}\n\nPilih tombol di bawah:`,
            footer: config.botName,
          }, config.quotedReply ? { quoted: msg } : undefined);
        } catch {
          await reply(
            `🛡️ *ANTILINK* — mode: ${label}\n🤖 Bot admin: ${botStat}\n\n` +
            `• *${config.prefix}antilink 1* — hapus + kick setelah 3x\n` +
            `• *${config.prefix}antilink 2* — hapus saja\n` +
            `• *${config.prefix}antilink 3* — hapus + kick langsung\n` +
            `• *${config.prefix}antilink off* — matikan`
          );
        }
        return true;
      }
      if (SUB === 'on') {
        gs.antilinkMode = 1; gs.antilink = true; sessions.saveSettings();
        return reply('✅ Antilink aktif (mode 1: hapus + kick setelah 3x).'), true;
      }
      if (SUB === 'off' || SUB === '0') {
        gs.antilinkMode = 0; sessions.saveSettings();
        return reply('🚫 Antilink dimatikan.'), true;
      }
      if (['1', '2', '3'].includes(SUB)) {
        gs.antilinkMode = Number(SUB);
        gs.antilink = true; // kompatibilitas flag lama
        sessions.saveSettings();
        const desc = { 1: 'Hapus pesan + kick setelah 3x pelanggaran', 2: 'Hapus pesan saja', 3: 'Hapus pesan + kick langsung' }[SUB];
        return reply(`✅ Antilink mode *${SUB}* aktif — ${desc}.`), true;
      }
      return reply(`💡 Pilihan: *${config.prefix}antilink 1 / 2 / 3 / off*`), true;
    }

    case 'cekpp': {
      const g = guard(ctx); if (g) return reply(g), true;
      const target = targetJid(ctx);
      if (!target) return reply('💡 Tag atau balas pesan anggota untuk cek PP.'), true;
      try {
        let url = null, err = null;
        try { url = await sock.profilePictureUrl(target, 'image', 5000, true); } catch (e) { err = e.message; }
        if (url) {
          const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
          const b = Buffer.from(await r.arrayBuffer());
          return reply(`✅ Foto profil *${numberOf(target)}* bisa diambil (${Math.round(b.length / 1024)} KB).`), true;
        }
        return reply(`💡 Foto profil *${numberOf(target)}* tidak bisa diambil.\nAlasan: ${err || 'kosong / privasi (bukan kontak bot)'}`), true;
      } catch (e) { return reply(`😕 ${e.message}`), true; }
    }

    case 'autoacc': {
      const g = guard(ctx); if (g) return reply(g), true;
      const gs = sessions.getGroup(from);
      const opt = (args[0] || 'status').toLowerCase();
      const cur = !!gs.autoacc;
      if (opt === 'status') {
        return reply(`⚙️ *AutoACC* — ${cur ? 'AKTIF' : 'NONAKTIF'}\n\n• *${config.prefix}autoacc on* — setujui otomatis join request\n• *${config.prefix}autoacc off* — matikan\n\nJeda antar-ACC: 3 detik.${ctx.isBotAdminGc ? '' : '\n💡 Bot belum admin grup — jadikan admin dulu.'}`), true;
      }
      if (!['on', 'off'].includes(opt)) return reply(`💡 Pilihan: *${config.prefix}autoacc on / off / status*`), true;
      if ((opt === 'on') === cur) return reply(`⚙️ AutoACC sudah *${opt.toUpperCase()}* di grup ini.`), true;
      gs.autoacc = opt === 'on';
      sessions.saveSettings();
      if (opt === 'off') return reply('🚫 AutoACC dimatikan. Antrean yang belum diproses dihentikan.'), true;
      let extra = '';
      try {
        const r = await require('../autoacc').syncPending(sock, from);
        extra = r.queued ? `\n${r.queued} permintaan pending masuk antrean.` : `\nTidak ada permintaan pending lama.`;
      } catch (e) {
        extra = `\n💡 Sinkron pending gagal: ${String(e?.message || e).slice(0, 120)}`;
      }
      return reply(`✅ *AutoACC aktif* untuk grup ini.${extra}\nJeda antar-ACC: 3 detik.`), true;
    }

    case 'antitagsw': {
      const g = guard(ctx); if (g) return reply(g), true;
      const gs = sessions.getGroup(from);
      const arg = (args[0] || '').toLowerCase();
      if (!arg) return reply(`🏷️ *Anti Tag SW*: ${gs.antitagsw ? 'AKTIF' : 'NONAKTIF'}\n\nMenghapus notice saat grup disebut di status WhatsApp.\n• *${config.prefix}antitagsw on*\n• *${config.prefix}antitagsw off*`), true;
      if (!['on', 'off'].includes(arg)) return reply(`💡 Pilihan: *${config.prefix}antitagsw on / off*`), true;
      if ((arg === 'on') === !!gs.antitagsw) return reply(`🏷️ Anti Tag SW sudah *${arg.toUpperCase()}* di grup ini.`), true;
      gs.antitagsw = arg === 'on';
      sessions.saveSettings();
      return reply(arg === 'on'
        ? `✅ *Anti Tag SW aktif*${ctx.isBotAdminGc ? '' : '\n💡 Bot belum admin — jadikan admin agar bisa menghapus.'}`
        : '🚫 *Anti Tag SW dimatikan*. Notice tag SW tidak dihapus lagi.'), true;
    }

    default:
      return false;
  }
};