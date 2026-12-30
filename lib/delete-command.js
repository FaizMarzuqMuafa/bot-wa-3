// Sistem .deletecommand: hapus SATU perintah dari file case secara permanen.
// Aman: file di-backup dulu ke sessions/deleted-backups/, hasil edit dicek
// `node --check`; syntax rusak -> backup dikembalikan (rollback), file utuh.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const CASE_DIR = path.join(ROOT, 'lib', 'case');
const MENU_FILE = path.join(ROOT, 'lib', 'menu.js');
const BACKUP_DIR = path.join(ROOT, 'sessions', 'deleted-backups');

// Perintah inti yang tidak boleh dihapus (biar bot tidak brick)
const PROTECTED = new Set([
  'menu', 'help', 'restart', 'deletecommand', 'offcommand', 'oncommand',
  'addowner', 'delowner', 'setconfig', 'ceklog', 'ownermenu', 'banuser', 'delbanuser',
]);

function backupFile(file) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = path.join(BACKUP_DIR, `${path.basename(file)}.${ts}.bak`);
  fs.copyFileSync(file, dest);
  return dest;
}

function syntaxOk(file) {
  try { execFileSync(process.execPath, ['--check', file], { stdio: 'pipe', timeout: 15000 }); return true; }
  catch { return false; }
}

// Cari blok perintah di satu file. Pola yang didukung:
//  A) if (command === 'nama') { ... }          (sticker.js, downloader, dll)
//  B) case 'nama': { ... } break;              (tools.js, umum.js)
//  C) case 'nama': <stmt> break;               (tanpa kurung kurawal)
// Mengembalikan {start, end} (indeks baris, end eksklusif) atau null.
function findBlock(lines, name) {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const reIf = new RegExp(`if\\s*\\(\\s*command\\s*===\\s*['"]${esc}['"]`);
  const reCase = new RegExp(`^\\s*case\\s+['"]${esc}['"]\\s*:`);

  // Cari kurung kurawal pembuka pada/tidak lama setelah baris mulai
  function braceBlock(start) {
    let depth = 0; let opened = false;
    for (let i = start; i < lines.length; i++) {
      for (const ch of lines[i]) {
        if (ch === '{') { depth++; opened = true; }
        else if (ch === '}') { depth--; }
      }
      if (opened && depth === 0) return i + 1;
      if (!opened && i > start + 2) return -1;
    }
    return -1;
  }

  for (let i = 0; i < lines.length; i++) {
    if (reIf.test(lines[i])) {
      const end = braceBlock(i);
      if (end > 0) return { start: i, end };
    }
    if (reCase.test(lines[i])) {
      if (/\{\s*$/.test(lines[i]) || /\{/.test(lines[i].split(':').slice(1).join(':'))) {
        let end = braceBlock(i);
        if (end > 0) {
          // sertakan "break;" setelah blok bila ada
          if (/^\s*break\s*;?\s*$/.test(lines[end] || '')) end += 1;
          return { start: i, end };
        }
      } else {
        // case tanpa kurung: sampai baris break; atau case/default berikutnya di indent sama
        let end = -1;
        for (let j = i + 1; j < lines.length; j++) {
          if (/^\s*break\s*;?\s*$/.test(lines[j])) { end = j + 1; break; }
          if (/^\s*(case\s+['"]|default\s*:)/.test(lines[j])) { end = j; break; }
        }
        if (end > 0) return { start: i, end };
      }
    }
  }
  return null;
}

// Hapus entri ['nama', …] dari menu.js (satu baris). Mengembalikan true bila terhapus.
function removeFromMenu(name) {
  const src = fs.readFileSync(MENU_FILE, 'utf8');
  const lines = src.split('\n');
  const re = new RegExp(`^\\s*\\['${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'\\s*,`);
  const idx = lines.findIndex((l) => re.test(l));
  if (idx < 0) return false;
  const bak = backupFile(MENU_FILE);
  lines.splice(idx, 1);
  const out = path.join(BACKUP_DIR, 'menu.tmp.js');
  fs.writeFileSync(out, lines.join('\n'));
  if (!syntaxOk(out)) { try { fs.unlinkSync(out); } catch {} return false; }
  fs.renameSync(out, MENU_FILE);
  try { fs.unlinkSync(bak); } catch {}
  return true;
}

// Hasil: { ok, file, lines:{start,end}, menuRemoved, backup } / { ok:false, error }
function deleteCommand(nameRaw) {
  const name = String(nameRaw || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (!name) return { ok: false, error: 'Nama command kosong.' };
  if (PROTECTED.has(name)) return { ok: false, error: `Command *${name}* dilindungi, tidak bisa dihapus.` };

  const files = fs.existsSync(CASE_DIR)
    ? fs.readdirSync(CASE_DIR).filter((f) => f.endsWith('.js')).map((f) => path.join(CASE_DIR, f))
    : [];

  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    const blk = findBlock(lines, name);
    if (!blk) continue;

    const bak = backupFile(file);
    const removed = lines.slice(blk.start, blk.end);
    const next = [...lines.slice(0, blk.start), ...lines.slice(blk.end)];
    fs.writeFileSync(file, next.join('\n'));

    if (!syntaxOk(file)) {
      fs.copyFileSync(bak, file); // rollback
      return { ok: false, error: `Syntax file *${path.basename(file)}* rusak setelah penghapusan — sudah di-rollback dari backup.` };
    }

    let menuRemoved = false;
    try { menuRemoved = removeFromMenu(name); } catch {}
    return {
      ok: true, file: path.relative(ROOT, file), count: removed.length,
      startLine: blk.start + 1, endLine: blk.end, menuRemoved, backup: bak,
    };
  }
  return { ok: false, error: `Blok command *${name}* tidak ditemukan di file case (pola if/case tidak cocok).` };
}

module.exports = { deleteCommand, PROTECTED };
