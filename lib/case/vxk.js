// JEMBATAN VXK KERNEL (paket fitur template Reze Nero MD, 1007 paket).
// Mesin: lib/vxk (ESM) — boot() lalu runCommand(sock, msg, {...}).
// Perintah yang namanya sudah ada di Nero (menu/alias) TIDAK ikut didaftarkan (no duplicate).
const config = require('../../config');
const daftar = require('../daftar');
const rpgUI = require('../rpg-ui');
const rpgNative = require('./rpg');
const R = require('../rpg');
const { CATEGORIES, ALIASES } = require('../menu');

const LIST = require('../vxk-list.json');

// Nama-nama perintah yang sudah dipakai Nero (case + alias) -> tidak diambil dari vxk.
const NERO_CMDS = new Set();
for (const cat of Object.values(CATEGORIES)) {
  for (const [cmd] of cat.cmds || []) NERO_CMDS.add(String(cmd).toLowerCase());
}
for (const [alias, canon] of Object.entries(ALIASES)) {
  NERO_CMDS.add(String(alias).toLowerCase());
  NERO_CMDS.add(String(canon).toLowerCase());
}

// cmd -> {rel, desc} (hanya yang belum ada di Nero)
const MAP = new Map();
const SKIPPED = new Set(); // nama Nero yang tertutup
for (const [rel, cmds, category, desc, premium] of LIST) {
  for (const c of cmds || []) {
    const n = String(c).toLowerCase();
    if (mapOf(n) || NERO_CMDS.has(n)) { SKIPPED.add(n); continue; }
    MAP.set(n, { rel, desc: String(desc || ''), category: String(category || 'vxk') });
  }
}
function mapOf(n) {
  let v = MAP.get(n);
  // alias multi-kata terpotong? simpan juga tanpa spasi
  if (!v && /\s/.test(n)) v = MAP.get(n.replace(/\s+/g, ''));
  return v;
}

let bridgeCache = null;
async function bridge() {
  if (!bridgeCache) bridgeCache = await import('../../lib/vxk/bridge.js').catch((e) => {
    throw new Error(`Kernel vxk gagal dimuat: ${e.message}`);
  });
  return bridgeCache;
}

// Hadiah rutin dari paket RPG lain disatukan ke hadiah RPG DYNASTY:
// cooldown, jumlah, dan saldo memakai sistem yang sama (tidak bisa klaim ganda).
const REWARD_ROUTE = { harian: 'daily', claim: 'daily', mingguan: 'weekly', bulanan: 'monthly' };
function rewardRoute(command, args) {
  const c = String(command || '').toLowerCase();
  if (REWARD_ROUTE[c]) return REWARD_ROUTE[c];
  if (c === 'rpg-reward') {
    const a = String((args && args[0]) || '').toLowerCase();
    if (/minggu|weekly/.test(a)) return 'weekly';
    if (/bulan|monthly/.test(a)) return 'monthly';
    return 'daily';
  }
  return null;
}

module.exports = async (ctx) => {
  // Satukan logika hadiah rutin & ganti karakter ke RPG DYNASTY.
  const nativeCmd = rewardRoute(ctx.command, ctx.args);
  if (nativeCmd) return rpgNative({ ...ctx, command: nativeCmd, args: [], text: '' });
  if (String(ctx.command || '').toLowerCase() === 'jobchange') return rpgNative({ ...ctx, command: 'class', args: [], text: '' });

  const entry = mapOf(ctx.command);
  if (!entry) return false;

  if (!ctx.isOwner) {
    // ban/daftar tarif kernel tidak relevan; cukup batasi non-owner ke registrasi kernel? biarkan kernel urus sendiri
  }

  try {
    const b = await bridge();
    await b.boot();
    const isAdmin = ctx.isSelfAdminGc || (typeof ctx.isAdmin === 'function' && ctx.isGroup ? await ctx.isAdmin(ctx.senderJid).catch(() => false) : false);
    // Fitur vxk kategori RPG: balasan teks dikirim sebagai kartu gambar petualangan.
    let replyFn = ctx.reply;
    if (entry.category === 'rpg') {
      try {
        const p = R.ensurePlayer(ctx.senderJid, ctx.name, ctx.from);
        replyFn = rpgUI.makeReply({ ...ctx, reply: ctx.reply }, p);
      } catch {}
    }
    await b.runCommand(ctx.sock, ctx.msg, {
      rel: entry.rel,
      command: ctx.command,
      text: String(ctx.text || ''),
      prefix: config.prefix,
      body: String(ctx.text || ''),
      isOwner: !!ctx.isOwner,
      isPremium: !!daftar.isPremium(ctx.senderJid),
      isAdmin: !!isAdmin,
      reply: replyFn, // balasan teks vxk lewat reply bawaan Nero (quotedReply + tracking credit)
    });
    return true;
  } catch (e) {
    const label = entry.category === 'rpg' ? 'RPG' : 'vxk';
    await ctx.reply(`😕 Fitur ${label} gagal dijalankan: ${String(e?.message || e).slice(0, 240)}`);
    return true;
  }
};

module.exports._vk = { MAP, SKIPPED, total: LIST.length };
