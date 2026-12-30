// Klien generik Kyzzz API + runner fitur/katalog (adaptasi dari repo shirokocode/hsin, MIT).
// Dipakai lib/case/hsin.js untuk fitur tambahan yang belum ada di Nero-MD.
const config = require('../config');
const { getMediaTarget, downloadMedia } = require('./utils');

const MAX_TEXT = 3800;
const MAX_MEDIA_BYTES = 90 * 1024 * 1024;
const BROWSER_UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const VIDEO_INLINE_MAX = 30 * 1024 * 1024;
const clip = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));
const tidy = (s = '') => String(s).trim();
const isPrimitive = (v) => ['string', 'number', 'boolean'].includes(typeof v);

function kyzzzConfig() {
  const c = config.kyzzz || {};
  const base = String(c.base || process.env.KYZZZ_BASE || 'https://api.kyzzz.xyz').trim().replace(/\/+$/, '');
  const apikey = String(c.apikey || process.env.KYZZZ_API_KEY || '').trim();
  if (!base || !apikey) {
    throw new Error('API Kyzzz belum diatur. Isi config.kyzzz.apikey (atau env KYZZZ_API_KEY) dari dashboard Kyzzz.');
  }
  return { base, apikey };
}

const TRANSIENT = new Set([502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 527, 530]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function errorMessage(json, res, raw = '') {
  const apiMessage = json?.message || json?.error || json?.msg;
  if (apiMessage) return apiMessage;
  if (res.status >= 500) {
    const cf = String(raw).match(/error code:\s*(\d+)/i)?.[1] || String(raw).match(/Error\s+(1\d{3})/i)?.[1];
    return `Server Kyzzz tidak bisa dijangkau (HTTP ${res.status}${cf ? `, Cloudflare ${cf}` : ''}). Coba lagi nanti.`;
  }
  return `Kyzzz API gagal (HTTP ${res.status}).`;
}

async function kyzzzRequest({ path, query = {}, json, form, timeout = 90000 }) {
  const { base, apikey } = kyzzzConfig();
  const url = new URL(base + path);
  for (const [k, v] of Object.entries({ ...query, apikey })) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  const init = { signal: AbortSignal.timeout(timeout), headers: {} };
  if (json !== undefined) {
    init.method = 'POST';
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(json);
  } else if (form) {
    init.method = 'POST';
    init.body = form;
  }
  let res = await fetch(url, init);
  if (TRANSIENT.has(res.status)) {
    await sleep(1500);
    init.signal = AbortSignal.timeout(timeout);
    res = await fetch(url, init);
  }
  const type = (res.headers.get('content-type') || '').toLowerCase();
  if (type.includes('json') || type.startsWith('text/')) {
    const raw = await res.text();
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch {}
    if (!res.ok || parsed?.status === false || parsed?.ok === false || parsed?.success === false) {
      throw new Error(errorMessage(parsed, res, raw));
    }
    return parsed ? { kind: 'json', json: parsed } : { kind: 'json', json: { result: raw } };
  }
  if (!res.ok) throw new Error(errorMessage(null, res));
  return { kind: 'binary', buffer: Buffer.from(await res.arrayBuffer()), type };
}

function buildForm({ files = {}, fields = {} } = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null && v !== '') form.append(k, String(v));
  }
  for (const [name, f] of Object.entries(files)) {
    form.append(name, new Blob([f.buffer], { type: f.type || 'application/octet-stream' }), f.filename || name);
  }
  return form;
}

const META_KEYS = new Set(['status', 'ok', 'success', 'creator', 'code', 'message', 'msg', 'error', 'timestamp']);

function unwrap(json) {
  if (!json || typeof json !== 'object') return json;
  if (json.result !== undefined && json.result !== null) return json.result;
  if (json.data !== undefined && json.data !== null) return json.data;
  const rest = {};
  for (const k of Object.keys(json)) if (!META_KEYS.has(k)) rest[k] = json[k];
  return Object.keys(rest).length ? rest : json;
}

const TITLE_KEYS = ['title', 'name', 'judul', 'nama', 'anime', 'series', 'headline', 'text', 'word', 'username', 'label'];
const LINK_KEYS = ['url', 'link', 'href', 'slug', 'id', 'permalink'];
const prettyKey = (k) => String(k).replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
const isEmpty = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

