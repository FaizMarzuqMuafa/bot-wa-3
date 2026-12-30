// Penerima semua pesan. Memisahkan perintah, cek mode, lalu kirim ke file kategori di lib/case/.
const config = require('../config');
const sessions = require('./sessions');
const { ALIASES, suggestCommands } = require('./menu');
const { getText, getQuotedText, getMentioned, getContext, numberOf } = require('./utils');
const ui = require('./ui');
const baileys = globalThis.__BAILEYS__ || {};
const groupGuard = require('./group-guard');
const daftar = require('./daftar');

const logSevere = (m) => console.log(`[ERROR PARAH] ${m}`);
const logError = (m) => console.log(`[ERROR] ${m}`);
const logWarn = (m) => console.log(`[PERINGATAN] ${m}`);

// Urutan kategori: setiap file mengembalikan false kalau perintah tidak ada di dalamnya
const categories = [
  require('./case/umum'),
  require('./case/sewa'), // sebelum owner: off/oncommand versi grup untuk owner grup
  require('./case/owner'),
  require('./case/backup'), // sebelum sticker: dulu .backup dimakan fallthrough sticker.js
  require('./case/downloader'),
  require('./case/cctemp'), // cctemp: render template CapCut dari link
  require('./case/ytdl'),
  require('./case/grup'),
  require('./case/streak'), // STREAK API: pasangan sapa harian di grup (canvas)
  require('./case/proteksi'),
  require('./case/group-extra'), // fitur grup tambahan (port Hoshino AI)
  require('./case/call'), // joincall / playcall (panggilan grup)
  require('./case/amrender'), // AMRender: render preset Alight Motion (port Reze MD)
  require('./case/presetfinder'), // cari link preset Alight Motion di komentar kreator TikTok
  require('./case/convert'), // sebelum tools/sticker: .tomp3 terima audio juga; .crop/.flip/.rotate hasil gambar
  require('./case/tools'),
  require('./case/game'),
  require('./case/fun'),
  require('./case/news'), // MENU BERITA: 16 kanal berita Indonesia (RSS + API + fallback)
  require('./case/search'), // MENU SEARCH: YouTube, musik, gambar, web, cuaca, gempa, film, GitHub, NPM, resep
  require('./case/koranpaper'), // KORANPAPER: teks -> video koran + audio opsional (maks 21 dtk)
  require('./case/toanime'), // TOANIME: reply foto -> gaya anime AnimeGANv2 (lokal/API)
  require('./case/islamic'), // ISLAMIC MENU: Qur'an, sholat, kiblat, hadits, doa, dzikir, app offline
  require('./case/christian'), // MENU CHRISTIAN: Alkitab, doa, kidung, renungan, kuis
  require('./case/anime'), // setelah fun: .randomanime/.randomwaifu/.randomhusbu tetap ditangani fun
  require('./case/stalk'), // setelah tools: .whois/.dns lama tetap ditangani tools
  require('./case/canvas'), // generator gambar (API canvas); nama perintah tidak bentrok dgn sticker/tools
  require('./case/canvas-video'), // CANVAS VIDEO: 5 foto + 1 video -> MP4 (mountaincanvas)
  require('./case/hamburger'), // MAKE VIDEO: hamburger — 2 foto removebg -> video template
  require('./case/musicspotifycard'), // MUSIC SPOTIFY CARD: gambar + audio -> MP4 now-playing
  require('./case/ai'), // chat multi-model + AI image (KyzzNekoo)
  require('./case/nokos-shop'), // NOKOS PUSAT pembeli: menu tombol, saldo, top up QRIS, OTP otomatis
  require('./case/nokos'), // NOKOS PUSAT owner tools (API langsung, pending, webhook)
  require('./case/store'), // STORE: list item, transaksi, pembayaran, order, testimoni
  require('./case/push'), // PUSH MENU: jpm1/jpm2, listgc, pushkontak, pushkontak2
  require('./case/rpg'),
  require('./case/sticker-audio'), // stiker bersuara (PTV dari gambar + MP3)
  require('./case/brataudio'), // reply MP3 -> transkrip vokal -> MP4 brat putih (bukan stiker)
  require('./case/sticker-react'), // reaksi stiker (.addstc / .rstc)
  require('./case/rvo'), // buka pesan view once (.rvo)
  require('./case/vxk'), // kernel paket template Reze (1007 paket, dedupe nama dgn Nero)
  require('./case/sticker'),
  require('./case/hsin'), // fitur tambahan hasil port shirokocode/hsin (belum ada di Nero)
];

