// Fitur tambahan hasil audit repo shirokocode/hsin yang benar-benar belum ada di Nero-MD.
// Sebagian memakai API Kyzzz (config.kyzzz), sebagian diimplementasikan lokal tanpa API key.
const crypto = require('node:crypto');
const config = require('../../config');
const { getMediaTarget, downloadMedia } = require('../utils');
const { runFeature, runCatalog } = require('../kyzzz');
const specs = require('../hsin-specs');

const cut = (s, n = 3000) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n).trim() + '…' : s; };

async function ambilMedia(ctx) {
  const target = getMediaTarget(ctx.msg, ctx.from);
  const m = target.message || {};
  const kind = m.imageMessage ? 'image' : m.videoMessage ? 'video' : m.audioMessage ? 'audio' : m.documentMessage ? 'document' : m.stickerMessage ? 'sticker' : null;
  if (!kind) return null;
  const buf = await downloadMedia(ctx.sock, target);
  const doc = m.documentMessage || {};
  const mimetype = (m.imageMessage || m.videoMessage || m.audioMessage || doc).mimetype || '';
  return { buf, kind, fileName: doc.fileName || `${kind}.bin`, mimetype };
}

// ── TOURL: upload media ke Zass CDN ─────────────────────────────────────────
async function cmdTourl(ctx) {
  const md = await ambilMedia(ctx);
  if (!md) return ctx.reply(`💡 Kirim atau balas gambar, video, audio, stiker, atau dokumen dengan *${config.prefix}${ctx.command}*.`), true;
  if (md.buf.length > 2 * 1024 * 1024 * 1024) return ctx.reply('😕 Ukuran file melebihi batas Zass CDN (maksimal 2 GB).'), true;
  await ctx.reply('⏳ Mengunggah file…');
  const mime = md.mimetype || 'application/octet-stream';
  const ext = (mime.split('/')[1] || 'bin').split(';')[0];
  const fileName = String(md.fileName || `nero-upload.${ext}`).replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
  try {
    const form = new FormData();
    form.append('file', new Blob([md.buf], { type: mime }), fileName);
    const r = await fetch('https://cdn.zass.in/upload', { method: 'POST', body: form, signal: AbortSignal.timeout(120000) });
    const raw = await r.text();
    let j = null;
    try { j = JSON.parse(raw); } catch {}
    if (!r.ok || !j?.success || !j?.url) throw new Error(j?.error || `HTTP ${r.status}`);
    const bytes = Number(j.size || md.buf.length);
    const size = bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : bytes >= 1024 ? `${(bytes / 1024).toFixed(2)} KB` : `${bytes} B`;
    await ctx.reply(`✅ *Upload berhasil ke Zass CDN*\n\n📄 Nama file: ${j.fileName || fileName}\n📦 Ukuran: ${size}\n🔗 URL: ${j.url}`);
  } catch (e) {
    await ctx.reply(`😕 Maaf, belum berhasil upload: ${cut(e.message, 200)}`);
  }
  return true;
}

// ── HASH: md5/sha1/sha256/sha512 lokal ──────────────────────────────────────
async function cmdHash(ctx) {
  const input = String(ctx.text || '').trim();
  if (!input) return ctx.reply(`💡 Format: *${config.prefix}hash [md5|sha1|sha256|sha512] <teks>*\nContoh: *${config.prefix}hash md5 halo*`), true;
  const m = input.match(/^(md5|sha1|sha224|sha256|sha384|sha512)\s+([\s\S]+)$/i);
  const alg = m ? m[1].toLowerCase() : 'md5';
  const text = (m ? m[2] : input).trim();
  if (!text) return ctx.reply('💡 Teksnya belum diisi.'), true;
  const digest = crypto.createHash(alg).update(text, 'utf8').digest('hex');
  await ctx.reply(`🔐 *HASH — ${alg.toUpperCase()}*\n\n*Input:* ${cut(text, 200)}\n*Hasil:*\n\`${digest}\``);
  return true;
}

