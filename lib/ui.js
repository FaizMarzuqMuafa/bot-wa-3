// Tampilan balasan bot: footer, tombol link (link preview) dan tombol kategori menu.
// Dipakai oleh handler untuk semua balasan teks, dan oleh menu.
const fs = require('fs');
const path = require('path');
const config = require('../config');

let thumbCache = null;
function thumb() {
  if (thumbCache === null) {
    try {
      thumbCache = fs.readFileSync(path.join(__dirname, '..', 'assets', 'menu.jpg'));
    } catch {
      thumbCache = undefined;
    }
  }
  return thumbCache;
}

// Logo utama (dipakai untuk header menu & preview). Sama dengan gambar link preview.
let logoCache = null;
function logo() {
  if (logoCache === null) {
    try {
      logoCache = fs.readFileSync(path.join(__dirname, '..', 'assets', 'preview.jpg'));
    } catch {
      logoCache = thumb();
    }
  }
  return logoCache;
}

// Blok footer yang ditempel di bawah setiap balasan (tanpa tombol: Baileys tidak mendukung tombol menu)
function footerBlock() {
  return `\n\n_${config.footer}_`;
}

// Tambahkan footer ke teks balasan (kalau belum ada)
function withFooter(text) {
  const t = String(text ?? '');
  if (t.includes(config.footer)) return t;
  return t + footerBlock();
}

// Kirim balasan teks dengan footer.
// PENTING: externalAdReply (link preview) sengaja OPSIONAL (config.linkPreview).
// Hasil tes: balasan ber-`externalAdReply` TIDAK terkirim ke penerima, sedangkan
// teks biasa terkirim normal. Jadi default-nya DIMATIKAN.
async function send(sock, from, msg, text, extra = {}) {
  // LINK PREVIEW (WAUrlInfo) untuk SEMUA balasan.
  const t = await previewThumb();
  const lp = linkPreviewInfo(t ? { jpegThumbnail: t } : {});
  let body = withFooter(text);
  // URL wajib ada di teks supaya kartu preview dirender WhatsApp.
  if (config.previewInText !== false && !body.includes(lp['matched-text'])) {
    body = `${body}\n\n${lp['matched-text']}`;
  }
  const content = { text: body, linkPreview: lp, ...extra };
  if (config.quotedReply) return sock.sendMessage(from, content, { quoted: msg });
  return sock.sendMessage(from, content);
}

// Thumbnail 300x300 dari assets/preview.jpg (untuk jpegThumbnail link preview).
let previewThumbPromise = null;
function previewThumb() {
  if (!previewThumbPromise) {
    previewThumbPromise = (async () => {
      try {
        const sharp = require('sharp');
        return await sharp(path.join(__dirname, '..', 'assets', 'preview.jpg'))
          .resize(300, 300, { fit: 'cover' })
          .jpeg({ quality: 70 })
          .toBuffer();
      } catch {
        return null;
      }
    })();
  }
  return previewThumbPromise;
}

// Info kartu link preview (title/description/domain/thumbnail).
function linkPreviewInfo(overrides = {}) {
  const url = config.previewUrl || 'https://github.com/MTS4YOU';
  return {
    'canonical-url': url,
    'matched-text': url,
    title: config.previewTitle || 'Nero-MultiDevice',
    description: config.previewDescription || 'By NeroProject',
    previewType: 0,
    ...overrides,
  };
}

// contextInfo badge "Forwarded from <channel>" (verified tick muncul kalau channel
// memang terverifikasi oleh WhatsApp).
function channelContext() {
  if (!config.channel?.jid) return undefined;
  return {
    // WAJIB: tanpa isForwarded + forwardingScore, badge "Forwarded from" tidak muncul.
    isForwarded: true,
    forwardingScore: 9999,
    forwardedNewsletterMessageInfo: {
      newsletterJid: config.channel.jid,
      newsletterName: config.channel.name,
      serverMessageId: 1,
      contentType: 1, // UPDATE
      accessibilityText: config.channel.name,
    },
  };
}

// Balasan berupa KARTU INFO bergaya DOKUMEN (documentMessage) + caption.
// Dipakai untuk menu/info supaya tampil seperti kartu dokumen, lengkap dengan
// badge channel & quote (kalau config.quotedReply true).
// Thumbnail JPEG kecil dari menu.jpg (untuk preview FOTO di atas kartu dokumen).
let thumbJpegPromise = null;
function thumbJpeg() {
  if (!thumbJpegPromise) {
    thumbJpegPromise = (async () => {
      try {
        const sharp = require('sharp');
        return await sharp(thumb())
          .resize(64, 64, { fit: 'cover' })
          .jpeg({ quality: 60 })
          .toBuffer();
      } catch {
        return null;
      }
    })();
  }
  return thumbJpegPromise;
}

