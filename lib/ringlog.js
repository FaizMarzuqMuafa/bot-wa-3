// Ring buffer log konsol (untuk .ceklog): menampung baris log terakhir di memori.
// console.log dibungkus di index.mjs agar semua log bot (termasuk error dari
// handler) ikut tercatat, tanpa ANSI color supaya enak dibaca di WhatsApp.
const MAX = 300;
const lines = [];
const ANSI = /\x1b\[[0-9;]*m/g;

function push(...args) {
  try {
    const s = args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.stack || a.message : String(a))).join(' ');
    lines.push(s.replace(ANSI, '').trimEnd());
    if (lines.length > MAX) lines.splice(0, lines.length - MAX);
  } catch {}
}

function tail(n = 20) {
  const c = Math.max(1, Math.min(100, parseInt(n, 10) || 20));
  return lines.slice(-c);
}

function errors(n = 20) {
  const hits = lines.filter((l) => /ERROR|PERINGATAN|gagal|Error:/i.test(l));
  const c = Math.max(1, Math.min(100, parseInt(n, 10) || 20));
  return hits.slice(-c);
}

module.exports = { push, tail, errors, size: () => lines.length };
