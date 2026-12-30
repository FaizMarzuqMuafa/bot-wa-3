// MAKE VIDEO — "mountaincanvas"
// Alur: user kirim 5 foto + 1 video (boleh 6 pesan terpisah), lalu balas
// salah satu (disarankan pesan ke-6 / video) dengan .mountaincanvas.
// Bot mendeteksi otomatis mana video dan mana foto dari cache media pengirim.
// Video jadi background; 5 foto jadi kartu; durasi output = durasi video.
const config = require('../../config');
const { getMediaTarget, downloadMedia, numberOf } = require('../utils');
const mediaCache = require('../media-cache');
const cv = require('../canvas-video');

const prefix = config.prefix;

const clean = (s, n = 300) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const cut = (s, n = 300) => {
  const t = clean(s, n);
  return t.length > n ? t.slice(0, n - 1).trim() + '…' : t;
};
const senderKeyOf = (ctx) => (ctx.msg?.key?.fromMe ? 'me' : numberOf(ctx.senderJid));

// Kumpulkan media terbaru dari pengirim yang sama + media yang di-quote.
function collectCandidates(ctx) {
  const key = senderKeyOf(ctx);
  const arr = mediaCache.get(ctx.from, key).slice();
  const seen = new Set(arr.map((i) => i.key?.id).filter(Boolean));
  const target = getMediaTarget(ctx.msg, ctx.from);
  if (target && target.message && target.message !== ctx.msg?.message) {
    const k = mediaCache.kindOf(target.message);
    const id = target.key?.id;
    if (k && (!id || !seen.has(id))) {
      arr.push({ at: Date.now(), kind: k.kind, mime: k.mime, key: target.key, message: k.message, sender: key });
    }
  }
  arr.sort((a, b) => (a.at || 0) - (b.at || 0));
  return arr;
}

function pickMediaSet(items) {
  const videos = items.filter((i) => i.kind === 'video');
  const images = items.filter((i) => i.kind === 'image');
  return {
    video: videos.length ? videos[videos.length - 1] : null,
    photos: images.slice(-5),
    counts: { videos: videos.length, images: images.length },
  };
}

function helpText() {
  return [
    '🎬 *MAKE VIDEO — MOUNTAIN CANVAS*',
    '',
    'Kirim *5 foto + 1 video* (boleh 6 pesan terpisah), lalu balas salah satu media dengan:',
    `*${prefix}mountaincanvas*`,
    'Tidak perlu caption khusus — bot mendeteksi sendiri mana video dan mana foto.',
    '',
    '*Edit teks (opsional, pisahkan dengan |):*',
    `*${prefix}mountaincanvas title=Endless Green | small=The | search=Gunung Kembang*`,
    '',
    'Kunci yang bisa diedit:',
    '• title, small (teks kecil italic di atas judul)',
    '• subtitle, eyebrow (teks kecil paling atas)',
    '• search (teks di kolom pencarian)',
    '• logo, nav (3 menu dipisah koma)',
    '• author, author_sub, button, counter',
    '• cards (5 label kartu dipisah koma)',
    '',
    'Contoh cepat tanpa kunci:',
    `*${prefix}mountaincanvas Mountain Canvas | Gunung Kembang | storytelling by nature*`,
    '_(judul | search | subjudul)_',
    '',
    'Durasi video mengikuti video yang dikirim. Output otomatis portrait/landscape sesuai video.',
    `Batas durasi: ${Math.max(3, Number(config.canvasVideo?.maxDurationSec ?? 60))} detik (bisa diubah di config).`,
  ].join('\n');
}

async function downloadItem(sock, item) {
  return downloadMedia(sock, { key: item.key, message: item.message });
}

// Satu render dalam satu waktu supaya RAM/CPU tidak jebol saat banyak user.
let queue = Promise.resolve();
function enqueue(fn) {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
}
const busyUsers = new Set();

async function runRender(ctx, set, text) {
  const t0 = Date.now();
  const log = (m) => console.log(`[canvasvideo] ${m}`);
  await ctx.reply(`⏳ *MAKE VIDEO* — merender ${set.photos.length} foto + background video…\n_Mohon tunggu, proses mengikuti durasi video._`);
  const videoBuf = await downloadItem(ctx.sock, set.video);
  const photos = await Promise.all(set.photos.map((p) => downloadItem(ctx.sock, p)));
  const result = await enqueue(() => cv.renderCanvasVideo({
    videoBuf,
    photos,
    text,
    log,
    maxDurationSec: config.canvasVideo?.maxDurationSec,
  }));
  const dur = Math.max(0, Number(result.info?.duration) || 0);
  const caption = [
    '🎬 *MAKE VIDEO — MOUNTAIN CANVAS*',
    `🖼️ ${set.photos.length} foto • 🎞️ video background`,
    `⏱️ ${dur.toFixed(1)} detik • ${result.out.outW}×${result.out.outH}`,
    `⚙️ ${Math.round((Date.now() - t0) / 1000)} dtk render`,
    '',
    `_Edit: ${prefix}mountaincanvas title=... | search=... | cards=..._`,
  ].join('\n');
  if (result.buffer.length > 64 * 1024 * 1024) {
    throw new Error('Hasil video lebih dari 64 MB. Coba video yang lebih pendek.');
  }
  await ctx.sock.sendMessage(
    ctx.from,
    { video: result.buffer, mimetype: 'video/mp4', caption },
    config.quotedReply ? { quoted: ctx.msg } : undefined,
  );
  log(`selesai ${result.buffer.length} byte dalam ${Math.round((Date.now() - t0) / 1000)} dtk`);
}

module.exports = async (ctx) => {
  const cmd = String(ctx.command || '').toLowerCase();
  if (cmd !== 'mountaincanvas' && cmd !== 'canvasvideo') return false;
  const raw = String(ctx.text || '').trim();
  // .mountaincanvas help / ? / contoh
  if (/^(help|bantuan|contoh|\?)$/i.test(raw)) {
    await ctx.reply(helpText());
    return true;
  }
  const items = collectCandidates(ctx);
  const set = pickMediaSet(items);
  if (!set.video || set.photos.length < 5) {
    const found = `Terdeteksi: ${set.counts.images} foto, ${set.counts.videos} video.`;
    await ctx.reply(`💡 Butuh *5 foto + 1 video* dari pengirim yang sama.\n${found}\n\n${helpText()}`);
    return true;
  }
  const key = String(ctx.senderJid || '');
  if (busyUsers.has(key)) {
    await ctx.reply('⏳ Kamu masih punya render Canvas Video yang berjalan. Tunggu selesai dulu ya.');
    return true;
  }
  busyUsers.add(key);
  try {
    await runRender(ctx, set, raw);
  } catch (e) {
    console.log(`[canvasvideo] gagal: ${e?.message || e}`);
    await ctx.reply(`😕 Maaf, belum berhasil render Canvas Video: ${cut(e?.message || e, 180)}\n\nKetik *${prefix}mountaincanvas help* untuk panduan.`);
  } finally {
    busyUsers.delete(key);
  }
  return true;
};

module.exports._test = { collectCandidates, pickMediaSet, helpText };
