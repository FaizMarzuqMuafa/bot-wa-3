// Sistem pembeli Nokos end-to-end (khusus PM / private chat):
// .nokosmenu → pilih layanan → negara → server/harga → konfirmasi → saldo
// dipotong → OTP dikirim otomatis oleh watcher.
// .nokostopup / tombol Top Up → QRIS dibuat otomatis → watcher memantau
// pembayaran → saldo user otomatis bertambah saat status paid.
// Panel owner (.nokosowner) berisi mutasi API, user/saldo, pesanan, webhook.
//
// Keamanan:
// - Semua perintah/tombol Nokos hanya dilayani di chat pribadi (tidak bocor
//   ke grup).
// - Token tombol (nav) disimpan server-side, acak, terikat pemilik & kedaluwarsa.
// - Saldo & ledger ada di sessions/nokos-shop.json (mode 600), semua mutasi
//   diserialisasi per-user lewat withUserLock (anti double-spend/double tap).
// - Data pesanan/QR/OTP hanya dikirim ke chatJid pemilik pesanan.
const config = require('../../config');
const nk = require('../nokos');
const shop = require('../nokos-shop');
const ui = require('../ui');
const QRCode = require('qrcode');

const P = config.prefix;
const CFG = () => config.nokos || {};
const MAX_TOPUP = 10000000;
const MIN_TOPUP = 2000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cut = (s, n = 200) => nk.cut(s, n);
const fmtRp = nk.fmtRp;
const fmtDate = nk.fmtDate;
const statusLabel = nk.statusLabel;

const rowTitle = (s) => cut(s, 24);
const rowDesc = (s) => cut(s, 72);
const btnText = (s) => cut(s, 20);

function randToken(len = 10) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function parseArgs(args) {
  const flags = {};
  const pos = [];
  for (const a of args || []) {
    const m = /^--([a-z0-9]+)(?:=(.*))?$/i.exec(String(a));
    if (m) flags[m[1].toLowerCase()] = m[2] === undefined ? true : m[2];
    else pos.push(String(a));
  }
  return { pos, flags };
}

function parseNominal(raw) {
  if (raw === undefined || raw === null) return null;
  let s = String(raw).trim().toLowerCase().replace(/\s+/g, '');
  if (!s) return null;
  let mult = 1;
  if (/rb$|ribu$|k$/.test(s)) {
    mult = 1000;
    s = s.replace(/rb$|ribu$|k$/, '');
  }
  s = s.replace(/[.,]/g, '');
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s) * mult;
  return Number.isSafeInteger(n) ? n : null;
}

// ── Cache katalog (hemat kuota API, dipakai bersama semua user) ─────────────
const catCache = new Map();
async function cached(key, fn, force = false) {
  const ttl = Math.max(1000, Number(CFG().catalogTtlMs) || 90000);
  const hit = catCache.get(key);
  if (!force && hit && Date.now() - hit.at < ttl) return hit.val;
  const val = await fn();
  catCache.set(key, { at: Date.now(), val });
  if (catCache.size > 300) {
    const first = catCache.keys().next().value;
    catCache.delete(first);
  }
  return val;
}
function dropCache(prefix) {
  for (const k of [...catCache.keys()]) if (k.startsWith(prefix)) catCache.delete(k);
}

const providerForBuyer = () => {
  const p = String(CFG().defaultProvider || 'provider_1');
  return nk.PROVIDERS.includes(p) ? p : 'provider_1';
};
const buyerPrice = (base) => {
  const pct = Number(CFG().markupPercent) || 0;
  return Math.max(0, Math.round(Number(base || 0) * (1 + pct / 100)));
};

// ── Token tombol interaktif (server-side, terikat user) ────────────────────
const nav = new Map();
const MUTATING_KINDS = new Set(['buy', 'topup_confirm', 'topup_recovery', 'cancel_do', 'otpnext', 'recovery']);

function cleanupNav() {
  const now = Date.now();
  for (const [tok, n] of nav) if (!n || n.exp <= now) nav.delete(tok);
  if (nav.size > 5000) {
    let n = 0;
    for (const k of nav.keys()) {
      nav.delete(k);
      if (++n >= 1000) break;
    }
  }
}
function makeNav(owner, kind, data = {}, ttlMs = 15 * 60 * 1000) {
  cleanupNav();
  let tok;
  do { tok = randToken(10); } while (nav.has(tok));
  nav.set(tok, { owner, kind, data, exp: Date.now() + ttlMs });
  return tok;
}
function getNav(owner, tok) {
  const n = nav.get(String(tok || ''));
  if (!n) return null;
  if (n.exp <= Date.now()) { nav.delete(String(tok)); return null; }
  if (n.owner !== owner) return null;
  return n;
}
function takeNav(owner, tok) {
  const n = getNav(owner, tok);
  if (n) nav.delete(String(tok));
  return n;
}
const row = (tok, title, desc) => ({ id: `${P}nokosact ${tok}`, title: rowTitle(title), description: rowDesc(desc || '') });
const qb = (tok, text) => ({ id: `${P}nokosact ${tok}`, text: btnText(text) });

// ── Kirim kartu interaktif (fallback teks bila gagal) ──────────────────────
async function sendCardTo(sock, chat, msg, text, opts = {}) {
  if (!sock || !chat) return null;
  const sections = Array.isArray(opts.sections) && opts.sections.length ? opts.sections : undefined;
  const quickButtons = (opts.quickButtons || []).slice(0, sections ? 2 : 3);
  try {
    return await ui.sendInfoCard(sock, chat, msg || null, text, {
      sections,
      listTitle: opts.listTitle || '📋 Pilih',
      quickButtons,
      footer: config.footer,
      ...(opts.image ? { image: opts.image } : {}),
    });
  } catch (e) {
    try {
      return await sock.sendMessage(chat, { text: ui.withFooter(text) }, msg ? { quoted: msg } : undefined);
    } catch { return null; }
  }
}
async function replyCard(ctx, text, opts = {}) {
  return sendCardTo(ctx.sock, ctx.from, ctx.msg, text, opts);
}
async function notifyUser(sock, chat, text, opts = {}) {
  return sendCardTo(sock, chat, null, text, opts);
}

function buyerErrorText(e) {
  if (!e) return '😕 Terjadi kesalahan. Coba lagi.';
  const code = e.code || '';
  const map = {
    price_changed: 'Harga baru saja berubah. Silakan pilih ulang paketnya ya.',
    offer_unavailable: 'Server/stok ini sudah tidak tersedia. Silakan pilih ulang.',
    service_unavailable: 'Layanan ini sedang tidak tersedia.',
    number_unavailable: 'Nomornya sedang habis untuk pilihan ini. Coba negara atau layanan lain.',
    insufficient_balance: 'Saldo layanan sedang tidak cukup. Coba lagi nanti atau hubungi owner.',
    provider_unavailable: 'Penyedia nomor sedang gangguan. Coba lagi sebentar.',
    provider_disabled: 'Penyedia sedang tidak melayani. Coba lagi nanti.',
    provider_maintenance: 'Penyedia sedang maintenance. Coba lagi sebentar.',
    rate_limited: 'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi ya.',
    ingress_busy: 'Server sedang ramai. Tunggu sebentar lalu coba lagi.',
    pending_deposit_limit: 'Masih ada tagihan QRIS yang belum selesai. Selesaikan dulu tagihan sebelumnya.',
    quote_changed: 'Rincian biaya berubah. Silakan pilih nominal ulang.',
    payment_unavailable: 'Layanan QRIS sedang gangguan. Coba lagi sebentar.',
    deposit_quote_changed: 'Rincian biaya berubah. Silakan pilih nominal ulang.',
    unauthorized: 'Layanan belum bisa diakses. Hubungi owner bot.',
    credential_revoked: 'Layanan belum bisa diakses. Hubungi owner bot.',
    missing_api_key: 'Fitur Nokos belum aktif.',
    cancel_too_early: 'Pembatalan baru bisa dilakukan 2 menit setelah pembelian. Coba lagi nanti.',
    cancel_cooldown: 'Permintaan batal baru saja dibuat. Tunggu sebentar sebelum mencoba lagi.',
    cancel_unavailable: 'Penyedia belum melepas nomor ini. Coba lagi nanti.',
    invalid_status: 'Status pesanan ini tidak mengizinkan aksi tersebut.',
    unsupported_operation: 'Penyedia tidak mendukung aksi ini untuk pesanan ini.',
    activation_operation_pending: 'Perubahan aktivasi masih diproses. Tunggu lalu cek ulang ya.',
    status_check_pending: 'Status sedang dicek server. Coba lagi sebentar.',
    timeout: 'Koneksi ke server lambat/gangguan. Coba lagi sebentar.',
    network_error: 'Koneksi ke server gangguan. Coba lagi sebentar.',
  };
  if (map[code]) return `😕 ${map[code]}`;
  return `😕 Maaf, belum berhasil: ${cut(e.message || 'kesalahan tidak diketahui', 150)}`;
}

// ── Ledger tampilan ─────────────────────────────────────────────────────────
const LEDGER_LABEL = {
  topup: '💰 Top Up',
  purchase: '🛒 Pembelian',
  refund: '💸 Refund',
  hold: '⏳ Tahan Saldo',
  refund_hold: '↩️ Saldo Dikembalikan',
  adjust: '⚙️ Penyesuaian',
};
function ledgerLine(tx) {
  const label = LEDGER_LABEL[tx.type] || tx.type;
  const sign = Number(tx.amount) >= 0 ? '+' : '-';
  const when = tx.at ? new Date(tx.at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false }) : '-';
  return `• ${label} *${sign}${fmtRp(Math.abs(tx.amount))}* → saldo ${fmtRp(tx.balanceAfter)}${tx.note ? `\n  ${cut(tx.note, 60)}` : ''}${when !== '-' ? `\n  ${when} WIB` : ''}`;
}

// ── QR / top up helpers ─────────────────────────────────────────────────────
async function qrBuffer(d) {
  const qr = d && d.qr;
  if (!qr || !qr.value) return null;
  try {
    if (qr.format === 'png_data_url') {
      const b64 = String(qr.value).split(',').pop();
      return Buffer.from(b64, 'base64');
    }
    if (qr.format === 'emvco') {
      return await QRCode.toBuffer(String(qr.value), { type: 'png', width: 640, margin: 1 });
    }
  } catch {}
  return null;
}

function topupText(rec, d = {}) {
  const status = d.status || rec.status;
  const lines = [
    '💳 *TOP UP SALDO*',
    `Ref: ${rec.reference}`,
    `Status: ${statusLabel(status)}`,
    `Saldo masuk: *${fmtRp(rec.amount)}*`,
    `Total bayar: *${fmtRp(d.total_amount ?? rec.totalAmount ?? rec.amount)}*`,
    `_Biaya layanan ${fmtRp(d.service_fee ?? rec.serviceFee ?? 0)} + biaya pembayaran ${fmtRp(d.payment_fee ?? rec.paymentFee ?? 0)}_`,
  ];
  const exp = d.payment_expires_at || rec.expiresAt;
  if (exp) lines.push(`Batas bayar: ${fmtDate(exp)}`);
  if (status === 'pending') lines.push('', '📲 Scan QRIS di atas lalu bayar. Saldo masuk *otomatis* setelah pembayaran terkonfirmasi — tidak perlu kirim bukti.');
  else if (status === 'preparing') lines.push('', '⏳ Tagihan QRIS sedang disiapkan. QR akan dikirim otomatis ke chat ini.');
  else if (status === 'paid') {
    lines.push('', `✅ Pembayaran diterima. Saldo *${fmtRp(rec.amount)}* sudah masuk otomatis.`);
    const u = shop.getUser(rec.userKey);
    if (u) lines.push(`💰 Saldo kamu sekarang: *${fmtRp(u.balance)}*`);
  }
  else if (status === 'expired') lines.push('', '⌛ Tagihan kedaluwarsa. Silakan buat top up baru lewat menu.');
  else if (status === 'failed') lines.push('', '😕 Tagihan gagal. Silakan buat top up baru lewat menu.');
  else if (status === 'requires_review') lines.push('', '🔎 Pembayaran sedang diperiksa. Saldo masuk otomatis setelah terkonfirmasi.');
  const url = d.checkout_url || rec.checkoutUrl;
  if (url) lines.push(`Link pembayaran: ${url}`);
  return lines.join('\n');
}

