// Kategori STORE: daftar produk, transaksi, pembayaran, kalkulator, order,
// cek resi, testimoni, dan rekap. Data per chat di lib/store-data.js.
// Hak akses: [A] admin grup (di PM: owner), [U] semua user, [O/A] owner/admin.
const fs = require('node:fs');
const path = require('node:path');
const config = require('../../config');
const sessions = require('../sessions');
const store = require('../store-data');
const { renderTestiCard } = require('../store-card');
const { getMediaTarget, downloadMedia, numberOf, jakarta, getText } = require('../utils');

const prefix = config.prefix;
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cut = (s, n = 300) => { s = clean(s); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; };
const imgPath = (rel) => (rel ? path.join(store.IMG_DIR, rel) : '');

// Waktu WIB (UTC+7) tanpa bergantung locale.
const wib = () => new Date(Date.now() + 7 * 60 * 60 * 1000);
const hm = () => `${String(wib().getUTCHours()).padStart(2, '0')}:${String(wib().getUTCMinutes()).padStart(2, '0')}`;
const wibDate = () => new Date(wib().getUTCFullYear(), wib().getUTCMonth(), wib().getUTCDate());
const startOfDay = () => { const d = wib(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 7 * 3600 * 1000; };
const startOfMonth = () => Date.UTC(wib().getUTCFullYear(), wib().getUTCMonth(), 1) - 7 * 3600 * 1000;

async function isAdminCtx(ctx) {
  if (ctx.isOwner) return true;
  if (!ctx.isGroup) return false;
  if (ctx.isSelfAdminGc) return true;
  try { return await ctx.isAdmin(ctx.senderJid); } catch { return false; }
}

// Kunci pengguna (nomor saja) supaya beda device (:69) tetap dianggap sama.
const userKey = (jid) => String(jid || '').split('@')[0].split(':')[0];

// Undangan testimoni berlaku 7 hari setelah admin menandai transaksi .done.
const INVITE_TTL = 7 * 24 * 60 * 60 * 1000;
function inviteOf(c, jid) {
  const inv = c.testiInvites[userKey(jid)];
  if (!inv) return null;
  if (Date.now() - (inv.at || 0) > INVITE_TTL) return null;
  return inv;
}

// Teks asli pesan (tanpa prefix+command), newline dipertahankan untuk template.
function rawBody(ctx) {
  const full = getText(ctx.msg) || '';
  const s = full.startsWith(config.prefix) ? full.slice(config.prefix.length) : full;
  const sp = s.search(/\s/);
  return sp >= 0 ? s.slice(sp + 1).trim() : '';
}

function quotedMsg(ctx) {
  const ci = ctx.contextInfo || {};
  if (!ci.quotedMessage || !ci.stanzaId) return null;
  return {
    key: { remoteJid: ctx.from, id: ci.stanzaId, participant: ci.participant, fromMe: false },
    message: ci.quotedMessage,
  };
}

// Simpan gambar balasan (foto/stiker/dokumen gambar) ke data/store.
async function saveReplyImage(ctx, { png = false } = {}) {
  try {
    const target = getMediaTarget(ctx.msg, ctx.from);
    const m = target.message || {};
    const ok = m.imageMessage || m.stickerMessage || (m.documentMessage && /^image\//i.test(m.documentMessage.mimetype || ''));
    if (!ok) return '';
    const buf = await downloadMedia(ctx.sock, target);
    const sharp = require('sharp');
    const out = png
      ? await sharp(buf).resize({ width: 1000, withoutEnlargement: true }).png().toBuffer()
      : await sharp(buf).resize({ width: 1000, height: 1000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    const file = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.${png ? 'png' : 'jpg'}`;
    fs.writeFileSync(imgPath(file), out);
    return file;
  } catch { return ''; }
}

// Cari key item yang disebut di sebuah teks (key terpanjang menang).
function findItemInText(c, text) {
  const s = String(text || '').toLowerCase();
  const keys = Object.keys(c.items || {}).sort((a, b) => b.length - a.length);
  for (const k of keys) if (k && s.includes(k.toLowerCase())) return k;
  return null;
}

function parseNominal(text, c) {
  const key = findItemInText(c, text);
  if (key && c.items[key]?.price) return c.items[key].price;
  const p = store.parsePrice(text);
  return p || null;
}

function itemCaption(key, item) {
  return `*${key}*${item.price ? `\n💰 ${store.fmtRp(item.price)}` : ''}\n\n${item.text}`;
}

async function sendItem(ctx, key, item) {
  const file = imgPath(item.img);
  const caption = `${itemCaption(key, item)}\n\n_${config.footer}_`;
  const quoted = config.quotedReply ? { quoted: ctx.msg } : undefined;
  if (item.img && fs.existsSync(file)) {
    return ctx.sock.sendMessage(ctx.from, { image: fs.readFileSync(file), caption }, quoted);
  }
  return ctx.sock.sendMessage(ctx.from, { text: caption }, quoted);
}

// Proses kirim testimoni: simpan, render kartu, kirim ke chat + channel.
async function submitTesti(ctx, { stars = 5, body = '', img = '', verified = false, orderId = '' }) {
  const c = store.chat(ctx.from);
  const entry = {
    text: body || '(testimoni gambar)',
    by: ctx.senderJid,
    name: clean(ctx.name) || numberOf(ctx.senderJid),
    stars, img, verified, orderId, at: Date.now(),
  };
  c.testi.unshift(entry);
  if (c.testi.length > 100) c.testi.length = 100;
  store.save();
  await ctx.reply('⏳ Membuat kartu testimoni…');
  const card = await renderTestiCard({
    text: entry.text,
    name: entry.name,
    stars,
    photo: img && fs.existsSync(imgPath(img)) ? fs.readFileSync(imgPath(img)) : null,
    storeName: clean(ctx.groupMeta?.subject) || config.botName,
    orderId, verified,
  });
  const starStr = '★'.repeat(stars) + '☆'.repeat(5 - stars);
  const caption = `⭐ *TESTIMONI BARU*${verified ? ' ✅' : ''}\n${starStr}\n\n${cut(entry.text, 400)}\n\n— ${entry.name}\n\n_${config.footer}_`;
  await ctx.sock.sendMessage(ctx.from, { image: card, caption }, config.quotedReply ? { quoted: ctx.msg } : undefined);
  // Testimoni hanya dikirim ke chat pengirim (tidak diteruskan ke channel).
  return true;
}

function listText(c) {
  const keys = Object.keys(c.items || {});
  if (!keys.length) return '';
  const lines = keys.map((k) => {
    const it = c.items[k];
    const price = it.price ? ` — ${store.fmtRp(it.price)}` : '';
    const cam = it.img ? ' 📷' : '';
    return `• *${k}*${price}${cam}\n   ${cut(it.text, 70)}`;
  });
  return lines.join('\n');
}

const COURIERS = {
  jne: { name: 'JNE', url: 'https://jne.co.id/tracking-package' },
  jnt: { name: 'J&T Express', url: 'https://www.jet.co.id/track' },
  'j&t': { name: 'J&T Express', url: 'https://www.jet.co.id/track' },
  sicepat: { name: 'SiCepat', url: 'https://www.sicepat.com/checkAwb' },
  anteraja: { name: 'AnterAja', url: 'https://anteraja.id/tracking' },
  pos: { name: 'POS Indonesia', url: 'https://www.posindonesia.co.id/id/tracking' },
  ninja: { name: 'Ninja Xpress', url: 'https://www.ninjaxpress.co/id-id/tracking' },
  spx: { name: 'Shopee Express', url: 'https://spx.co.id/track' },
  shopee: { name: 'Shopee Express', url: 'https://spx.co.id/track' },
  wahana: { name: 'Wahana', url: 'https://www.wahana.com/tracking' },
  lion: { name: 'Lion Parcel', url: 'https://www.lionparcel.com/tracking' },
  pcp: { name: 'PCP Express', url: 'https://www.pcpexpress.com/lacakv2.php' },
  idexpress: { name: 'ID Express', url: 'https://idexpress.com/lacak-paket' },
};

function num(v) {
  if (v === undefined) return null;
  let s = String(v).trim().replace(/^rp/i, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
const fmtNum = (n) => {
  const r = Math.round(n * 10000) / 10000;
  return r.toLocaleString('id-ID', { maximumFractionDigits: 4 });
};

async function help(ctx) {
  const A = '[A] admin grup', U = '[U] semua', O = '[O/A] owner/admin';
  const text = [
    `🏪 *${config.botName} — STORE MENU*`,
    '',
    '*DAFTAR PRODUK*',
    `◦ ${prefix}addlist key@isi  ${A}`,
    `   contoh: ${prefix}addlist netflix@Rp25.000 stok ada`,
    `◦ ${prefix}updatelist key@isi  ${A}`,
    `◦ ${prefix}dellist key  ${A}`,
    `◦ ${prefix}list  ${U} — semua keyword`,
    `◦ ${prefix}getlist key  ${U} — atau ketik keywordnya langsung`,
    `◦ ${prefix}setlist teks  ${A} — template (pakai @items)`,
    `◦ ${prefix}resetlist  ${A} — hapus semua item`,
    '',
    '*TRANSAKSI*',
    `◦ ${prefix}proses  ${A} — balas chat order`,
    `◦ ${prefix}done  ${A} — balas chat order (buka undangan testimoni)`,
    `◦ ${prefix}setproses teks / ${prefix}setdone teks  ${A}`,
    `◦ ${prefix}changeproses / ${prefix}changedone  ${A}`,
    `◦ ${prefix}delproses / ${prefix}deldone  ${A}`,
    `   variabel: @item @nominal @jam @tanggal @user @admin`,
    '',
    '*PEMBAYARAN*',
    `◦ ${prefix}pay / ${prefix}payment  ${U}`,
    `◦ ${prefix}qris  ${U}`,
    `◦ ${prefix}setpay teks  ${O} — balas gambar untuk QRIS`,
    `◦ ${prefix}delpay  ${O}`,
    '',
    '*KALKULATOR*',
    `◦ ${prefix}tambah a b · ${prefix}kurang a b · ${prefix}kali a b · ${prefix}bagi a b  ${U}`,
    '',
    '*ORDER & KATALOG*',
    `◦ ${prefix}produk / ${prefix}harga  ${U}`,
    `◦ ${prefix}order nama [jumlah]  ${U}`,
    `◦ ${prefix}cekresi kurir noresi  ${U}`,
    `◦ ${prefix}testi  ${U} — daftar testimoni`,
    `◦ ${prefix}testi 5 <ulasan>  ${U} — kirim ulasan (setelah .done)`,
    `◦ ${prefix}addtesti [1-5] teks  ${A} — balas gambar juga bisa`,
    `◦ ${prefix}rekap  ${A}`,
  ];
  return ctx.reply(text.join('\n'));
}

module.exports = async (ctx) => {
  const { command, reply } = ctx;
  const c = store.chat(ctx.from);
  const admin = await isAdminCtx(ctx);
  const deny = () => (reply(`💡 Perintah *${prefix}${command}* khusus admin grup${ctx.isGroup ? '' : '/owner'}.`), true);
  const needArg = (t) => (reply(`💡 ${t}`), true);

  try {
    switch (command) {
      case 'store':
      case 'toko':
        await help(ctx);
        return true;

      // ── 1. DAFTAR PRODUK ──────────────────────────────────────────────────
      case 'addlist': {
        if (!admin) return deny();
        const raw = clean(ctx.text);
        const at = raw.indexOf('@');
        if (at < 1) return needArg(`Contoh: *${prefix}addlist netflix@Rp25.000 stok ada*\nFormat: key@isi teks/harga.`);
        const key = raw.slice(0, at).trim();
        const isi = raw.slice(at + 1).trim();
        if (!key || !isi) return needArg('Key dan isi tidak boleh kosong. Contoh: *.addlist netflix@Rp25.000 stok ada*');
        if (store.findKey(c, key)) return needArg(`Item *${key}* sudah ada. Pakai *${prefix}updatelist ${key}@isi baru*.`);
        const img = await saveReplyImage(ctx);
        const price = store.parsePrice(isi);
        c.items[key] = { text: isi, price, img, at: Date.now() };
        store.save();
        return reply(`✅ *${key}* ditambahkan.${price ? `\n💰 ${store.fmtRp(price)}` : ''}${img ? '\n📷 Gambar disimpan.' : ''}\n📦 Total item: ${Object.keys(c.items).length}`), true;
      }
      case 'updatelist': {
        if (!admin) return deny();
        const raw = clean(ctx.text);
        const at = raw.indexOf('@');
        if (at < 1) return needArg(`Contoh: *${prefix}updatelist netflix@Rp30.000 stok habis*`);
        const keyIn = raw.slice(0, at).trim();
        const isi = raw.slice(at + 1).trim();
        const key = store.findKey(c, keyIn);
        if (!key) return needArg(`Item *${keyIn}* belum ada. Tambah dulu dengan *${prefix}addlist*.`);
        if (!isi && !ctx.contextInfo?.quotedMessage) return needArg('Isi baru tidak boleh kosong.');
        const img = await saveReplyImage(ctx);
        const price = store.parsePrice(isi || c.items[key].text);
        c.items[key] = {
          ...c.items[key],
          text: isi || c.items[key].text,
          price,
          img: img || c.items[key].img,
          at: Date.now(),
        };
        store.save();
        return reply(`✅ *${key}* diperbarui.${price ? `\n💰 ${store.fmtRp(price)}` : ''}${img ? '\n📷 Gambar diganti.' : ''}`), true;
      }
      case 'dellist': {
        if (!admin) return deny();
        const key = store.findKey(c, clean(ctx.text));
        if (!key) return needArg(`Item tidak ditemukan. Lihat daftar: *${prefix}list*`);
        delete c.items[key];
        store.save();
        return reply(`🗑️ *${key}* dihapus. Sisa item: ${Object.keys(c.items).length}`), true;
      }
      case 'list': {
        const body = listText(c);
        if (!body) return needArg(`Belum ada item. Admin bisa tambah: *${prefix}addlist key@isi*`);
        const tpl = c.template || store.TPL_LIST;
        const text = store.render(tpl, { items: body, total: Object.keys(c.items).length });
        return reply(text), true;
      }
      case 'getlist': {
        const key = store.findKey(c, clean(ctx.text)) || findItemInText(c, clean(ctx.text));
        if (!key) return needArg(`Item tidak ditemukan. Lihat daftar: *${prefix}list*`);
        await sendItem(ctx, key, c.items[key]);
        return true;
      }
      case 'setlist': {
        if (!admin) return deny();
        let tpl = rawBody(ctx) || ctx.text;
        if (!clean(tpl)) return needArg(`Contoh: *${prefix}setlist 🛍️ DAFTAR PRODUK\\n\\n@items*`);
        if (!/@items/i.test(tpl)) tpl = `${tpl}\n\n@items`;
        c.template = tpl;
        store.save();
        return reply('✅ Template daftar diubah. Variabel: *@items* (wajib), *@total*.'), true;
      }
      case 'resetlist': {
        if (!admin) return deny();
        const arg = clean(ctx.text).toLowerCase();
        const n = Object.keys(c.items).length;
        if (!n) return needArg('Daftar sudah kosong.');
        if (['konfirmasi', 'ya', 'yes', 'hapus'].includes(arg)) {
          c.items = {};
          store.save();
          return reply('🗑️ Semua item di daftar sudah dihapus.'), true;
        }
        return reply(`💡 Ini akan menghapus *${n} item* dari daftar.\nKetik *${prefix}resetlist konfirmasi* untuk lanjut.`), true;
      }

      // ── 2. TRANSAKSI ──────────────────────────────────────────────────────
      case 'proses':
      case 'done': {
        if (!admin) return deny();
        const q = quotedMsg(ctx);
        if (!q) return needArg(`Balas (reply) chat order lalu ketik *${prefix}${command}*.`);
        const qtext = ctx.quotedText || '';
        const item = findItemInText(c, qtext) || cut(qtext, 40) || '-';
        const nominal = parseNominal(qtext, c);
        const tplKey = command === 'done' ? 'done' : 'proses';
        const tpl = c[tplKey] || (command === 'done' ? store.TPL_DONE : store.TPL_PROSES);
        const customer = q.key.participant || ctx.from;
        const text = store.render(tpl, {
          item,
          nominal: nominal ? store.fmtRp(nominal) : '-',
          jam: hm(),
          tanggal: jakarta().date,
          user: numberOf(customer),
          admin: numberOf(ctx.senderJid),
        });
        const mentions = [...new Set([customer, ctx.senderJid].filter((j) => j && j.includes('@')))];
        await ctx.sock.sendMessage(ctx.from, { text, mentions }, { quoted: q });
        // Catat transaksi untuk .rekap (update kalau ada ID order di chat).
        const oid = (qtext.match(/\b(?:ORD|TRX)-[A-Z0-9]+\b/) || [])[0];
        let ord = oid ? c.orders.find((o) => o.id === oid) : null;
        if (ord) {
          ord.status = command === 'done' ? 'done' : 'proses';
          ord.item = ord.item || item;
          ord.total = ord.total || nominal || null;
        } else {
          ord = { id: store.newId('TRX'), item, total: nominal || null, by: customer, admin: ctx.senderJid, status: command === 'done' ? 'done' : 'proses', at: Date.now() };
          c.orders.push(ord);
        }
        if (c.orders.length > 500) c.orders.splice(0, c.orders.length - 500);
        store.save();
        // Transaksi SELESAI -> buka kesempatan pelanggan memberi testimoni.
        if (command === 'done' && customer && userKey(customer) !== userKey(ctx.senderJid)) {
          c.testiInvites[userKey(customer)] = { orderId: ord.id, item, at: Date.now() };
          store.save();
          const invText = `⭐ *TESTIMONI DIBUKA*\n\nHalo @${numberOf(customer)}! Transaksi *${item}* sudah *SELESAI* ✅\n\nKasih ulasanmu di grup ini ya:\n*${prefix}testi 5 <ulasanmu>*\n\nBintang 1-5, contoh: *${prefix}testi 5 Barang bagus, fast respon*. Boleh sambil balas foto produk 📷`;
          try { await ctx.sock.sendMessage(ctx.from, { text: invText, mentions: [customer] }, { quoted: q }); } catch {}
        }
        return true;
      }
      case 'setproses':
      case 'changeproses':
      case 'setdone':
      case 'changedone': {
        if (!admin) return deny();
        const t = (rawBody(ctx) || clean(ctx.text)).trim();
        if (!t) return needArg(`Contoh: *${prefix}${command} ✅ Pesanan @item (@nominal) sedang diproses, kak @user*`);
        if (command.includes('done')) c.done = t; else c.proses = t;
        store.save();
        return reply(`✅ Template *${command.includes('done') ? 'transaksi selesai' : 'diproses'}* diubah.\nVariabel: @item @nominal @jam @tanggal @user @admin`), true;
      }
      case 'delproses':
      case 'deldone': {
        if (!admin) return deny();
        if (command === 'deldone') c.done = ''; else c.proses = '';
        store.save();
        return reply(`♻️ Template *${command === 'deldone' ? 'selesai' : 'proses'}* kembali ke default.`), true;
      }

      // ── 3. PEMBAYARAN ─────────────────────────────────────────────────────
      case 'pay':
      case 'payment': {
        if (!c.pay && !c.qris) return needArg(`Info pembayaran belum diatur admin.\nAdmin: *${prefix}setpay <teks>* (boleh balas gambar QRIS).`);
        const caption = c.pay || '💳 *INFO PEMBAYARAN*';
        if (c.qris && fs.existsSync(imgPath(c.qris))) {
          return ctx.sock.sendMessage(ctx.from, { image: fs.readFileSync(imgPath(c.qris)), caption: `${caption}\n\n_${config.footer}_` }, config.quotedReply ? { quoted: ctx.msg } : undefined), true;
        }
        return reply(caption), true;
      }
      case 'qris': {
        if (!c.qris || !fs.existsSync(imgPath(c.qris))) return needArg(`QRIS belum diatur. Admin: balas gambar QRIS lalu ketik *${prefix}setpay*.`);
        return ctx.sock.sendMessage(ctx.from, { image: fs.readFileSync(imgPath(c.qris)), caption: `💳 *QRIS PEMBAYARAN*\n\n${c.pay || ''}\n\n_${config.footer}_` }, config.quotedReply ? { quoted: ctx.msg } : undefined), true;
      }
      case 'setpay': {
        if (!admin) return deny();
        const t = (rawBody(ctx) || clean(ctx.text)).trim();
        const img = await saveReplyImage(ctx, { png: true });
        if (!t && !img) return needArg(`Contoh: *${prefix}setpay BCA 1234567890 a.n. Nama* (boleh balas gambar QRIS).`);
        if (t) c.pay = t;
        if (img) c.qris = img;
        store.save();
        return reply(`✅ Info pembayaran disimpan.${img ? '\n📷 QRIS diperbarui.' : ''}`), true;
      }
      case 'delpay': {
        if (!admin) return deny();
        c.pay = '';
        c.qris = '';
        store.save();
        return reply('🗑️ Info pembayaran (teks & QRIS) dihapus.'), true;
      }

      // ── 4. KALKULATOR ─────────────────────────────────────────────────────
      case 'tambah':
      case 'kurang':
      case 'kali':
      case 'bagi': {
        const a = num(ctx.args[0]);
        const b = num(ctx.args[1]);
        if (a === null || b === null) return needArg(`Contoh: *${prefix}${command} 10 5*`);
        const op = { tambah: '+', kurang: '−', kali: '×', bagi: '÷' }[command];
        if (command === 'bagi' && b === 0) return needArg('Tidak bisa dibagi nol.');
        const res = command === 'tambah' ? a + b : command === 'kurang' ? a - b : command === 'kali' ? a * b : a / b;
        return reply(`🧮 *KALKULATOR*\n\n${fmtNum(a)} ${op} ${fmtNum(b)} = *${fmtNum(res)}*`), true;
      }

      // ── 5. ORDER & KATALOG ────────────────────────────────────────────────
      case 'produk':
      case 'harga': {
        const keys = Object.keys(c.items || {});
        if (!keys.length) return needArg(`Katalog masih kosong. Admin: *${prefix}addlist key@isi*`);
        const sorted = keys.sort((x, y) => {
          const px = c.items[x].price || Infinity;
          const py = c.items[y].price || Infinity;
          return px - py || x.localeCompare(y);
        });
        const lines = sorted.map((k, i) => {
          const it = c.items[k];
          return `${i + 1}. *${k}*${it.price ? ` — ${store.fmtRp(it.price)}` : ''}\n   ${cut(it.text, 80)}`;
        });
        return reply(`🛒 *KATALOG ${clean(ctx.groupMeta?.subject) || config.botName}*\n\n${lines.join('\n')}\n\nOrder: *${prefix}order <nama> [jumlah]*`), true;
      }
      case 'order': {
        const inp = clean(ctx.text);
        if (!inp) return needArg(`Contoh: *${prefix}order netflix 1*`);
        const key = findItemInText(c, inp);
        const qtyMatch = inp.match(/(?:^|\s)(\d{1,3})\s*$/);
        const qty = qtyMatch ? Math.max(1, parseInt(qtyMatch[1], 10)) : 1;
        const name = key || inp.replace(/\s+\d+\s*$/, '');
        if (!name) return needArg(`Contoh: *${prefix}order netflix 1*`);
        const item = key ? c.items[key] : null;
        const price = item?.price || null;
        const total = price ? price * qty : null;
        const id = store.newId('ORD');
        const order = { id, item: key || name, qty, price, total, by: ctx.senderJid, name: clean(ctx.name) || numberOf(ctx.senderJid), status: 'baru', at: Date.now() };
        c.orders.push(order);
        if (c.orders.length > 500) c.orders.splice(0, c.orders.length - 500);
        store.save();
        const lines = [
          '🧾 *FORM PESANAN*',
          '',
          `🆔 ID: *${id}*`,
          `📦 Item: *${order.item}*${item ? '' : ' _(tidak ada di katalog)_'}`,
          `🔢 Jumlah: ${qty}`,
          price ? `💰 Harga: ${store.fmtRp(price)} × ${qty} = *${store.fmtRp(total)}*` : '💰 Harga: konfirmasi ke admin',
          '',
          c.pay ? `💳 Pembayaran:\n${c.pay}` : `💳 Ketik *${prefix}pay* untuk info pembayaran.`,
          '',
          `Setelah transfer, kirim bukti + ID order ke admin ya kak @${numberOf(ctx.senderJid)} 🙏`,
        ];
        await reply(lines.join('\n'));
        // Notif ke owner (DM) — tidak menggagalkan order kalau gagal.
        const notif = `🛒 *ORDER BARU*\n\n🆔 ${id}\n👤 ${order.name} (${numberOf(ctx.senderJid)})\n📦 ${order.item} × ${qty}\n💰 ${total ? store.fmtRp(total) : '-'}\n📍 ${ctx.isGroup ? 'Grup' : 'PM'}`;
        for (const o of sessions.getOwners()) {
          const jid = `${o}@s.whatsapp.net`;
          if (jid === ctx.from) continue;
          try { await ctx.sock.sendMessage(jid, { text: notif }); } catch {}
        }
        return true;
      }
      case 'cekresi': {
        const kurir = clean(ctx.args[0] || '').toLowerCase();
        const no = clean(ctx.args.slice(1).join(' '));
        if (!kurir || !no) return needArg(`Contoh: *${prefix}cekresi jne CGK123456789*`);
        const info = COURIERS[kurir];
        if (!info) return needArg(`Kurir tidak dikenal. Pilihan: ${Object.keys(COURIERS).join(', ')}`);
        return reply(`📦 *CEK RESI — ${info.name}*\n\n🔢 No. resi: *${no}*\n\nBuka halaman resmi kurir untuk status terbaru:\n${info.url}\n\n_Status resi real-time butuh API berbayar, jadi bot mengarahkan ke halaman resmi kurir._`), true;
      }
      case 'testi': {
        const argText = clean(ctx.text);
        const wantsSubmit = !!argText || !!ctx.contextInfo?.quotedMessage;
        const inv = inviteOf(c, ctx.senderJid);
        // Tanpa argumen = lihat daftar testimoni.
        if (!wantsSubmit) {
          if (!c.testi.length) return needArg(`Belum ada testimoni. Undangan terbuka setelah admin menandai transaksi *selesai* (${prefix}done).`);
          const list = c.testi.slice(0, 5).map((t, i) => {
            const st = '★'.repeat(t.stars || 5) + '☆'.repeat(5 - (t.stars || 5));
            return `${i + 1}. ${st}${t.verified ? ' ✅' : ''}\n   ${cut(t.text, 120)}\n   — ${t.name || 'Pelanggan'}${t.img ? ' 📷' : ''}`;
          });
          return reply(`⭐ *TESTIMONI PELANGGAN* (${c.testi.length})\n\n${list.join('\n\n')}`), true;
        }
        // Kirim testimoni: harus admin, atau pelanggan yang transaksinya sudah .done.
        if (!admin && !inv) {
          return needArg(`Ulasan hanya bisa dikirim setelah admin menandai transaksimu *selesai* (${prefix}done).\nMinta admin membalas chat ordermu dengan *${prefix}done* dulu ya 🙏`);
        }
        let stars = 5;
        let t = argText;
        const m = t.match(/^([1-5])(?:\s+|$)/);
        if (m) { stars = Number(m[1]); t = t.slice(m[0].length).trim(); }
        const body = t || clean(ctx.quotedText);
        const img = await saveReplyImage(ctx);
        if (!body && !img) return needArg(`Sertakan ulasanmu: *${prefix}testi 5 Barang bagus, fast respon* (bintang 1-5, boleh balas gambar).`);
        const orderId = inv?.orderId || '';
        const ok = await submitTesti(ctx, { stars, body, img, verified: !!inv, orderId });
        if (inv) { delete c.testiInvites[userKey(ctx.senderJid)]; store.save(); }
        return ok;
      }
      case 'addtesti': {
        const inv = inviteOf(c, ctx.senderJid);
        if (!admin && !inv) return deny();
        let t = clean(ctx.text);
        let stars = 5;
        const rm = t.match(/^([1-5])(?:\s+|$)/);
        if (rm) { stars = Number(rm[1]); t = t.slice(rm[0].length).trim(); }
        const body = t || clean(ctx.quotedText);
        const img = await saveReplyImage(ctx);
        if (!body && !img) return needArg(`Contoh: *${prefix}addtesti 5 Barangnya bagus, fast respon!* (boleh balas gambar).`);
        const ok = await submitTesti(ctx, { stars, body, img, verified: !!inv, orderId: inv?.orderId || '' });
        if (inv) { delete c.testiInvites[userKey(ctx.senderJid)]; store.save(); }
        return ok;
      }
      case 'rekap': {
        if (!admin) return deny();
        const done = c.orders.filter((o) => o.status === 'done');
        const proses = c.orders.filter((o) => o.status === 'proses');
        const sum = (arr) => arr.reduce((a, o) => a + Number(o.total || o.nominal || 0), 0);
        const today = done.filter((o) => o.at >= startOfDay());
        const month = done.filter((o) => o.at >= startOfMonth());
        const latest = c.orders.slice(-5).reverse().map((o) => (
          `• ${o.id} — ${cut(o.item, 20)}${o.total ? ` — ${store.fmtRp(o.total)}` : ''} [${o.status}]`
        ));
        const lines = [
          '📊 *REKAP TRANSAKSI*',
          '',
          `📅 Hari ini: *${today.length}* transaksi • ${store.fmtRp(sum(today))}`,
          `🗓️ Bulan ini: *${month.length}* transaksi • ${store.fmtRp(sum(month))}`,
          `⏳ Menunggu (proses): *${proses.length}* • ${store.fmtRp(sum(proses))}`,
          `📦 Total order tercatat: ${c.orders.length}`,
          '',
          '🧾 *Terakhir:*',
          ...(latest.length ? latest : ['• (belum ada)']),
        ];
        return reply(lines.join('\n')), true;
      }

      default:
        return false;
    }
  } catch (e) {
    console.log(`[store] ${command} gagal: ${e?.message || e}`);
    await reply(`😕 Maaf, belum berhasil memproses *${prefix}${command}*: ${e?.message || e}`);
    return true;
  }
};

// Dipakai handler untuk pesan tanpa prefix: kalau teksnya persis salah satu
// keyword item, balas item itu (fitur "ketik keyword saja").
module.exports.keywordLookup = async ({ sock, msg, from, text }) => {
  const t = clean(text);
  if (!t || t.length > 60) return false;
  // Jangan inisialisasi data chat untuk setiap pesan biasa: baca langsung,
  // dan hanya lanjut kalau chat itu memang punya item.
  const c = store.all().chats[from];
  if (!c || !c.items || !Object.keys(c.items).length) return false;
  const key = store.findKey(c, t);
  if (!key) return false;
  const item = c.items[key];
  const caption = `${itemCaption(key, item)}\n\n_${config.footer}_`;
  const file = imgPath(item.img);
  const quoted = config.quotedReply ? { quoted: msg } : undefined;
  if (item.img && fs.existsSync(file)) await sock.sendMessage(from, { image: fs.readFileSync(file), caption }, quoted);
  else await sock.sendMessage(from, { text: caption }, quoted);
  return true;
};