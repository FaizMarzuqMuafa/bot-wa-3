// Klien REST API Nokos Pusat (nomor virtual/OTP, email sementara, saldo,
// deposit QRIS, batch, webhook) + penyimpanan pending konfirmasi.
// Dokumentasi: https://nokospusat.com/docs/api
// Kredensial ada di config.js -> nokos.baseUrl / nokos.apiKey.
const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');

const cfg = () => {
  const c = config.nokos || {};
  return {
    baseUrl: String(c.baseUrl || 'https://nokospusat.com').replace(/\/+$/, ''),
    apiKey: String(c.apiKey || '').trim(),
    timeoutMs: Number(c.timeoutMs) > 0 ? Number(c.timeoutMs) : 20000,
    defaultProvider: c.defaultProvider || 'provider_1',
  };
};

const PROVIDERS = ['provider_1', 'provider_2', 'provider_3', 'provider_4', 'provider_5'];
const EMAIL_PROVIDERS = ['provider_1', 'provider_3'];

class NokosError extends Error {
  constructor(message, info = {}) {
    super(message);
    this.name = 'NokosError';
    this.status = info.status || 0;
    this.code = info.code || '';
    this.retryAfter = info.retryAfter ?? null;
    this.requestId = info.requestId || '';
    this.body = info.body ?? null;
  }
}

const hasKey = () => !!cfg().apiKey;

// Pembatas laju global (token bucket) — API Nokos membatasi 120 req/menit per
// akun. Default 100/menit supaya masih ada sisa untuk request lain; isi
// config.nokos.rateLimitPerMin = 0 untuk menonaktifkan.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const limiter = { tokens: 20, last: Date.now() };
async function waitRateLimit() {
  const perMin = Number(config.nokos?.rateLimitPerMin);
  const limit = Number.isFinite(perMin) ? perMin : 100;
  if (!(limit > 0)) return;
  const capacity = Math.max(1, Math.min(20, limit));
  const now = Date.now();
  const elapsed = Math.max(0, now - limiter.last);
  limiter.last = now;
  limiter.tokens = Math.min(capacity, limiter.tokens + elapsed * (limit / 60000));
  if (limiter.tokens < 1) {
    const wait = Math.ceil((1 - limiter.tokens) * (60000 / limit));
    await sleep(Math.min(wait, 60000));
    limiter.last = Date.now();
    limiter.tokens = 0;
  } else {
    limiter.tokens -= 1;
  }
}

function cleanQuery(q) {
  const out = {};
  for (const [k, v] of Object.entries(q || {})) {
    if (v === undefined || v === null || v === '') continue;
    out[k] = String(v);
  }
  return out;
}

// Request mentah ke API. Mengembalikan { status, data, meta, json, headers }.
async function request(method, apiPath, opts = {}) {
  const { baseUrl, apiKey, timeoutMs } = cfg();
  if (!apiKey) {
    throw new NokosError('API key Nokos belum diisi. Buka config.js lalu isi nokos.apiKey dengan API key nkp_live_... dari https://nokospusat.com/dashboard/api', { code: 'missing_api_key' });
  }
  const url = new URL(baseUrl + apiPath);
  for (const [k, v] of Object.entries(cleanQuery(opts.query))) url.searchParams.set(k, v);
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    Accept: 'application/json',
  };
  let body;
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  if (opts.idempotencyKey) headers['Idempotency-Key'] = String(opts.idempotencyKey);

  await waitRateLimit();
  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const aborted = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
    throw new NokosError(aborted ? `Request Nokos timeout (${timeoutMs} ms)` : `Gagal terhubung ke Nokos Pusat: ${e?.message || e}`, { code: aborted ? 'timeout' : 'network_error' });
  }

  const text = await res.text().catch(() => '');
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  const headersObj = {};
  try { res.headers.forEach((v, k) => { headersObj[k.toLowerCase()] = v; }); } catch {}
  const retryAfterRaw = headersObj['retry-after'];
  const retryAfter = retryAfterRaw != null && retryAfterRaw !== '' && Number.isFinite(Number(retryAfterRaw)) ? Number(retryAfterRaw) : null;
  const requestId = headersObj['x-request-id'] || json?.error?.request_id || '';
  if (!res.ok) {
    const err = json?.error || {};
    const msg = err.message || (text ? text.slice(0, 300) : `HTTP ${res.status}`);
    throw new NokosError(msg, {
      status: res.status,
      code: err.code || `http_${res.status}`,
      retryAfter,
      requestId: err.request_id || requestId,
      body: json,
    });
  }
  return {
    status: res.status,
    data: json?.data,
    meta: json?.meta,
    json,
    headers: headersObj,
    requestId,
  };
}