function describeItem(item, index) {
  if (isPrimitive(item)) return `${index}. ${clip(item, 200)}`;
  if (!item || typeof item !== 'object') return `${index}. -`;
  const titleKey = TITLE_KEYS.find((k) => isPrimitive(item[k]) && String(item[k]).trim());
  const linkKey = LINK_KEYS.find((k) => isPrimitive(item[k]) && String(item[k]).trim());
  const lines = [`${index}. ${titleKey ? clip(item[titleKey], 120) : linkKey ? clip(item[linkKey], 120) : 'Item'}`];
  let shown = 0;
  for (const [k, v] of Object.entries(item)) {
    if (shown >= 4) break;
    if (k === titleKey || k === linkKey || !isPrimitive(v) || isEmpty(v)) continue;
    if (/^https?:\/\//.test(String(v)) || String(v).length > 90) continue;
    lines.push(`   ${prettyKey(k)}: ${v}`);
    shown++;
  }
  if (linkKey) lines.push(`   ${prettyKey(linkKey)}: ${clip(item[linkKey], 220)}`);
  return lines.join('\n');
}

function renderValue(value, depth, indent = '') {
  if (isPrimitive(value)) return clip(value, 500);
  if (Array.isArray(value)) {
    if (value.every(isPrimitive)) return clip(value.join(', '), 400);
    return `\n${value.slice(0, 10).map((v, i) => describeItem(v, i + 1)).join('\n')}${value.length > 10 ? `\n… +${value.length - 10} lagi` : ''}`;
  }
  if (value && typeof value === 'object') {
    if (depth >= 2) return '';
    const lines = [];
    for (const [k, v] of Object.entries(value)) {
      if (isEmpty(v)) continue;
      const rendered = renderValue(v, depth + 1, `${indent}  `);
      if (rendered === '') continue;
      lines.push(`${indent}  ${prettyKey(k)}: ${rendered}`);
    }
    return lines.length ? `\n${lines.join('\n')}` : '';
  }
  return '';
}

function renderResult(res) {
  if (isEmpty(res)) return 'Tidak ada hasil.';
  if (isPrimitive(res)) return clip(res, MAX_TEXT);
  if (Array.isArray(res)) {
    if (res.every(isPrimitive)) return clip(res.join('\n'), MAX_TEXT);
    const shown = res.slice(0, 10).map((v, i) => describeItem(v, i + 1)).join('\n\n');
    return clip(shown + (res.length > 10 ? `\n\n… +${res.length - 10} hasil lagi` : ''), MAX_TEXT);
  }
  const lines = [];
  for (const [k, v] of Object.entries(res)) {
    if (isEmpty(v)) continue;
    const rendered = renderValue(v, 0);
    if (rendered === '') continue;
    lines.push(`*${prettyKey(k)}:* ${rendered}`);
  }
  return clip(lines.join('\n') || 'Tidak ada hasil.', MAX_TEXT);
}

const EXT = {
  video: /\.(mp4|webm|mkv|mov|m4v)(\?|#|$)/i,
  audio: /\.(mp3|m4a|ogg|opus|wav|aac)(\?|#|$)/i,
  image: /\.(jpe?g|png|webp|gif)(\?|#|$)/i,
};
const KEY_HINT = {
  video: /video|mp4|nowm|nowatermark|hd|play/i,
  audio: /audio|mp3|music|sound/i,
  image: /image|img|photo|picture|poster|cover|result/i,
};

function collectUrls(node, key = '', out = [], depth = 0) {
  if (depth > 4 || node === null || node === undefined) return out;
  if (typeof node === 'string') {
    if (/^https?:\/\//i.test(node)) out.push({ url: node, key });
  } else if (Array.isArray(node)) {
    node.forEach((n) => collectUrls(n, key, out, depth + 1));
  } else if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) collectUrls(v, k, out, depth + 1);
  }
  return out;
}

function classify(entry) {
  for (const kind of ['video', 'audio', 'image']) if (EXT[kind].test(entry.url)) return kind;
  for (const kind of ['video', 'audio', 'image']) if (KEY_HINT[kind].test(entry.key)) return kind;
  return null;
}

function findMedia(res, want = 'any') {
  const found = collectUrls(res)
    .map((e) => ({ ...e, kind: classify(e) }))
    .filter((e) => e.kind && (want === 'any' || e.kind === want))
    .filter((e) => !/thumb|avatar|icon|logo/i.test(e.key) || want === 'image');
  const seen = new Set();
  return found.filter((e) => (seen.has(e.url) ? false : seen.add(e.url)));
}

function filenameOf(res, url) {
  const disposition = res.headers.get('content-disposition') || '';
  const found = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  if (found) {
    try { return decodeURIComponent(found[1]); } catch { return found[1]; }
  }
  try {
    const last = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || '');
    if (last) return last;
  } catch {}
  return 'file';
}

async function fetchBuffer(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(120000), headers: { 'User-Agent': BROWSER_UA } });
  const type = (res.headers.get('content-type') || '').toLowerCase();
  const reject = async (message) => {
    try { await res.body?.cancel(); } catch {}
    throw new Error(message);
  };
  if (!res.ok) await reject(`Media HTTP ${res.status}`);
  if (/text\/html|json|mpegurl|dash\+xml/.test(type)) await reject('Bukan file media langsung');
  if (Number(res.headers.get('content-length') || 0) > MAX_MEDIA_BYTES) await reject('Media terlalu besar');
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_MEDIA_BYTES) throw new Error('Media terlalu besar');
  return { buffer, type, filename: filenameOf(res, url) };
}