// ── BEAUTIFY: rapikan JSON/HTML/CSS/JS basic secara lokal ───────────────────
function beautifyBraces(code) {
  const tokens = String(code).replace(/\r\n/g, '\n').split(/([{}])/);
  let depth = 0;
  const out = [];
  for (const part of tokens) {
    if (part === '{') {
      out.push(' {');
      depth++;
      out.push('\n' + '  '.repeat(depth));
    } else if (part === '}') {
      depth = Math.max(0, depth - 1);
      out.push('\n' + '  '.repeat(depth) + '}');
    } else {
      const lines = part.split('\n').map((l) => l.trim()).filter(Boolean);
      for (const line of lines) {
        if (out.length && !out[out.length - 1].endsWith('\n' + '  '.repeat(depth))) out.push('\n' + '  '.repeat(depth));
        out.push(line);
      }
    }
  }
  return out.join('').replace(/ \{\n/g, ' {\n').replace(/\n\s*\n\s*\n/g, '\n\n').trim();
}
async function cmdBeautify(ctx) {
  let input = String(ctx.text || '').trim();
  if (!input && ctx.quotedText) input = String(ctx.quotedText || '').trim();
  if (!input) return ctx.reply(`💡 Kirim/balas kode dengan *${config.prefix}beautify*.\nBisa untuk JSON, HTML, CSS, atau JS.`), true;
  const type = /<html|<div|<body|<head|<!DOCTYPE/i.test(input) ? 'html'
    : /^[\[{]/.test(input) ? 'json'
      : /@media|^[#.][\w-]+\s*\{/m.test(input) ? 'css' : 'js';
  let out;
  try {
    if (type === 'json') out = JSON.stringify(JSON.parse(input), null, 2);
    else out = beautifyBraces(input);
  } catch (e) {
    return ctx.reply(`😕 Maaf, kode tidak bisa dirapikan: ${cut(e.message, 180)}`), true;
  }
  await ctx.reply(`🧹 *CODE BEAUTIFY (${type.toUpperCase()})*\n\n\`\`\`\n${cut(out, 3200)}\n\`\`\``);
  return true;
}

// ── NIK: baca info dari nomor NIK Indonesia (lokal) ─────────────────────────
const PROVINSI = {
  11: 'Aceh', 12: 'Sumatera Utara', 13: 'Sumatera Barat', 14: 'Riau', 15: 'Jambi', 16: 'Sumatera Selatan',
  17: 'Bengkulu', 18: 'Lampung', 19: 'Kepulauan Bangka Belitung', 21: 'Kepulauan Riau',
  31: 'DKI Jakarta', 32: 'Jawa Barat', 33: 'Jawa Tengah', 34: 'DI Yogyakarta', 35: 'Jawa Timur', 36: 'Banten',
  51: 'Bali', 52: 'Nusa Tenggara Barat', 53: 'Nusa Tenggara Timur', 61: 'Kalimantan Barat',
  62: 'Kalimantan Tengah', 63: 'Kalimantan Selatan', 64: 'Kalimantan Timur', 65: 'Kalimantan Utara',
  71: 'Sulawesi Utara', 72: 'Sulawesi Tengah', 73: 'Sulawesi Selatan', 74: 'Sulawesi Tenggara', 75: 'Gorontalo',
  76: 'Sulawesi Barat', 81: 'Maluku', 82: 'Maluku Utara', 91: 'Papua', 92: 'Papua Barat', 93: 'Papua Selatan',
  94: 'Papua Tengah', 95: 'Papua Pegunungan', 96: 'Papua Barat Daya',
};
async function cmdNik(ctx) {
  const raw = String(ctx.text || ctx.quotedText || '').replace(/\D/g, '');
  if (!raw) return ctx.reply(`💡 Format: *${config.prefix}nik <16 digit NIK>*`), true;
  if (raw.length !== 16) return ctx.reply(`😕 NIK harus 16 digit (yang kamu kirim ${raw.length} digit).`), true;
  const prov = raw.slice(0, 2);
  const kab = raw.slice(2, 4);
  const kec = raw.slice(4, 6);
  let dd = parseInt(raw.slice(6, 8), 10);
  const mm = parseInt(raw.slice(8, 10), 10);
  const yy = raw.slice(10, 12);
  const serial = raw.slice(12);
  const female = dd > 40;
  if (female) dd -= 40;
  const year = parseInt(yy, 10) + (parseInt(yy, 10) <= 30 ? 2000 : 1900);
  const validDate = dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12;
  const lines = [
    '🪪 *INFO NIK*',
    '',
    `NIK : \`${raw}\``,
    `Provinsi : ${PROVINSI[prov] || `Kode ${prov}`}`,
    `Kode wilayah : ${raw.slice(0, 6)} (kab ${kab}, kec ${kec})`,
    `Jenis kelamin : ${female ? 'Perempuan' : 'Laki-laki'}`,
    `Tanggal lahir : ${validDate ? `${String(dd).padStart(2, '0')}-${String(mm).padStart(2, '0')}-${year}` : '(format tidak valid)'}`,
    `Nomor urut : ${serial}`,
    '',
    '_Data ini dibaca dari struktur digit NIK; kecocokan dengan data resmi tetap perlu verifikasi._',
  ];
  await ctx.reply(lines.join('\n'));
  return true;
}

// ── CURRENCY / KURS via open.er-api.com ─────────────────────────────────────
async function cmdCurrency(ctx, kursOnly) {
  const parts = String(ctx.text || '').trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (!parts.length) return ctx.reply(`💡 Contoh: *${config.prefix}currency USD IDR 1000* atau *${config.prefix}kurs USD 100*`), true;
  const from = parts[0];
  const to = kursOnly ? 'IDR' : (parts[1] || 'IDR');
  const amount = Number(parts[kursOnly ? 1 : 2] || 1);
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to) || !Number.isFinite(amount) || amount <= 0) {
    return ctx.reply(`💡 Format: *${config.prefix}currency <FROM> <TO> <jumlah>*\nContoh: *${config.prefix}currency USD IDR 100*`), true;
  }
  await ctx.reply('⏳ Mengambil kurs…');
  try {
    const r = await fetch(`https://open.er-api.com/v6/latest/${from}`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    const rate = Number(j?.rates?.[to]);
    if (!Number.isFinite(rate)) throw new Error(`Kurs ${from} ke ${to} tidak ditemukan`);
    const result = amount * rate;
    await ctx.reply(`💱 *KURS ${from} → ${to}*\n\n${amount.toLocaleString('id-ID')} ${from} = *${result.toLocaleString('id-ID', { maximumFractionDigits: 4 })} ${to}*\n\n1 ${from} = ${rate.toLocaleString('id-ID', { maximumFractionDigits: 6 })} ${to}\n_Update: ${j.time_last_update_utc || '-'}_`);
  } catch (e) {
    await ctx.reply(`😕 Maaf, belum berhasil mengambil kurs: ${cut(e.message, 160)}`);
  }
  return true;
}

// ── CRYPTO via CoinGecko ────────────────────────────────────────────────────
const COIN_ALIAS = { btc: 'bitcoin', eth: 'ethereum', usdt: 'tether', bnb: 'binancecoin', sol: 'solana', xrp: 'ripple', doge: 'dogecoin', ada: 'cardano', trx: 'tron', dot: 'polkadot', avax: 'avalanche-2', matic: 'matic-network', ltc: 'litecoin', shib: 'shiba-inu' };
async function cmdCrypto(ctx) {
  const q = String(ctx.text || '').trim().toLowerCase();
  if (!q) return ctx.reply(`💡 Contoh: *${config.prefix}crypto bitcoin* atau *${config.prefix}crypto btc*`), true;
  await ctx.reply('⏳ Mengambil harga crypto…');
  try {
    let id = COIN_ALIAS[q] || q;
    let name = q;
    if (!COIN_ALIAS[q]) {
      const sr = await fetch(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(12000) });
      if (sr.ok) {
        const sj = await sr.json();
        const hit = (sj.coins || [])[0];
        if (hit) { id = hit.id; name = hit.name; }
      }
    }
    const r = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(id)}&vs_currencies=usd,idr`, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    const d = j[id];
    if (!d) throw new Error('coin tidak ditemukan');
    await ctx.reply(`🪙 *CRYPTO — ${name}* (\`${id}\`)\n\n💵 USD : $${Number(d.usd || 0).toLocaleString('en-US', { maximumFractionDigits: 8 })}\n🇮🇩 IDR : ${Number(d.idr || 0).toLocaleString('id-ID')}\n\n_Sumber: CoinGecko_`);
  } catch (e) {
    await ctx.reply(`😕 Maaf, belum berhasil mengambil harga crypto: ${cut(e.message, 160)}`);
  }
  return true;
}

// ── CHEKNSFW: deteksi konten dewasa pakai library lokal Nero ───────────────
async function cmdCheknsfw(ctx) {
  const md = await ambilMedia(ctx);
  if (!md || !['image', 'sticker'].includes(md.kind)) return ctx.reply(`💡 Balas (reply) sebuah *gambar* atau *stiker* dengan *${config.prefix}ceknsfw*.`), true;
  await ctx.reply('⏳ Memeriksa gambar…');
  try {
    const nsfw = require('../nsfw');
    const res = await nsfw.checkNsfw(md.buf, { threshold: 0.6 });
    if (!res) throw new Error('tidak bisa menganalisis gambar');
    const pct = Math.round(Number(res.score || 0) * 100);
    await ctx.reply(`🔞 *CEK NSFW*\n\nHasil: *${res.isNSFW ? 'TERDETEKSI DEWASA' : 'AMAN'}*\nSkor: ${pct}%\nAmbang: 60%\n\n_Hasil deteksi otomatis, bisa saja kurang akurat._`);
  } catch (e) {
    await ctx.reply(`😕 Maaf, belum berhasil memeriksa gambar: ${cut(e.message, 160)}`);
  }
  return true;
}

// ── CRM: generator relay pesan interaktif (list/button/card/location/contact/newsletter/order) ──
const CRM_TYPES = ['list', 'buttons', 'card', 'interactive', 'location', 'contact', 'newsletter', 'order'];
async function cmdCrm(ctx) {
  const args = String(ctx.text || '').trim().split(/\s+/).filter(Boolean);
  const type = (args[0] || '').toLowerCase();
  const payload = args.slice(1).join(' ').trim();
  if (!type || !CRM_TYPES.includes(type)) {
    return ctx.reply(`💡 *CRM Relay Generator*\nFormat: *${config.prefix}crm <type> [teks]*\nTipe: ${CRM_TYPES.join(', ')}\nContoh: *${config.prefix}crm buttons Halo dunia*`), true;
  }
  const q = config.quotedReply ? { quoted: ctx.msg } : undefined;
  try {
    if (type === 'list' || type === 'card' || type === 'interactive') {
      await require('../ui').sendInfoCard(ctx.sock, ctx.from, ctx.msg, payload || 'Pilih salah satu menu di bawah:', {
        listTitle: '📋 Buka Pilihan',
        sections: [{ title: 'Menu', rows: [
          { id: `${config.prefix}menu`, title: '📚 Menu Utama', description: 'Lihat semua fitur bot' },
          { id: `${config.prefix}ping`, title: '🏓 Ping', description: 'Cek latensi bot' },
        ] }],
        quickButtons: [{ id: `${config.prefix}menu`, text: '📚 Menu' }],
      });
    } else if (type === 'buttons') {
      await require('../ui').sendQuickButtons(ctx.sock, ctx.from, ctx.msg, payload || 'Tombol cepat', [
        { id: `${config.prefix}menu`, text: '📚 Menu' },
        { id: `${config.prefix}ping`, text: '🏓 Ping' },
      ]);
    } else if (type === 'location') {
      await ctx.sock.sendMessage(ctx.from, { location: { degreesLatitude: -6.2088, degreesLongitude: 106.8456 }, name: payload || 'Monumen Nasional', address: 'Jakarta Pusat' }, q);
    } else if (type === 'contact') {
      const num = String(ctx.isOwner ? ctx.senderJid.split('@')[0].split(':')[0] : (config.owners?.[0] || ctx.sock.user.id.split('@')[0]));
      const vcard = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${payload || config.ownerName || 'Owner'}`, `ORG:${config.botName}`, `TEL;type=CELL;type=VOICE;waid=${num}:${num}`, 'END:VCARD'].join('\n');
      await ctx.sock.sendMessage(ctx.from, { contacts: { displayName: payload || config.ownerName || 'Owner', contacts: [{ vcard }] } }, q);
    } else if (type === 'newsletter') {
      await require('../ui').sendLinkPreview(ctx.sock, ctx.from, ctx.msg, payload || 'Pesan relay newsletter', {
        title: config.channel?.name || config.botName,
        description: config.previewDescription || '',
        url: config.previewUrl || '',
      });
    } else if (type === 'order') {
      await ctx.reply(`🛒 *Order relay*\n${payload || 'Pesanan contoh'}\n\nTotal: Rp 50.000\nStatus: diproses`);
    }
  } catch (e) {
    await ctx.reply(`😕 Maaf, belum berhasil membuat relay: ${cut(e.message, 160)}`);
  }
  return true;
}

const LOCAL = {
  tourl: cmdTourl, toupload: cmdTourl,
  hash: cmdHash, hasher: cmdHash,
  beautify: cmdBeautify,
  nik: cmdNik, ceknik: cmdNik,
  currency: (ctx) => cmdCurrency(ctx, false),
  crypto: cmdCrypto,
  cheknsfw: cmdCheknsfw, ceknsfw: cmdCheknsfw,
  crm: cmdCrm, createrelay: cmdCrm, relaymsg: cmdCrm,
};

module.exports = async (ctx) => {
  const cmd = ctx.command;
  if (LOCAL[cmd]) return LOCAL[cmd](ctx);
  const feature = specs.features[cmd];
  if (feature) {
    try { await runFeature(ctx, feature); } catch (e) {
      await ctx.reply(`😕 Maaf, belum berhasil: ${cut(e?.message || e, 240)}`);
    }
    return true;
  }
  const catalog = specs.catalogs[cmd];
  if (catalog) {
    try { await runCatalog(ctx, catalog); } catch (e) {
      await ctx.reply(`😕 Maaf, belum berhasil: ${cut(e?.message || e, 240)}`);
    }
    return true;
  }
  return false;
};

module.exports._local = LOCAL;