// ── Katalog ────────────────────────────────────────────────────────────────
function listServices({ q, category, page, limit } = {}) {
  return request('GET', '/api/v1/services', { query: { q, category, page, limit } });
}
function listServiceCountries(serviceId, provider) {
  return request('GET', `/api/v1/services/${encodeURIComponent(serviceId)}/countries`, { query: { provider: provider || cfg().defaultProvider } });
}
function listServiceOffers(serviceId, { provider, country_code } = {}) {
  return request('GET', `/api/v1/services/${encodeURIComponent(serviceId)}/offers`, {
    query: { provider: provider || cfg().defaultProvider, country_code },
  });
}

// ── Saldo & mutasi ─────────────────────────────────────────────────────────
function getWallet() {
  return request('GET', '/api/v1/wallet');
}
function listWalletTransactions({ page, limit, type, from, to, direction, q } = {}) {
  return request('GET', '/api/v1/wallet/transactions', { query: { page, limit, type, from, to, direction, q } });
}

// ── Pesanan nomor ──────────────────────────────────────────────────────────
function createOrder(payload, idempotencyKey) {
  return request('POST', '/api/v1/orders', { body: payload, idempotencyKey });
}
function getOrder(id) {
  return request('GET', `/api/v1/orders/${encodeURIComponent(id)}`);
}
function listOrders({ page, limit, status, provider, service_id, q, from, to } = {}) {
  return request('GET', '/api/v1/orders', { query: { page, limit, status, provider, service_id, q, from, to } });
}
function cancelOrder(id) {
  return request('DELETE', `/api/v1/orders/${encodeURIComponent(id)}`);
}
function requestNextOtp(id) {
  return request('POST', `/api/v1/orders/${encodeURIComponent(id)}/request-otp`);
}
function finishOrder(id) {
  return request('POST', `/api/v1/orders/${encodeURIComponent(id)}/finish`);
}

// ── Deposit QRIS ───────────────────────────────────────────────────────────
function quoteDeposit(amount) {
  return request('GET', '/api/v1/deposits/quote', { query: { amount } });
}
function createDeposit(payload, idempotencyKey) {
  return request('POST', '/api/v1/deposits', { body: payload, idempotencyKey });
}
function getDeposit(reference) {
  return request('GET', `/api/v1/deposits/${encodeURIComponent(reference)}`);
}

// ── Pembelian sekaligus (batch) ────────────────────────────────────────────
function createOrderBatch(payload, idempotencyKey) {
  return request('POST', '/api/v1/order-batches', { body: payload, idempotencyKey });
}
function getOrderBatch(id) {
  return request('GET', `/api/v1/order-batches/${encodeURIComponent(id)}`);
}
function listOrderBatches({ page, limit, from, to, state, provider, service_id } = {}) {
  return request('GET', '/api/v1/order-batches', { query: { page, limit, from, to, state, provider, service_id } });
}

