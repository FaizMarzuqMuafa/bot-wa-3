// Fitur BACKUP: zip seluruh file project (kecuali yang tak berguna) lalu kirim
// ke OWNER (PM). Bisa dipicu siapa saja, tapi hasilnya hanya untuk owner.
const config = require('../../config');
const sessions = require('../sessions');
const { numberOf } = require('../utils');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const BUSY = new Set();

function tanggal() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

module.exports = async (ctx) => {
  const { command, reply, sock, from, senderJid, name } = ctx;
  if (command !== 'backup') return false;

  if (!from) return reply('😕 Tujuan tidak diketahui.'), true;
  if (BUSY.has(from)) return reply('⏳ Backup sedang berjalan, tunggu selesai.'), true;
  BUSY.add(from);

  const zipPath = path.join('/tmp/opencode', `backup-${tanggal()}.zip`);
  let archive = null;
  try {
    await reply(`📦 Memulai backup…\nFile tak berguna (node_modules, .git, log) dilewati.`);

    const { ZipArchive } = await import('archiver');
    const output = fs.createWriteStream(zipPath);
    archive = new ZipArchive({ zlib: { level: 9 } });
    const done = new Promise((res, rej) => {
      output.on('close', res);
      output.on('error', rej);
      archive.on('error', rej);
    });
    archive.pipe(output);
    archive.glob('**/*', {
      cwd: ROOT,
      ignore: ['node_modules/**', '.git/**', '*.log', 'npm-debug.log*', '.DS_Store'],
      dot: true,
    });
    await archive.finalize();
    await done;

    const stat = fs.statSync(zipPath);
    if (stat.size > 95 * 1024 * 1024) {
      await reply(`💡 Ukuran backup ${Math.round(stat.size / 1024 / 1024)} MB melebihi batas kirim WhatsApp. File tersimpan di server: ${zipPath}`);
      return true;
    }

    const buf = fs.readFileSync(zipPath);
    // Tujuan: PM owner pertama (bukan chat asal perintah, supaya SC tidak bocor
    // ke grup/user lain). Bila owner tidak dikenal, kirim ke pengirim.
    const ownerNum = (sessions.getOwners() || [])[0] || '';
    const target = ownerNum ? `${ownerNum}@s.whatsapp.net` : from;
    const content = {
      document: buf,
      fileName: `backup-${config.botName}-${tanggal()}.zip`,
      mimetype: 'application/zip',
      caption: `📦 Backup ${config.botName}\n${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB\nUkuran: ${Math.round(stat.size / 1024 / 1024)} MB\nDiminta oleh: ${name || numberOf(senderJid) || '-'}`,
    };
    try {
      await sock.sendMessage(target, content, target === from && ctx.msg ? { quoted: ctx.msg } : undefined);
    } catch (e) {
      if (target === from) throw e;
      await sock.sendMessage(from, content, ctx.msg ? { quoted: ctx.msg } : undefined);
      await reply(`💡 PM owner gagal (${e.message}), backup dikirim ke chat ini.`);
      return true;
    }
    await reply(`✅ Backup terkirim ke owner${target !== from ? ' (PM)' : ''} (${Math.round(stat.size / 1024 / 1024)} MB).`);
  } catch (e) {
    await reply(`😕 Backup gagal: ${e.message}`);
  } finally {
    BUSY.delete(from);
    try { fs.unlinkSync(zipPath); } catch {}
  }
  return true;
};