function kindOfFile({ type, filename }) {
  for (const kind of ['image', 'video', 'audio']) if (type.startsWith(`${kind}/`)) return kind;
  for (const kind of ['video', 'audio', 'image']) if (EXT[kind].test(filename)) return kind;
  return 'document';
}

function stripMedia(res) {
  if (!res || typeof res !== 'object' || Array.isArray(res)) return res;
  const out = {};
  for (const [k, v] of Object.entries(res)) {
    if (typeof v === 'string' && /^https?:\/\//i.test(v)) continue;
    if (Array.isArray(v) && v.some((x) => typeof x === 'string' && /^https?:\/\//i.test(x))) continue;
    out[k] = v;
  }
  return out;
}

function captionFrom(title, res) {
  const body = isPrimitive(res) || Array.isArray(res) || !res ? '' : renderResult(stripMedia(res));
  return tidy(`${title ? `*${title}*\n\n` : ''}${clip(body, 900)}`);
}

const POSTER_KEYS = ['poster', 'cover', 'image', 'thumbnail', 'thumb', 'img', 'photo', 'picture', 'avatar', 'banner'];
function findPoster(res) {
  if (!res || typeof res !== 'object' || Array.isArray(res)) return null;
  for (const key of POSTER_KEYS) {
    const value = res[key];
    if (typeof value === 'string' && /^https?:\/\//i.test(value)) return { key, url: value };
  }
  return null;
}

function quotedOpt(ctx) {
  return config.quotedReply ? { quoted: ctx.msg } : undefined;
}

async function sendBinary(ctx, { buffer, type }, title) {
  const caption = title ? `*${title}*` : '';
  const q = quotedOpt(ctx);
  if (type.startsWith('image/')) return ctx.sock.sendMessage(ctx.from, { image: buffer, caption }, q);
  if (type.startsWith('video/')) return ctx.sock.sendMessage(ctx.from, { video: buffer, caption }, q);
  if (type.startsWith('audio/')) {
    await ctx.sock.sendMessage(ctx.from, { audio: buffer, mimetype: type.split(';')[0] || 'audio/mpeg' }, q);
    return caption ? ctx.reply(caption) : undefined;
  }
  return ctx.sock.sendMessage(ctx.from, { document: buffer, mimetype: type || 'application/octet-stream', fileName: 'result.bin', caption }, q);
}

async function sendFetched(ctx, file, caption) {
  const q = quotedOpt(ctx);
  const kind = kindOfFile(file);
  const mimetype = file.type.split(';')[0];
  if (kind === 'image') return ctx.sock.sendMessage(ctx.from, { image: file.buffer, caption }, q);
  if (kind === 'video' && file.buffer.length <= VIDEO_INLINE_MAX) return ctx.sock.sendMessage(ctx.from, { video: file.buffer, caption }, q);
  if (kind === 'audio') {
    await ctx.sock.sendMessage(ctx.from, { audio: file.buffer, mimetype: mimetype || 'audio/mpeg' }, q);
    return caption ? ctx.reply(caption) : undefined;
  }
  return ctx.sock.sendMessage(ctx.from, { document: file.buffer, mimetype: mimetype || 'application/octet-stream', fileName: file.filename, caption }, q);
}

function findCandidates(res) {
  const preferred = /download|file|media|direct|src|url|link/i;
  return collectUrls(res)
    .filter((e) => !/thumb|avatar|icon|logo|poster|cover|banner/i.test(e.key))
    .sort((a, b) => Number(preferred.test(b.key)) - Number(preferred.test(a.key)));
}

async function deliver(ctx, response, { title, media = false } = {}) {
  if (response.kind === 'binary') return sendBinary(ctx, response, title);
  const res = unwrap(response.json);
  if (media) {
    const want = media === true ? 'any' : media;
    const caption = captionFrom(title, res);
    const classified = findMedia(res, want);
    if (classified.length > 1 && classified.every((e) => e.kind === 'image')) {
      let sent = 0;
      for (const e of classified.slice(0, 4)) {
        try {
          const file = await fetchBuffer(e.url);
          await sendFetched(ctx, file, sent === 0 ? caption : '');
          sent++;
        } catch {}
      }
      if (sent) return;
    }
    const seen = new Set();
    const order = [...classified, ...findCandidates(res)].filter((e) => !seen.has(e.url) && seen.add(e.url)).slice(0, 5);
    for (const entry of order) {
      try { return await sendFetched(ctx, await fetchBuffer(entry.url), caption); } catch {}
    }
  }
  const heading = title ? `*${title}*\n\n` : '';
  const poster = findPoster(res);
  if (poster) {
    try {
      const file = await fetchBuffer(poster.url);
      const { [poster.key]: _drop, ...rest } = res;
      const text = tidy(`${heading}${renderResult(rest)}`);
      if (kindOfFile(file) === 'image') {
        if (text.length <= 1000) return await ctx.sock.sendMessage(ctx.from, { image: file.buffer, caption: text }, quotedOpt(ctx));
        await ctx.sock.sendMessage(ctx.from, { image: file.buffer, caption: tidy(heading) }, quotedOpt(ctx));
        return ctx.reply(text);
      }
    } catch {}
  }
  return ctx.reply(tidy(`${heading}${renderResult(res)}`));
}

const MEDIA_TYPES_HSIN = {
  image: ['imageMessage'],
  video: ['videoMessage'],
  audio: ['audioMessage', 'videoMessage'],
  media: ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage'],
};

function findMediaNode(ctx, kind) {
  const allowed = MEDIA_TYPES_HSIN[kind] || MEDIA_TYPES_HSIN.media;
  const target = getMediaTarget(ctx.msg, ctx.from);
  const m = target.message || {};
  for (const k of allowed) {
    if (m[k]) return { node: target, msgKey: k };
  }
  return null;
}

async function readMedia(ctx, kind) {
  const found = findMediaNode(ctx, kind);
  if (!found) return null;
  const target = found.node;
  const m = target.message || {};
  const media = m[found.msgKey] || {};
  let buffer;
  try { buffer = await downloadMedia(ctx.sock, target); } catch { return null; }
  if (!Buffer.isBuffer(buffer) || !buffer.length) return null;
  const mimetype = media.mimetype || { imageMessage: 'image/jpeg', videoMessage: 'video/mp4', audioMessage: 'audio/mpeg', documentMessage: 'application/octet-stream' }[found.msgKey];
  const ext = String(mimetype).split('/')[1]?.split(';')[0] || 'bin';
  return { buffer, type: mimetype, filename: media.fileName || `media.${ext}` };
}

async function profilePicture(ctx) {
  try {
    const url = await ctx.sock.profilePictureUrl(ctx.senderJid, 'image');
    if (!url) return null;
    const { buffer } = await fetchBuffer(url);
    return { buffer, type: 'image/jpeg', filename: 'profile.jpg' };
  } catch { return null; }
}

function usageMessage({ title, desc, prefix, cmd, usage, example, notes }) {
  const lines = [`*${title}*`];
  if (desc) lines.push('', desc);
  lines.push('', `Format: ${prefix}${cmd}${usage ? ` ${usage}` : ''}`);
  if (example) lines.push(`Contoh: ${prefix}${cmd} ${example}`);
  if (notes) lines.push('', notes);
  return tidy(lines.join('\n'));
}

async function runFeature(ctx, spec) {
  const args = spec.args || [];
  const usage = args.map((a) => (a.optional ? `[${a.label || a.key}]` : `<${a.label || a.key}>`)).join(spec.sep ? ` ${spec.sep} ` : ' ');
  const example = spec.example || args.map((a) => a.example).filter(Boolean).join(spec.sep ? ` ${spec.sep} ` : ' ');
  const help = () => usageMessage({
    title: spec.title,
    desc: spec.desc,
    prefix: config.prefix,
    cmd: ctx.command,
    usage: [usage, spec.input ? `+ ${spec.input === 'media' ? 'media' : spec.input}` : ''].filter(Boolean).join(' '),
    example,
    notes: spec.input ? `Kirim atau balas ${spec.input === 'media' ? 'sebuah media' : spec.input} dengan perintah ini.` : spec.notes,
  });

  let input = String(ctx.text || '').trim();
  if (!input && spec.quotedText) input = String(ctx.quotedText || '').trim();

  let values = {};
  if (spec.parse) {
    values = spec.parse(input, ctx);
    if (!values) return ctx.reply(help());
  } else if (args.length === 1) {
    if (input) values[args[0].key] = input;
  } else if (args.length > 1) {
    const parts = input ? (spec.sep === ' ' ? input.split(/\s+/) : input.split(spec.sep || '|')).map((p) => p.trim()) : [];
    args.forEach((a, i) => { if (parts[i]) values[a.key] = parts[i]; });
  }

  for (const a of args) {
    if (values[a.key] === undefined && a.default !== undefined) values[a.key] = a.default;
    if (values[a.key] === undefined && !a.optional) return ctx.reply(help());
    if (a.type === 'url' && values[a.key] !== undefined && !/^https?:\/\//i.test(values[a.key])) {
      return ctx.reply(tidy(`*${spec.title}*\n\nLink tidak valid. Kirim link yang diawali http:// atau https://`));
    }
    if (a.type === 'number' && values[a.key] !== undefined && Number.isNaN(Number(values[a.key]))) {
      return ctx.reply(tidy(`*${spec.title}*\n\n"${a.label || a.key}" harus berupa angka.`));
    }
  }

  let file = null;
  if (spec.input) {
    file = await readMedia(ctx, spec.input);
    if (!file && spec.ppFallback) file = await profilePicture(ctx);
    if (!file && !spec.inputOptional && !spec.ppFallback) return ctx.reply(help());
  }

  await ctx.reply('⏳ Sebentar ya…');
  const params = { ...(spec.consts || {}), ...values, ...(spec.extra ? spec.extra({ sender: ctx.senderJid, chat: ctx.from, text: input, quoted: { text: ctx.quotedText } }) : {}) };
  const apiPath = typeof spec.path === 'function' ? spec.path(ctx.command) : spec.path;
  let response;
  if (spec.method === 'FORM') {
    response = await kyzzzRequest({ path: apiPath, form: buildForm({ files: file ? { [spec.fileField || 'file']: file } : {}, fields: params }) });
  } else if (spec.method === 'JSON') {
    response = await kyzzzRequest({ path: apiPath, json: params });
  } else {
    response = await kyzzzRequest({ path: apiPath, query: params });
  }
  return deliver(ctx, response, { title: spec.title, media: spec.media });
}

async function runCatalog(ctx, spec) {
  const defaultSub = spec.defaultSub || 'search';
  const names = Object.keys(spec.subs);
  const help = () => {
    const lines = names.map((n) => {
      const s = spec.subs[n];
      const arg = s.keys?.length ? ` <${s.label || s.keys[0]}>` : s.page ? ' [halaman]' : '';
      return `• ${config.prefix}${ctx.command} ${n === defaultSub ? `[${n}]` : n}${arg}${s.desc ? ` — ${s.desc}` : ''}`;
    });
    const ex = spec.subs[defaultSub]?.example;
    return tidy(`*${spec.title}*\n\n${lines.join('\n')}${ex ? `\n\nContoh: ${config.prefix}${ctx.command} ${ex}` : ''}\n\n_Salin ID/slug/link dari hasil pencarian untuk dipakai di detail atau episode._`);
  };
  const input = String(ctx.text || '').trim();
  if (!input) return ctx.reply(help());
  const [first, ...restTokens] = input.split(/\s+/);
  const isSub = names.includes(first.toLowerCase());
  const subName = isSub ? first.toLowerCase() : defaultSub;
  const rest = isSub ? restTokens.join(' ').trim() : input;
  const sub = spec.subs[subName];
  const params = { ...(sub.consts || {}) };
  if (sub.keys?.length && !rest && sub.optional) {
    Object.assign(params, sub.defaults || {});
  } else if (sub.keys?.length) {
    if (!rest) return ctx.reply(help());
    if (sub.pageKey && restTokens.length > 1 && isSub) {
      params[sub.keys[0]] = restTokens[0];
      params[sub.pageKey] = restTokens[1];
    } else {
      for (const k of sub.keys) params[k] = rest;
    }
  } else if (sub.pageKey) {
    params[sub.pageKey] = rest && !Number.isNaN(Number(rest)) ? rest : 1;
  }
  await ctx.reply('⏳ Sebentar ya…');
  const response = await kyzzzRequest({ path: sub.path, query: params });
  return deliver(ctx, response, { title: `${spec.title} • ${subName}`, media: sub.media });
}

module.exports = {
  kyzzzRequest, buildForm, unwrap, renderResult, findMedia, fetchBuffer, deliver,
  runFeature, runCatalog, kyzzzConfig, featureSpecs: null,
};
