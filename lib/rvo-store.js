// RVO STORE — sistem rekam media view-once ala Hoshino AI (in-memory).
// Merekam raw payload view-once/media saat masuk (proto decode + EventEmitter + upsert/update),
// disimpan di Map (store by id, hash fileSha256, thumb, recent). Dipakai lib/case/rvo.js.
const crypto = require('node:crypto');
const EventEmitter = require('node:events');

const LIMIT = 3000;
const RECENT_LIMIT = 400;
const VO_KEYS = new Set(['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension']);
const WRAP_KEYS = new Set(['ephemeralMessage', 'documentWithCaptionMessage', 'deviceSentMessage', 'editedMessage', 'associatedChildMessage']);
const MEDIA_MAP = { imageMessage: 'image', videoMessage: 'video', ptvMessage: 'video', audioMessage: 'audio', stickerMessage: 'sticker', documentMessage: 'document' };

if (!globalThis.__rvoStore) globalThis.__rvoStore = new Map();
if (!globalThis.__rvoHashStore) globalThis.__rvoHashStore = new Map();
if (!globalThis.__rvoThumbStore) globalThis.__rvoThumbStore = new Map();
if (!globalThis.__rvoRecent) globalThis.__rvoRecent = [];
if (!globalThis.__rvoBound) globalThis.__rvoBound = new WeakSet();
if (!globalThis.__rvoProtoTargets) globalThis.__rvoProtoTargets = [];

const store = globalThis.__rvoStore;
const hashStore = globalThis.__rvoHashStore;
const thumbStore = globalThis.__rvoThumbStore;
const recentList = globalThis.__rvoRecent;
const bound = globalThis.__rvoBound;
const PROTO_TARGETS = globalThis.__rvoProtoTargets;
let baileys = null;

function collectProtos() {
  const B = globalThis.__BAILEYS__;
  if (B) {
    if (B.proto?.Message?.decode && !PROTO_TARGETS.includes(B.proto)) PROTO_TARGETS.push(B.proto);
    if (!baileys && B.downloadContentFromMessage) baileys = B;
  }
  for (const k of Object.keys(require.cache)) {
    try {
      const mod = require.cache[k].exports;
      if (!mod) continue;
      if (mod.proto?.Message?.decode && !PROTO_TARGETS.includes(mod.proto)) PROTO_TARGETS.push(mod.proto);
      if (mod.default?.proto?.Message?.decode && !PROTO_TARGETS.includes(mod.default.proto)) PROTO_TARGETS.push(mod.default.proto);
      if (!baileys && mod.downloadContentFromMessage) baileys = mod;
      if (!baileys && mod.default?.downloadContentFromMessage) baileys = mod.default;
    } catch {}
  }
}
collectProtos();
let proto = PROTO_TARGETS[0] || baileys?.proto;
let downloadContentFromMessage = baileys?.downloadContentFromMessage;
let normalizeMessageContent = baileys?.normalizeMessageContent;
let extractMessageContent = baileys?.extractMessageContent;
let downloadMediaMessage = baileys?.downloadMediaMessage;

function refreshBaileys() {
  const B = globalThis.__BAILEYS__;
  if (!B) return;
  if (!PROTO_TARGETS.includes(B.proto) && B.proto?.Message?.decode) PROTO_TARGETS.push(B.proto);
  proto ||= PROTO_TARGETS[0] || B.proto;
  downloadContentFromMessage ||= B.downloadContentFromMessage;
  normalizeMessageContent ||= B.normalizeMessageContent;
  extractMessageContent ||= B.extractMessageContent;
  downloadMediaMessage ||= B.downloadMediaMessage;
}

