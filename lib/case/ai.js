// Kategori AI: chat dengan banyak model lewat KyzzNekoo API, plus AI image
// (img2img) untuk mengubah gaya foto. Semua model diuji dulu (lihat catatan).
// Bentuk respons API tidak konsisten: kadang {message}, kadang {data:{message}}.
const config = require('../../config');
const { getMediaTarget, downloadMedia, numberOf } = require('../utils');

const prefix = config.prefix;
const BASE = config.ai?.baseUrl || 'https://api.kyzznekoo.my.id';
const KEY = config.ai?.apiKey || '';
const AUTH = { 'X-apikey': KEY };
const TIMEOUT = 120000;

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cut = (s, n = 80) => { s = clean(s); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; };

// key perintah -> model API (label dipakai di judul balasan)
const MODELS = {
  ai: { label: 'AI (default)', path: '/api/ai/gpt-4.1-nano' },
  gpt: { label: 'GPT-4.1 Nano', path: '/api/ai/gpt-4.1-nano' },
  gpt5: { label: 'GPT-5 Nano', path: '/api/ai/gpt-5-nano' },
  gpt41: { label: 'GPT-4.1 Nano (GPT 5)', path: '/api/ai/gpt-4o-landing' },
  claude: { label: 'Claude Haiku 4.5', path: '/api/ai/claude-haiku-4.5-landing' },
  deepseek: { label: 'DeepSeek V3.2', path: '/api/ai/deepseek-v3.2' },
  llama: { label: 'Llama 3.3 70B', path: '/api/ai/llama-3.3-70b-instruct' },
  gemini: { label: 'Gemini 2.5 Flash Lite', path: '/api/ai/gemini-2.5-flash-lite' },
  gemma: { label: 'Gemma 4', path: '/api/ai/gemma-4' },
  qwen: { label: 'Qwen3 Next 80B', path: '/api/ai/qween', method: 'GET' },
  qwq: { label: 'QWQ 32B', path: '/api/ai/qwq32b' },
  gptoss: { label: 'GPT OSS 120B', path: '/api/ai/gpt-oss-120b' },
  unlimited: { label: 'Unlimited AI', path: '/api/ai/unlimited-landing' },
  chatgpt: { label: 'ChatGPT', path: '/api/ai/ChatGPT' },
};

// Satu permintaan per user pada satu waktu (model bisa 2-15 dtk).
const BUSY = new Set();
const lockKey = (ctx) => String(ctx.senderJid || ctx.from || '');

// Ambil teks jawaban dari respons API yang bentuknya tidak konsisten.
function pickText(j, httpStatus) {
  const d = j?.data;
  const text = d?.message ?? j?.message
    ?? d?.response ?? j?.response
    ?? d?.result ?? j?.result
    ?? j?.answer ?? '';
  const errMsg = (j && j.status === false)
    ? (d?.message || j?.message || 'model tidak merespons')
    : '';
  if (!text || !String(text).trim()) throw new Error(errMsg || `HTTP ${httpStatus} (jawaban kosong)`);
  return String(text).trim();
}

async function askModel(model, prompt) {
  const isGet = model.method === 'GET';
  const url = isGet
    ? `${BASE}${model.path}?q=${encodeURIComponent(prompt)}&prompt=${encodeURIComponent(prompt)}`
    : `${BASE}${model.path}`;
  const opt = isGet
    ? { headers: AUTH, signal: AbortSignal.timeout(TIMEOUT) }
    : {
      method: 'POST',
      headers: { ...AUTH, 'Content-Type': 'application/json' },
      body: JSON.stringify(model.path === '/api/ai/qwq32b' ? { prompt, temperature: 0.7 } : { prompt }),
      signal: AbortSignal.timeout(TIMEOUT),
    };
  const r = await fetch(url, opt);
  const raw = await r.text();
  let j = null;
  try { j = JSON.parse(raw); } catch {}
  if (!j) throw new Error(`HTTP ${r.status} (respons bukan JSON)`);
  return pickText(j, r.status);
}

// Pecah teks panjang agar tidak melebihi batas pesan WhatsApp.
function chunkText(text, size = 3600) {
  const s = String(text || '');
  if (s.length <= size) return [s];
  const out = [];
  let rest = s;
  while (rest.length > size) {
    let cutAt = rest.lastIndexOf('\n', size);
    if (cutAt < size * 0.6) cutAt = rest.lastIndexOf(' ', size);
    if (cutAt < size * 0.6) cutAt = size;
    out.push(rest.slice(0, cutAt).trim());
    rest = rest.slice(cutAt).trim();
  }
  if (rest) out.push(rest);
  return out;
}

function modelList() {
  return Object.entries(MODELS)
    .filter(([k]) => k !== 'ai')
    .map(([k, m]) => `• *.${k}* — ${m.label}`)
    .join('\n');
}