const LINK_RE = /(https?:\/\/|chat\.whatsapp\.com\/)/i;

// Notice "grup disebut di status" yang masuk ke grup (tag SW).
const STATUS_MENTION_WRAPPERS = [
  'ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2',
  'viewOnceMessageV2Extension', 'documentWithCaptionMessage', 'editedMessage',
];
function isGroupStatusMention(message, depth = 0) {
  if (!message || typeof message !== 'object' || depth > 4) return false;
  if ('groupStatusMentionMessage' in message) return true;
  return STATUS_MENTION_WRAPPERS.some((key) => isGroupStatusMention(message[key]?.message, depth + 1));
}

// Deteksi balasan gagal/usage dari fitur: credit TIDAK dipotong bila ada balasan
// seperti ini (contoh: user cuma ketik ".tiktok" tanpa link -> usage, bukan terpakai;
// download error "😕 Maaf, belum berhasil…" -> credit balik / tidak jadi dipotong).
// Pola ✗/Gagal/Error/tidak ditemukan juga dari fitur vxk (balasannya lewat reply Nero).
function isCreditFailureReply(text) {
  const s = String(text || '').trim();
  if (!s) return false;
  if (s.startsWith('😕') || s.startsWith('💡')) return true;
  if (s.startsWith('✗') || s.startsWith('✘') || s.startsWith('❌')) return true;
  if (/^(gagal|error)\b/i.test(s)) return true;
  if (s.includes('Kirim atau balas')) return true;
  if (s.includes('Balas (reply)') || s.includes('Balas sebuah') || s.includes('Balas file')) return true;
  if (s.includes('TIDAK DITEMUKAN') || s.includes('tidak ditemukan')) return true;
  return false;
}

// Cache info grup sebentar supaya tidak minta data grup tiap perintah
const metaCache = new Map();
// Timestamp command terakhir per user (cooldown .setspam)
const LAST_CMD_AT = new Map();
async function groupMeta(sock, jid) {
  const hit = metaCache.get(jid);
  if (hit && Date.now() - hit.at < 60000) return hit.data;
  const data = await sock.groupMetadata(jid);
  metaCache.set(jid, { data, at: Date.now() });
  return data;
}
function clearGroupCache(jid) {
  if (jid) metaCache.delete(jid);
  else metaCache.clear();
}

// id tombol menu native flow -> perintah yang dijalankan.
const MENU_ID_ROUTES = { ai_menu: 'ai', islamic_menu: 'islamic', tools_menu: 'tools' };
function routeInteractiveId(id) {
  const raw = String(id || '').trim();
  if (!raw) return null;
  if (MENU_ID_ROUTES[raw]) return `${config.prefix}menu ${MENU_ID_ROUTES[raw]}`;
  const m = raw.match(/^menu_([a-z0-9-]+)$/i);
  if (m) return `${config.prefix}menu ${m[1]}`;
  return raw; // id lama sudah berbentuk perintah (.fitur)
}

// Baca id dari respons tombol native flow: interactiveResponseMessage.nativeFlowResponseMessage.paramsJson
function nativeFlowResponseId(msg) {
  const baileys = globalThis.__BAILEYS__ || {};
  const content = baileys.normalizeMessageContent ? baileys.normalizeMessageContent(msg?.message) : msg?.message;
  const nf = content && content.interactiveResponseMessage && content.interactiveResponseMessage.nativeFlowResponseMessage;
  if (!nf || !nf.paramsJson) return null;
  try {
    const p = typeof nf.paramsJson === 'string' ? JSON.parse(nf.paramsJson) : nf.paramsJson;
    return p && p.id ? String(p.id) : null;
  } catch { return null; }
}

