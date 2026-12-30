// .cctemp <link template capcut> — render template CapCut otomatis.
// Mode 1 (owner isi config.capcut.apiKey): baca slot media template (GenCipta CapCut API),
//   masukkan foto/video (reply / album / foto terakhir), render lokal, poll status, kirim MP4.
// Mode 2 (tanpa API key / fallback): scrape halaman publik template → kirim video hasil template.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const config = require('../../config');
const mediaCache = require('../media-cache');

const P = () => config.prefix || '.';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const TMP = path.join(os.tmpdir(), 'nero-cctemp');
const SESSIONS = (global.cctempSessions = global.cctempSessions || new Map());
const SESSION_TTL = 10 * 60 * 1000;
function sKey(ctx) { return `${ctx.from || ''}_${ctx.senderJid || ''}`; }
function findSession(ctx) {
  const s = SESSIONS.get(sKey(ctx));
  if (s) return { key: sKey(ctx), session: s };
  for (const [k, v] of SESSIONS) {
    if (v.from && v.from === (ctx.from || '')) return { key: k, session: v };
  }
  return null;
}
function clearSession(key) {
  const s = SESSIONS.get(key);
  if (s?.timeout) clearTimeout(s.timeout);
  SESSIONS.delete(key);
}
function refreshSession(key) {
  const s = SESSIONS.get(key);
  if (!s) return;
  if (s.timeout) clearTimeout(s.timeout);
  s.timeout = setTimeout(() => clearSession(key), SESSION_TTL);
  s.timeout.unref?.();
}

const apiCfg = () => ({ baseUrl: String(config.capcut?.baseUrl || 'https://gateway.gencipta.com/api/capcut').replace(/\/+$/, ''), apiKey: String(config.capcut?.apiKey || '').trim() });