async function sendTopupQr(sock, chat, msg, ownerKey, rec, d) {
  const text = topupText(rec, d);
  const buttons = [
    qb(makeNav(ownerKey, 'topup_check', { ref: rec.reference }), '🔄 Cek Status'),
    qb(makeNav(ownerKey, 'menu'), '🏠 Menu'),
  ];
  const img = await qrBuffer(d);
  let sent;
  if (img) sent = await sendCardTo(sock, chat, msg, text, { image: img, quickButtons: buttons });
  else sent = await sendCardTo(sock, chat, msg, text, { quickButtons: buttons });
  if (sent && img) {
    rec.qrSent = true;
    shop.saveTopup(rec);
  }
  return sent;
}

function topupButtons(ownerKey, ref) {
  return [
    qb(makeNav(ownerKey, 'topup_check', { ref }), '🔄 Cek Status'),
    qb(makeNav(ownerKey, 'topup_qr', { ref }), '🖼️ Kirim QR'),
    qb(makeNav(ownerKey, 'menu'), '🏠 Menu'),
  ];
}

// ── Format pesanan ──────────────────────────────────────────────────────────
function orderText(rec) {
  const u = shop.getUser(rec.userKey);
  const lines = [
    '🧾 *PESANAN NOKOS*',
    `Layanan: ${rec.serviceName || '-'}`,
    `Negara: ${rec.countryName || rec.countryCode || '-'}`,
    `Server: ${rec.serverLabel || '-'}${rec.operatorName ? ` (${rec.operatorName})` : ''}`,
    `Nomor: *${rec.number || '-'}*`,
    `Status: ${statusLabel(rec.status)}`,
    `Harga: ${fmtRp(rec.price)}`,
  ];
  if (rec.otpCode) {
    lines.push(`🔑 *OTP: ${rec.otpCode}*${rec.otpIsPrevious ? ' 💡 (kode lama)' : ''}`);
    if (rec.otpMessage) lines.push(`Pesan: ${cut(rec.otpMessage, 350)}`);
  } else if (rec.status === 'completed') {
    lines.push(rec.hasReceipt ? '📩 Bukti SMS tersimpan, kode belum terbaca — pengecekan otomatis lanjut.' : '✅ Selesai.');
  } else if (rec.status === 'cancelled' || rec.status === 'expired') {
    lines.push(rec.refunded ? `💸 Saldo ${fmtRp(rec.refundedAmount || rec.price)} sudah dikembalikan otomatis.` : '😕 Pesanan dibatalkan/kedaluwarsa.');
  } else {
    lines.push('⏳ OTP dikirim *otomatis* ke chat ini. Tidak perlu cek manual.');
  }
  if (rec.allocationPending) lines.push('⏳ Nomor sedang dialokasikan...');
  if (rec.needsReview) lines.push('🔎 Pesanan sedang diperiksa otomatis.');
  if (rec.activationPending) lines.push('⚙️ Perubahan aktivasi sedang dikonfirmasi.');
  if (rec.finalizedAt) lines.push(`🔒 Aktivasi ditutup: ${fmtDate(rec.finalizedAt)}`);
  lines.push('', `ID: ${rec.id}`);
  if (u) lines.push(`💰 Saldo kamu: *${fmtRp(u.balance)}*`);
  return lines.join('\n');
}

function orderButtons(ownerKey, rec) {
  const buttons = [];
  buttons.push(qb(makeNav(ownerKey, 'order', { id: rec.id }), '🔄 Cek Status'));
  if (['pending', 'awaiting_otp'].includes(rec.status) && rec.canCancel !== false) {
    buttons.push(qb(makeNav(ownerKey, 'cancel_ask', { id: rec.id }), '😕 Batalkan'));
  }
  if (rec.canRequestNextOtp) buttons.push(qb(makeNav(ownerKey, 'otpnext', { id: rec.id }), '📩 OTP Baru'));
  if (buttons.length < 3) buttons.push(qb(makeNav(ownerKey, 'menu'), '🏠 Menu'));
  return buttons.slice(0, 3);
}

async function sendOrderCard(ctx, rec, prefixText = '') {
  const text = `${prefixText ? prefixText + '\n\n' : ''}${orderText(rec)}`;
  return replyCard(ctx, text, { quickButtons: orderButtons(rec.userKey, rec) });
}

// ── Sinkronisasi & watcher ──────────────────────────────────────────────────
let watchPauseUntil = 0;
let lastPollAt = 0;
let ticking = false;
const inFlight = new Set();
const lastManualCheck = new Map();

function canManualCheck(key, tag, ms = 2000) {
  const k = `${key}|${tag}`;
  const now = Date.now();
  if (now - (lastManualCheck.get(k) || 0) < ms) return false;
  lastManualCheck.set(k, now);
  if (lastManualCheck.size > 2000) lastManualCheck.clear();
  return true;
}

function isAmbiguousError(e) {
  if (!e) return false;
  if (!e.status) return true; // timeout / network / error lokal sebelum jawaban
  if (e.status >= 500) return true;
  return ['timeout', 'network_error', 'allocation_uncertain', 'allocation_review', 'internal_error'].includes(e.code);
}

function buildOrderRec(o, meta) {
  const now = Date.now();
  return {
    id: o.id,
    userKey: meta.userKey,
    chatJid: meta.chatJid,
    serviceId: meta.sid,
    serviceName: o.service?.name || meta.serviceName || meta.sid,
    countryCode: meta.country,
    countryName: o.country_name || meta.countryName || meta.country,
    provider: o.provider || meta.provider || providerForBuyer(),
    providerId: meta.providerId,
    serverLabel: o.server_label || meta.serverLabel || '',
    operatorName: meta.operatorName || '',
    basePrice: meta.basePrice,
    price: meta.price,
    number: o.number || '',
    status: o.status || 'pending',
    otpCode: o.otp?.code || '',
    otpMessage: o.otp?.message || '',
    otpIsPrevious: !!o.otp_is_previous,
    otpKey: '',
    hasReceipt: !!o.has_receipt,
    completedAt: o.completed_at || null,
    finalizedAt: o.finalized_at || null,
    expiresAt: o.expires_at || null,
    canCancel: !!o.can_cancel,
    canRequestNextOtp: !!o.can_request_next_otp,
    allocationPending: !!o.allocation_pending,
    needsReview: !!o.needs_review,
    activationPending: !!o.activation_operation_pending,
    nextCheckAfterSeconds: Number(o.next_check_after_seconds) || 5,
    createdAt: Date.parse(o.created_at) || now,
    lastSyncAt: now,
    active: true,
    refunded: false,
    refundNotified: false,
    refundedAmount: 0,
    refundedAt: 0,
    nextCheckAt: now + 5000,
  };
}

function applyOrderFields(rec, o) {
  if (o.number) rec.number = o.number;
  if (o.status) rec.status = o.status;
  if (o.service?.name) rec.serviceName = o.service.name;
  if (o.country_name) rec.countryName = o.country_name;
  if (o.server_label) rec.serverLabel = o.server_label;
  if (o.provider) rec.provider = o.provider;
  rec.otpCode = o.otp?.code || '';
  rec.otpMessage = o.otp?.message || '';
  rec.otpIsPrevious = !!o.otp_is_previous;
  rec.hasReceipt = !!o.has_receipt;
  rec.completedAt = o.completed_at || null;
  rec.finalizedAt = o.finalized_at || null;
  if (o.expires_at) rec.expiresAt = o.expires_at;
  rec.canCancel = !!o.can_cancel;
  rec.canRequestNextOtp = !!o.can_request_next_otp;
  rec.allocationPending = !!o.allocation_pending;
  rec.needsReview = !!o.needs_review;
  rec.activationPending = !!o.activation_operation_pending;
  if (Number.isFinite(Number(o.next_check_after_seconds))) rec.nextCheckAfterSeconds = Number(o.next_check_after_seconds);
  rec.lastSyncAt = Date.now();
}

async function refundOrder(rec) {
  return shop.withUserLock(rec.userKey, async () => {
    const fresh = shop.getOrder(rec.id) || rec;
    if (fresh.refunded || fresh.hasReceipt) return false;
    const res = shop.credit(fresh.userKey, fresh.price, {
      type: 'refund',
      note: `Refund ${fresh.id} (${fresh.status})`,
      ref: fresh.id,
    });
    if (!res) return false;
    fresh.refunded = true;
    fresh.refundedAt = Date.now();
    fresh.refundedAmount = fresh.price;
    shop.saveOrder(fresh, { now: true });
    rec.refunded = true;
    rec.refundedAt = fresh.refundedAt;
    rec.refundedAmount = fresh.refundedAmount;
    return true;
  });
}

async function sendRefundNotice(sock, rec) {
  if (!sock || !rec.chatJid) return false;
  const u = shop.getUser(rec.userKey);
  const why = rec.status === 'cancelled' ? 'dibatalkan' : 'kedaluwarsa';
  const sent = await notifyUser(
    sock,
    rec.chatJid,
    `💸 *SALDO DIKEMBALIKAN*\nPesanan ${rec.id} ${why}.\nSaldo *${fmtRp(rec.refundedAmount || rec.price)}* sudah masuk otomatis.\nSaldo sekarang: *${fmtRp(u?.balance || 0)}*`,
    {
      quickButtons: [
        qb(makeNav(rec.userKey, 'menu'), '🏠 Menu'),
        qb(makeNav(rec.userKey, 'orders'), '📦 Pesanan'),
      ],
    },
  );
  if (sent) rec.refundNotified = true;
  return !!sent;
}

