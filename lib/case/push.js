// PUSH MENU: broadcast ke semua grup (JPM) + push kontak ke member grup.
// Semua perintah di sini khusus owner bot.
const config = require('../../config');
const ui = require('../ui');
const { numberOf, getMediaTarget, downloadMedia } = require('../utils');

const prefix = config.prefix;

// Jeda bisa dipercepat saat tes.
const CFG = { jpmDelay: 3000, contactDelay: 5000 };

const LIST_CACHE = new Map(); // nomor pengirim -> [jid grup] urutan listgc terakhir
const STOP = new Set(); // nomor pengirim yang minta berhenti

const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());
const fmtDur = (ms) => (ms >= 1000 ? `${ms % 1000 ? (ms / 1000).toFixed(1) : ms / 1000} detik` : `${ms} ms`);

// Semua grup tempat bot jadi anggota: [{ id, subject, participants, ... }]
async function allGroups(sock) {
  if (typeof sock.groupFetchAllParticipating !== 'function') throw new Error('groupFetchAllParticipating tidak didukung fork ini');
  const map = await sock.groupFetchAllParticipating();
  return Object.values(map || {}).filter((g) => g && g.id);
}

// "teks|1500" -> { text: 'teks', delay: 1500 } (hanya segmen TERAKHIR yang angka murni)
function splitDelay(raw, def) {
  const m = String(raw || '').match(/^(.*)\|(\d{2,7})$/s);
  if (m) return { text: m[1].trim(), delay: Math.max(500, Math.min(600000, parseInt(m[2], 10))) };
  return { text: String(raw || '').trim(), delay: def };
}

// Foto dari pesan yang dibalas (opsional) -> Buffer atau null.
async function replyImage(ctx) {
  try {
    const target = getMediaTarget(ctx.msg, ctx.from);
    if (!target.message || !target.message.imageMessage) return null;
    return await downloadMedia(ctx.sock, target);
  } catch { return null; }
}

// ── listgc: semua grup bot (ID, nama, member) ───────────────────────────────
async function cmdListgc(ctx) {
  const groups = await allGroups(ctx.sock);
  if (!groups.length) return ctx.reply('📭 Bot tidak mengikuti grup apa pun.'), true;
  groups.sort((a, b) => String(a.subject || '').localeCompare(String(b.subject || '')));
  LIST_CACHE.set(numberOf(ctx.senderJid || ''), groups.map((g) => g.id));
  const lines = [`📋 *DAFTAR GRUP BOT* (${groups.length})`, ''];
  groups.forEach((g, i) => {
    lines.push(`${i + 1}. *${g.subject || '(tanpa nama)'}*`);
    lines.push(`   ┃ 🆔 ${g.id}`);
    lines.push(`   ┃ 👥 ${(g.participants || []).length} member`);
  });
  lines.push('', `💡 Pakai nomor atau ID di atas: *${prefix}pushkontak 1|pesan*`);
  // Tanpa pemotongan: semua grup dikirim utuh dalam satu pesan.
  await ctx.reply(lines.join('\n'));
  return true;
}

// ── JPM: broadcast teks ke semua grup ────────────────────────────────────────
async function cmdJpm(ctx, delayMs) {
  const { reply, sock } = ctx;
  const teks = String(ctx.text || '').trim();
  if (!teks) return reply(`💡 Format: *${prefix}jpm1 teks* / *${prefix}jpm2 teks|jeda_ms* (1000 = 1 detik)`), true;
  const groups = await allGroups(sock);
  if (!groups.length) return reply('📭 Bot tidak mengikuti grup apa pun.'), true;
  const sender = numberOf(ctx.senderJid || '');
  STOP.delete(sender);
  await reply(`📣 JPM mulai ke *${groups.length}* grup • jeda *${fmtDur(delayMs)}*/grup.\nKetik *${prefix}stoppush* untuk berhenti.`);
  let ok = 0, fail = 0, stopped = false;
  for (let i = 0; i < groups.length; i++) {
    if (STOP.has(sender)) { stopped = true; break; }
    try { await sock.sendMessage(groups[i].id, { text: teks }); ok++; } catch { fail++; }
    if (i < groups.length - 1) await sleep(delayMs);
  }
  STOP.delete(sender);
  await reply(`✅ *JPM ${stopped ? 'dihentikan' : 'selesai'}*: ${ok} terkirim, ${fail} gagal, ${groups.length - ok - fail} belum diproses.`);
  return true;
}

