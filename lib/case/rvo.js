// RVO — buka pesan view-once (sekali lihat) sistem Hoshino AI:
// semua raw payload view-once/media direkam di memori (id, hash fileSha256, thumb, recent),
// lalu .rvo mengambil dari store/hash/recent + fallback decrypt dari quote.
const config = require('../../config');
const rvo = require('../rvo-store');

const prefix = config.prefix;
const quotedOpt = (ctx) => (config.quotedReply ? { quoted: ctx.msg } : undefined);
async function react(ctx, emoji) {
  try { await ctx.sock.sendMessage(ctx.from, { react: { text: emoji, key: ctx.msg.key } }); } catch {}
}
async function sendOut(ctx, payload) {
  return ctx.sock.sendMessage(ctx.from, payload, quotedOpt(ctx));
}

async function rvoHandler(ctx) {
  const { sock, from, msg, reply } = ctx;
  rvo.refreshBaileys();
  rvo.attachSocket(sock);
  rvo.rememberMessage(msg);

  const ci = rvo.getCtx(msg) || ctx.contextInfo || null;
  if (!ci?.quotedMessage) {
    return reply(`❌ *GAGAL*\n\n> Balas pesan 1x lihat dengan \`${prefix}rvo\``), true;
  }

  const id = ci.stanzaId || '';
  const candidates = rvo.collectCandidates(msg, ci, id).map((c) => ({ ...c, parsed: rvo.unwrap(c.message) }));
  const anyVO = candidates.some((c) => c.parsed.isVO);
  const valid = candidates.filter((c) => c.parsed.type);

  if (!valid.length) return reply('❌ *PAYLOAD KOSONG*\n\n> Kirim ulang view-once BARU lalu langsung reply.'), true;
  if (!anyVO) return reply('❌ *BUKAN VIEW-ONCE*\n\n> Pesan yang di-reply bukan view-once.'), true;

  const keyed = valid.filter((c) => rvo.MEDIA_MAP[c.parsed.type] && c.parsed.hasKeys);
  const unkeyed = valid.filter((c) => rvo.MEDIA_MAP[c.parsed.type] && !c.parsed.hasKeys);
  const nonMedia = valid.filter((c) => !rvo.MEDIA_MAP[c.parsed.type]);

  await react(ctx, '🕕');
  let lastErr = null;

  for (const it of keyed) {
    const { type, body } = it.parsed;
    try {
      const buf = await rvo.decrypt(body, type, it.key, sock);
      const cap = body.caption || '';
      const payload =
        type === 'imageMessage' ? { image: buf, caption: cap } :
        type === 'ptvMessage' ? { video: buf, ptv: true, mimetype: body.mimetype || 'video/mp4' } :
        type === 'videoMessage' ? { video: buf, caption: cap, mimetype: body.mimetype || 'video/mp4' } :
        type === 'audioMessage' ? { audio: buf, mimetype: body.mimetype || 'audio/ogg; codecs=opus', ptt: !!body.ptt } :
        type === 'stickerMessage' ? { sticker: buf } :
        { document: buf, mimetype: body.mimetype || 'application/octet-stream', fileName: body.fileName || `rvo-${Date.now()}`, caption: cap };
      await sendOut(ctx, payload);
      await react(ctx, '✅');
      return true;
    } catch (e) { lastErr = e; }
  }

  for (const it of nonMedia) {
    const { type, body, content, wrappers } = it.parsed;
    if (type === 'conversation' || type === 'extendedTextMessage') {
      const t = type === 'conversation' ? body : body?.text || body?.caption || '';
      if (!t) continue;
      await sendOut(ctx, { text: `*View-Once (${wrappers[0] || 'Text'})*\n\n${t}` });
      await react(ctx, '✅');
      return true;
    }
    if (content && typeof content === 'object') {
      try {
        const c = JSON.parse(JSON.stringify(content));
        if (c[type] && typeof c[type] === 'object') delete c[type].viewOnce;
        await sock.relayMessage(from, c, {});
        await react(ctx, '✅');
        return true;
      } catch (e) { lastErr = e; }
    }
  }

  if (!keyed.length && unkeyed.length) {
    const st = rvo.stats();
    lastErr = new Error(`MediaKey kosong. store=${st.store} hash=${st.hash} recent=${st.recent}. Kirim view-once BARU lalu langsung reply .${prefix ? '' : ''}rvo.`);
  }

  const th = valid.find((c) => c.parsed.body?.jpegThumbnail)?.parsed.body?.jpegThumbnail;
  if (th) {
    const tb = rvo.toBuf(th);
    if (tb?.length) {
      await sendOut(ctx, { image: tb, caption: `*Thumbnail Fallback*\n> _${lastErr?.message || 'Media penuh tidak tersedia.'}_` });
      return true;
    }
  }
  await react(ctx, '❌');
  return reply(`❌ *GAGAL*\n\n> ${lastErr?.message || 'Media sudah kadaluarsa / belum terekam.'}`), true;
}

module.exports = async (ctx) => {
  if (ctx.command !== 'rvo') return false;
  return rvoHandler(ctx);
};
module.exports.unwrapViewOnce = rvo.unwrap;
module.exports._store = rvo;