async function applyOrderSnapshot(rec, o, { sock = null, notify = true } = {}) {
  applyOrderFields(rec, o);
  const now = Date.now();
  let noticePending = false;
  // OTP baru → kirim otomatis sekali (hanya ke pemilik pesanan).
  if (rec.otpCode && !rec.otpIsPrevious) {
    const otpKey = `${rec.otpCode}|${rec.otpMessage || ''}`;
    if (rec.otpKey !== otpKey) {
      if (notify && sock && rec.chatJid) {
        const sent = await notifyUser(
          sock,
          rec.chatJid,
          `🔑 *OTP MASUK!*\n\nLayanan: ${rec.serviceName}\nNomor: *${rec.number || '-'}*\nKode: *${rec.otpCode}*${rec.otpMessage ? `\nPesan: ${cut(rec.otpMessage, 300)}` : ''}\n\nOTP ini hanya untuk kamu. Jangan bagikan ke siapa pun.`,
          { quickButtons: orderButtons(rec.userKey, rec) },
        );
        if (sent) rec.otpKey = otpKey;
        else noticePending = true;
      } else {
        // Ditampilkan di kartu command (Cek Status) — tandai agar tidak dobel.
        rec.otpKey = otpKey;
      }
    }
  }
  // Refund otomatis untuk pesanan cancelled/expired tanpa bukti SMS.
  if (['cancelled', 'expired'].includes(rec.status) && !rec.hasReceipt && !rec.refunded && rec.price > 0) {
    const did = await refundOrder(rec);
    if (did && notify && sock && rec.chatJid) {
      const sent = await sendRefundNotice(sock, rec);
      if (!sent) noticePending = true;
    }
  } else if (rec.refunded && !rec.refundNotified && notify && sock && rec.chatJid) {
    const sent = await sendRefundNotice(sock, rec);
    if (!sent) noticePending = true;
  }
  // Status aktif untuk watcher.
  const age = now - (rec.createdAt || now);
  const maxAge = Math.max(60000, Number(CFG().orderMaxAgeMs) || 7200000);
  let active = true;
  if (['cancelled', 'expired'].includes(rec.status)) active = false;
  else if (rec.status === 'completed') {
    if (rec.otpCode && !rec.otpIsPrevious) active = false;
    else if (rec.otpIsPrevious) active = !!rec.activationPending;
    else if (rec.hasReceipt) active = age < maxAge;
    else active = false;
  } else {
    active = age < maxAge;
  }
  if (noticePending) active = true; // coba kirim notifikasi lagi di poll berikutnya
  rec.active = active;
  rec.updatedAt = now;
  if (active) {
    const spacing = Math.max(800, Number(CFG().pollSpacingMs) || 1500);
    const count = Math.max(1, shop.activeOrders().length);
    let hintMs = Math.max(3000, (Number(rec.nextCheckAfterSeconds) || 5) * 1000);
    if (age > 3600000) hintMs = Math.max(hintMs, 120000);
    else if (age > 600000) hintMs = Math.max(hintMs, 30000);
    rec.nextCheckAt = now + Math.max(hintMs, count * spacing);
  } else {
    rec.nextCheckAt = 0;
  }
  shop.saveOrder(rec);
  return { active };
}

async function pollOrder(rec, sock) {
  try {
    const r = await nk.getOrder(rec.id);
    await applyOrderSnapshot(rec, r.data || {}, { sock, notify: true });
    const ra = Number(r.headers?.['retry-after']);
    if (ra > 0 && rec.active) {
      rec.nextCheckAt = Math.max(Number(rec.nextCheckAt) || 0, Date.now() + ra * 1000);
      shop.saveOrder(rec);
    }
  } catch (e) {
    handleWatchError(rec, e, 'order');
  }
}

function applyTopupFields(rec, d) {
  if (d.status) rec.status = d.status;
  if (d.total_amount != null) rec.totalAmount = d.total_amount;
  if (d.service_fee != null) rec.serviceFee = d.service_fee;
  if (d.payment_fee != null) rec.paymentFee = d.payment_fee;
  if (d.payment_expires_at !== undefined) rec.expiresAt = d.payment_expires_at;
  if (d.paid_at !== undefined) rec.paidAt = d.paid_at;
  if (d.checkout_url !== undefined) rec.checkoutUrl = d.checkout_url;
  rec.lastSyncAt = Date.now();
  rec.hasQr = !!(d.qr && d.qr.value);
}

async function creditTopup(rec) {
  return shop.withUserLock(rec.userKey, async () => {
    const fresh = shop.getTopup(rec.reference) || rec;
    if (fresh.credited) return null;
    const res = shop.credit(fresh.userKey, fresh.amount, {
      type: 'topup',
      note: `Top up QRIS ${fresh.reference}`,
      ref: fresh.reference,
    });
    if (!res) return null;
    fresh.credited = true;
    fresh.creditedAt = Date.now();
    fresh.active = false;
    shop.saveTopup(fresh, { now: true });
    rec.credited = true;
    rec.creditedAt = fresh.creditedAt;
    rec.active = false;
    return res;
  });
}

async function applyTopupSnapshot(rec, d, { sock = null, notify = true } = {}) {
  applyTopupFields(rec, d);
  const now = Date.now();
  let credited = null;
  let noticePending = false;
  if (rec.status === 'paid' && !rec.credited) {
    credited = await creditTopup(rec);
  }
  if (rec.status === 'paid' && rec.credited && !rec.paidNotified) {
    if (notify && sock && rec.chatJid) {
      const u = shop.getUser(rec.userKey);
      const sent = await notifyUser(
        sock,
        rec.chatJid,
        `✅ *TOP UP BERHASIL*\nSaldo *${fmtRp(rec.amount)}* sudah masuk otomatis.\nSaldo kamu sekarang: *${fmtRp(u?.balance ?? credited?.balance ?? 0)}*`,
        {
          quickButtons: [
            qb(makeNav(rec.userKey, 'menu'), '🛒 Beli Nokos'),
            qb(makeNav(rec.userKey, 'wallet'), '👤 Saldo'),
          ],
        },
      );
      if (sent) rec.paidNotified = true;
      else noticePending = true;
    } else if (!notify) {
      rec.paidNotified = true; // sudah ditampilkan di kartu command
    }
  }
  if (notify && sock && rec.chatJid) {
    if (rec.status === 'pending' && !rec.qrSent && d.qr && d.qr.value) {
      await sendTopupQr(sock, rec.chatJid, null, rec.userKey, rec, d);
    } else if (['expired', 'failed'].includes(rec.status) && rec.statusNotified !== rec.status) {
      const sent = await notifyUser(
        sock,
        rec.chatJid,
        `⌛ *TOP UP ${rec.status === 'expired' ? 'KEDALUWARSA' : 'GAGAL'}*\nRef: ${rec.reference}\nSilakan buat top up baru lewat menu.`,
        { quickButtons: [qb(makeNav(rec.userKey, 'topup_menu'), '💰 Top Up'), qb(makeNav(rec.userKey, 'menu'), '🏠 Menu')] },
      );
      if (sent) rec.statusNotified = rec.status;
      else noticePending = true;
    } else if (rec.status === 'requires_review' && rec.statusNotified !== 'review') {
      const sent = await notifyUser(
        sock,
        rec.chatJid,
        `🔎 *TOP UP DIPERIKSA*\nRef: ${rec.reference}\nPembayaran sedang diverifikasi. Saldo masuk otomatis setelah terkonfirmasi.`,
        { quickButtons: [qb(makeNav(rec.userKey, 'topup_check', { ref: rec.reference }), '🔄 Cek Status')] },
      );
      if (sent) rec.statusNotified = 'review';
      else noticePending = true;
    }
  } else if (!notify && ['expired', 'failed'].includes(rec.status)) {
    rec.statusNotified = rec.status;
  } else if (!notify && rec.status === 'requires_review') {
    rec.statusNotified = 'review';
  }
  const terminal = ['paid', 'expired', 'failed'].includes(rec.status);
  const age = now - (rec.createdAt || now);
  const maxAge = Math.max(60000, Number(CFG().topupMaxAgeMs) || 86400000);
  rec.active = !terminal && age < maxAge;
  if (noticePending) rec.active = true;
  if (rec.active) {
    const spacing = Math.max(800, Number(CFG().pollSpacingMs) || 1500);
    const count = Math.max(1, shop.activeTopups().length);
    let base = rec.status === 'preparing' ? 3000 : 5000;
    if (age > 3600000) base = Math.max(base, 120000);
    else if (age > 600000) base = Math.max(base, 30000);
    rec.nextCheckAt = now + Math.max(base, count * spacing);
  } else {
    rec.nextCheckAt = 0;
  }
  shop.saveTopup(rec);
  return { credited };
}

async function pollTopup(rec, sock) {
  try {
    const r = await nk.getDeposit(rec.reference);
    await applyTopupSnapshot(rec, r.data || {}, { sock, notify: true });
    const ra = Number(r.headers?.['retry-after']);
    if (ra > 0 && rec.active) {
      rec.nextCheckAt = Math.max(Number(rec.nextCheckAt) || 0, Date.now() + ra * 1000);
      shop.saveTopup(rec);
    }
  } catch (e) {
    handleWatchError(rec, e, 'topup');
  }
}

function saveByKind(rec, kind, opts) {
  if (kind === 'topup') return shop.saveTopup(rec, opts);
  return shop.saveOrder(rec, opts);
}

function handleWatchError(rec, e, kind) {
  const now = Date.now();
  if (e?.status === 404 || e?.code === 'not_found') {
    rec.active = false;
    rec.nextCheckAt = 0;
    rec.lastError = e.code || 'not_found';
    saveByKind(rec, kind);
    return;
  }
  if (e?.status === 429 || e?.code === 'rate_limited' || e?.code === 'ingress_busy') {
    const ra = Math.min(180, Math.max(5, Number(e.retryAfter) || 10));
    watchPauseUntil = now + ra * 1000;
    rec.nextCheckAt = watchPauseUntil + Math.floor(Math.random() * 1500);
  } else if (e?.status === 401 || e?.status === 403) {
    watchPauseUntil = now + 60000;
    rec.nextCheckAt = now + 60000;
    console.error('[nokos] watcher auth error:', e.code || e.message);
  } else {
    const ra = Math.min(120, Math.max(0, Number(e?.retryAfter) || 0));
    rec.nextCheckAt = now + (ra ? ra * 1000 : 15000);
  }
  rec.lastError = e?.code || String(e?.message || e).slice(0, 80);
  saveByKind(rec, kind);
}

async function tick(sock) {
  if (!sock || ticking) return;
  const now = Date.now();
  if (now < watchPauseUntil) return;
  ticking = true;
  try {
    const spacing = Math.max(800, Number(CFG().pollSpacingMs) || 1500);
    const jobs = [];
    for (const t of shop.activeTopups()) {
      if ((Number(t.nextCheckAt) || 0) <= now) jobs.push({ type: 'topup', rec: t, due: Number(t.nextCheckAt) || 0, prio: t.status === 'preparing' ? 0 : 1 });
    }
    for (const o of shop.activeOrders()) {
      if ((Number(o.nextCheckAt) || 0) <= now) jobs.push({ type: 'order', rec: o, due: Number(o.nextCheckAt) || 0, prio: 2 });
    }
    jobs.sort((a, b) => a.prio - b.prio || a.due - b.due);
    for (const job of jobs) {
      if (Date.now() - lastPollAt < spacing) break;
      if (Date.now() < watchPauseUntil) break;
      lastPollAt = Date.now();
      if (job.type === 'topup') await pollTopup(job.rec, sock);
      else await pollOrder(job.rec, sock);
    }
  } catch (e) {
    console.error('[nokos] tick error:', e?.message || e);
  } finally {
    ticking = false;
  }
}

// ── Menu utama & navigasi katalog ───────────────────────────────────────────
async function sendMainMenu(ctx) {
  const key = shop.userKeyOf(ctx.senderJid);
  const user = shop.ensureUser(key, { jid: ctx.from, name: ctx.name });
  const activeOrders = shop.ordersOfUser(key).filter((o) => o.active !== false).length;
  const activeTop = shop.activeTopupFor(key);
  const lines = [
    '📱 *NOKOS PUSAT*',
    `Halo *${cut(ctx.name || shop.numberFromKey(key), 30)}* 👋`,
    '',
    `💰 Saldo kamu: *${fmtRp(user.balance)}*`,
  ];
  if (activeOrders) lines.push(`📦 Pesanan aktif: ${activeOrders}`);
  if (activeTop) lines.push('💳 Ada top up menunggu pembayaran');
  lines.push('', 'Pilih menu di bawah — semua proses otomatis.');
  const rows = [
    row(makeNav(key, 'services', { page: 1 }), '🛒 Beli Nokos', 'Pilih layanan, negara & harga'),
    row(makeNav(key, 'topup_menu'), '💰 Top Up Saldo', 'QRIS otomatis masuk saldo'),
    row(makeNav(key, 'orders'), '📦 Pesanan Saya', `${shop.ordersOfUser(key).length} pesanan`),
    row(makeNav(key, 'wallet'), '👤 Saldo & Riwayat', `Saldo ${fmtRp(user.balance)}`),
  ];
  if (ctx.isOwner) rows.push(row(makeNav(key, 'owner_home'), '👑 Panel Owner', 'Mutasi, user, pesanan, webhook'));
  await replyCard(ctx, lines.join('\n'), {
    sections: [{ title: '📱 MENU NOKOS', rows }],
    listTitle: '📋 Buka Menu',
  });
}