function toBuf(val) {
  if (!val) return undefined;
  if (Buffer.isBuffer(val)) return val;
  if (val instanceof Uint8Array) return Buffer.from(val);
  if (typeof val === 'string') { try { return Buffer.from(val, 'base64'); } catch { return undefined; } }
  if (val?.type === 'Buffer' && Array.isArray(val.data)) return Buffer.from(val.data);
  if (typeof val === 'object') {
    const ks = Object.keys(val);
    if (ks.length && ks.every((k) => /^\d+$/.test(k))) return Buffer.from(ks.sort((a, b) => +a - +b).map((k) => +val[k]));
  }
  return undefined;
}
function hashBuf(buf) {
  const b = toBuf(buf);
  if (!b?.length) return '';
  return crypto.createHash('sha1').update(b).digest('hex');
}
function cloneProto(val, d = 0) {
  if (!val || typeof val !== 'object' || d > 12) return val;
  if (Buffer.isBuffer(val)) return Buffer.from(val);
  if (val instanceof Uint8Array) return Buffer.from(val);
  if (Array.isArray(val)) return val.map((v) => cloneProto(v, d + 1));
  const out = {};
  for (const k of Object.keys(val)) {
    if (k.startsWith('$') || k === '__rvoRaw') continue;
    out[k] = cloneProto(val[k], d + 1);
  }
  return out;
}
function norm(raw) {
  refreshBaileys();
  if (!raw || typeof raw !== 'object') return raw;
  if (typeof normalizeMessageContent === 'function') { try { return normalizeMessageContent(raw) || raw; } catch {} }
  return raw;
}
function unwrap(rawMessage) {
  const base = rawMessage?.__rvoRaw || rawMessage;
  let cur = norm(base);
  let isVO = false;
  const wrappers = [];
  for (let d = 0; cur && typeof cur === 'object' && d < 10; d++) {
    const vk = Object.keys(cur).find((k) => VO_KEYS.has(k));
    if (vk && cur[vk]?.message) { isVO = true; wrappers.push(vk); cur = norm(cur[vk].message); continue; }
    const wk = Object.keys(cur).find((k) => WRAP_KEYS.has(k));
    if (wk && cur[wk]?.message) { cur = norm(cur[wk].message); continue; }
    break;
  }
  let ext = cur;
  if (typeof extractMessageContent === 'function') { try { ext = extractMessageContent(cur) || cur; } catch { ext = cur; } }
  if (!ext || typeof ext !== 'object') return { content: null, type: null, body: null, isVO, wrappers, hasKeys: false };
  if (typeof ext.conversation === 'string') return { content: ext, type: 'conversation', body: ext.conversation, isVO, wrappers, hasKeys: false };
  const type = Object.keys(ext).find((k) => k.endsWith('Message') && k !== 'senderKeyDistributionMessage' && k !== 'messageContextInfo') || null;
  const body = type ? ext[type] : null;
  if (body && typeof body === 'object' && body.viewOnce === true) isVO = true;
  const hasKeys = Boolean(body && typeof body === 'object' && body.mediaKey && (body.directPath || body.url));
  return { content: ext, type, body, isVO, wrappers, hasKeys };
}
function saveRaw(id, key, message, ts = 0) {
  if (!message || typeof message !== 'object') return;
  const src = message.__rvoRaw || message;
  const probe = unwrap(src);
  if (!probe.isVO && !probe.hasKeys) return;
  const cloned = cloneProto(src);
  const parsed = unwrap(cloned);
  const existing = id ? store.get(id) : null;
  if (existing) {
    const ep = unwrap(existing.message);
    if (ep.hasKeys && !parsed.hasKeys) return;
  }
  const record = {
    id: id || key?.id || null,
    key: key ? cloneProto(key) : (id ? { id } : null),
    message: cloned,
    type: parsed.type,
    isVO: parsed.isVO,
    hasKeys: parsed.hasKeys,
    ts: Number(ts || Math.floor(Date.now() / 1000)),
  };
  if (id) {
    store.set(id, record);
    if (store.size > LIMIT) store.delete(store.keys().next().value);
  }
  if (parsed.hasKeys) {
    const sha = toBuf(parsed.body?.fileSha256);
    if (sha?.length) {
      hashStore.set(sha.toString('hex'), record);
      if (hashStore.size > LIMIT) hashStore.delete(hashStore.keys().next().value);
    }
    const th = hashBuf(parsed.body?.jpegThumbnail);
    if (th) {
      thumbStore.set(th, record);
      if (thumbStore.size > LIMIT) thumbStore.delete(thumbStore.keys().next().value);
    }
    recentList.push(record);
    if (recentList.length > RECENT_LIMIT) recentList.shift();
  }
}
function rememberMessage(msg) {
  if (!msg?.message) return;
  saveRaw(msg.key?.id, msg.key, msg.message, msg.messageTimestamp);
}
function rememberUpdate(u) {
  const id = u?.key?.id;
  const um = u?.update?.message;
  if (!um || typeof um !== 'object') return;
  saveRaw(id, u.key, um, u.messageTimestamp);
}