async function askHandler(ctx) {
  const { command, reply } = ctx;
  const model = MODELS[command] || MODELS.ai;
  const prompt = clean(ctx.text) || clean(ctx.quotedText);
  if (!prompt) {
    return reply(`💡 Contoh: *${prefix}${command === 'ai' ? 'ai' : command} apa itu lubang hitam?*\nBisa juga balas pesan lalu ketik *${prefix}${command}*.`), true;
  }
  const key = lockKey(ctx);
  if (BUSY.has(key)) return reply('⏳ Masih memproses permintaan AI sebelumnya. Tunggu jawabannya dulu ya.'), true;
  BUSY.add(key);
  try {
    try { await ctx.sock.sendPresenceUpdate?.('composing', ctx.from); } catch {}
    let text = '';
    let fallback = false;
    try {
      text = await askModel(model, prompt);
    } catch (e) {
      if (command !== 'ai') {
        try {
          text = await askModel(MODELS.ai, prompt);
          fallback = true;
          console.log(`[ai] ${command} gagal (${e?.message || e}) — fallback ke default`);
        } catch {}
      }
      if (!text) throw e;
    }
    const parts = chunkText(text);
    const head = `🧠 *${model.label}*${fallback ? ' _(fallback)_' : ''}`;
    await reply(`${head}\n\n${parts[0]}`);
    for (const part of parts.slice(1)) {
      try { await ctx.sock.sendMessage(ctx.from, { text: `${part}\n\n_${config.footer}_` }); } catch {}
    }
    return true;
  } catch (e) {
    return reply(`😕 AI gagal menjawab: ${cut(e?.message || e, 200)}`), true;
  } finally {
    BUSY.delete(key);
    try { await ctx.sock.sendPresenceUpdate?.('paused', ctx.from); } catch {}
  }
}

async function aiImageHandler(ctx) {
  const { reply } = ctx;
  const prompt = clean(ctx.text) || 'anime style, vibrant colors, high quality';
  const target = getMediaTarget(ctx.msg, ctx.from);
  const m = target.message || {};
  const okImg = m.imageMessage || m.stickerMessage || (m.documentMessage && /^image\//i.test(m.documentMessage.mimetype || ''));
  if (!okImg) {
    return reply(`💡 Balas/kirim gambar lalu ketik *${prefix}aiimg <prompt>*.\nContoh: *${prefix}aiimg jadi gaya anime, warna cerah*`), true;
  }
  const key = lockKey(ctx);
  if (BUSY.has(key)) return reply('⏳ Masih memproses permintaan sebelumnya. Tunggu dulu ya.'), true;
  BUSY.add(key);
  try {
    let buf;
    try { buf = await downloadMedia(ctx.sock, target); }
    catch (e) { return reply(`😕 Maaf, belum berhasil mengambil gambar: ${e?.message || e}`), true; }
    try { await ctx.sock.sendPresenceUpdate?.('composing', ctx.from); } catch {}
    const mime = m.imageMessage?.mimetype || 'image/jpeg';
    const fd = new FormData();
    fd.append('file', new Blob([buf], { type: mime }), 'image.jpg');
    fd.append('prompt', prompt);
    fd.append('width', '768');
    fd.append('height', '768');
    fd.append('stylePrompt', '');
    const r = await fetch(`${BASE}/api/ai-image/img2img`, {
      method: 'POST',
      headers: AUTH,
      body: fd,
      signal: AbortSignal.timeout(180000),
    });
    const j = await r.json().catch(() => null);
    const url = j?.data?.url || j?.url;
    if (!url) throw new Error(j?.data?.message || j?.message || `HTTP ${r.status}`);
    const ir = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!ir.ok) throw new Error(`gagal unduh hasil (HTTP ${ir.status})`);
    const out = Buffer.from(await ir.arrayBuffer());
    await ctx.sock.sendMessage(
      ctx.from,
      { image: out, caption: `🎨 *AI IMAGE*\n📝 ${cut(prompt, 200)}\n\n_${config.footer}_` },
      config.quotedReply ? { quoted: ctx.msg } : undefined,
    );
    return true;
  } catch (e) {
    return reply(`😕 AI image gagal: ${cut(e?.message || e, 200)}`), true;
  } finally {
    BUSY.delete(key);
    try { await ctx.sock.sendPresenceUpdate?.('paused', ctx.from); } catch {}
  }
}

module.exports = async (ctx) => {
  const { command, reply } = ctx;

  if (command === 'aimodel') {
    return reply([
      '🧠 *AI MENU*',
      '',
      `• *.ai* — ${MODELS.ai.label}`,
      modelList(),
      '',
      `• *.aiimg* — ubah gaya foto (balas gambar + prompt)`,
      '',
      `Contoh: *${prefix}ai apa itu lubang hitam?*`,
      `Pilih model: *${prefix}claude halo*`,
    ].join('\n')), true;
  }

  if (command === 'aiimg') return aiImageHandler(ctx);

  if (MODELS[command]) return askHandler(ctx);

  return false;
};