// Kartu info: DOKUMEN (isinya teks sapaan "Selamat pagi/siang/sore/malam")
// + FOTO thumbnail (menu.jpg) di atasnya + caption (list menu).
async function sendInfoCard(sock, from, msg, text, { offerText, offerExpiration, offerUrl, offerCode, quoted, contact, footer, sections, listTitle, quickButtons, image, title = '', subtitle = '', mentions } = {}) {
  // INTERACTIVE MESSAGE (native flow) + header media + offer/kupon.
  // CATATAN: title/subtitle header sengaja DIKOSONGKAN (dulu memunculkan "Nero-MD"
  // di tengah kartu). Pakai `caption` (bukan `text`) supaya header media terpasang.
  const content = {
    nativeFlow: {
      // Tombol LIST menu (single_select) kalau ada sections.
      buttons: [
        ...(sections && sections.length ? [{ text: listTitle || '📋 Buka Menu', sections }] : []),
        // Tombol quick_reply biasa (legacy shape {id, text} -> quick_reply).
        ...(quickButtons || []),
      ],
      ...(offerText ? {
        offerText,
        offerExpiration: offerExpiration || (Date.now() + 24 * 60 * 60 * 1000),
        offerUrl: offerUrl || config.previewUrl,
        offerCode: offerCode || 'NERO-MD',
      } : {}),
    },
    image: image || logo(), // header media (logo default; bisa dioverride, mis. kartu member)
    title: String(title || ''),
    subtitle: String(subtitle || ''),
    caption: String(text),
    footer: footer || config.footer,
  };
  // contextInfo: "Forwarded from <channel>" + kartu kontak via externalAdReply
  // (kontak ditampilkan tanpa mengirim vCard).
  const ctxInfo = { ...(channelContext() || {}) };
  if (mentions && mentions.length) ctxInfo.mentionedJid = mentions;
  if (contact) {
    const t = await thumbJpeg();
    ctxInfo.externalAdReply = {
      title: contact.name || config.botName,
      body: contact.body || '',
      sourceUrl: contact.url || config.previewUrl,
      mediaType: 1,
      renderLargerThumbnail: false,
      showAdAttribution: false,
      ...(t ? { thumbnail: t } : {}),
    };
  }
  if (Object.keys(ctxInfo).length) content.contextInfo = ctxInfo;
  // Quote: bisa objek pesan tertentu, default pesan pengguna.
  const q = quoted || (config.quotedReply ? msg : undefined);
  return sock.sendMessage(from, content, q ? { quoted: q } : undefined);
}

// Teruskan konten ke channel (menu/info). Aman: error tidak menghentikan bot.
// Balasan cepat dengan deretan tombol (quick_reply). `id` tiap tombol = perintah
// lengkap (mis. ".sticker"), jadi saat ditekan handler memprosesnya sebagai
// perintah biasa. Dipakai untuk "mungkin maksudmu…" saat perintah tidak dikenal.
async function sendQuickButtons(sock, from, msg, text, buttons, { footer, quoted } = {}) {
  const content = {
    nativeFlow: { buttons: buttons || [] },
    text: String(text),
    ...(footer ? { footer } : {}),
  };
  const q = quoted || (config.quotedReply ? msg : undefined);
  return sock.sendMessage(from, content, q ? { quoted: q } : undefined);
}

async function forwardToChannel(sock, content) {
  // Dinonaktifkan: bot tidak mengirim log/menu apa pun ke channel WhatsApp.
  return;
}

// Pesan teks dengan LINK PREVIEW (WAUrlInfo) — bukan externalAdReply.
// `quoted` bisa objek pesan (mis. kartu kontak) untuk di-quote.
async function sendLinkPreview(sock, from, quoted, text, { url, title, description } = {}) {
  const t = await previewThumb();
  const linkPreview = linkPreviewInfo({
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(url ? { 'canonical-url': url, 'matched-text': url } : {}),
    ...(t ? { jpegThumbnail: t } : {}),
  });
  const content = { text: String(text), linkPreview };
  const ch = channelContext();
  if (ch) content.contextInfo = ch;
  return sock.sendMessage(from, content, quoted ? { quoted } : undefined);
}

// Buang cache gambar (.setppbot mengganti assets/preview.jpg & menu.jpg di disk)
function clearImageCache() { thumbCache = null; logoCache = null; }

module.exports = { footerBlock, withFooter, send, thumb, thumbJpeg, clearImageCache, sendInfoCard, sendQuickButtons, forwardToChannel, channelContext };