const hooks = {
  onDecode(decoded) {
    if (!decoded || typeof decoded !== 'object') return;
    const p = unwrap(decoded);
    if (p.type && (p.isVO || p.hasKeys)) {
      const snap = cloneProto(decoded);
      try { Object.defineProperty(decoded, '__rvoRaw', { value: snap, enumerable: false, configurable: true }); } catch {}
      if (p.hasKeys) saveRaw(null, null, snap);
    }
  },
  onUpsert(payload) {
    const msgs = payload?.messages || (Array.isArray(payload) ? payload : [payload]);
    if (!Array.isArray(msgs)) return;
    for (const msg of msgs) rememberMessage(msg);
  },
  onUpdate(list) {
    const updates = Array.isArray(list) ? list : [list];
    for (const it of updates) rememberUpdate(it);
  },
};
function patchProto() {
  refreshBaileys();
  for (const P of PROTO_TARGETS) {
    try {
      const M = P?.Message;
      if (M && !M.__rvoDecodePatched && typeof M.decode === 'function') {
        const od = M.decode;
        M.decode = function (...a) {
          const d = od.apply(this, a);
          try { hooks.onDecode(d); } catch {}
          return d;
        };
        M.__rvoDecodePatched = true;
      }
    } catch {}
  }
}
function patchEmitter() {
  const EE = EventEmitter.prototype;
  if (EE.__rvoEmitPatched) return;
  const origEmit = EE.emit;
  EE.emit = function (event, ...args) {
    try {
      if (event === 'messages.upsert' && args[0]) hooks.onUpsert(args[0]);
      else if (event === 'messages.update' && args[0]) hooks.onUpdate(args[0]);
    } catch {}
    return origEmit.apply(this, [event, ...args]);
  };
  EE.__rvoEmitPatched = true;
}
function attachEmitter(ev) {
  if (!ev || typeof ev !== 'object') return;
  patchProto();
  if (bound.has(ev)) return;
  bound.add(ev);
  const up = (p) => { try { hooks.onUpsert(p); } catch {} };
  const ud = (l) => { try { hooks.onUpdate(l); } catch {} };
  const t = typeof ev.prependListener === 'function' ? 'prependListener' : 'on';
  try { ev[t]('messages.upsert', up); } catch {}
  try { ev[t]('messages.update', ud); } catch {}
}
function attachSocket(sock) {
  if (!sock) return;
  refreshBaileys();
  if (sock.ev) return attachEmitter(sock.ev);
  if (typeof sock.on === 'function' && typeof sock.emit === 'function') return attachEmitter(sock);
}
function findSocket() {
  const checked = new Set();
  function scan(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 3 || checked.has(obj)) return null;
    checked.add(obj);
    if (obj.ev && typeof obj.ev.on === 'function' && typeof obj.sendMessage === 'function') return obj;
    for (const k of Object.keys(obj)) {
      if (k.startsWith('_') || k === 'parent' || k === 'domain') continue;
      try { const res = scan(obj[k], depth + 1); if (res) return res; } catch {}
    }
    return null;
  }
  let s = null;
  try { s = scan(globalThis); } catch {}
  if (s) return s;
  for (const k of Object.keys(require.cache)) {
    try { const res = scan(require.cache[k].exports, 0); if (res) return res; } catch {}
  }
  return null;
}

patchProto();
patchEmitter();
try { const auto = findSocket(); if (auto) attachSocket(auto); } catch {}

function getCtx(msg) {
  if (!msg) return null;
  if (msg.contextInfo && typeof msg.contextInfo === 'object' && (msg.contextInfo.stanzaId || msg.contextInfo.quotedMessage)) return msg.contextInfo;
  const seen = new Set();
  function walk(obj, d = 0) {
    if (!obj || typeof obj !== 'object' || d > 8 || seen.has(obj)) return null;
    seen.add(obj);
    if (obj.contextInfo && typeof obj.contextInfo === 'object' && (obj.contextInfo.stanzaId || obj.contextInfo.quotedMessage)) return obj.contextInfo;
    for (const k of Object.keys(obj)) {
      if (k.startsWith('$')) continue;
      const v = obj[k];
      if (v && typeof v === 'object') { const f = walk(v, d + 1); if (f) return f; }
    }
    return null;
  }
  return walk(msg.message);
}

