// TOANIME — reply foto -> ubah jadi gaya anime (AnimeGANv3 ONNX).
// Alur:
//   .toanime (reply foto)         -> tampil list tombol pilih gaya
//   tombol Shinkai / Hayao        -> .toanimepick <style> <token> diproses
//   .toanime shinkai|hayao (langsung, opsional) -> langsung proses
// Foto yang mau diproses disimpan sementara (token, TTL 10 menit).
// Di bot dev diproses lokal (lib/toanime.js, onnxruntime-node CPU).
// Di build public (config.bratApiUrl terisi) dikirim ke API server yang sama
// dengan brataudio: POST /api/toanime -> job -> polling -> download hasil.
const crypto = require('node:crypto');
const config = require('../../config');
const animeCore = require('../toanime');
const ui = require('../ui');
const { getMediaTarget, downloadMedia } = require('../utils');

const prefix = config.prefix;
const cut = (s, n = 200) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trim()}…` : t;
};

const PENDING_TTL = 10 * 60 * 1000;
const pending = new Map(); // token -> { target, mime, at, owner }

const STYLE_META = {
  shinkai: { title: '🎨 Shinkai (Default)', desc: 'Gaya Makoto Shinkai • AnimeGANv3' },
  hayao: { title: '🌿 Hayao / Ghibli', desc: 'Gaya Hayao Miyazaki • AnimeGANv3' },
};

function cleanupPending() {
  const now = Date.now();
  for (const [k, v] of pending) {
    if (!v || now - v.at > PENDING_TTL) pending.delete(k);
  }
}

function findImage(message) {
  if (!message || typeof message !== 'object') return null;
  if (message.imageMessage) return { mime: message.imageMessage.mimetype || 'image/jpeg' };
  const doc = message.documentMessage;
  if (doc && (/^image\//i.test(doc.mimetype || '') || /\.(jpe?g|png|webp|gif|bmp|tiff?)$/i.test(doc.fileName || ''))) {
    return { mime: doc.mimetype || 'image/jpeg' };
  }
  for (const key of ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'documentWithCaptionMessage']) {
    const inner = message[key] && message[key].message;
    if (inner) {
      const found = findImage(inner);
      if (found) return found;
    }
  }
  return null;
}

function helpText() {
  return [
    '🎨 *TO ANIME — AnimeGANv3*',
    '',
    `Balas (reply) sebuah foto dengan *${prefix}toanime* — nanti muncul tombol pilihan gaya anime.`,
    '',
    'Pilihan gaya:',
    '• 🎨 *Shinkai* (default)',
    '• 🌿 *Hayao / Ghibli*',
    '',
    `Bisa juga langsung: *${prefix}toanime hayao* (atau *shinkai*).`,
  ].join('\n');
}

function styleRows(token) {
  return animeCore.styles.map((key) => {
    const st = animeCore.STYLES[key] || {};
    const meta = STYLE_META[key] || { title: `🎨 ${st.label || key}`, desc: 'Gaya AnimeGANv3' };
    return { id: `${prefix}toanimepick_${key}_${token}`, title: meta.title, description: meta.desc };
  });
}

async function sendStyleList(ctx, target, mime) {
  cleanupPending();
  const token = crypto.randomBytes(4).toString('hex');
  pending.set(token, {
    target, mime: mime || 'image/jpeg', at: Date.now(),
    owner: String(ctx.senderJid || ctx.from || ''),
  });
  const rows = styleRows(token);
  const text = '🖼️ *Foto siap diubah jadi anime!*\n\nPilih gaya yang kamu mau lewat tombol di bawah 👇';
  const footer = `Pilihan berlaku 10 menit • ${config.botName || 'Nero-MD'}`;
  try {
    await ui.sendInfoCard(ctx.sock, ctx.from, ctx.msg, text, {
      sections: [{ title: '🎨 PILIH GAYA ANIME', rows }],
      listTitle: '🎨 Pilih Gaya',
      footer,
      quoted: ctx.msg,
    });
  } catch (e) {
    console.log(`[toanime] list tombol gagal, fallback quick reply: ${e?.message || e}`);
    try {
      await ui.sendQuickButtons(ctx.sock, ctx.from, ctx.msg, text, rows.map((r) => ({ id: r.id, text: r.title })), { footer, quoted: ctx.msg });
    } catch {
      await ctx.reply(`💡 Tombol pilihan gagal dikirim. Balas (reply) foto lagi dengan *${prefix}toanime shinkai* atau *${prefix}toanime hayao* ya.`);
    }
  }
}

async function processViaApi(ctx, imageBuf, mime, style) {
  const base = String(config.bratApiUrl || '').replace(/\/+$/, '');
  if (!base) return null;
  let created;
  try {
    const form = new FormData();
    form.append('file', new Blob([imageBuf], { type: mime || 'image/jpeg' }), 'foto.jpg');
    if (style) form.append('style', style);
    const res = await fetch(`${base}/api/toanime`, {
      method: 'POST', body: form, signal: AbortSignal.timeout(60000),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status !== 202 || !body.id) throw new Error(body.error || `API balas HTTP ${res.status}`);
    created = body;
  } catch (e) {
    console.log(`[toanime] API pusat tidak tercapai, fallback proses lokal: ${e?.message || e}`);
    return null;
  }
  const deadline = Date.now() + Math.max(60000, Number(config.toanime?.timeoutMs) || 180000);
  let status = null;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2000));
    const r = await fetch(`${base}/api/jobs/${created.id}`, { signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 404) throw new Error('Job di API pusat kedaluwarsa sebelum selesai. Coba lagi.');
    status = j;
    if (j.status === 'done') break;
    if (j.status === 'error') throw new Error(j.error || 'API pusat gagal memproses gambar.');
  }
  if (!status || status.status !== 'done') throw new Error('API pusat timeout menunggu proses selesai.');
  const res = await fetch(`${base}/api/jobs/${created.id}/download`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`Gagal mengunduh hasil dari API (HTTP ${res.status})`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (!buffer.length) throw new Error('Hasil dari API pusat kosong.');
  return {
    buffer,
    width: status.width || 0,
    height: status.height || 0,
    elapsedMs: status.elapsedMs || 0,
    model: status.model || 'AnimeGANv3',
    style: status.style || style || '',
    mime: res.headers.get('content-type') || 'image/jpeg',
    viaApi: true,
  };
}

async function runProcess(ctx, target, mime, style) {
  try {
    const buf = await downloadMedia(ctx.sock, target);
    if (!buf?.length) throw new Error('Foto gagal diunduh dari pesan yang di-reply.');
    await ctx.reply(`🎨 Sebentar ya, fotonya lagi diubah jadi anime (${style})…`);
    let result = null;
    if (config.bratApiUrl) {
      result = await processViaApi(ctx, buf, mime, style);
      if (!result && !animeCore.modelReady(style)) {
        throw new Error('API toanime tidak tersedia dan model lokal belum ada.');
      }
    }
    if (!result) {
      const local = await animeCore.toAnime(buf, { style, log: (m) => console.log(`[toanime] ${m}`) });
      result = { ...local, viaApi: false };
    }
    const caption = [
      '🎨 *TO ANIME — AnimeGANv3*',
      `🖼️ ${result.width || '-'}×${result.height || '-'} • ⚡ ${((result.elapsedMs || 0) / 1000).toFixed(1)} dtk${result.viaApi ? ' • via API' : ''}`,
      `🎞️ ${result.model || 'AnimeGANv3'}`,
    ].join('\n');
    await ctx.sock.sendMessage(ctx.from, {
      image: result.buffer,
      mimetype: result.mime || 'image/jpeg',
      caption,
    }, config.quotedReply ? { quoted: ctx.msg } : undefined);
  } catch (e) {
    console.log(`[toanime] gagal: ${e?.message || e}`);
    await ctx.reply('Maaf, foto belum berhasil diubah jadi anime 🙏 Balas (reply) foto lain atau coba lagi sebentar ya.');
  }
}

module.exports = async (ctx) => {
  const cmd = String(ctx.command || '').toLowerCase();

  // Tombol pilihan gaya dari list interactive:
  //   .toanimepick_hayao_<token> (id tanpa spasi) atau .toanimepick hayao <token>.
  let pickStyle = '';
  let pickToken = '';
  if (cmd === 'toanimepick') {
    pickStyle = String((ctx.args && ctx.args[0]) || '').trim().toLowerCase();
    pickToken = String((ctx.args && ctx.args[1]) || '').trim();
  } else if (cmd.startsWith('toanimepick_')) {
    const parts = cmd.split('_');
    pickStyle = String(parts[1] || '').toLowerCase();
    pickToken = parts.slice(2).join('_');
  }
  if (pickToken) {
    cleanupPending();
    const entry = pending.get(pickToken);
    const owner = String(ctx.senderJid || ctx.from || '');
    if (!entry || (entry.owner && owner && entry.owner !== owner)) {
      await ctx.reply('Pilihan gaya sudah kedaluwarsa. Balas (reply) foto lagi dengan *.toanime* ya.');
      return true;
    }
    pending.delete(pickToken);
    const style = animeCore.normalizeStyle(pickStyle) || animeCore.defaultStyle;
    await runProcess(ctx, entry.target, entry.mime, style);
    return true;
  }

  if (cmd !== 'toanime' && cmd !== 'animekan' && cmd !== 'animefoto') return false;
  const target = getMediaTarget(ctx.msg, ctx.from);
  const img = findImage(target.message);
  if (!img) {
    await ctx.reply(helpText());
    return true;
  }
  const rawArg = String((ctx.args && ctx.args[0]) || ctx.text || '').trim().split(/\s+/)[0].toLowerCase();
  const style = animeCore.normalizeStyle(rawArg);
  if (!style) {
    await sendStyleList(ctx, target, img.mime);
    return true;
  }
  await runProcess(ctx, target, img.mime, style);
  return true;
};

module.exports._test = { findImage, helpText, processViaApi, pending, STYLE_META, styleRows, cleanupPending };