function ambilId(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  const m = s.match(/[?&](?:template_id|templateId)=(\d{10,})/i);
  if (m) return m[1];
  const m2 = s.match(/\/template-detail\/(?:[^/?#]+\/)?(\d{10,})/i);
  if (m2) return m2[1];
  const m3 = s.match(/\/(\d{15,25})(?:[/?#]|$)/);
  if (m3) return m3[1];
  if (/^\d{10,}$/.test(s)) return s;
  return null;
}

// Resolve link pendek CapCut (capcut.com/tv2/<kode>/, /t/<kode>/, share) → template ID.
async function resolveId(input) {
  const s = String(input || '').trim();
  const direct = ambilId(s);
  if (direct) return direct;
  const m = s.match(/https?:\/\/[^\s]+/i);
  if (!m) return null;
  const url = m[0];
  if (!/(^|\/\/)(www\.)?capcut\.(com|net)\//i.test(url)) return null;
  // Coba baca redirect Location dulu (link share/tv2 -> template-detail/<id>)
  try {
    const r = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
      signal: AbortSignal.timeout(20000),
    });
    const loc = r.headers.get('location') || '';
    if (loc) {
      const fromLoc = ambilId(loc) || (loc.match(/(\d{15,25})/) || [])[1];
      if (fromLoc) return fromLoc;
      // ikuti satu hop lagi jika location masih pendek
      if (/^https?:/i.test(loc) && !/template-detail/i.test(loc)) {
        try {
          const r2 = await fetch(loc, { redirect: 'manual', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) });
          const loc2 = r2.headers.get('location') || '';
          const id2 = ambilId(loc2) || (loc2.match(/(\d{15,25})/) || [])[1];
          if (id2) return id2;
        } catch {}
      }
    }
  } catch {}
  // Fallback: ikuti redirect & baca ID dari HTML halaman
  try {
    const r = await fetch(url, { redirect: 'follow', headers: { 'user-agent': UA, accept: 'text/html,*/*;q=0.8' }, signal: AbortSignal.timeout(25000) });
    const finalId = ambilId(r.url || '');
    if (finalId) return finalId;
    const html = await r.text();
    const mm = html.match(/templateId["']?\s*[:=]\s*["']?(\d{15,25})/) || html.match(/template-detail\/(?:[^/"'?#]+\/)?(\d{15,25})/);
    if (mm) return mm[1];
  } catch {}
  return null;
}

function cariTemplateDetail(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.videoUrl && (obj.templateId || obj.title)) return obj;
  for (const v of Object.values(obj)) {
    if (v && typeof v === 'object') {
      const r = cariTemplateDetail(v);
      if (r) return r;
    }
  }
  return null;
}

function fmtDur(ms) {
  const s = Math.round(Number(ms || 0) / 1000);
  if (!s) return '-';
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

async function scrapeTemplate(id) {
  const url = `https://www.capcut.com/template-detail/${id}`;
  const r = await fetch(url, {
    headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'accept-language': 'id-ID,id;q=0.9,en;q=0.8' },
    redirect: 'follow',
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`halaman template HTTP ${r.status}`);
  const html = await r.text();
  let detail = null;
  const m = html.match(/<script type="application\/json" id="__MODERN_ROUTER_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (m) {
    try {
      const j = JSON.parse(m[1]);
      const ld = j?.loaderData || {};
      for (const v of Object.values(ld)) {
        if (v && typeof v === 'object' && v.templateDetail && v.templateDetail.videoUrl) { detail = v.templateDetail; break; }
      }
      if (!detail) detail = cariTemplateDetail(ld) || null;
    } catch {}
  }
  if (!detail) throw new Error('data template tidak ditemukan di halaman CapCut');
  if (!detail.videoUrl) throw new Error('template tidak memiliki video hasil');
  return {
    id: String(detail.templateId || id),
    title: String(detail.title || detail.tagTitle || 'CapCut Template').replace(/\s*-\s*contoh video.*$/i, '').trim(),
    desc: String(detail.desc || '').trim(),
    author: detail.author?.name ? String(detail.author.name).trim() : '',
    videoUrl: detail.videoUrl,
    coverUrl: detail.coverUrl || '',
    durationMs: Number(detail.templateDuration || detail.duration || 0) || 0,
    ratio: detail.videoRatio || '',
    width: detail.videoWidth || 0,
    height: detail.videoHeight || 0,
    usage: Number(detail.usageAmount || 0) || 0,
    like: Number(detail.likeAmount || 0) || 0,
    segment: Number(detail.segmentAmount || 0) || 0,
    sourceUrl: url,
  };
}

async function downloadVideo(videoUrl) {
  const r = await fetch(videoUrl, {
    headers: { 'user-agent': UA, referer: 'https://www.capcut.com/', accept: '*/*' },
    redirect: 'follow',
    signal: AbortSignal.timeout(120000),
  });
  if (!r.ok) throw new Error(`download video HTTP ${r.status}`);
  const len = Number(r.headers.get('content-length') || 0);
  if (len > 85 * 1024 * 1024) throw new Error('video lebih dari 85 MB');
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 5000) throw new Error('video hasil kosong');
  return buf;
}

// ── GenCipta CapCut API (slot & render) ─────────────────────────────────────
async function ccApi(pathname, body = {}, wantBinary = false, timeoutMs = 120000) {
  const { baseUrl, apiKey } = apiCfg();
  if (!apiKey) { const e = new Error('NO_API_KEY'); e.code = 'NO_API_KEY'; throw e; }
  const r = await fetch(`${baseUrl}/${pathname.replace(/^\/+/, '')}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', 'user-agent': UA, accept: wantBinary ? '*/*' : 'application/json' },
    body: JSON.stringify({ ...body, apikey: apiKey }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (wantBinary) {
    const ct = String(r.headers.get('content-type') || '');
    if (!r.ok || /application\/json/i.test(ct)) {
      const txt = await r.text().catch(() => '');
      throw new Error(`render-result HTTP ${r.status} ${txt.slice(0, 160)}`);
    }
    return Buffer.from(await r.arrayBuffer());
  }
  let j = null;
  try { j = await r.json(); } catch { throw new Error(`${pathname} HTTP ${r.status}`); }
  if (!r.ok || j?.success === false || j?.status === false) {
    const msg = j?.error || j?.message || j?.msg || `HTTP ${r.status}`;
    throw new Error(`${pathname}: ${msg}`);
  }
  return j?.data ?? j;
}

// Kumpulkan gambar dari reply / album / foto terakhir pengirim
async function kumpulkanMedia(ctx, max = 20) {
  const { sock, from, msg } = ctx;
  const senderKey = ctx.senderJid ? String(ctx.senderJid).split('@')[0].split(':')[0] : null;
  const quotedId = ctx.contextInfo?.stanzaId || null;
  const list = mediaCache.collectImages(from, { sender: senderKey, quotedId, limit: max, maxAgeMs: 10 * 60 * 1000 });
  // tambahkan foto yang di-reply kalau belum ada di cache
  const out = [];
  const seen = new Set();
  const tambah = async (message, key, fromMe, id) => {
    if (out.length >= max) return;
    if (id && seen.has(id)) return;
    try {
      const target = { key: key || { remoteJid: from, id }, message };
      const { downloadMedia } = require('../utils');
      const buf = await downloadMedia(sock, target);
      if (!buf || !buf.length) return;
      if (id) seen.add(id);
      out.push({ buf, id: id || `img-${out.length}` });
    } catch {}
  };
  for (const it of list) {
    if (out.length >= max) break;
    await tambah(it.message, it.key, it.fromMe, it.id);
  }
  const q = ctx.contextInfo?.quotedMessage;
  if (out.length < 1 && q) {
    const inner = q.imageMessage ? q : (q.documentMessage && /^image\//i.test(q.documentMessage.mimetype || '') ? q : null);
    if (inner) await tambah(inner, { remoteJid: from, id: quotedId, participant: ctx.contextInfo?.participant, fromMe: false }, false, quotedId || 'quoted');
  }
  return out;
}

async function siapkanUntukApi(images) {
  // Kompres ke JPEG <=1280px biar muat batas 16MB total & 20 file
  const media = [];
  let total = 0;
  for (let i = 0; i < images.length && media.length < 20; i++) {
    try {
      let jpeg = await sharp(images[i].buf).rotate().resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
      if (jpeg.length > 3 * 1024 * 1024) jpeg = await sharp(images[i].buf).rotate().resize({ width: 960, height: 960, fit: 'inside' }).jpeg({ quality: 70 }).toBuffer();
      if (total + jpeg.length > 15 * 1024 * 1024) break;
      total += jpeg.length;
      media.push({ name: `media_${String(media.length + 1).padStart(2, '0')}.jpg`, data: jpeg.toString('base64'), _buf: jpeg });
    } catch {}
  }
  return media;
}

function ekstrakSlots(data) {
  try {
    if (!data) return null;
    if (Array.isArray(data.slots)) return data.slots;
    if (data.plan && Array.isArray(data.plan.slots)) return data.plan.slots;
    if (data.draft && Array.isArray(data.draft.slots)) return data.draft.slots;
  } catch {}
  return null;
}

// ── CapCut Cloud Render (vendor/capcut.mjs) — engine asli CapCut, tanpa API key ──
const CAPCUT_ACCOUNT_FILE = path.join(__dirname, '..', '..', 'sessions', 'capcut-account.json');
let capcutModPromise = null;
const getCapcutMod = () => (capcutModPromise ||= import('../../vendor/capcut.mjs'));

async function guerrillaInbox() {
  const r = await fetch('https://api.guerrillamail.com/ajax.php?f=get_email_address&lang=en&agent=Mozilla/5.0', { signal: AbortSignal.timeout(20000) });
  const j = await r.json();
  if (!j?.email_addr || !j?.sid_token) throw new Error('gagal membuat inbox sementara');
  return { address: j.email_addr, token: j.sid_token };
}
async function guerrillaWaitCode(inbox, timeoutMs = 120000) {
  const end = Date.now() + timeoutMs;
  const seen = new Set();
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, 3000));
    try {
      const r = await fetch(`https://api.guerrillamail.com/ajax.php?f=check_email&seq=0&sid_token=${encodeURIComponent(inbox.token)}`, { signal: AbortSignal.timeout(15000) });
      const j = await r.json();
      for (const m of (j?.list || [])) {
        if (seen.has(m.mail_id)) continue;
        const f = await fetch(`https://api.guerrillamail.com/ajax.php?f=fetch_email&email_id=${encodeURIComponent(m.mail_id)}&sid_token=${encodeURIComponent(inbox.token)}`, { signal: AbortSignal.timeout(15000) });
        const fj = await f.json();
        seen.add(m.mail_id);
        const from = String(fj?.mail_from || '');
        if (!/capcut/i.test(from) && !/capcut/i.test(String(fj?.mail_subject || ''))) continue;
        const txt = `${fj?.mail_subject || ''} ${fj?.mail_body || ''}`;
        const mm = txt.match(/\b(\d{6})\b/);
        if (mm) return mm[1];
      }
    } catch {}
  }
  throw new Error('OTP CapCut tidak diterima (timeout)');
}

async function ensureCapcutSession(prog) {
  const cc = await getCapcutMod();
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(CAPCUT_ACCOUNT_FILE, 'utf8')); } catch {}
  if (saved?.session) {
    try {
      await cc.accountInfo(saved.session);
      return { cc, session: saved.session, account: saved };
    } catch (e) {
      console.log('[cctemp] sesi CapCut lama tidak valid, daftar ulang:', e?.message || e);
    }
  }
  await prog?.('⏳ *CCTEMP* — menyiapkan akun CapCut (email sementara + OTP)...');
  const inbox = await guerrillaInbox();
  const password = `Capcut${Math.random().toString(36).slice(2, 10)}!9`;
  await cc.sendCode(inbox.address, { password });
  const code = await guerrillaWaitCode(inbox, 120000);
  const reg = await cc.register(inbox.address, code, { password, region: 'ID' });
  const data = { email: inbox.address, inbox, password, session: reg.session, userId: reg.user?.userId, createdAt: Date.now() };
  fs.mkdirSync(path.dirname(CAPCUT_ACCOUNT_FILE), { recursive: true });
  fs.writeFileSync(CAPCUT_ACCOUNT_FILE, JSON.stringify(data, null, 1));
  console.log(`[cctemp] akun CapCut terdaftar: ${inbox.address} (${data.userId})`);
  return { cc, session: reg.session, account: data };
}

async function bacaSlotCapcut(id, prog) {
  const { cc, session } = await ensureCapcutSession(prog);
  const parsed = await cc.getTemplateDraft(id, { session });
  const entries = parsed.entries || cc.unzip(parsed.zip);
  const names = Array.from({ length: 20 }, (_, i) => `media_${i + 1}.jpg`);
  let slotCount = 0;
  try {
    const plan = cc.planMediaSlots(parsed.draft, entries, names);
    slotCount = new Set(plan.map((x) => x.media)).size;
  } catch (e) {
    console.log('[cctemp] planMediaSlots:', e?.message || e);
  }
  return { cc, session, parsed, entries, slotCount };
}

async function renderCloudCapcut(ctx, id, info, prog, images, opts = {}) {
  const { sock, from, msg } = ctx;
  const { cc, session, parsed, entries, slotCount } = await bacaSlotCapcut(id, prog);
  const pakai = (slotCount > 0 ? images.slice(0, slotCount) : images.slice(0, 20)).slice(0, 20);
  const dir = path.join(TMP, `cloud-${id}-${Date.now()}`);
  fs.mkdirSync(dir, { recursive: true });
  const files = [];
  for (let i = 0; i < pakai.length; i++) {
    try {
      let outBuf;
      if (pakai[i].keepAlpha) {
        outBuf = await sharp(pakai[i].buf).resize({ width: 1080, height: 1080, fit: 'inside', withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer();
      } else {
        outBuf = await sharp(pakai[i].buf).rotate().resize({ width: 1440, height: 1440, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
      }
      const f = path.join(dir, `media_${String(i + 1).padStart(2, '0')}.${pakai[i].keepAlpha ? 'png' : 'jpg'}`);
      fs.writeFileSync(f, outBuf);
      files.push(f);
    } catch {}
  }
  if (!files.length) throw new Error('tidak ada foto valid untuk dirender');
  if (typeof prog === 'function' && !opts.quiet) await prog(`⏳ *CCTEMP* — upload ${files.length} foto & render (${slotCount || files.length} slot)...`);
  const outPath = path.join(dir, 'result.mp4');
  let res = null;
  let mode = 'cloud';
  try {
    res = await cc.renderCloudTemplate(id, files, {
      session,
      output: outPath,
      fillFrame: true,
      muxAudio: true,
      timeoutMs: 300000,
      intervalMs: 4000,
    });
  } catch (eCloud) {
    const msg = `${eCloud?.code || ''} ${eCloud?.message || eCloud}`;
    console.error('[cctemp] render cloud gagal:', msg.slice(0, 200));
    // Fallback: render lokal ffmpeg (vendor/capcut.mjs renderTemplate) — tetap pakai engine timeline CapCut.
    if (typeof prog === 'function' && !opts.quiet) await prog('⏳ *CCTEMP* — render video (mode lokal)...').catch(() => {});
    const localOut = path.join(dir, 'local-result.mp4');
    res = await cc.renderTemplate(id, files, {
      session,
      output: localOut,
      timeoutMs: 240000,
    });
    mode = 'local';
  }
  const outFile = res?.output || (mode === 'cloud' ? outPath : path.join(dir, 'local-result.mp4'));
  const buf = fs.readFileSync(outFile);
  if (!buf.length) throw new Error('hasil render kosong');
  const caption = opts.caption || [
    '🎬 *CAPCUT TEMPLATE RENDER*',
    `📌 Judul : ${info.title}`,
    info.author ? `👤 Kreator : ${info.author}` : null,
    `⏱️ Durasi : ${fmtDur((res.durationSec || (info.durationMs / 1000)) * 1000)}${info.ratio ? ` • ${info.ratio}` : ''}`,
    `🖼️ Media : ${files.length} foto`,
    res.definition ? `📺 Kualitas : ${res.definition}` : null,
    info.desc ? `📝 ${info.desc.slice(0, 180)}` : null,
    `🔗 ${info.sourceUrl}`,
  ].filter(Boolean).join('\n');
  await sock.sendMessage(from, { video: buf, mimetype: 'video/mp4', fileName: `capcut-${id}.mp4`, caption }, config.quotedReply ? { quoted: msg } : undefined);
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  return { size: buf.length, durationSec: res.durationSec, files: files.length, mode };
}

async function renderSlot(ctx, id, info, prog, imagesOverride = null) {
  const { sock, from, msg } = ctx;
  const images = imagesOverride || await kumpulkanMedia(ctx, 20);
  if (!images.length) {
    let slotCount = 0;
    try { slotCount = (await bacaSlotCapcut(id, prog)).slotCount; } catch (e) { console.log('[cctemp] bacaSlotCapcut:', e?.message || e); }
    if (!slotCount) {
      try {
        const placeholders = Array.from({ length: 20 }, (_, i) => ({ name: `media_${String(i + 1).padStart(2, '0')}.jpg` }));
        const d = await ccApi('media-slots', { templateId: id, media: placeholders }, false, 60000);
        slotCount = Array.isArray(d) ? new Set(d.map((x) => x.media)).size : 0;
      } catch (e) { console.log('[cctemp] media-slots:', e.message); }
    }
    await prog(
      `🎬 *CCTEMP* — template: *${info.title}*\n` +
      `🖼️ Slot media: *${slotCount || info.segment || '?'}*\n` +
      `⏱️ Durasi: ${fmtDur(info.durationMs)}${info.ratio ? ` • ${info.ratio}` : ''}\n\n` +
      `Kirim/reply foto (1–20, urut sesuai slot) lalu ketik *${P()}cctemp ${id}* untuk render.`
    );
    return true;
  }
  // Template "i want a hamburger!" (CapCut cloud ditolak: pre deduct not enough) → renderer lokal khusus.
  if (String(id) === '7716533017569070357') {
    const h = require('./hamburger');
    const { renderHamburger } = require('../hamburger-render');
    if (images.length < 2) throw new Error('Template hamburger butuh 2 foto');
    const say = async (body) => { try { if (typeof prog === 'function') await prog(body); } catch {} };
    await say('⏳ *CCTEMP* — menghapus background 2 foto...');
    const [c1, c2] = await Promise.all([h._test.hapusBackground(images[0].buf), h._test.hapusBackground(images[1].buf)]);
    await say('⏳ *CCTEMP* — render video hamburger...');
    fs.mkdirSync(TMP, { recursive: true });
    const outPath = path.join(TMP, `hamburger-${Date.now()}.mp4`);
    const res = await renderHamburger({ photo1: c1, photo2: c2, output: outPath });
    const buf = fs.readFileSync(outPath);
    try { fs.rmSync(outPath, { force: true }); } catch {}
    const caption = [
      '🎬 *CAPCUT TEMPLATE RENDER*',
      `📌 Judul : ${info.title}`,
      `⏱️ Durasi : ${fmtDur(res.durationSec * 1000)}`,
      `🖼️ Media : 2 foto`,
      `🔗 ${info.sourceUrl}`,
    ].filter(Boolean).join('\n');
    await sock.sendMessage(from, { video: buf, mimetype: 'video/mp4', fileName: `capcut-${id}.mp4`, caption }, config.quotedReply ? { quoted: msg } : undefined);
    return { size: buf.length, durationSec: res.durationSec, files: 2, mode: 'local-hamburger' };
  }
  // 1) Render cloud CapCut (engine CapCut asli via vendor/capcut.mjs)
  try {
    await prog(`⏳ *CCTEMP* — membaca slot gambar template & menyiapkan akun CapCut...\n🎬 ${info.title.slice(0, 70)}`);
    const r = await renderCloudCapcut(ctx, id, info, prog, images);
    console.log(`[cctemp] cloud render OK ${id} size=${r.size} files=${r.files}`);
    return r;
  } catch (eCloud) {
    console.error('[cctemp] cloud render gagal, coba GenCipta:', eCloud?.code, eCloud?.message || eCloud);
    try { await prog(`⚠️ Render cloud CapCut gagal (${String(eCloud?.message || eCloud).slice(0, 100)}) — coba render lokal...`); } catch {}
  }
  // 2) Fallback GenCipta CapCut API
  const media = await siapkanUntukApi(images);
  if (!media.length) throw new Error('gagal menyiapkan gambar');
  await prog(`⏳ *CCTEMP* — ${media.length} media siap, render lokal...`);
  let plan = null;
  try {
    plan = await ccApi('media-slots', { templateId: id, media: media.map((m) => ({ name: m.name })) }, false, 60000);
  } catch (e) { console.log('[cctemp] media-slots warning:', e.message); }
  const slotCount = Array.isArray(plan) ? plan.length : 0;
  const job = await ccApi('render-local', { templateId: id, media: media.map((m) => ({ name: m.name, data: m.data })) }, false, 120000);
  const jobId = job?.jobId || job?.id || job?.job_id;
  if (!jobId) throw new Error('render-local tidak mengembalikan jobId');
  console.log(`[cctemp] render job ${jobId} template ${id} media=${media.length}`);
  const t0 = Date.now();
  let result = null;
  while (Date.now() - t0 < 5 * 60 * 1000) {
    await new Promise((r) => setTimeout(r, 4000));
    let st = null;
    try { st = await ccApi('render-status', { jobId }, false, 60000); } catch (e) { console.log('[cctemp] status:', e.message); continue; }
    const status = String(st?.status || '').toLowerCase();
    if (status === 'completed' || status === 'done' || status === 'success') { result = st; break; }
    if (status === 'failed' || status === 'error') throw new Error(st?.error || 'render gagal');
    const sec = Math.round((Date.now() - t0) / 1000);
    if (sec % 12 < 5) await prog(`⏳ *CCTEMP* — render lokal ${slotCount ? `(${slotCount} slot) ` : ''}(${sec} dtk)`).catch(() => {});
  }
  if (!result) throw new Error('render timeout (5 menit)');
  await prog('⏳ *CCTEMP* — mengunduh hasil render...');
  const video = await ccApi('render-result', { jobId }, true, 180000);
  if (!video || video.length < 5000) throw new Error('hasil video kosong');
  const caption = [
    '🎬 *CAPCUT TEMPLATE RENDER*',
    `📌 Judul : ${info.title}`,
    info.author ? `👤 Kreator : ${info.author}` : null,
    `⏱️ Durasi : ${fmtDur(info.durationMs)}${info.ratio ? ` • ${info.ratio}` : ''}`,
    `🖼️ Media : ${media.length} file`,
    info.desc ? `📝 ${info.desc.slice(0, 180)}` : null,
    `🔗 ${info.sourceUrl}`,
  ].filter(Boolean).join('\n');
  await sock.sendMessage(from, { video, mimetype: 'video/mp4', fileName: `capcut-${id}.mp4`, caption }, config.quotedReply ? { quoted: msg } : undefined);
  return { size: video.length, files: media.length };
}

async function onSessionMessage(ctx) {
  const found = findSession(ctx);
  const key = found?.key;
  const session = found?.session;
  if (!session || session.stage !== 'collect') return false;
  try {
    const { msg, sock, from } = ctx;
    const m = msg?.message || {};
    const isImg = m.imageMessage || (m.documentMessage && /^image\//i.test(m.documentMessage.mimetype || ''));
    if (!isImg) return false;
    if (session.images.length >= 20) {
      try { await sock.sendMessage(from, { react: { text: '⚠️', key: msg.key } }); } catch {}
      return true;
    }
    const { downloadMedia } = require('../utils');
    const buf = await downloadMedia(sock, { key: msg.key, message: msg.message });
    if (!buf || !buf.length) return true;
    session.images.push({ buf });
    refreshSession(key);
    try { await sock.sendMessage(from, { react: { text: '📥', key: msg.key } }); } catch {}
    const text = `🖼️ *CCTEMP* — ${session.images.length}/20 foto diterima untuk template *${session.info.title.slice(0, 60)}*.\n\nKirim foto lagi atau ketik *${P()}cctemp go* untuk mulai render.`;
    try {
      if (session.statusKey) await sock.sendMessage(from, { text, edit: session.statusKey });
      else { const sent = await sock.sendMessage(from, { text }); session.statusKey = sent?.key || null; }
    } catch {}
    return true;
  } catch (e) {
    console.error('[cctemp] onSessionMessage:', e?.message || e);
    return true;
  }
}

module.exports = async (ctx) => {
  const { command, text, reply, sock, from, msg } = ctx;
  if (command !== 'cctemp' && command !== 'cctemplate' && command !== 'cctempgo') return false;
  let raw = String(text || '').trim();
  if (command === 'cctempgo' && !raw) raw = 'go';
  const args = raw.split(/\s+/).filter(Boolean);
  const sub = (args[0] || '').toLowerCase();
  const found = findSession(ctx);
  const key = found?.key || sKey(ctx);
  const session = found?.session;

  if (/^(batal|cancel)$/i.test(sub)) {
    if (!session) return reply('Tidak ada sesi render CapCut yang berjalan.'), true;
    clearSession(key);
    return reply('Sesi render CapCut dibatalkan.'), true;
  }

  if (sub === 'go' || sub === 'render') {
    if (!session) return reply(`Tidak ada sesi aktif. Mulai dengan *${P()}cctemp <link template CapCut>*`), true;
    if (!session.images.length) return reply('Belum ada foto yang dikirim. Kirim foto dulu (1–20), lalu ketik *' + P() + 'cctemp go*.'), true;
    session.stage = 'rendering';
    const progReply = async (body) => {
      try {
        if (!session.statusKey) {
          const sent = await sock.sendMessage(from, { text: body }, config.quotedReply ? { quoted: msg } : undefined);
          session.statusKey = sent?.key || null;
        } else await sock.sendMessage(from, { text: body, edit: session.statusKey });
      } catch {}
    };
    try {
      const pakai = session.slotCount > 0 ? session.images.slice(0, session.slotCount) : session.images;
      await renderSlot(ctx, session.id, session.info, progReply, pakai);
      clearSession(key);
      await reply(`✅ *Selesai!* Template *${session.info.title}* berhasil dirender dengan ${session.images.length} foto.`);
      return true;
    } catch (e) {
      console.error('[cctemp] render go gagal:', e?.stack || e?.message || e);
      session.stage = 'collect';
      await progReply(`😕 Gagal render: ${String(e?.message || e).slice(0, 200)}\nKirim ulang foto lain atau ketik *${P()}cctemp go* lagi.`);
      return true;
    }
  }

  if (!raw) {
    return reply(
      `🎬 *CAPCUT TEMPLATE RENDER*\n\n` +
      `Format: *${P()}${command} <link template CapCut>*\n` +
      `Contoh: *${P()}${command} https://www.capcut.com/template-detail/7299286607478181121*\n\n` +
      `Alur:\n1. ${P()}${command} <link> → bot baca slot template\n2. Kirim / reply foto (1–20)\n3. Ketik ${P()}${command} go → render jadi video\n\n` +
      `Atau langsung reply foto dengan *${P()}${command} <link>*.\nBatal: *${P()}${command} batal*`
    ), true;
  }
  const id = await resolveId(raw) || ambilId(raw);
  if (!id) return reply(`😕 Link template CapCut tidak valid.\nContoh: *${P()}${command} https://www.capcut.com/template-detail/7299286607478181121*`), true;

  let key2 = null;
  const prog = async (body) => {
    try {
      if (!key2) {
        const sent = await sock.sendMessage(from, { text: body }, config.quotedReply ? { quoted: msg } : undefined);
        key2 = sent?.key || null;
      } else await sock.sendMessage(from, { text: body, edit: key2 });
    } catch {}
  };
  await prog(`⏳ *CCTEMP* — mengambil template CapCut...\n🆔 ${id}`);
  let file = '';
  try {
    const info = await scrapeTemplate(id);
    fs.mkdirSync(TMP, { recursive: true });
    if (apiCfg().apiKey) {
      const hasImg = (() => {
        try {
          const senderKey = ctx.senderJid ? String(ctx.senderJid).split('@')[0].split(':')[0] : null;
          const list = mediaCache.collectImages(from, { sender: senderKey, quotedId: ctx.contextInfo?.stanzaId || null, limit: 1 });
          if (list.length) return true;
          const q = ctx.contextInfo?.quotedMessage;
          if (q && (q.imageMessage || (q.documentMessage && /^image\//i.test(q.documentMessage.mimetype || '')))) return true;
        } catch {}
        return false;
      })();
      if (hasImg) {
        try {
          await renderSlot(ctx, id, info, prog);
          try { await sock.sendMessage(from, { text: `✅ *Selesai!* Template *${info.title}* berhasil dirender dengan fotomu.`, edit: key2 }); } catch {}
          return true;
        } catch (e) {
          console.error('[cctemp] slot render gagal, fallback preview:', e?.stack || e?.message || e);
          await prog(`⚠️ Slot render gagal (${String(e?.message || e).slice(0, 120)}) — kirim hasil template saja...`);
        }
      } else {
        // Baca slot & buat sesi interaktif (gaya AMRender)
        clearSession(key);
        let slotCount = 0;
        try {
          slotCount = (await bacaSlotCapcut(id, prog)).slotCount;
        } catch (e) { console.log('[cctemp] bacaSlotCapcut:', e?.message || e); }
        if (!slotCount) {
          try {
            const placeholders = Array.from({ length: 20 }, (_, i) => ({ name: `media_${String(i + 1).padStart(2, '0')}.jpg` }));
            const d = await ccApi('media-slots', { templateId: id, media: placeholders }, false, 60000);
            slotCount = Array.isArray(d) ? new Set(d.map((x) => x.media)).size : 0;
          } catch (e) { console.log('[cctemp] media-slots:', e.message); }
        }
        const s = { id, info, from, images: [], stage: 'collect', slotCount, statusKey: key2, timeout: null };
        SESSIONS.set(key, s);
        refreshSession(key);
        await prog(
          `🎬 *CCTEMP — TEMPLATE SIAP*\n\n` +
          `📌 Judul : ${info.title}\n` +
          (info.author ? `👤 Kreator : ${info.author}\n` : '') +
          `⏱️ Durasi : ${fmtDur(info.durationMs)}${info.ratio ? ` • ${info.ratio}` : ''}\n` +
          `🖼️ Slot media : ${slotCount || info.segment || '?'}\n\n` +
          `📥 *Kirim foto (1–20)* ke chat ini — bisa satu per satu atau album.\n` +
          `▶️ Setelah semua terkirim, ketik *${P()}cctemp go* untuk render.\n` +
          `❌ Batal: *${P()}cctemp batal*`
        );
        return true;
      }
    }
    // Fallback tanpa API key / kalau slot gagal: kirim video template
    await prog(`⏳ *CCTEMP* — merender video...\n🎬 ${info.title.slice(0, 80)}`);
    const buf = await downloadVideo(info.videoUrl);
    file = path.join(TMP, `cctemp-${id}-${Date.now()}.mp4`);
    fs.writeFileSync(file, buf);
    const caption = [
      '🎬 *CAPCUT TEMPLATE*',
      `📌 Judul : ${info.title}`,
      info.author ? `👤 Kreator : ${info.author}` : null,
      `⏱️ Durasi : ${fmtDur(info.durationMs)}${info.ratio ? ` • ${info.ratio}` : ''}`,
      info.segment ? `🎞️ Segmen : ${info.segment}` : null,
      info.usage ? `📊 Dipakai : ${info.usage.toLocaleString('id-ID')}x` : null,
      info.desc ? `📝 ${info.desc.slice(0, 200)}` : null,
      `🔗 ${info.sourceUrl}`,
    ].filter(Boolean).join('\n');
    await sock.sendMessage(from, { video: buf, mimetype: 'video/mp4', fileName: `capcut-${info.id}.mp4`, caption }, config.quotedReply ? { quoted: msg } : undefined);
    try { await sock.sendMessage(from, { text: `✅ *Selesai!* Template *${info.title}* berhasil dirender.`, edit: key2 }); } catch {}
    try { fs.unlinkSync(file); } catch {}
    return true;
  } catch (e) {
    console.error('[cctemp] gagal:', e?.stack || e?.message || e);
    try { if (file && fs.existsSync(file)) fs.unlinkSync(file); } catch {}
    await prog(`😕 Gagal render template CapCut: ${String(e?.message || e).slice(0, 200)}`);
    return true;
  }
};

module.exports.onSessionMessage = onSessionMessage;
module.exports._test = { ambilId, resolveId, scrapeTemplate, downloadVideo, ccApi, siapkanUntukApi, renderCloudCapcut, renderSlot, bacaSlotCapcut, ensureCapcutSession };