async function handleMessage(sock, msg) {
  if (!msg.message || msg.key.remoteJid === 'status@broadcast') return;

  // Anti-replay: setelah restart/reconnect, Baileys menyinkronkan riwayat chat
  // lama (append). Command dari pesan lama itu tidak boleh dijalankan ulang.
  const botStartMs = Number(globalThis.__BOT_START_TS || 0);
  const msgMs = Number(msg.messageTimestamp || 0) * 1000;
  if (botStartMs && msgMs && msgMs < botStartMs - 30000) return;

  const rawFrom = msg.key.remoteJid;
  const isGroup = rawFrom.endsWith('@g.us');

  // Balas memakai jenis alamat yang sama (LID tetap LID).
  let from = rawFrom;
  if (!isGroup && config.replyToPn && rawFrom.endsWith('@lid')) {
    try {
      const pn = msg.key.remoteJidAlt
        || (typeof sock.getPNForLID === 'function' ? await sock.getPNForLID(rawFrom) : null);
      if (pn) from = pn;
    } catch {}
  }

  const senderJid = msg.key.fromMe ? sock.user.id : msg.key.participant || from;
  const name = msg.pushName || '';
  const isOwner = msg.key.fromMe || sessions.getOwners().map(String).includes(numberOf(senderJid));

  // User yang di-ban owner: bot diam total (tidak merespon apa pun).
  if (!isOwner && sessions.isBanned(senderJid)) return;
  // Blacklist sementara/permanen (user atau grup) dari owner: bot diam total.
  if (!isOwner && sessions.isBlacklisted(senderJid, from)) return;
  // Mode hanya grup: PM dari non-owner diblokir otomatis.
  if (!isGroup && !isOwner && sessions.isOnlyGroup()) {
    try { await sock.updateBlockStatus(from, 'block'); } catch {}
    return;
  }
  const reply = (t) => ui.send(sock, from, msg, t);

  // Meta grup + status admin (bot & pengirim).
  let gm = null;
  if (isGroup) { try { gm = await groupMeta(sock, from); } catch {} }
  // Identitas anggota bisa string / objek (id, lid, phoneNumber) di fork ini.
  const idList = (p) => {
    if (!p) return [];
    if (typeof p === 'string') return [p];
    return [p.id, p.jid, p.lid, p.phoneNumber].filter(Boolean).map(String);
  };
  const sameUser = (p, jid) => {
    if (!jid) return false;
    const ids = idList(p);
    if (ids.includes(String(jid))) return true;
    const n = numberOf(jid);
    return ids.some((x) => numberOf(x) === n);
  };
  const botIds = [sock.user && sock.user.id, sock.user && sock.user.lid, sock.user && sock.user.phoneNumber].filter(Boolean);
  const isBotAdminGc = !!(gm && gm.participants.some((p) => p.admin && botIds.some((b) => sameUser(p, b))));
  const isSelfAdminGc = !!(gm && gm.participants.some((p) => p.admin && sameUser(p, senderJid)));

  const isAdmin = async (jid) => {
    if (!isGroup) return false;
    const m = gm || await groupMeta(sock, from);
    return m.participants.some((p) => p.admin && sameUser(p, jid));
  };

  // ANTI TAG SW: hapus notice saat grup disebut di status (khusus member non-admin).
  if (isGroup && !isOwner && !isSelfAdminGc && isBotAdminGc && !msg.key?.fromMe && isGroupStatusMention(msg.message)) {
    try {
      const g = sessions.getGroup(from);
      if (g.antitagsw) {
        await sock.sendMessage(from, { delete: msg.key }).catch(() => {});
        return;
      }
    } catch {}
  }

  let text = getText(msg).trim();
  // Respons tombol/list interactive -> jadikan perintah. Native flow dibaca
  // langsung dari paramsJson ({"id":"..."}), lalu id menu dipetakan ke perintah.
  if (!text) {
    try {
      const nfId = nativeFlowResponseId(msg);
      const r = nfId ? { id: nfId } : (baileys.getInteractiveResponse ? baileys.getInteractiveResponse(msg) : null);
      if (r && r.id) text = routeInteractiveId(r.id) || '';
    } catch { /* bukan respons tombol */ }
  }
  const settings = sessions.getSettings();

  // Mode self: hanya owner yang boleh pakai bot
  if (settings.mode === 'self' && !isOwner) return;

  // ── FITUR GRUP TAMBAHAN: aktivitas, gakpeduli/groupadmin, slowmode, antitoxic,
  // antidana, antiswgc, autosticker/automedia, autoreply, autoforward, dll. ──
  if (isGroup) {
    try {
      const ge = require('./case/group-extra');
      const hook = await ge.onGroupMessage({
        sock, msg, from, senderJid, isOwner, isSelfAdminGc, isBotAdminGc,
        text, isCommand: text.startsWith(config.prefix), name, groupMeta: gm,
      });
      if (hook && hook.block) return;
      if (hook && typeof hook.text === 'string') text = hook.text;
    } catch (e) { logWarn(`group-extra: ${e?.message || e}`); }
  }

  // ── FORM PENDAFTARAN: teks polos dari user ber-form aktif = jawaban ──
  // PENTING: pantulan pertanyaan bot (teks diawali pertanyaan form, hasil sync
  // pesan bot sendiri) JANGAN dihitung jawaban — dulu ini bikin form loncat
  // sendiri sampai selesai tanpa user mengetik apa-apa.
  // CATATAN: JANGAN blokir semua fromMe — owner kadang mengetik dari device
  // terhubung di akun yang sama dengan bot, jadi jawaban asli pun fromMe.
  // Pembeda aman hanya isi teksnya: pertanyaan form = pantulan, selain itu jawaban.
  if (text && !text.startsWith(config.prefix) && daftar.hasForm(senderJid)) {
    // Buang pantulan pesan bot sendiri: ID tercatat / isi teks dikenali bot.
    // (Pesan penolakan validasi bot dulu lolos -> loop spam.)
    if (daftar.isFormSentId(senderJid, msg.key && msg.key.id) || daftar.isFormEcho(text)) return;
    try { await daftar.onAnswer({ sock, from, senderJid, msg, reply, text }); }
    catch (e) { logWarn(`daftar form: ${e?.message || e}`); }
    return;
  }

  // ── SESI SA: hanya foto yang di-reply yang jadi stiker bersuara (tanpa prefix) ──
  if (!text.startsWith(config.prefix)) {
    try {
      const sa = require('./case/sticker-audio');
      if (await sa.mediaHook({ sock, msg, from, senderJid })) return;
    } catch (e) { logWarn(`stickeraudio media: ${e?.message || e}`); }
  }

  // ── PENJAGA GRUP (anti stiker/media/NSFW/spam/tagall/kasar/virtex/bot) ──
  if (isGroup && !text.startsWith(config.prefix)) {
    try {
      const handled = await groupGuard.onGroupMessage({
        sock, msg, from, senderJid, isOwner, isSelfAdminGc, isBotAdminGc,
        g: sessions.getGroup(from), text,
      });
      if (handled) return;
    } catch (e) {
      logWarn(`group-guard: ${e?.message || e}`);
    }
  }

  // ── ANTILINK (per grup, bertingkat) ──────────────────────────────────────
  // Hanya untuk pesan biasa (bukan perintah) berisi link, dari non-admin/non-owner.
  if (isGroup && !text.startsWith(config.prefix) && LINK_RE.test(text) && !isOwner && !isSelfAdminGc) {
    const g = sessions.getGroup(from);
    const mode = Number(g.antilinkMode || 0);
    if (mode) {
      const warn = async (t) => {
        try { await sock.sendMessage(from, { text: t, mentions: [senderJid] }, config.quotedReply ? { quoted: msg } : undefined); } catch {}
      };
      if (!isBotAdminGc) {
        await warn(`💡 @${numberOf(senderJid)} link terdeteksi. (Bot belum admin — tidak bisa hapus/keluarkan)`);
        return;
      }
      await sock.sendMessage(from, { delete: msg.key }).catch(() => {});
      if (mode === 2) {
        await warn(`🛡️ Link dari @${numberOf(senderJid)} dihapus.`);
      } else if (mode === 3) {
        await sock.groupParticipantsUpdate(from, [senderJid], 'remove').catch(() => {});
        await warn(`🚫 @${numberOf(senderJid)} dikeluarkan (antilink).`);
      } else {
        // mode 1: hapus + kick setelah 3x
        g.warnings = g.warnings || {};
        g.warnings[senderJid] = (g.warnings[senderJid] || 0) + 1;
        const n = g.warnings[senderJid];
        if (n >= 3) {
          delete g.warnings[senderJid];
          sessions.saveSettings();
          await sock.groupParticipantsUpdate(from, [senderJid], 'remove').catch(() => {});
          await warn(`🚫 @${numberOf(senderJid)} dikeluarkan (antilink 3x).`);
        } else {
          sessions.saveSettings();
          await warn(`💡 @${numberOf(senderJid)} dilarang kirim link (${n}/3).`);
        }
      }
      return;
    }
  }

  if (!text.startsWith(config.prefix)) {
    // AMRENDER: sesi render aktif — gambar yang dikirim langsung dipakai ke slot preset.
    try {
      const amMod = require('./case/amrender');
      if (await amMod.onSessionMessage({ sock, msg, from, senderJid, reply, contextInfo: getContext(msg), name, groupMeta: gm })) return;
    } catch (e) { logWarn(`amrender: ${e?.message || e}`); }
    // CCTEMP: sesi render template CapCut aktif — foto baru masuk ke daftar media.
    try {
      const ccMod = require('./case/cctemp');
      if (typeof ccMod.onSessionMessage === 'function' && await ccMod.onSessionMessage({ sock, msg, from, senderJid, reply, contextInfo: getContext(msg), name, groupMeta: gm })) return;
    } catch (e) { logWarn(`cctemp: ${e?.message || e}`); }
    // STREAK API: balasan antar pasangan di grup = sapa harian (api +1, 1x/hari).
    // Ditaruh sebelum fitur non-perintah lain supaya kartu streak terkirim duluan.
    if (isGroup) {
      try {
        const streakMod = require('./case/streak');
        if (typeof streakMod.onGroupMessage === 'function'
          && await streakMod.onGroupMessage({ sock, msg, from, senderJid, name, groupMeta: gm })) return;
      } catch (e) { logWarn(`streak: ${e?.message || e}`); }
    }
    // MUSIC SPOTIFY CARD: foto yang dikirim dalam sesi 30 dtk setelah reply MP3
    // otomatis memicu render (tanpa perlu command lagi).
    try {
      const mcMod = require('./case/musicspotifycard');
      if (typeof mcMod.onImageMessage === 'function'
        && await mcMod.onImageMessage({ sock, msg, from, senderJid })) return;
    } catch (e) { logWarn(`musiccard onImage: ${e?.message || e}`); }
    // STORE: user boleh mengetik keyword item langsung (tanpa prefix) untuk
    // menampilkan detail item. Tidak mengganggu chat biasa karena harus sama persis.
    if (text) {
      try {
        const storeMod = require('./case/store');
        if (await storeMod.keywordLookup({ sock, msg, from, isGroup, senderJid, name, text })) return;
      } catch (e) { logWarn(`store keyword: ${e?.message || e}`); }
    }
    return;
  }

  let [command = '', ...args] = text.slice(config.prefix.length).trim().split(/\s+/);
  command = command.toLowerCase();
  command = ALIASES[command] || command;
  sessions.touchUser(senderJid, name, command);

  // ── Command yang dinonaktifkan owner (.offcommand): diam total ──
  if (!isOwner && sessions.getDisabledCmds().includes(command)) return;

  // ── Cooldown spam (.setspam): 1 command per jeda per user, owner bebas ──
  const spamCdSec = Number(sessions.getSettings().spamCdSec || 0);
  if (!isOwner && spamCdSec > 0) {
    const nowMs = Date.now();
    const last = LAST_CMD_AT.get(senderJid) || 0;
    if (nowMs - last < spamCdSec * 1000) return;
    LAST_CMD_AT.set(senderJid, nowMs);
  }

  // Rekam semua balasan reply() selama perintah berjalan — dipakai menentukan
  // credit dipotong atau tidak (gagal/usage = tidak dipotong).
  const replyTexts = [];
  const trackingReply = (t) => { replyTexts.push(String(t ?? '')); return reply(t); };

  const ctx = {
    sock, msg, from, isGroup, senderJid, name, isOwner, isAdmin,
    isSelfAdminGc, isBotAdminGc, groupMeta: gm,
    reply: trackingReply, command, args, text: args.join(' '), quotedText: getQuotedText(msg),
    mentioned: getMentioned(msg), contextInfo: getContext(msg),
  };

  // ── GERBANG SEWA: grup tak tersewa/pause/habis/ban-grup/min-member ──
  try {
    const sewaMod = require('./case/sewa');
    const gate = sewaMod.gateFor({ sock, msg, from, isGroup, isOwner, senderJid, command, groupMeta: gm });
    ctx.isGroupOwner = !!gate.isGroupOwner;
    ctx.sewaRecord = gate.record || null;
    if (gate.blocked) {
      if (gate.notice) await trackingReply(gate.notice);
      return;
    }
  } catch (e) { logWarn(`sewa gate: ${e?.message || e}`); }

  // ── Limit credit: belum daftar = 0 (owner bebas). Tarif bertingkat per perintah. ──
  // Premium: +300 ✦ otomatis 1x per hari WIB (terpisah dari .claimdaily).
  daftar.ensurePremiumDaily(senderJid);
  const LIMIT_CATS = new Set(config.limits?.cats || ['downloader', 'tools', 'sticker', 'game']);
  const needCredit = !isOwner && LIMIT_CATS.has(daftar.cmdCategoryMap()[command]);
  const creditCost = needCredit ? daftar.creditCost(command, args) : 0;
  ctx.creditCost = creditCost;
  if (needCredit && !daftar.isRegistered(senderJid)) {
    await daftar.promptRegister(ctx);
    return;
  }
  if (needCredit && daftar.creditsOf(senderJid) < creditCost) {
    await daftar.promptInsufficient(ctx, creditCost);
    return;
  }

  if (/^(?:join|play|stop|leave|pair)call$|^playlist$|^durasi$/.test(command)) {
    console.log(`[CMD-CALL] ${command} dari ${numberOf(senderJid)} di ${isGroup ? 'GRUP' : 'PM'}`);
  }
  let handledAny = false;
  for (const category of categories) {
    const handled = await category(ctx);
    if (handled !== false) { handledAny = true; break; }
  }
  const where = isGroup ? 'GRUP' : 'PM';
  if (handledAny) {
    // Credit hanya dipotong bila fitur benar-benar berhasil jalan: tidak ada
    // balasan error/usage selama dispatch. Error di dalam fitur (😕/💡/usage
    // tanpa argumen) -> credit tidak berkurang sama sekali.
    if (needCredit && !replyTexts.some(isCreditFailureReply)) daftar.spend(senderJid, creditCost);
    const argText = args.length ? ` | ${args.join(' ').replace(/\s+/g, ' ').slice(0, 300)}` : '';
    console.log(`[CMD] ${config.prefix}${command} dari ${numberOf(senderJid)} di ${where}${argText}`);
    return;
  }
  console.log(`[UNKNOWN] ${config.prefix}${command} dari ${numberOf(senderJid)} di ${where}`);
  // "Mungkin maksudmu…": cari perintah yang mirip, tawarkan sebagai tombol
  // quick_reply (id tombol = perintah lengkap, jadi sekali tekan langsung jalan).
  let alts = [];
  try {
    const disabled = sessions.getDisabledCmds();
    alts = suggestCommands(command, 3).filter((c) => !disabled.includes(c));
  } catch {}
  if (alts.length) {
    try {
      await ui.sendQuickButtons(
        sock, from, msg,
        `❓ Perintah *${config.prefix}${command}* belum ada.\nMungkin yang kamu cari salah satu ini 👇`,
        alts.map((c) => ({ id: `${config.prefix}${c}`, text: `${config.prefix}${c}` })),
        { footer: `Ketik ${config.prefix}menu untuk semua fitur` },
      );
      return;
    } catch (e) {
      logWarn(`saran perintah gagal: ${e?.message || e}`);
    }
  }
  return reply(`Perintah *${config.prefix}${command}* tidak ada. Ketik *${config.prefix}menu* untuk daftar fitur.`);
}

module.exports = { handleMessage, clearGroupCache, routeInteractiveId, nativeFlowResponseId };