// ── Email sementara ────────────────────────────────────────────────────────
function getEmailCatalog({ provider, service } = {}) {
  return request('GET', '/api/v1/email/catalog', { query: { provider: provider || 'provider_1', service } });
}
function createEmailOrder(payload, idempotencyKey) {
  return request('POST', '/api/v1/email/orders', { body: payload, idempotencyKey });
}
function getEmailOrder(id) {
  return request('GET', `/api/v1/email/orders/${encodeURIComponent(id)}`);
}
function listEmailOrders({ page, limit, from, to, status, provider } = {}) {
  return request('GET', '/api/v1/email/orders', { query: { page, limit, from, to, status, provider } });
}
function cancelEmailOrder(id) {
  return request('DELETE', `/api/v1/email/orders/${encodeURIComponent(id)}`);
}

// ── Webhook ────────────────────────────────────────────────────────────────
function getWebhook() {
  return request('GET', '/api/v1/webhook');
}
function setWebhook(payload) {
  return request('POST', '/api/v1/webhook', { body: payload });
}
function disableWebhook() {
  return request('DELETE', '/api/v1/webhook');
}
function testWebhook() {
  return request('POST', '/api/v1/webhook/test');
}

// ── Util ───────────────────────────────────────────────────────────────────
const newIdem = (prefix = 'bot') =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`.replace(/[^A-Za-z0-9._:-]/g, '');

const fmtRp = (n) => `Rp${Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;

function fmtDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  try {
    return d.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false }) + ' WIB';
  } catch {
    return d.toISOString();
  }
}

const STATUS_LABEL = {
  pending: '⏳ pending',
  awaiting_otp: '📩 menunggu OTP',
  completed: '✅ selesai',
  cancelled: '🚫 dibatalkan',
  expired: '⌛ kedaluwarsa',
  awaiting_message: '📭 menunggu pesan',
  review: '🔎 perlu review',
  preparing: '🛠️ disiapkan',
  paid: '✅ lunas',
  failed: '😕 gagal',
  requires_review: '🔎 perlu review',
  queued: '🕓 antre',
  processing: '⚙️ diproses',
  ordered: '✅ dipesan',
  skipped: '⏭️ dilewati',
  unknown: '❓ tidak diketahui',
};
const statusLabel = (s) => STATUS_LABEL[String(s || '').toLowerCase()] || String(s || '-');

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cut = (s, n = 200) => {
  const t = clean(s);
  return t.length > n ? t.slice(0, n - 1).trim() + '…' : t;
};

// Pesan error API yang ramah untuk ditampilkan ke chat.
function errorText(err) {
  if (!err) return '😕 Terjadi kesalahan tidak diketahui.';
  if (err.code === 'missing_api_key') return `😕 ${err.message}`;
  const code = err.code ? ` (${err.code})` : '';
  const status = err.status ? `HTTP ${err.status}` : 'Error';
  let hint = '';
  switch (err.code) {
    case 'unauthorized':
    case 'credential_revoked':
      hint = '\nPeriksa/cabut lalu buat ulang API key di https://nokospusat.com/dashboard/api, lalu perbarui config.js → nokos.apiKey.';
      break;
    case 'price_changed':
      hint = '\nHarga penawaran berubah. Ambil penawaran terbaru (.nokosserver) lalu konfirmasi ulang.';
      break;
    case 'offer_unavailable':
      hint = '\nServer/stok pilihan tidak tersedia. Ambil penawaran terbaru (.nokosserver).';
      break;
    case 'insufficient_balance':
      hint = '\nSaldo tidak cukup. Cek .nokossaldo atau isi saldo lewat .nokosdeposit.';
      break;
    case 'allocation_uncertain':
    case 'allocation_review':
    case 'activation_uncertain':
    case 'activation_unconfirmed':
      hint = '\nStatus belum pasti — JANGAN beli ulang otomatis. Cek .nokosriwayat / .nokoscek <id> dulu.';
      break;
    case 'rate_limited':
    case 'ingress_busy':
      hint = '\nTunggu sesuai Retry-After sebelum mencoba lagi.';
      break;
    default:
      break;
  }
  const retry = err.retryAfter != null ? ` • Retry-After: ${err.retryAfter} dtk` : '';
  const req = err.requestId ? ` • Request-ID: ${err.requestId}` : '';
  return `😕 ${status}${code}: ${cut(err.message || 'permintaan gagal', 400)}${retry}${req}${hint}`;
}