function collectCandidates(msg, ctxInfo, id) {
  const out = [];
  const seen = new Set();
  const push = (label, rawMsg, key = null) => {
    if (!rawMsg || typeof rawMsg !== 'object') return;
    const raw = rawMsg.message ? rawMsg.message : rawMsg;
    const k = key || rawMsg.key || null;
    if (raw?.__rvoRaw && !seen.has(raw.__rvoRaw)) { seen.add(raw.__rvoRaw); out.push({ label: label + ':Raw', message: raw.__rvoRaw, key: k }); }
    if (raw && !seen.has(raw)) { seen.add(raw); out.push({ label, message: raw, key: k }); }
  };
  if (id) {
    const mem = store.get(id);
    if (mem) push('StoreId', mem.message, mem.key);
  }
  const quotes = [ctxInfo?.quotedMessage].filter(Boolean);
  let qType = null;
  for (const q of quotes) {
    const p = unwrap(q);
    if (p.type && !qType) qType = p.type;
    const sha = toBuf(p.body?.fileSha256);
    if (sha?.length) { const h = hashStore.get(sha.toString('hex')); if (h) push('HashSha', h.message, h.key); }
    const th = hashBuf(p.body?.jpegThumbnail);
    if (th) { const h = thumbStore.get(th); if (h) push('HashThumb', h.message, h.key); }
  }
  if (qType) {
    for (let i = recentList.length - 1; i >= 0; i--) {
      const r = recentList[i];
      if (r.type === qType && r.hasKeys) { push('Recent', r.message, r.key); break; }
    }
  }
  if (ctxInfo?.quotedMessage) {
    push('CtxQuote', ctxInfo.quotedMessage, { remoteJid: msg?.key?.remoteJid, id: ctxInfo.stanzaId, participant: ctxInfo.participant, fromMe: false });
  }
  return out;
}

function prepMedia(obj) {
  const c = { ...obj };
  const k = toBuf(obj.mediaKey), e = toBuf(obj.fileEncSha256), s = toBuf(obj.fileSha256);
  if (k) c.mediaKey = k;
  if (e) c.fileEncSha256 = e;
  if (s) c.fileSha256 = s;
  return c;
}
async function tryDownload(clean, hkdf, targetKey, key, sock) {
  refreshBaileys();
  try {
    if (typeof downloadContentFromMessage === 'function') {
      const stream = await downloadContentFromMessage(clean, hkdf);
      const chunks = [];
      for await (const ch of stream) chunks.push(ch);
      const buf = Buffer.concat(chunks);
      if (buf.length) return buf;
    }
  } catch {}
  if (typeof downloadMediaMessage === 'function') {
    const synth = { key: key || { remoteJid: 'status@broadcast', id: 'rvo', fromMe: false }, message: { [targetKey]: clean } };
    const buf = await downloadMediaMessage(synth, 'buffer', {}, { reuploadRequest: sock?.updateMediaMessage });
    if (Buffer.isBuffer(buf) && buf.length) return buf;
  }
  throw new Error('Buffer hasil dekripsi kosong');
}
async function decrypt(mediaObj, type, key, sock) {
  const hkdf = MEDIA_MAP[type];
  if (!hkdf) throw new Error('Tipe tidak didukung: ' + type);
  const target = type === 'ptvMessage' ? 'videoMessage' : type;
  const clean = prepMedia(mediaObj);
  try { return await tryDownload(clean, hkdf, target, key, sock); }
  catch (e) {
    if (sock?.updateMediaMessage && key?.id) {
      try {
        const refreshed = await sock.updateMediaMessage({ key, message: { [target]: clean } });
        const rb = refreshed?.message?.[target];
        if (rb) return await tryDownload(prepMedia(rb), hkdf, target, key, sock);
      } catch {}
    }
    throw e;
  }
}
function stats() {
  return { store: store.size, hash: hashStore.size, recent: recentList.length };
}

module.exports = {
  store, hashStore, thumbStore, recentList, MEDIA_MAP,
  saveRaw, rememberMessage, rememberUpdate, hooks,
  unwrap, toBuf, hashBuf, cloneProto, getCtx, collectCandidates, decrypt, stats,
  attachSocket, findSocket, patchProto, patchEmitter, refreshBaileys,
};