async function getServices(force = false) {
  return cached('services', async () => {
    const r = await nk.listServices({});
    return Array.isArray(r.data) ? r.data : [];
  }, force);
}

async function sendServicesPage(ctx, page = 1) {
  const key = shop.userKeyOf(ctx.senderJid);
  const list = (await getServices()).slice();
  if (!list.length) {
    await replyCard(ctx, '🛒 Belum ada layanan tersedia saat ini.', { quickButtons: [qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  list.sort((a, b) => Number(!!b.featured) - Number(!!a.featured) || String(a.name || '').localeCompare(String(b.name || '')));
  const per = 7;
  const total = Math.max(1, Math.ceil(list.length / per));
  const p = Math.max(1, Math.min(total, posInt(page) || 1));
  const items = list.slice((p - 1) * per, p * per);
  const user = shop.ensureUser(key, { jid: ctx.from, name: ctx.name });
  const rows = items.map((s) => row(
    makeNav(key, 'svc', { sid: s.id }),
    `🛒 ${s.name || s.id}`,
    `mulai ${fmtRp(buyerPrice(s.price))} • stok ${s.stock ?? '-'}`,
  ));
  if (p > 1) rows.push(row(makeNav(key, 'services', { page: p - 1 }), '⬅️ Sebelumnya', `Halaman ${p - 1}`));
  if (p < total) rows.push(row(makeNav(key, 'services', { page: p + 1 }), '➡️ Berikutnya', `Halaman ${p + 1}`));
  rows.push(row(makeNav(key, 'menu'), '🏠 Menu Utama', 'Kembali'));
  const text = [
    '🛒 *BELI NOKOS*',
    `💰 Saldo kamu: *${fmtRp(user.balance)}*`,
    '',
    `Pilih layanan (hal ${p}/${total}, ${list.length} layanan):`,
  ].join('\n');
  await replyCard(ctx, text, {
    sections: [{ title: `📚 Layanan ${p}/${total}`, rows: rows.slice(0, 10) }],
    listTitle: '📚 Pilih Layanan',
  });
}

function posInt(v) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).replace(/[.,\s]/g, '');
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

async function countriesOf(sid, provider, force = false) {
  return cached(`cty:${sid}:${provider}`, async () => {
    const r = await nk.listServiceCountries(sid, provider);
    return Array.isArray(r.data) ? r.data : [];
  }, force);
}
async function offersOf(sid, provider, country, force = false) {
  return cached(`off:${sid}:${provider}:${country}`, async () => {
    const r = await nk.listServiceOffers(sid, { provider, country_code: country });
    return Array.isArray(r.data) ? r.data : [];
  }, force);
}

async function sendCountriesPage(ctx, sid, page = 1) {
  const key = shop.userKeyOf(ctx.senderJid);
  const provider = providerForBuyer();
  let svc = null;
  try { svc = (await getServices()).find((s) => String(s.id) === String(sid) || String(s.slug || '') === String(sid)); } catch {}
  if (!svc) {
    await replyCard(ctx, '⌛ Layanan sudah tidak tersedia. Silakan pilih ulang.', { quickButtons: [qb(makeNav(key, 'services', { page: 1 }), '🛒 Beli Nokos'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  let list = [];
  try { list = await countriesOf(sid, provider); } catch (e) {
    await replyCard(ctx, buyerErrorText(e), { quickButtons: [qb(makeNav(key, 'services', { page: 1 }), '⬅️ Kembali'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  if (!list.length) {
    await replyCard(ctx, `🌍 Tidak ada negara tersedia untuk *${svc.name || sid}*.`, { quickButtons: [qb(makeNav(key, 'services', { page: 1 }), '⬅️ Kembali'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  list = list.slice().sort((a, b) => (Number(b.stock || 0) > 0 ? 1 : 0) - (Number(a.stock || 0) > 0 ? 1 : 0) || (a.price || 0) - (b.price || 0));
  const per = 6;
  const total = Math.max(1, Math.ceil(list.length / per));
  const p = Math.max(1, Math.min(total, posInt(page) || 1));
  const items = list.slice((p - 1) * per, p * per);
  const rows = items.map((c) => row(
    makeNav(key, 'offers', { sid, country: c.country_code, page: 1 }),
    `🌍 ${c.name || c.country_code}`,
    `${fmtRp(buyerPrice(c.price))} • stok ${c.stock ?? '-'}`,
  ));
  if (p > 1) rows.push(row(makeNav(key, 'countries', { sid, page: p - 1 }), '⬅️ Sebelumnya', `Halaman ${p - 1}`));
  if (p < total) rows.push(row(makeNav(key, 'countries', { sid, page: p + 1 }), '➡️ Berikutnya', `Halaman ${p + 1}`));
  rows.push(row(makeNav(key, 'services', { page: 1 }), '⬅️ Layanan Lain', 'Pilih layanan lain'));
  rows.push(row(makeNav(key, 'menu'), '🏠 Menu Utama', 'Kembali'));
  const text = [
    `🌍 *${svc.name || sid}*`,
    `Pilih negara (hal ${p}/${total}):`,
  ].join('\n');
  await replyCard(ctx, text, {
    sections: [{ title: `🌍 Negara ${p}/${total}`, rows: rows.slice(0, 10) }],
    listTitle: '🌍 Pilih Negara',
  });
}

async function sendOffersPage(ctx, sid, country, page = 1) {
  const key = shop.userKeyOf(ctx.senderJid);
  const provider = providerForBuyer();
  let svc = null;
  try { svc = (await getServices()).find((s) => String(s.id) === String(sid) || String(s.slug || '') === String(sid)); } catch {}
  let countryName = country;
  try {
    const cs = await countriesOf(sid, provider);
    const c = cs.find((x) => String(x.country_code) === String(country));
    if (c) countryName = c.name || country;
  } catch {}
  let list = [];
  try { list = await offersOf(sid, provider, country); } catch (e) {
    await replyCard(ctx, buyerErrorText(e), { quickButtons: [qb(makeNav(key, 'countries', { sid, page: 1 }), '⬅️ Kembali'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  if (!list.length) {
    await replyCard(ctx, '📡 Tidak ada server tersedia untuk negara ini. Coba negara lain.', { quickButtons: [qb(makeNav(key, 'countries', { sid, page: 1 }), '⬅️ Negara Lain'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  list = list.slice().sort((a, b) => Number(!!b.recommended) - Number(!!a.recommended) || (a.price || 0) - (b.price || 0));
  const per = 6;
  const total = Math.max(1, Math.ceil(list.length / per));
  const p = Math.max(1, Math.min(total, posInt(page) || 1));
  const items = list.slice((p - 1) * per, p * per);
  const rows = items.map((o) => row(
    makeNav(key, 'pick_offer', { sid, country, providerId: o.provider_id }),
    `📡 ${o.server_label || o.provider_id}${o.recommended ? ' ⭐' : ''}`,
    `${o.operator_name ? `${o.operator_name} • ` : ''}${fmtRp(buyerPrice(o.price))} • stok ${o.stock ?? '-'}`,
  ));
  if (p > 1) rows.push(row(makeNav(key, 'offers', { sid, country, page: p - 1 }), '⬅️ Sebelumnya', `Halaman ${p - 1}`));
  if (p < total) rows.push(row(makeNav(key, 'offers', { sid, country, page: p + 1 }), '➡️ Berikutnya', `Halaman ${p + 1}`));
  rows.push(row(makeNav(key, 'countries', { sid, page: 1 }), '⬅️ Negara Lain', 'Ganti negara'));
  rows.push(row(makeNav(key, 'menu'), '🏠 Menu Utama', 'Kembali'));
  const text = [
    `📡 *${svc?.name || sid}* — ${countryName}`,
    `Pilih server/harga (hal ${p}/${total}):`,
  ].join('\n');
  await replyCard(ctx, text, {
    sections: [{ title: `📡 Server ${p}/${total}`, rows: rows.slice(0, 10) }],
    listTitle: '📡 Pilih Harga',
  });
}

async function handlePickOffer(ctx, data) {
  const key = shop.userKeyOf(ctx.senderJid);
  const { sid, country, providerId } = data || {};
  const provider = providerForBuyer();
  let svc = null;
  try { svc = (await getServices()).find((s) => String(s.id) === String(sid) || String(s.slug || '') === String(sid)); } catch {}
  if (!svc) {
    await replyCard(ctx, '⌛ Layanan sudah tidak tersedia. Silakan pilih ulang.', { quickButtons: [qb(makeNav(key, 'services', { page: 1 }), '🛒 Beli Nokos'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  let offers = [];
  try { offers = await offersOf(sid, provider, country); } catch (e) {
    await replyCard(ctx, buyerErrorText(e), { quickButtons: [qb(makeNav(key, 'offers', { sid, country, page: 1 }), '⬅️ Kembali'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  let offer = offers.find((o) => String(o.provider_id) === String(providerId));
  if (!offer) {
    try {
      dropCache(`off:${sid}:${provider}:${country}`);
      offers = await offersOf(sid, provider, country, true);
      offer = offers.find((o) => String(o.provider_id) === String(providerId));
    } catch {}
  }
  if (!offer) {
    await replyCard(ctx, '⌛ Penawaran ini sudah berubah/tidak tersedia. Silakan pilih ulang harga.', { quickButtons: [qb(makeNav(key, 'offers', { sid, country, page: 1 }), '⬅️ Pilih Ulang'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  if (Number(offer.stock) <= 0) {
    await replyCard(ctx, '😕 Stok server ini sedang habis. Silakan pilih server lain.', { quickButtons: [qb(makeNav(key, 'offers', { sid, country, page: 1 }), '⬅️ Server Lain'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  let countryName = country;
  try {
    const cs = await countriesOf(sid, provider);
    const c = cs.find((x) => String(x.country_code) === String(country));
    if (c) countryName = c.name || country;
  } catch {}
  const price = buyerPrice(offer.price);
  const user = shop.ensureUser(key, { jid: ctx.from, name: ctx.name });
  const payload = {
    sid,
    country,
    countryName,
    provider,
    providerId: offer.provider_id,
    serverLabel: offer.server_label || offer.provider_id,
    operatorName: offer.operator_name || '',
    basePrice: offer.price,
    price,
    serviceName: svc.name || sid,
  };
  const token = makeNav(key, 'buy', payload, 5 * 60 * 1000);
  const enough = user.balance >= price;
  const lines = [
    '🛍️ *KONFIRMASI PEMBELIAN*',
    '',
    `Layanan: ${svc.name || sid}`,
    `Negara: ${countryName}`,
    `Server: ${offer.server_label || offer.provider_id}${offer.operator_name ? ` (${offer.operator_name})` : ''}`,
    `Harga: *${fmtRp(price)}*`,
    '',
    `💰 Saldo kamu: *${fmtRp(user.balance)}*`,
    enough ? `Sisa setelah beli: ${fmtRp(user.balance - price)}` : `😕 Saldo kurang ${fmtRp(price - user.balance)}`,
    '',
    enough ? 'Tekan *Beli Sekarang* untuk membeli. Saldo langsung dipotong dan OTP dikirim otomatis.' : 'Top up dulu supaya saldo cukup.',
  ];
  const buttons = enough
    ? [qb(token, '✅ Beli Sekarang'), qb(makeNav(key, 'menu'), '😕 Batal')]
    : [qb(makeNav(key, 'topup_menu'), '💰 Top Up Saldo'), qb(makeNav(key, 'menu'), '😕 Batal')];
  await replyCard(ctx, lines.join('\n'), { quickButtons: buttons });
}

async function handleBuy(ctx, data, key) {
  const meta = {
    userKey: key,
    chatJid: ctx.from,
    sid: data.sid,
    country: data.country,
    countryName: data.countryName,
    provider: data.provider || providerForBuyer(),
    providerId: data.providerId,
    serverLabel: data.serverLabel,
    operatorName: data.operatorName,
    basePrice: data.basePrice,
    price: data.price,
    serviceName: data.serviceName,
  };
  const res = await shop.withUserLock(key, async () => {
    const user = shop.ensureUser(key, { jid: ctx.from, name: ctx.name });
    if (user.balance < meta.price) return { err: 'balance' };
    const maxActive = Math.max(1, Number(CFG().maxActiveOrdersPerUser) || 5);
    const activeCount = shop.ordersOfUser(key).filter((o) => o.active !== false).length;
    if (activeCount >= maxActive) return { err: 'maxactive', maxActive };
    const idemKey = nk.newIdem('order');
    let r;
    try {
      r = await nk.createOrder({
        service_id: meta.sid,
        provider: meta.provider,
        country_code: meta.country,
        provider_id: meta.providerId,
        quoted_price: meta.basePrice,
      }, idemKey);
    } catch (e) {
      if (isAmbiguousError(e)) {
        const rtoken = shop.newId('rc');
        const hold = shop.debit(key, meta.price, { type: 'hold', note: `Tahan saldo ${meta.serviceName}`, ref: rtoken });
        if (!hold) return { err: 'balance' };
        shop.saveRecovery({
          token: rtoken,
          type: 'order',
          userKey: key,
          chatJid: ctx.from,
          payload: {
            service_id: meta.sid,
            provider: meta.provider,
            country_code: meta.country,
            provider_id: meta.providerId,
            quoted_price: meta.basePrice,
          },
          idemKey,
          price: meta.price,
          basePrice: meta.basePrice,
          sid: meta.sid,
          country: meta.country,
          countryName: meta.countryName,
          provider: meta.provider,
          providerId: meta.providerId,
          serverLabel: meta.serverLabel,
          operatorName: meta.operatorName,
          serviceName: meta.serviceName,
          createdAt: Date.now(),
        });
        return { err: 'uncertain', e, rtoken, balance: hold.balance };
      }
      return { err: 'api', e };
    }
    const o = r.data || {};
    if (!o.id) {
      // Respons aneh: anggap belum pasti agar tidak menghilangkan saldo user.
      const rtoken = shop.newId('rc');
      const hold = shop.debit(key, meta.price, { type: 'hold', note: `Tahan saldo ${meta.serviceName}`, ref: rtoken });
      if (!hold) return { err: 'balance' };
      shop.saveRecovery({
        token: rtoken, type: 'order', userKey: key, chatJid: ctx.from,
        payload: { service_id: meta.sid, provider: meta.provider, country_code: meta.country, provider_id: meta.providerId, quoted_price: meta.basePrice },
        idemKey, price: meta.price, basePrice: meta.basePrice, sid: meta.sid, country: meta.country,
        countryName: meta.countryName, provider: meta.provider, providerId: meta.providerId,
        serverLabel: meta.serverLabel, operatorName: meta.operatorName, serviceName: meta.serviceName, createdAt: Date.now(),
      });
      return { err: 'uncertain', rtoken, balance: hold.balance };
    }
    const debit = shop.debit(key, meta.price, {
      type: 'purchase',
      note: `${meta.serviceName} ${meta.countryName || meta.country}`,
      ref: o.id,
    });
    if (!debit) return { err: 'balance' };
    const rec = buildOrderRec(o, meta);
    shop.saveOrder(rec, { now: true });
    return { ok: true, rec, balance: debit.balance, order: o };
  });

  if (res.err === 'balance') {
    const user = shop.getUser(key);
    await replyCard(ctx, `😕 Saldo kamu kurang.\nSaldo sekarang: *${fmtRp(user?.balance || 0)}*\nHarga: *${fmtRp(meta.price)}*\n\nTop up dulu ya.`, { quickButtons: [qb(makeNav(key, 'topup_menu'), '💰 Top Up Saldo'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  if (res.err === 'maxactive') {
    await replyCard(ctx, `💡 Kamu punya terlalu banyak pesanan aktif (maks ${res.maxActive}). Selesaikan/batalkan pesanan lama dulu ya.`, { quickButtons: [qb(makeNav(key, 'orders'), '📦 Pesanan Saya'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  if (res.err === 'uncertain') {
    const token = makeNav(key, 'recovery', { rtoken: res.rtoken });
    await replyCard(ctx,
      `⏳ *Status pembelian belum pasti*\n\nSaldo *${fmtRp(meta.price)}* ditahan sementara supaya tidak terpakai ganda.\nTekan *Cek Status* untuk memulihkan pesanan tanpa membeli ulang. Jangan membuat pesanan baru untuk layanan yang sama dulu.`,
      { quickButtons: [qb(token, '🔄 Cek Status'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  if (res.err === 'api') {
    const e = res.e;
    if (['price_changed', 'offer_unavailable', 'service_unavailable'].includes(e?.code)) {
      dropCache(`off:${meta.sid}:${meta.provider}:`);
    }
    await replyCard(ctx, buyerErrorText(e), { quickButtons: [qb(makeNav(key, 'services', { page: 1 }), '🛒 Pilih Ulang'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  // Sukses
  await sendOrderCard(ctx, res.rec, '✅ *PEMBELIAN BERHASIL*');
}

async function handleOrderRecovery(ctx, rtoken, key) {
  const lockTag = `recovery:${rtoken}`;
  if (inFlight.has(lockTag)) {
    await replyCard(ctx, '⏳ Sedang mengecek status, tunggu sebentar...', { quickButtons: [qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  inFlight.add(lockTag);
  try {
    const rec = shop.getRecovery(rtoken);
    if (!rec || rec.userKey !== key) {
      await replyCard(ctx, '⌛ Sesi pemulihan sudah selesai/tidak ditemukan. Cek Pesanan Saya.', { quickButtons: [qb(makeNav(key, 'orders'), '📦 Pesanan Saya'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
      return;
    }
    const res = await shop.withUserLock(key, async () => {
      const fresh = shop.getRecovery(rtoken);
      if (!fresh || fresh.userKey !== key) return { gone: true };
      try {
        const r = await nk.createOrder(fresh.payload, fresh.idemKey);
        const o = r.data || {};
        if (!o.id) return { ambiguous: true };
        shop.reclassify(key, rtoken, {
          type: 'purchase',
          note: `${fresh.serviceName} ${fresh.countryName || fresh.country}`,
          ref: o.id,
        });
        shop.delRecovery(rtoken);
        const orderRec = buildOrderRec(o, {
          userKey: key,
          chatJid: ctx.from,
          sid: fresh.sid,
          country: fresh.country,
          countryName: fresh.countryName,
          provider: fresh.provider,
          providerId: fresh.providerId,
          serverLabel: fresh.serverLabel,
          operatorName: fresh.operatorName,
          basePrice: fresh.basePrice,
          price: fresh.price,
          serviceName: fresh.serviceName,
        });
        shop.saveOrder(orderRec, { now: true });
        return { ok: true, rec: orderRec };
      } catch (e) {
        if (isAmbiguousError(e)) return { ambiguous: true };
        const refund = shop.credit(key, fresh.price, {
          type: 'refund_hold',
          note: `Saldo tahan ${fresh.serviceName} dikembalikan`,
          ref: rtoken,
        });
        shop.delRecovery(rtoken);
        return { failed: true, e, balance: refund?.balance, amount: fresh.price };
      }
    });
    if (res.gone) {
      await replyCard(ctx, '⌛ Sesi pemulihan sudah selesai.', { quickButtons: [qb(makeNav(key, 'orders'), '📦 Pesanan Saya'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    } else if (res.ok) {
      await sendOrderCard(ctx, res.rec, '✅ *PESANAN BERHASIL DIPULIHKAN*');
    } else if (res.ambiguous) {
      const token = makeNav(key, 'recovery', { rtoken });
      await replyCard(ctx, '⏳ Status masih belum pasti. Tunggu sebentar lalu tekan Cek Status lagi (jangan beli ulang).', { quickButtons: [qb(token, '🔄 Cek Status'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    } else {
      await replyCard(ctx, `${buyerErrorText(res.e)}\n\nSaldo tahan *${fmtRp(res.amount || 0)}* sudah dikembalikan.\nSaldo kamu: *${fmtRp(res.balance ?? shop.getUser(key)?.balance ?? 0)}*`, { quickButtons: [qb(makeNav(key, 'menu'), '🏠 Menu')] });
    }
  } finally {
    inFlight.delete(lockTag);
  }
}

async function sendOrdersList(ctx) {
  const key = shop.userKeyOf(ctx.senderJid);
  const user = shop.ensureUser(key, { jid: ctx.from, name: ctx.name });
  const list = shop.ordersOfUser(key);
  if (!list.length) {
    await replyCard(ctx, `📦 *PESANAN SAYA*\n\nBelum ada pesanan.\n💰 Saldo kamu: *${fmtRp(user.balance)}*`, { quickButtons: [qb(makeNav(key, 'services', { page: 1 }), '🛒 Beli Nokos'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  const rows = list.slice(0, 8).map((o) => row(
    makeNav(key, 'order', { id: o.id }),
    `${o.serviceName || 'Pesanan'} • ${o.number || o.status}`,
    `${statusLabel(o.status)} • ${fmtRp(o.price)} • ${o.number || '-'}`,
  ));
  rows.push(row(makeNav(key, 'menu'), '🏠 Menu Utama', 'Kembali'));
  const text = [
    '📦 *PESANAN SAYA*',
    `💰 Saldo kamu: *${fmtRp(user.balance)}*`,
    '',
    'Pilih pesanan untuk detail / cek OTP:',
  ].join('\n');
  await replyCard(ctx, text, { sections: [{ title: '📦 Pesanan', rows: rows.slice(0, 10) }], listTitle: '📦 Pilih Pesanan' });
}

async function handleOrderDetail(ctx, id, key) {
  const rec = shop.getOrder(id);
  if (!rec || rec.userKey !== key) {
    await replyCard(ctx, '⌛ Pesanan tidak ditemukan.', { quickButtons: [qb(makeNav(key, 'orders'), '📦 Pesanan Saya'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  let note = '';
  if (canManualCheck(key, `order:${id}`, 2000)) {
    try {
      const r = await nk.getOrder(id);
      await applyOrderSnapshot(rec, r.data || {}, { sock: null, notify: false });
    } catch (e) {
      note = `💡 ${buyerErrorText(e).replace(/^😕 /, '')}`;
    }
  }
  await sendOrderCard(ctx, rec, note);
}

async function handleCancelAsk(ctx, id, key) {
  const rec = shop.getOrder(id);
  if (!rec || rec.userKey !== key) {
    await replyCard(ctx, '⌛ Pesanan tidak ditemukan.', { quickButtons: [qb(makeNav(key, 'orders'), '📦 Pesanan Saya')] });
    return;
  }
  if (!['pending', 'awaiting_otp'].includes(rec.status) || rec.canCancel === false) {
    await sendOrderCard(ctx, rec);
    return;
  }
  const tokenYes = makeNav(key, 'cancel_do', { id }, 2 * 60 * 1000);
  const tokenNo = makeNav(key, 'order', { id });
  await replyCard(ctx,
    `❓ *Batalkan pesanan ini?*\n\nLayanan: ${rec.serviceName}\nNomor: ${rec.number || '-'}\nHarga: ${fmtRp(rec.price)}\n\nJika belum ada SMS masuk dan pembatalan berhasil, saldo dikembalikan otomatis.`,
    { quickButtons: [qb(tokenYes, '✅ Ya, Batalkan'), qb(tokenNo, '↩️ Tidak')] });
}

async function handleCancelDo(ctx, id, key) {
  const rec = shop.getOrder(id);
  if (!rec || rec.userKey !== key) {
    await replyCard(ctx, '⌛ Pesanan tidak ditemukan.', { quickButtons: [qb(makeNav(key, 'orders'), '📦 Pesanan Saya')] });
    return;
  }
  const tag = `cancel:${id}`;
  if (inFlight.has(tag)) {
    await replyCard(ctx, '⏳ Permintaan batal sedang diproses...', { quickButtons: [qb(makeNav(key, 'order', { id }), '🔄 Cek Status')] });
    return;
  }
  inFlight.add(tag);
  try {
    const r = await nk.cancelOrder(id);
    await applyOrderSnapshot(rec, r.data || {}, { sock: null, notify: false });
    await sendOrderCard(ctx, rec, '🚫 *PERMINTAAN PEMBATALAN DIKIRIM*');
  } catch (e) {
    const token = makeNav(key, 'order', { id });
    await replyCard(ctx, buyerErrorText(e), { quickButtons: [qb(token, '🔄 Cek Status'), qb(makeNav(key, 'orders'), '📦 Pesanan Saya')] });
  } finally {
    inFlight.delete(tag);
  }
}

async function handleOtpNext(ctx, id, key) {
  const rec = shop.getOrder(id);
  if (!rec || rec.userKey !== key) {
    await replyCard(ctx, '⌛ Pesanan tidak ditemukan.', { quickButtons: [qb(makeNav(key, 'orders'), '📦 Pesanan Saya')] });
    return;
  }
  if (!rec.canRequestNextOtp) {
    await sendOrderCard(ctx, rec);
    return;
  }
  const tag = `otpnext:${id}`;
  if (inFlight.has(tag)) {
    await replyCard(ctx, '⏳ Permintaan OTP baru sedang diproses...', { quickButtons: [qb(makeNav(key, 'order', { id }), '🔄 Cek Status')] });
    return;
  }
  inFlight.add(tag);
  try {
    const r = await nk.requestNextOtp(id);
    await applyOrderSnapshot(rec, r.data || {}, { sock: null, notify: false });
    await sendOrderCard(ctx, rec, '📩 *PERMINTAAN OTP BERIKUTNYA DIKIRIM*\nMinta SMS lagi di aplikasi tujuan. OTP baru akan dikirim otomatis ke chat ini.');
  } catch (e) {
    await replyCard(ctx, buyerErrorText(e), { quickButtons: [qb(makeNav(key, 'order', { id }), '🔄 Cek Status')] });
  } finally {
    inFlight.delete(tag);
  }
}

async function sendWallet(ctx) {
  const key = shop.userKeyOf(ctx.senderJid);
  const user = shop.ensureUser(key, { jid: ctx.from, name: ctx.name });
  const txs = (user.ledger || []).slice(0, 6);
  const lines = [
    '👤 *SALDO & RIWAYAT*',
    '',
    `💰 Saldo: *${fmtRp(user.balance)}*`,
    '',
  ];
  if (txs.length) {
    lines.push('*Riwayat terakhir:*');
    for (const tx of txs) lines.push(ledgerLine(tx));
  } else {
    lines.push('Belum ada riwayat transaksi.');
  }
  await replyCard(ctx, lines.join('\n'), {
    quickButtons: [
      qb(makeNav(key, 'topup_menu'), '💰 Top Up'),
      qb(makeNav(key, 'orders'), '📦 Pesanan'),
      qb(makeNav(key, 'menu'), '🏠 Menu'),
    ],
  });
}

// ── Top up QRIS ─────────────────────────────────────────────────────────────
async function sendTopupMenu(ctx) {
  const key = shop.userKeyOf(ctx.senderJid);
  const user = shop.ensureUser(key, { jid: ctx.from, name: ctx.name });
  const active = shop.activeTopupFor(key);
  if (active) {
    await replyCard(ctx, topupText(active), { quickButtons: topupButtons(key, active.reference) });
    return;
  }
  const amounts = Array.isArray(CFG().topupAmounts) && CFG().topupAmounts.length
    ? CFG().topupAmounts
    : [5000, 10000, 20000, 25000, 50000, 100000, 200000, 500000];
  const rows = amounts.slice(0, 9).map((a) => row(
    makeNav(key, 'topup_nominal', { amount: Number(a) }),
    `💳 ${fmtRp(a)}`,
    `Saldo masuk ${fmtRp(a)} via QRIS`,
  ));
  rows.push(row(makeNav(key, 'menu'), '🏠 Menu Utama', 'Kembali'));
  const text = [
    '💰 *TOP UP SALDO*',
    `Saldo kamu sekarang: *${fmtRp(user.balance)}*`,
    '',
    'Pilih nominal. QRIS otomatis dibuat, saldo masuk otomatis setelah dibayar.',
    `_Nominal lain: ${P}nokostopup <nominal>_`,
  ].join('\n');
  await replyCard(ctx, text, { sections: [{ title: '💳 Pilih Nominal', rows: rows.slice(0, 10) }], listTitle: '💳 Pilih Nominal' });
}

async function handleTopupNominal(ctx, amountRaw, key) {
  const amount = posInt(amountRaw);
  if (!amount || amount < MIN_TOPUP || amount > MAX_TOPUP) {
    await replyCard(ctx, `😕 Nominal tidak valid. Minimal ${fmtRp(MIN_TOPUP)}, maksimal ${fmtRp(MAX_TOPUP)}.`, { quickButtons: [qb(makeNav(key, 'topup_menu'), '💰 Pilih Nominal'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  const active = shop.activeTopupFor(key);
  if (active) {
    await replyCard(ctx, topupText(active), { quickButtons: topupButtons(key, active.reference) });
    return;
  }
  let q;
  try {
    const r = await nk.quoteDeposit(amount);
    q = r.data || {};
  } catch (e) {
    await replyCard(ctx, buyerErrorText(e), { quickButtons: [qb(makeNav(key, 'topup_menu'), '💰 Pilih Nominal'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  const token = makeNav(key, 'topup_confirm', {
    amount: q.amount ?? amount,
    quote: {
      amount: q.amount ?? amount,
      quote_id: q.quote_id,
      total_amount: q.total_amount,
      service_fee: q.service_fee,
      payment_fee: q.payment_fee,
    },
  }, 5 * 60 * 1000);
  const lines = [
    '💳 *KONFIRMASI TOP UP*',
    '',
    `Saldo masuk: *${fmtRp(q.amount)}*`,
    `Biaya layanan: ${fmtRp(q.service_fee)}`,
    `Biaya pembayaran: ${fmtRp(q.payment_fee)}`,
    `*Total bayar: ${fmtRp(q.total_amount)}*`,
    '',
    'Tekan Lanjut Bayar untuk membuat QRIS.',
  ];
  await replyCard(ctx, lines.join('\n'), {
    quickButtons: [qb(token, '✅ Lanjut Bayar'), qb(makeNav(key, 'menu'), '😕 Batal')],
  });
}

function saveDepositRec(ctx, key, idemKey, amount, quote, d, headers) {
  const now = Date.now();
  const ref = d.reference || (headers?.location ? String(headers.location).split('/').filter(Boolean).pop() : '');
  if (!ref) return null;
  const rec = {
    reference: ref,
    userKey: key,
    chatJid: ctx.from,
    amount: quote.amount ?? amount,
    totalAmount: d.total_amount ?? quote.total_amount ?? quote.amount ?? amount,
    serviceFee: d.service_fee ?? quote.service_fee ?? 0,
    paymentFee: d.payment_fee ?? quote.payment_fee ?? 0,
    status: d.status || 'preparing',
    createdAt: Date.parse(d.created_at) || now,
    expiresAt: d.payment_expires_at || null,
    paidAt: d.paid_at || null,
    checkoutUrl: d.checkout_url || null,
    idemKey,
    qrSent: false,
    credited: false,
    active: true,
    statusNotified: '',
    nextCheckAt: now + 3000,
    lastSyncAt: now,
  };
  shop.saveTopup(rec, { now: true });
  return rec;
}

async function handleTopupCreate(ctx, data, key) {
  const quote = data?.quote;
  if (!quote || !quote.quote_id) {
    await replyCard(ctx, '⌛ Sesi top up sudah tidak berlaku. Silakan pilih nominal ulang.', { quickButtons: [qb(makeNav(key, 'topup_menu'), '💰 Pilih Nominal')] });
    return;
  }
  const res = await shop.withUserLock(key, async () => {
    const existing = shop.activeTopupFor(key);
    if (existing) return { existing };
    const idemKey = nk.newIdem('deposit');
    let r;
    try {
      r = await nk.createDeposit({ amount: quote.amount, quote_id: quote.quote_id }, idemKey);
    } catch (e) {
      if (isAmbiguousError(e)) {
        const rtoken = shop.newId('trc');
        shop.saveRecovery({
          token: rtoken,
          type: 'deposit',
          userKey: key,
          chatJid: ctx.from,
          payload: { amount: quote.amount, quote_id: quote.quote_id },
          idemKey,
          amount: quote.amount,
          quote,
          createdAt: Date.now(),
        });
        return { err: 'uncertain', e, rtoken };
      }
      return { err: 'api', e };
    }
    const d = r.data || {};
    const rec = saveDepositRec(ctx, key, idemKey, quote.amount, quote, d, r.headers);
    if (!rec) return { err: 'api', e: new nk.NokosError('Referensi deposit tidak tersedia', { code: 'bad_response' }) };
    rec._initialDeposit = d;
    rec._retryAfter = Number(r.headers?.['retry-after']) || 0;
    return { ok: true, rec, d };
  });

  if (res.existing) {
    await replyCard(ctx, topupText(res.existing), { quickButtons: topupButtons(key, res.existing.reference) });
    return;
  }
  if (res.err === 'uncertain') {
    const token = makeNav(key, 'topup_recovery', { rtoken: res.rtoken });
    await replyCard(ctx, '⏳ *Status pembuatan QRIS belum pasti*\n\nTekan Cek Status untuk memulihkan tagihan yang sama tanpa membuat tagihan ganda.', { quickButtons: [qb(token, '🔄 Cek Status'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  if (res.err === 'api') {
    if (['quote_changed', 'deposit_quote_changed'].includes(res.e?.code)) {
      await replyCard(ctx, buyerErrorText(res.e), { quickButtons: [qb(makeNav(key, 'topup_menu'), '💰 Pilih Ulang'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    } else {
      await replyCard(ctx, buyerErrorText(res.e), { quickButtons: [qb(makeNav(key, 'topup_menu'), '💰 Pilih Nominal'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    }
    return;
  }
  const rec = res.rec;
  const d = res.d || {};
  if (rec._retryAfter) rec.nextCheckAt = Date.now() + Math.max(3, Math.min(10, rec._retryAfter)) * 1000;
  delete rec._initialDeposit;
  delete rec._retryAfter;
  shop.saveTopup(rec);
  if (d.qr && d.qr.value) {
    await sendTopupQr(ctx.sock, ctx.from, ctx.msg, key, rec, d);
  } else {
    await replyCard(ctx, topupText(rec, d), { quickButtons: topupButtons(key, rec.reference) });
  }
}

async function handleTopupCheck(ctx, ref, key) {
  const rec = shop.getTopup(ref);
  if (!rec || rec.userKey !== key) {
    await replyCard(ctx, '⌛ Tagihan tidak ditemukan.', { quickButtons: [qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  let d = null;
  if (canManualCheck(key, `topup:${ref}`, 2000)) {
    try {
      const r = await nk.getDeposit(ref);
      d = r.data || {};
      await applyTopupSnapshot(rec, d, { sock: null, notify: false });
    } catch (e) {
      await replyCard(ctx, buyerErrorText(e), { quickButtons: topupButtons(key, ref) });
      return;
    }
  }
  if (rec.status === 'pending' && d && d.qr && d.qr.value && !rec.qrSent) {
    await sendTopupQr(ctx.sock, ctx.from, ctx.msg, key, rec, d);
    return;
  }
  await replyCard(ctx, topupText(rec, d || {}), { quickButtons: topupButtons(key, ref) });
}

async function handleTopupQr(ctx, ref, key) {
  const rec = shop.getTopup(ref);
  if (!rec || rec.userKey !== key) {
    await replyCard(ctx, '⌛ Tagihan tidak ditemukan.', { quickButtons: [qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  try {
    const r = await nk.getDeposit(ref);
    const d = r.data || {};
    await applyTopupSnapshot(rec, d, { sock: null, notify: false });
    if (rec.status === 'pending' && d.qr && d.qr.value) {
      rec.qrSent = false; // paksa kirim ulang QR
      await sendTopupQr(ctx.sock, ctx.from, ctx.msg, key, rec, d);
    } else {
      await replyCard(ctx, topupText(rec, d), { quickButtons: topupButtons(key, ref) });
    }
  } catch (e) {
    await replyCard(ctx, buyerErrorText(e), { quickButtons: topupButtons(key, ref) });
  }
}

async function handleTopupRecovery(ctx, rtoken, key) {
  const tag = `trec:${rtoken}`;
  if (inFlight.has(tag)) {
    await replyCard(ctx, '⏳ Sedang mengecek tagihan, tunggu sebentar...', { quickButtons: [qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  inFlight.add(tag);
  try {
    const rec = shop.getRecovery(rtoken);
    if (!rec || rec.userKey !== key || rec.type !== 'deposit') {
      await replyCard(ctx, '⌛ Sesi sudah selesai/tidak ditemukan.', { quickButtons: [qb(makeNav(key, 'menu'), '🏠 Menu')] });
      return;
    }
    const res = await shop.withUserLock(key, async () => {
      const fresh = shop.getRecovery(rtoken);
      if (!fresh || fresh.userKey !== key) return { gone: true };
      try {
        const r = await nk.createDeposit(fresh.payload, fresh.idemKey);
        const d = r.data || {};
        const t = saveDepositRec(ctx, key, fresh.idemKey, fresh.amount, fresh.quote || { amount: fresh.amount }, d, r.headers);
        if (!t) return { ambiguous: true };
        t.nextCheckAt = Date.now() + Math.max(3, Number(r.headers?.['retry-after']) || 3) * 1000;
        shop.saveTopup(t);
        shop.delRecovery(rtoken);
        return { ok: true, rec: t, d };
      } catch (e) {
        if (isAmbiguousError(e)) return { ambiguous: true };
        shop.delRecovery(rtoken);
        return { failed: true, e };
      }
    });
    if (res.gone) {
      await replyCard(ctx, '⌛ Sesi sudah selesai.', { quickButtons: [qb(makeNav(key, 'menu'), '🏠 Menu')] });
    } else if (res.ok) {
      if (res.d?.qr?.value) await sendTopupQr(ctx.sock, ctx.from, ctx.msg, key, res.rec, res.d);
      else await replyCard(ctx, topupText(res.rec, res.d || {}), { quickButtons: topupButtons(key, res.rec.reference) });
    } else if (res.ambiguous) {
      const token = makeNav(key, 'topup_recovery', { rtoken });
      await replyCard(ctx, '⏳ Status masih belum pasti. Tunggu sebentar lalu tekan Cek Status lagi.', { quickButtons: [qb(token, '🔄 Cek Status'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    } else {
      await replyCard(ctx, buyerErrorText(res.e), { quickButtons: [qb(makeNav(key, 'topup_menu'), '💰 Top Up Lagi'), qb(makeNav(key, 'menu'), '🏠 Menu')] });
    }
  } finally {
    inFlight.delete(tag);
  }
}

async function handleCustomTopup(ctx, args) {
  const key = shop.userKeyOf(ctx.senderJid);
  const amount = parseNominal(args?.[0]);
  if (!amount) {
    await replyCard(ctx, `Format: ${P}nokostopup <nominal>\nContoh: ${P}nokostopup 50000 atau ${P}nokostopup 50rb\nMinimal ${fmtRp(MIN_TOPUP)}, maksimal ${fmtRp(MAX_TOPUP)}.`, { quickButtons: [qb(makeNav(key, 'topup_menu'), '💰 Pilih Nominal')] });
    return;
  }
  await handleTopupNominal(ctx, amount, key);
}

// ── Panel owner (khusus owner, tetap hanya di PM) ───────────────────────────
async function sendOwnerHome(ctx) {
  if (!ctx.isOwner) return replyCard(ctx, '😕 Panel ini khusus owner.', { quickButtons: [] });
  const key = shop.userKeyOf(ctx.senderJid);
  let apiBal = null;
  let apiErr = '';
  try {
    const w = await nk.getWallet();
    apiBal = w.data?.balance;
  } catch (e) { apiErr = e?.code || e?.message || 'error'; }
  const users = shop.allUsers();
  const totalUserBal = users.reduce((s, u) => s + (Number(u.balance) || 0), 0);
  const activeOrders = shop.activeOrders().length;
  const activeTopups = shop.activeTopups().length;
  const lines = [
    '👑 *PANEL OWNER NOKOS*',
    '',
    apiBal != null ? `💰 Saldo API Nokos: *${fmtRp(apiBal)}*` : `💡 Saldo API: ${cut(apiErr, 60)}`,
    `👥 User bot: *${users.length}* • Total saldo user: *${fmtRp(totalUserBal)}*`,
    `📦 Pesanan aktif: *${activeOrders}* • Top up aktif: *${activeTopups}*`,
    '',
    'Pilih menu owner:',
  ];
  const rows = [
    row(makeNav(key, 'owner_wallet'), '💰 Saldo API', 'Saldo akun Nokos Pusat'),
    row(makeNav(key, 'owner_mut', { page: 1 }), '📊 Mutasi API', 'Mutasi saldo akun Nokos'),
    row(makeNav(key, 'owner_apiorders', { page: 1 }), '🧾 Riwayat API', 'Pesanan di akun Nokos'),
    row(makeNav(key, 'owner_orders', { page: 1 }), '📦 Pesanan Bot', 'Semua pesanan pembeli'),
    row(makeNav(key, 'owner_users', { page: 1 }), '👥 User & Saldo', 'Daftar saldo pembeli'),
    row(makeNav(key, 'owner_webhook'), '🔗 Webhook', 'Konfigurasi & tes webhook'),
    row(makeNav(key, 'owner_deposit'), '💳 Deposit API', 'Top up saldo API Nokos'),
  ];
  await replyCard(ctx, lines.join('\n'), {
    sections: [{ title: '👑 MENU OWNER', rows }],
    listTitle: '👑 Buka Panel Owner',
  });
}

function ownerPageButtons(key, kind, page, totalPages, backKind = 'owner_home') {
  const buttons = [];
  if (page > 1) buttons.push(qb(makeNav(key, kind, { page: page - 1 }), '⬅️ Sebelumnya'));
  if (page < totalPages) buttons.push(qb(makeNav(key, kind, { page: page + 1 }), '➡️ Berikutnya'));
  buttons.push(qb(makeNav(key, backKind), '🏠 Panel'));
  return buttons.slice(0, 3);
}

async function handleOwnerNav(ctx, n) {
  const key = shop.userKeyOf(ctx.senderJid);
  if (!ctx.isOwner) {
    await replyCard(ctx, '😕 Panel ini khusus owner.', { quickButtons: [qb(makeNav(key, 'menu'), '🏠 Menu')] });
    return;
  }
  switch (n.kind) {
    case 'owner_home': return sendOwnerHome(ctx);
    case 'owner_wallet': {
      try {
        const w = await nk.getWallet();
        await replyCard(ctx, `💰 *SALDO API NOKOS*\n\nSaldo: *${fmtRp(w.data?.balance)}* ${w.data?.currency || 'IDR'}\n\nTop up saldo API: ${P}nokosdeposit <nominal>`, { quickButtons: [qb(makeNav(key, 'owner_home'), '🏠 Panel'), qb(makeNav(key, 'owner_mut', { page: 1 }), '📊 Mutasi')] });
      } catch (e) {
        await replyCard(ctx, nk.errorText(e), { quickButtons: [qb(makeNav(key, 'owner_home'), '🏠 Panel')] });
      }
      return;
    }
    case 'owner_mut': {
      const page = Math.max(1, posInt(n.data?.page) || 1);
      try {
        const r = await nk.listWalletTransactions({ page, limit: 5 });
        const list = Array.isArray(r.data) ? r.data : [];
        const meta = r.meta || {};
        const lines = [`📊 *MUTASI SALDO API* (hal ${meta.page || page}/${meta.total_pages || 1})`];
        if (meta.summary) lines.push(`Masuk: ${fmtRp(meta.summary.incoming)} • Keluar: ${fmtRp(meta.summary.outgoing)}`);
        if (!list.length) lines.push('', 'Tidak ada mutasi.');
        for (const t of list) {
          const sign = Number(t.amount) >= 0 ? '+' : '-';
          lines.push('', `• ${statusLabel(t.type)} *${sign}${fmtRp(Math.abs(t.amount))}*`);
          lines.push(`  Saldo ${fmtRp(t.balance_before)} → ${fmtRp(t.balance_after)}`);
          lines.push(`  ${fmtDate(t.created_at)}${t.reference ? ` • ${t.reference}` : ''}${t.note ? `\n  ${cut(t.note, 80)}` : ''}`);
        }
        await replyCard(ctx, lines.join('\n'), { quickButtons: ownerPageButtons(key, 'owner_mut', page, Math.max(1, meta.total_pages || 1)) });
      } catch (e) {
        await replyCard(ctx, nk.errorText(e), { quickButtons: [qb(makeNav(key, 'owner_home'), '🏠 Panel')] });
      }
      return;
    }
    case 'owner_apiorders': {
      const page = Math.max(1, posInt(n.data?.page) || 1);
      try {
        const r = await nk.listOrders({ page, limit: 5 });
        const list = Array.isArray(r.data) ? r.data : [];
        const meta = r.meta || {};
        const lines = [`🧾 *RIWAYAT PESANAN API* (hal ${meta.page || page}/${meta.total_pages || 1}, total ${meta.total ?? list.length})`];
        if (!list.length) lines.push('', 'Belum ada pesanan di akun API.');
        for (const o of list) {
          lines.push('', `• \`${o.id}\` — ${statusLabel(o.status)}`);
          lines.push(`  ${o.service?.name || '-'} • ${o.number || '-'} • ${fmtRp(o.price)}${o.otp?.code ? ` • OTP ${o.otp.code}` : ''}`);
          lines.push(`  ${fmtDate(o.created_at)}`);
        }
        await replyCard(ctx, lines.join('\n'), { quickButtons: ownerPageButtons(key, 'owner_apiorders', page, Math.max(1, meta.total_pages || 1)) });
      } catch (e) {
        await replyCard(ctx, nk.errorText(e), { quickButtons: [qb(makeNav(key, 'owner_home'), '🏠 Panel')] });
      }
      return;
    }
    case 'owner_orders': {
      const page = Math.max(1, posInt(n.data?.page) || 1);
      const per = 5;
      const all = shop.allOrders();
      const totalPages = Math.max(1, Math.ceil(all.length / per));
      const p = Math.min(totalPages, page);
      const list = all.slice((p - 1) * per, p * per);
      const lines = [`📦 *PESANAN BOT (LOKAL)* (hal ${p}/${totalPages}, total ${all.length})`];
      if (!list.length) lines.push('', 'Belum ada pesanan.');
      for (const o of list) {
        const u = shop.getUser(o.userKey);
        lines.push('', `• \`${o.id}\` — ${statusLabel(o.status)}`);
        lines.push(`  User: ${u?.number || shop.numberFromKey(o.userKey)} • ${o.serviceName || '-'}`);
        lines.push(`  ${o.number || '-'} • ${fmtRp(o.price)}${o.otpCode ? ` • OTP ${o.otpCode}` : ''}${o.refunded ? ' • refund' : ''}`);
      }
      await replyCard(ctx, lines.join('\n'), { quickButtons: ownerPageButtons(key, 'owner_orders', p, totalPages) });
      return;
    }
    case 'owner_users': {
      const page = Math.max(1, posInt(n.data?.page) || 1);
      const per = 5;
      const all = shop.allUsers().slice().sort((a, b) => (b.balance || 0) - (a.balance || 0));
      const totalPages = Math.max(1, Math.ceil(all.length / per));
      const p = Math.min(totalPages, page);
      const list = all.slice((p - 1) * per, p * per);
      const totalBal = all.reduce((s, u) => s + (Number(u.balance) || 0), 0);
      const lines = [`👥 *USER & SALDO* (hal ${p}/${totalPages}, total ${all.length} user • ${fmtRp(totalBal)})`];
      if (!list.length) lines.push('', 'Belum ada user yang bertransaksi.');
      for (const u of list) {
        const orders = shop.ordersOfUser(u.key).length;
        lines.push('', `• ${u.number || shop.numberFromKey(u.key)}${u.name ? ` (${cut(u.name, 24)})` : ''}`);
        lines.push(`  Saldo: *${fmtRp(u.balance)}* • ${orders} pesanan`);
      }
      await replyCard(ctx, lines.join('\n'), { quickButtons: ownerPageButtons(key, 'owner_users', p, totalPages) });
      return;
    }
    case 'owner_webhook': {
      try {
        const r = await nk.getWebhook();
        const d = r.data;
        if (!d) {
          await replyCard(ctx, `🔗 *WEBHOOK OTP*\n\nBelum dikonfigurasi.\nAtur lewat perintah owner:\n${P}nokoswebhook set <url_https_publik> [batch] [rotate]`, { quickButtons: [qb(makeNav(key, 'owner_home'), '🏠 Panel')] });
          return;
        }
        const lines = [
          '🔗 *WEBHOOK OTP*',
          `URL: ${d.url}`,
          `Aktif: ${d.enabled ? 'ya' : 'tidak'} • Event batch: ${d.batch_events ? 'ya' : 'tidak'}`,
          `Diubah: ${fmtDate(d.updated_at)}`,
          `Revisi: \`${d.revision || '-'}\``,
        ];
        const list = Array.isArray(d.deliveries) ? d.deliveries : [];
        if (list.length) {
          lines.push('', '*10 pengiriman terakhir:*');
          for (const x of list.slice(0, 5)) {
            lines.push(`• ${x.type || '-'} — ${x.status || '-'}${x.attempts ? ` (${x.attempts}x)` : ''}${x.last_http_status ? ` HTTP ${x.last_http_status}` : ''}`);
          }
        }
        const buttons = [];
        if (d.enabled) {
          buttons.push(qb(makeNav(key, 'owner_webhook_test'), '🧪 Tes'));
          buttons.push(qb(makeNav(key, 'owner_webhook_off'), '🔌 Off'));
        }
        buttons.push(qb(makeNav(key, 'owner_home'), '🏠 Panel'));
        await replyCard(ctx, lines.join('\n'), { quickButtons: buttons.slice(0, 3) });
      } catch (e) {
        await replyCard(ctx, nk.errorText(e), { quickButtons: [qb(makeNav(key, 'owner_home'), '🏠 Panel')] });
      }
      return;
    }
    case 'owner_webhook_test': {
      try {
        const r = await nk.testWebhook();
        await replyCard(ctx, `🧪 Tes webhook diantrekan.${r.data?.event_id ? `\nEvent ID: ${r.data.event_id}` : ''}`, { quickButtons: [qb(makeNav(key, 'owner_home'), '🏠 Panel')] });
      } catch (e) {
        await replyCard(ctx, nk.errorText(e), { quickButtons: [qb(makeNav(key, 'owner_home'), '🏠 Panel')] });
      }
      return;
    }
    case 'owner_webhook_off': {
      try {
        await nk.disableWebhook();
        await replyCard(ctx, '🔌 Webhook dinonaktifkan.', { quickButtons: [qb(makeNav(key, 'owner_home'), '🏠 Panel')] });
      } catch (e) {
        await replyCard(ctx, nk.errorText(e), { quickButtons: [qb(makeNav(key, 'owner_home'), '🏠 Panel')] });
      }
      return;
    }
    case 'owner_deposit': {
      await replyCard(ctx,
        `💳 *DEPOSIT SALDO API NOKOS (OWNER)*\n\nSaldo API dipakai untuk membayar pesanan pembeli.\nAlur: *${P}nokosdeposit <nominal>* → dapat token → *${P}nokoskonfirmasi <token>* → QRIS.\nSaldo API masuk otomatis setelah QRIS dibayar.`,
        { quickButtons: [qb(makeNav(key, 'owner_home'), '🏠 Panel')] });
      return;
    }
    default:
      await replyCard(ctx, '😕 Tombol owner tidak dikenal.', { quickButtons: [qb(makeNav(key, 'owner_home'), '🏠 Panel')] });
  }
}

// ── Handler perintah .nokosmenu / .nokosact / .nokostopup / .nokosowner ─────
const HANDLED_CMDS = new Set(['nokosmenu', 'nokos', 'nokosact', 'nokostopup', 'nokosowner']);

async function handleCommand(ctx) {
  const cmd = String(ctx.command || '').toLowerCase();
  // Semua fitur Nokos hanya di PM — cegah data (saldo/OTP/QR/order) bocor ke grup.
  if (ctx.isGroup) {
    await ctx.reply('🔒 Demi keamanan data, fitur Nokos hanya bisa dibuka lewat chat pribadi (PM) bot ya.');
    return true;
  }
  if (!nk.hasKey()) {
    await ctx.reply(ctx.isOwner
      ? `💡 API key Nokos belum diisi.\nBuka config.js → bagian nokos → isi apiKey (nkp_live_...).`
      : '💡 Fitur Nokos belum aktif. Hubungi owner bot ya.');
    return true;
  }
  if (cmd === 'nokosmenu' || cmd === 'nokos') {
    await sendMainMenu(ctx);
    return true;
  }
  if (cmd === 'nokosowner') {
    if (!ctx.isOwner) {
      await ctx.reply('😕 Panel ini khusus owner.');
      return true;
    }
    await sendOwnerHome(ctx);
    return true;
  }
  if (cmd === 'nokostopup') {
    await handleCustomTopup(ctx, ctx.args || []);
    return true;
  }
  if (cmd === 'nokosact') {
    const key = shop.userKeyOf(ctx.senderJid);
    const tok = String((ctx.args || [])[0] || '').trim();
    const n = getNav(key, tok);
    if (!n) {
      await replyCard(ctx, '⌛ Tombol sudah kedaluwarsa atau sudah dipakai.\nTekan tombol di bawah untuk membuka menu lagi.', {
        quickButtons: [qb(makeNav(key, 'menu'), '🏠 Menu Utama')],
      });
      return true;
    }
    if (MUTATING_KINDS.has(n.kind)) nav.delete(tok);
    try {
      switch (n.kind) {
        case 'menu': await sendMainMenu(ctx); break;
        case 'services': await sendServicesPage(ctx, n.data?.page); break;
        case 'svc': await sendCountriesPage(ctx, n.data?.sid, 1); break;
        case 'countries': await sendCountriesPage(ctx, n.data?.sid, n.data?.page); break;
        case 'offers': await sendOffersPage(ctx, n.data?.sid, n.data?.country, n.data?.page); break;
        case 'pick_offer': await handlePickOffer(ctx, n.data); break;
        case 'buy': await handleBuy(ctx, n.data, key); break;
        case 'orders': await sendOrdersList(ctx); break;
        case 'order': await handleOrderDetail(ctx, n.data?.id, key); break;
        case 'cancel_ask': await handleCancelAsk(ctx, n.data?.id, key); break;
        case 'cancel_do': await handleCancelDo(ctx, n.data?.id, key); break;
        case 'otpnext': await handleOtpNext(ctx, n.data?.id, key); break;
        case 'wallet': await sendWallet(ctx); break;
        case 'topup_menu': await sendTopupMenu(ctx); break;
        case 'topup_nominal': await handleTopupNominal(ctx, n.data?.amount, key); break;
        case 'topup_confirm': await handleTopupCreate(ctx, n.data, key); break;
        case 'topup_check': await handleTopupCheck(ctx, n.data?.ref, key); break;
        case 'topup_qr': await handleTopupQr(ctx, n.data?.ref, key); break;
        case 'topup_recovery': await handleTopupRecovery(ctx, n.data?.rtoken, key); break;
        case 'recovery': await handleOrderRecovery(ctx, n.data?.rtoken, key); break;
        case 'owner_home':
        case 'owner_wallet':
        case 'owner_mut':
        case 'owner_apiorders':
        case 'owner_orders':
        case 'owner_users':
        case 'owner_webhook':
        case 'owner_webhook_test':
        case 'owner_webhook_off':
        case 'owner_deposit':
          await handleOwnerNav(ctx, n);
          break;
        default:
          await replyCard(ctx, '😕 Tombol tidak dikenal.', { quickButtons: [qb(makeNav(key, 'menu'), '🏠 Menu')] });
      }
    } catch (e) {
      console.error('[nokos] action error:', e?.code || e?.message || e);
      await replyCard(ctx, buyerErrorText(e), { quickButtons: [qb(makeNav(key, 'menu'), '🏠 Menu')] });
    }
    return true;
  }
  return false;
}

module.exports = async (ctx) => {
  const cmd = String(ctx.command || '').toLowerCase();
  if (!HANDLED_CMDS.has(cmd)) return false;
  return handleCommand(ctx);
};
module.exports.tick = tick;
module.exports._test = { nav, makeNav, getNav, takeNav, buyerPrice, parseNominal, topupText, orderText };