// ── pushkontak: DM semua member grup target ─────────────────────────────────
// idgc = ID grup atau nomor urut dari listgc terakhir.
async function resolveGroup(ctx, raw) {
  const s = String(raw || '').trim();
  if (/@g\.us$/i.test(s)) return s;
  const n = parseInt(s.replace(/\D/g, ''), 10);
  const cache = LIST_CACHE.get(numberOf(ctx.senderJid || '')) || [];
  if (Number.isFinite(n) && n >= 1 && n <= cache.length) return cache[n - 1];
  return null;
}

function membersOf(meta, sock) {
  const self = new Set([
    numberOf(sock.user && sock.user.id),
    numberOf(sock.user && sock.user.lid),
    numberOf(sock.user && sock.user.phoneNumber),
  ].filter(Boolean));
  const seen = new Set();
  const out = [];
  for (const p of meta.participants || []) {
    const jid = (p.phoneNumber || p.id || '').toString();
    if (!jid || !/@/.test(jid)) continue;
    const n = numberOf(jid);
    if (self.has(n) || seen.has(n)) continue;
    seen.add(n);
    out.push(jid);
  }
  return out;
}

async function pushToGroup(ctx, groupJid, text, image) {
  const { sock, reply } = ctx;
  const meta = await sock.groupMetadata(groupJid);
  const targets = membersOf(meta, sock);
  if (!targets.length) return reply('📭 Grup target tidak punya member.'), true;
  const sender = numberOf(ctx.senderJid || '');
  STOP.delete(sender);
  const content = image ? { image, caption: text } : { text };
  await reply(`📤 Push dimulai ke *${targets.length}* member *${meta.subject || groupJid}* • jeda *${fmtDur(CFG.contactDelay)}*/kontak.\nKetik *${prefix}stoppush* untuk berhenti.`);
  let ok = 0, fail = 0;
  for (let i = 0; i < targets.length; i++) {
    if (STOP.has(sender)) break;
    try { await sock.sendMessage(targets[i], content); ok++; } catch { fail++; }
    if ((i + 1) % 20 === 0) await reply(`⏳ Progres: ${ok + fail}/${targets.length} (${ok} terkirim, ${fail} gagal)…`).catch(() => {});
    if (i < targets.length - 1) await sleep(CFG.contactDelay);
  }
  STOP.delete(sender);
  await reply(`✅ *Push selesai*: ${ok} terkirim, ${fail} gagal dari ${targets.length} member.`);
  return true;
}

async function cmdPushkontak(ctx, raw) {
  const s = String(raw || '');
  const i = s.indexOf('|');
  const targetRaw = i < 0 ? s : s.slice(0, i);
  const pesan = i < 0 ? '' : s.slice(i + 1).trim();
  if (!targetRaw.trim() || !pesan) {
    return ctx.reply(`💡 Format: *${prefix}pushkontak idgc|pesan* (+ balas foto bila mau)\nidgc = ID grup atau nomor urut dari *${prefix}listgc*\nContoh: *${prefix}pushkontak 1|Halo semua*`), true;
  }
  const groupJid = await resolveGroup(ctx, targetRaw);
  if (!groupJid) return ctx.reply(`😕 Grup *${targetRaw.trim()}* tidak dikenal. Jalankan *${prefix}listgc* dulu atau pakai ID grup (…@g.us).`), true;
  const image = await replyImage(ctx);
  return pushToGroup(ctx, groupJid, pesan, image);
}

// ── pushkontak2: pilih grup lewat tombol list lalu push (TANPA SESI) ────────
// Pesan ikut dibawa di ID tombol (base64url), jadi tap tombol selalu jalan
// walau bot restart atau tombolnya ditekan lama setelah dikirim.
const PUSH_BTN_MAX = 150; // batas pesan agar ID tombol tetap pendek

