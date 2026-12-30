// Kategori STREAK API (khusus grup).
//   .streak @teman      -> undangan (berlaku 15 menit)
//   .streak terima      -> terima undangan, api mulai dari 0
//   .streak             -> status streak kamu di grup ini / bantuan
//   .streak kembalikan  -> hidupkan api yang padam (sekali, streak mundur acak)
//
// Sapa harian TIDAK lewat perintah: cukup saling balas (reply) pesan di grup.
// Hook-nya dipanggil handler.js lewat onGroupMessage() untuk pesan non-perintah.
const config = require('../../config');
const S = require('../streak');
const { renderStreakCard } = require('../streak-card');
const daftar = require('../daftar');
const { getContext } = require('../utils');

const CMDS = new Set(['streak']);
const prefix = config.prefix;

const num = (jid) => `@${S.numOf(jid)}`;
const jamWIB = (ms = Date.now()) => {
  const d = new Date(ms + 7 * 3600 * 1000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

const HELP =
  `🔥 *STREAK API — KHUSUS GRUP*\n\n` +
  `1. Mulai: *${prefix}streak @teman* (atau balas pesannya).\n` +
  `2. Dia ketik *${prefix}streak terima* dalam *15 menit*.\n` +
  `3. Tiap hari *saling balas (reply)* pesan di grup → api *+1*.\n` +
  `   Sapa lagi di hari yang sama tidak menambah angka (tunggu besok).\n` +
  `4. *24 jam* tidak saling sapa → api *padam*.\n` +
  `5. *${prefix}streak kembalikan* → hidupkan lagi *1x*, angka mundur acak.\n\n` +
  `🎨 Warna api: *7* biru • *30* merah • *180* kuning • *365* putih • *1000* hitam.\n` +
  `💰 Tiap naik warna dapat credit *50 ✦ × multiplier* (biru ×1, merah ×2, kuning ×3, putih ×4, hitam ×5) untuk kedua orang.\n\n` +
  `_Cek status: *${prefix}streak*_`;

function botIds(sock) {
  return [sock && sock.user && sock.user.id, sock && sock.user && sock.user.lid, sock && sock.user && sock.user.phoneNumber]
    .filter(Boolean);
}

function targetOf(ctx) {
  const m = (ctx.mentioned || [])[0];
  if (m) return String(m);
  const q = ctx.contextInfo && ctx.contextInfo.participant;
  if (q) return String(q);
  const raw = String((ctx.args && ctx.args[0]) || '').replace(/\D/g, '');
  if (/^\d{6,16}$/.test(raw)) return `${raw}@s.whatsapp.net`;
  return null;
}

function captionFor(pair, tier, next, extra = {}) {
  const lines = [
    `🔥 *STREAK API — ${tier.name}*`,
    `${num(pair.a)} × ${num(pair.b)}`,
    `┃ Streak : *${pair.streak} hari* ${tier.emoji}`,
    `┃ Rekor  : ${pair.best} hari`,
    `┃ Sisa api: ${S.timeLeftOf(pair)} lagi`,
    next
      ? `┃ Berikut: Api ${next.name} — ${next.min - pair.streak} hari lagi`
      : `┃ Level  : *tertinggi* 🖤`,
  ];
  if (extra.reward) {
    const paid = extra.paid || [];
    lines.push('');
    lines.push(`🎉 *NAIK LEVEL — API ${tier.name}!* +${extra.reward} ✦`);
    if (paid.length) lines.push(`💎 Credit masuk ke ${paid.map(num).join(' & ')}`);
    if (paid.length < 2) lines.push(`_Member yang belum daftar tidak dapat credit — ketik ${prefix}daftar._`);
  }
  if (extra.restored) {
    lines.push('');
    lines.push(`♻️ *API DIPULIHKAN (sekali pakai)* — streak mundur dari *${extra.old}* ke *${extra.next}* hari.`);
  }
  if (extra.first) {
    lines.push('');
    lines.push(`✅ *Api menyala!* Besok sapa lagi (saling balas) supaya jadi *2 hari*.`);
  }
  if (extra.sameDay) {
    lines.push('');
    lines.push(`_Sudah sapa hari ini — api tetap menyala, angka bertambah besok._`);
  }
  lines.push('');
  lines.push(`_${config.footer}_`);
  return lines.join('\n');
}

async function sendCard({ sock, from, msg, pair, groupName, extra = {} }) {
  const tier = S.tierOf(pair.streak);
  const next = S.nextTierOf(pair.streak);
  const caption = captionFor(pair, tier, next, extra);
  const mentions = [pair.a, pair.b].filter(Boolean);
  const opts = config.quotedReply && msg ? { quoted: msg } : undefined;
  try {
    const img = await renderStreakCard({
      ...pair, tier, next, groupName,
      restored: !!extra.restored,
    });
    await sock.sendMessage(from, { image: img, caption, mentions }, opts);
  } catch (e) {
    await sock.sendMessage(from, { text: caption, mentions }, opts);
  }
}

function statusText(pairs, meJid) {
  const rows = pairs
    .slice()
    .sort((a, b) => Number(b.streak) - Number(a.streak))
    .map((p) => {
      const other = S.otherOf(p, meJid);
      const tier = S.tierOf(p.streak);
      S.ensurePair(p);
      if (p.dead) {
        return `🥀 ${num(other)} — *padam* (terakhir ${p.streak} hari)\n   ┃ hidupkan: *${prefix}streak kembalikan*${p.restored ? ' _(sudah dipakai)_' : ' _(1x)_'}`;
      }
      return `🔥 ${num(other)} — *${p.streak} hari* (${tier.label})\n   ┃ rekor ${p.best} • sisa api ${S.timeLeftOf(p)}`;
    });
  return `🔥 *STREAK KAMU DI GRUP INI*\n\n${rows.join('\n\n')}\n\n_Mulai pasangan baru: *${prefix}streak @teman*_\n_Rincian aturan: *${prefix}streak help*_`;
}

// ── Perintah .streak ────────────────────────────────────────────────────────
async function handle(ctx) {
  const { reply, args, sock, from, senderJid, name, msg } = ctx;
  if (!CMDS.has(ctx.command)) return false;

  if (!ctx.isGroup) {
    await reply(`🔥 *Streak api* hanya bisa dipakai di *grup*.\n\n${HELP}`);
    return true;
  }

  const sub = String(args[0] || '').toLowerCase();
  const groupName = (ctx.groupMeta && ctx.groupMeta.subject) || 'Grup';

  // ── .streak help ──────────────────────────────────────────────────────────
  if (['help', 'bantuan', 'cara', '?', 'rules'].includes(sub)) {
    await reply(HELP);
    return true;
  }

  // ── .streak terima ────────────────────────────────────────────────────────
  if (['terima', 'accept', 'ok', 'gas'].includes(sub)) {
    const inv = S.inviteFor(from, senderJid);
    if (!inv) {
      const exp = S.expiredInviteFor(from, senderJid);
      if (exp) {
        S.removeInvite(exp);
        await reply(
          `⌛ Undangan dari ${num(exp.from)} sudah *kedaluwarsa* (lebih dari 15 menit).\n` +
          `Minta dia ketik *${prefix}streak* ${num(senderJid)} lagi ya.`,
          { mentions: [exp.from, senderJid] },
        );
      } else {
        await reply(`❓ Tidak ada undangan streak untuk kamu di grup ini.\nMinta temanmu ketik *${prefix}streak* ${num(senderJid)} dulu.`);
      }
      return true;
    }

    const active = S.isActive(from, inv.from, inv.to);
    if (active) {
      S.removeInvite(inv);
      await reply(
        `🔥 Kalian sudah punya api streak *${active.streak} hari* (${S.tierOf(active.streak).label}).\n` +
        `Tinggal saling balas tiap hari — *${prefix}streak* untuk cek status.`,
        { mentions: [active.a, active.b] },
      );
      return true;
    }

    const pair = S.startPair(from, inv.from, inv.to, {
      aName: inv.fromName, bName: name,
    });
    S.removeInvite(inv);
    await sock.sendMessage(from, {
      text:
        `✅ *STREAK DIMULAI*\n\n${num(pair.a)} × ${num(pair.b)}\n\n` +
        `Mulai sekarang *saling balas (reply)* pesan satu sama lain tiap hari.\n` +
        `Sapa pertama hari ini → api menyala *1 hari* 🔥\n\n` +
        `_24 jam tanpa sapa = api padam. Cek status: *${prefix}streak*_`,
      mentions: [pair.a, pair.b],
    }, config.quotedReply ? { quoted: msg } : undefined);
    return true;
  }

  // ── .streak kembalikan ────────────────────────────────────────────────────
  if (['kembalikan', 'balikin', 'pulihkan', 'restore', 'hidupkan'].includes(sub)) {
    const res = S.restore(from, senderJid);
    if (res.error === 'none') {
      await reply(`❓ Kamu belum punya streak di grup ini.\nMulai: *${prefix}streak @teman*`);
      return true;
    }
    if (res.error === 'alive') {
      await reply(
        `🔥 Api kamu dengan ${num(S.otherOf(res.pair, senderJid))} masih *menyala* (${res.pair.streak} hari).\n` +
        `Tidak perlu dipulihkan — tinggal saling balas tiap hari.`,
        { mentions: [res.pair.a, res.pair.b] },
      );
      return true;
    }
    if (res.error === 'used') {
      await reply(
        `♻️ *${prefix}streak kembalikan* cuma bisa *1 kali* per pasangan — sudah kamu pakai.\n` +
        `Mulai streak baru: *${prefix}streak @teman*`,
        { mentions: [res.pair.a, res.pair.b] },
      );
      return true;
    }
    if (res.error === 'low') {
      await reply(`🥀 Api terlalu pendek untuk dipulihkan. Mulai streak baru: *${prefix}streak @teman*`);
      return true;
    }
    await sendCard({
      sock, from, msg, pair: res.pair, groupName,
      extra: { restored: true, old: res.old, next: res.next },
    });
    return true;
  }

  // ── .streak @teman ────────────────────────────────────────────────────────
  const target = targetOf(ctx);
  if (target) {
    if (S.sameJid(target, senderJid)) {
      await reply(`😅 Tidak bisa streak dengan diri sendiri. Tag orang lain ya.`);
      return true;
    }
    if (botIds(sock).some((b) => S.sameJid(b, target))) {
      await reply(`🤖 Bot tidak bisa ikut streak. Tag temanmu ya.`);
      return true;
    }

    const active = S.isActive(from, senderJid, target);
    if (active) {
      await reply(
        `🔥 Kalian sudah punya api streak *${active.streak} hari* (${S.tierOf(active.streak).label}).\n` +
        `Tinggal saling balas tiap hari — *${prefix}streak* untuk cek status.`,
        { mentions: [active.a, active.b] },
      );
      return true;
    }

    const dead = S.findPair(from, senderJid, target);
    S.ensurePair(dead);
    const inv = S.addInvite(from, senderJid, target, name);
    const deadNote = dead && dead.dead
      ? `\n\n🥀 Api lama kalian *padam* (${dead.streak} hari). Kalau diterima, streak mulai dari 0 lagi.\n` +
        (dead.restored ? '' : `Atau hidupkan lagi dengan *${prefix}streak kembalikan* (sekali).`)
      : '';
    await sock.sendMessage(from, {
      text:
        `🔥 *UNDANGAN STREAK API*\n\n${num(senderJid)} mengajak ${num(target)} saling sapa tiap hari.\n\n` +
        `${num(target)} ketik *${prefix}streak terima* dalam *15 menit*.\n` +
        `Berlaku sampai *${jamWIB(inv.expiresAt)} WIB*.${deadNote}`,
      mentions: [senderJid, target],
    }, config.quotedReply ? { quoted: msg } : undefined);
    return true;
  }

  // ── .streak (tanpa argumen) ───────────────────────────────────────────────
  const pairs = S.pairsOf(from, senderJid);
  if (!pairs.length) {
    await reply(HELP);
    return true;
  }
  await sock.sendMessage(from, {
    text: statusText(pairs, senderJid),
    mentions: pairs.flatMap((p) => [p.a, p.b]),
  }, config.quotedReply ? { quoted: msg } : undefined);
  return true;
}

// ── Hook pesan grup: balasan antar pasangan = sapa harian ───────────────────
// Return true hanya kalau kartu streak sudah dikirim (pesan dianggap selesai).
async function onGroupMessage({ sock, msg, from, senderJid, name, groupMeta }) {
  const info = getContext(msg);
  const quoted = info.quotedMessage;
  const quotedJid = info.participant;
  if (!quoted || !quotedJid) return false;
  if (S.sameJid(quotedJid, senderJid)) return false;
  if (botIds(sock).some((b) => S.sameJid(b, quotedJid))) return false;

  const pair = S.findPair(from, senderJid, quotedJid);
  if (!pair) return false;

  const res = S.greet(from, senderJid, name, quotedJid);
  if (!res) return false;

  if (res.dead) {
    if (!pair.deadNotified) {
      pair.deadNotified = true;
      S.save();
      await sock.sendMessage(from, {
        text:
          `🥀 Api streak ${num(pair.a)} × ${num(pair.b)} sudah *padam* (24 jam tanpa sapa).\n\n` +
          `Hidupkan lagi: *${prefix}streak kembalikan* ${pair.restored ? '_(sudah dipakai — mulai baru)_' : '_(sekali pakai)_'}\n` +
          `Atau mulai streak baru: *${prefix}streak @teman*`,
        mentions: [pair.a, pair.b],
      }).catch(() => {});
    }
    return false; // biarkan pesan tetap diproses normal
  }

  if (!res.counted) {
    // Sudah sapa hari ini: api tetap menyala, cukup reaksi (tanpa kartu).
    try { await sock.sendMessage(from, { react: { text: '🔥', key: msg.key } }); } catch {}
    return false;
  }

  // Reward credit di titik warna baru (sekali per pasangan per warna).
  const paid = [];
  if (res.reward > 0) {
    for (const jid of [pair.a, pair.b]) {
      const got = daftar.addCredits(jid, res.reward);
      if (got) paid.push(jid);
    }
  }

  await sendCard({
    sock, from, msg, pair,
    groupName: (groupMeta && groupMeta.subject) || '',
    extra: {
      reward: res.reward || 0,
      paid,
      first: pair.streak === 1,
    },
  });
  return true;
}

module.exports = handle;
module.exports.onGroupMessage = onGroupMessage;
module.exports.CMDS = CMDS;