// ── Penyimpanan pending konfirmasi (sessions/nokos.json) ───────────────────
const DIR = path.join(__dirname, '..', 'sessions');
const FILE = path.join(DIR, 'nokos.json');
fs.mkdirSync(DIR, { recursive: true });

function loadData() {
  try {
    const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (j && typeof j === 'object') {
      if (!j.pending || typeof j.pending !== 'object') j.pending = {};
      if (!j.orders || typeof j.orders !== 'object') j.orders = {};
      return j;
    }
  } catch {}
  return { pending: {}, orders: {} };
}

const data = loadData();
let timer = null;
function flush() {
  clearTimeout(timer);
  timer = null;
  try { fs.writeFileSync(FILE, JSON.stringify(data, null, 2)); } catch {}
}
function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 800);
  if (timer.unref) timer.unref();
}
process.on('exit', flush);

const PENDING_TTL_MS = 10 * 60 * 1000;
function cleanupPending() {
  const now = Date.now();
  let changed = false;
  for (const [tok, p] of Object.entries(data.pending)) {
    if (!p || now - (p.createdAt || 0) > PENDING_TTL_MS) {
      delete data.pending[tok];
      changed = true;
    }
  }
  if (changed) save();
}

function newToken() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let t = '';
    for (let i = 0; i < 8; i++) t += chars[Math.floor(Math.random() * chars.length)];
    if (!data.pending[t]) return t;
  }
  return `${Date.now().toString(36).toUpperCase()}`;
}

function addPending(ownerNumber, entry) {
  cleanupPending();
  const token = newToken();
  const p = { token, owner: String(ownerNumber || ''), createdAt: Date.now(), ...entry };
  data.pending[token] = p;
  save();
  return p;
}
function getPending(token) {
  cleanupPending();
  return data.pending[String(token || '').toUpperCase()] || null;
}
function delPending(token) {
  const t = String(token || '').toUpperCase();
  if (data.pending[t]) {
    delete data.pending[t];
    save();
  }
}

function rememberOrder(order) {
  if (!order || !order.id) return;
  data.orders[order.id] = {
    id: order.id,
    service: order.service?.name || order.service?.id || '',
    number: order.number || '',
    status: order.status || '',
    price: order.price || 0,
    provider: order.provider || '',
    created_at: order.created_at || '',
    savedAt: Date.now(),
  };
  const ids = Object.keys(data.orders);
  if (ids.length > 100) {
    ids.sort((a, b) => (data.orders[a].savedAt || 0) - (data.orders[b].savedAt || 0));
    for (const id of ids.slice(0, ids.length - 100)) delete data.orders[id];
  }
  save();
}

function recentOrders(limit = 10) {
  return Object.values(data.orders)
    .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))
    .slice(0, limit);
}

module.exports = {
  NokosError,
  PROVIDERS,
  EMAIL_PROVIDERS,
  hasKey,
  request,
  listServices,
  listServiceCountries,
  listServiceOffers,
  getWallet,
  listWalletTransactions,
  createOrder,
  getOrder,
  listOrders,
  cancelOrder,
  requestNextOtp,
  finishOrder,
  quoteDeposit,
  createDeposit,
  getDeposit,
  createOrderBatch,
  getOrderBatch,
  listOrderBatches,
  getEmailCatalog,
  createEmailOrder,
  getEmailOrder,
  listEmailOrders,
  cancelEmailOrder,
  getWebhook,
  setWebhook,
  disableWebhook,
  testWebhook,
  newIdem,
  fmtRp,
  fmtDate,
  statusLabel,
  clean,
  cut,
  errorText,
  addPending,
  getPending,
  delPending,
  cleanupPending,
  rememberOrder,
  recentOrders,
};