async function cmdPushkontak2(ctx, raw) {
  const { reply, sock } = ctx;
  const arg = String(raw || '').trim();
  const bar = arg.indexOf('|');

  // Tahap 2: ID tombol ".pushkontak2 <jid>|<base64url pesan>"
  if (bar > 0 && /@g\.us$/i.test(arg.slice(0, bar).trim())) {
    const jid = arg.slice(0, bar).trim();
    let pesan = '';
    try { pesan = Buffer.from(arg.slice(bar + 1).trim(), 'base64url').toString('utf8'); } catch {}
    if (!pesan) return reply(`💡 Pesan di tombol tidak terbaca. Ketik langsung: *${prefix}pushkontak ${jid}|pesan*`), true;
    return pushToGroup(ctx, jid, pesan, null);
  }
  if (/@g\.us$/i.test(arg)) {
    return reply(`💡 Pilih grup dari tombol list, atau ketik langsung: *${prefix}pushkontak ${arg}|pesan*`), true;
  }

  // Tahap 1: tampilkan list grup dengan pesan tertanam di tiap tombol.
  if (!arg) return reply(`💡 Format: *${prefix}pushkontak2 pesan*\nLalu pilih grup dari tombol list.`), true;
  if (arg.length > PUSH_BTN_MAX) {
    return reply(`💡 Untuk mode tombol, pesan maks *${PUSH_BTN_MAX} karakter*.\nPesan panjang: *${prefix}pushkontak idgc|pesan* (jalankan *${prefix}listgc* untuk nomor grupnya).`), true;
  }
  const groups = await allGroups(sock);
  if (!groups.length) return reply('📭 Bot tidak mengikuti grup apa pun.'), true;
  groups.sort((a, b) => String(a.subject || '').localeCompare(String(b.subject || '')));
  const top = groups.slice(0, 100);
  const payload = Buffer.from(arg, 'utf8').toString('base64url');
  const rows = top.map((g) => ({
    id: `${prefix}pushkontak2 ${g.id}|${payload}`,
    title: String(g.subject || '(tanpa nama)').slice(0, 24),
    description: `${(g.participants || []).length} member • ${g.id}`,
  }));
  const sections = [];
  for (let i = 0; i < rows.length; i += 10) {
    sections.push({ title: `📁 Grup ${i + 1}-${Math.min(i + 10, rows.length)}`, rows: rows.slice(i, i + 10) });
  }
  await ui.sendInfoCard(sock, ctx.from, ctx.msg,
    `📤 *PUSH KONTAK*\n\nPesan yang akan dikirim ke semua member grup pilihanmu:\n💬 ${arg.slice(0, 120)}\n\nPilih grup di tombol bawah:`,
    { sections, listTitle: '📁 Pilih Grup', footer: `${prefix}stoppush untuk berhenti di tengah jalan` });
  return true;
}

module.exports = async (ctx) => {
  const { command } = ctx;
  const PUSH_CMDS = ['jpm1', 'jpm2', 'listgc', 'pushkontak', 'pushkontak2', 'stoppush'];
  if (!PUSH_CMDS.includes(command)) return false;
  if (!ctx.isOwner) return ctx.reply('🔒 Khusus owner bot.'), true;

  if (command === 'stoppush') {
    STOP.add(numberOf(ctx.senderJid || ''));
    return ctx.reply('⏹️ Diminta berhenti — pengiriman yang sedang jalan akan berhenti setelah pesan ini.'), true;
  }

  try {
    if (command === 'listgc') return await cmdListgc(ctx);
    if (command === 'jpm1') return await cmdJpm(ctx, CFG.jpmDelay);
    if (command === 'jpm2') {
      const { text, delay } = splitDelay(ctx.text, CFG.jpmDelay);
      ctx.text = text;
      return await cmdJpm(ctx, delay);
    }
    if (command === 'pushkontak') return await cmdPushkontak(ctx, ctx.text);
    if (command === 'pushkontak2') return await cmdPushkontak2(ctx, ctx.text);
  } catch (e) {
    await ctx.reply(`😕 Maaf, belum berhasil: ${String(e && e.message || e).slice(0, 160)}`).catch(() => {});
    return true;
  }
  return false;
};

// Hook tes: mempercepat jeda & mereset state.
module.exports._test = { CFG, LIST_CACHE, STOP, splitDelay, membersOf, PUSH_BTN_MAX };
