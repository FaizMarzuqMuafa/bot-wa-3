// AMRENDER — render preset Alight Motion jadi MP4 (port Reze MD + alur interaktif).
// Alur: .amrender <link> -> pilih resolusi (button) -> cek audio preset:
//   - ada audio: langsung minta gambar per slot
//   - tidak ada: tunggu MP3/voice note (reply) atau tekan "Lanjutkan tanpa audio"
// Kirim gambar bisa satu per satu atau beberapa sekaligus (diproses berurutan).
// Render menampilkan progress 0-100% + estimasi waktu di pesan yang diedit.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const core = require('../amrender');
const config = require('../../config');
const ui = require('../ui');
const { downloadMedia } = require('../utils');

const prefix = config.prefix;
const botName = config.botName || 'Nero-MD';
const SESSION_TIMEOUT = 10 * 60 * 1000;
const RESOLUTIONS = ['270p', '320p', '360p', '480p', '540p', '720p'];
global.amRenderSessions = global.amRenderSessions || new Map();

function box(title, lines) {
  return `╭┈┈⬡「 ${title} 」\n${lines.filter(Boolean).map((l) => `┃ ✧ ${l}`).join('\n')}\n╰┈┈┈┈┈┈┈┈⬡`;
}
function senderKey(ctx) { return `${ctx.from || ''}_${ctx.senderJid || ''}`; }
function clearSession(key) {
  const s = global.amRenderSessions.get(key);
  if (s?.timeout) clearTimeout(s.timeout);
  global.amRenderSessions.delete(key);
}
function refreshTimeout(key) {
  const s = global.amRenderSessions.get(key);
  if (!s) return;
  if (s.timeout) clearTimeout(s.timeout);
  s.timeout = setTimeout(() => clearSession(key), SESSION_TIMEOUT);
  s.timeout.unref?.();
}
async function react(ctx, emoji) {
  try { await ctx.sock.sendMessage(ctx.from, { react: { text: emoji, key: ctx.msg.key } }); } catch {}
}
function humanDur(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} detik`;
  const m = Math.floor(s / 60), r = s % 60;
  if (m < 60) return `${m} menit ${r} detik`;
  return `${Math.floor(m / 60)} jam ${m % 60} menit`;
}
function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a || 1; }
function ratioOf(w, h) {
  if (!w || !h) return '';
  const g = gcd(w, h);
  return `${Math.round(w / g)}:${Math.round(h / g)}`;
}
function outputDims(shortSide, w, h) {
  if (!w || !h) return null;
  const ss = Math.max(2, Math.round(shortSide / 2) * 2);
  if (w > h) {
    const ow = Math.max(2, Math.round((ss * w / h) / 2) * 2);
    return { w: ow, h: ss };
  }
  const oh = Math.max(2, Math.round((ss * h / w) / 2) * 2);
  return { w: ss, h: oh };
}
function aspectLabel(session) {
  if (!session.ratio) return 'ukuran tidak terdeteksi (lanjut default)';
  return `${session.ratio}${session.width && session.height ? ` (${session.width}×${session.height})` : ''}`;
}
function applyProject(session, proj) {
  session.projectIndex = proj.index;
  session.title = proj.title;
  session.hasAudio = proj.hasAudio;
  session.width = proj.width;
  session.height = proj.height;
  session.ratio = proj.ratio;
  const replaceable = (proj.slots || []).filter((sl) => sl && sl.isReplaceable !== false);
  const imageSlots = replaceable.filter((sl) => sl.type === 'image' || /\.(jpe?g|png|webp|gif)$/i.test(sl.name || ''));
  const targets = imageSlots.length ? imageSlots : replaceable;
  session.groups = core.groupSlots(targets);
  session.currentStep = 0;
  session.audioSource = null;
  session.displayRes = null;
  session.targetHeight = null;
}
function projectInfo(p) {
  const w = Number(p.state?.width) || 0;
  const h = Number(p.state?.height) || 0;
  return {
    index: p.index,
    name: p.name,
    title: p.title,
    state: p.state,
    slots: p.slots || [],
    width: w,
    height: h,
    ratio: ratioOf(w, h),
    hasAudio: !!p.state?.hasAudio,
  };
}

async function startProgress(ctx, text) {
  let key = null;
  let chain = Promise.resolve();
  const send = (t, first) => (chain = chain.then(async () => {
    try {
      if (!key) {
        const sent = await ctx.sock.sendMessage(ctx.from, { text: t }, config.quotedReply ? { quoted: ctx.msg } : undefined);
        key = sent?.key || null;
      } else {
        await ctx.sock.sendMessage(ctx.from, { text: t, edit: key });
      }
    } catch {}
  }));
  await send(text, true);
  return async (t) => { await send(t, false); };
}

function quotedMedia(ctx, kind) {
  const ci = ctx.contextInfo || {};
  const q = ci.quotedMessage;
  if (!q) return null;
  const types = kind === 'audio' ? ['audioMessage', 'documentMessage'] : ['imageMessage'];
  for (const t of types) {
    if (!q[t]) continue;
    if (kind === 'audio' && t === 'documentMessage' && !/audio|mpeg|mp3|ogg|m4a|wav/i.test(q[t].mimetype || '')) continue;
    return { key: { remoteJid: ctx.from, id: ci.stanzaId, participant: ci.participant, fromMe: false }, message: { [t]: q[t] }, mimetype: q[t].mimetype || '' };
  }
  return null;
}
function ownMedia(ctx, kind) {
  const m = ctx.msg?.message || {};
  if (kind === 'image' && m.imageMessage) return { key: ctx.msg.key, message: { imageMessage: m.imageMessage }, mimetype: m.imageMessage.mimetype || 'image/jpeg' };
  if (kind === 'audio') {
    if (m.audioMessage) return { key: ctx.msg.key, message: { audioMessage: m.audioMessage }, mimetype: m.audioMessage.mimetype || 'audio/ogg' };
    if (m.documentMessage && /audio|mpeg|mp3|ogg|m4a|wav/i.test(m.documentMessage.mimetype || '')) {
      return { key: ctx.msg.key, message: { documentMessage: m.documentMessage }, mimetype: m.documentMessage.mimetype };
    }
  }
  return null;
}
async function downloadTarget(sock, target) {
  try {
    const buf = await downloadMedia(sock, { key: target.key, message: target.message });
    return buf && buf.length ? Buffer.from(buf) : null;
  } catch { return null; }
}
function audioExtOf(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('wav')) return 'wav';
  if (m.includes('m4a') || m.includes('mp4')) return 'm4a';
  return 'ogg';
}
function formatCaption(title, duration, resolution, hasCustomAudio, url) {
  return [
    '╭┈┈⬡「 VIDEO ALIGHT MOTION 」',
    `┃ ✧ Preset   : ${title || 'Preset AM'}`,
    `┃ ✧ Durasi   : ${Math.round(duration || 0)} detik`,
    `┃ ✧ Resolusi : ${resolution}`,
    hasCustomAudio ? '┃ ✧ Audio    : custom (MP3/audio dari kamu)' : null,
    url ? `┃ ✧ Link     : ${url}` : null,
    '╰┈┈┈┈┈┈┈┈⬡',
  ].filter(Boolean).join('\n');
}
async function mergeAudioWithFfmpeg(videoBuffer, audioBuffer, ext) {
  const stamp = Date.now();
  const dir = path.join(os.tmpdir(), 'nero-am');
  try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  const vPath = path.join(dir, `v-${stamp}.mp4`);
  const aPath = path.join(dir, `a-${stamp}.${ext || 'mp3'}`);
  const outPath = path.join(dir, `o-${stamp}.mp4`);
  fs.writeFileSync(vPath, videoBuffer);
  fs.writeFileSync(aPath, audioBuffer);
  try {
    const ffmpegBin = process.env.AM_FFMPEG || 'ffmpeg';
    await new Promise((resolve, reject) => {
      execFile(ffmpegBin, ['-y', '-i', vPath, '-i', aPath, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-shortest', outPath], (err, _o, stderr) => {
        if (err) return reject(new Error(`ffmpeg gabung audio gagal: ${String(stderr || err.message).slice(-200)}`));
        resolve();
      });
    });
    return fs.readFileSync(outPath);
  } finally {
    for (const p of [vPath, aPath, outPath]) { try { fs.unlinkSync(p); } catch {} }
  }
}
async function sendVideo(ctx, buffer, caption) {
  return ctx.sock.sendMessage(ctx.from, { video: buffer, mimetype: 'video/mp4', caption }, { quoted: ctx.msg });
}

// ── tahap-tahap sesi ─────────────────────────────────────────────────────────
function sessionInfoText(session) {
  return [
    `Preset : ${session.title}`,
    session.projects > 1 ? `Project : ${session.projectIndex}/${session.projects}` : null,
    `Ukuran : ${aspectLabel(session)}`,
    `Audio preset : ${session.hasAudio ? '✅ Ada' : '❌ Tidak ada'}`,
    `Total gambar : ${session.groups.length}`,
  ];
}
async function sendProjectButtons(ctx, session) {
  const lines = [`Total project terdeteksi: ${session.projectsData.length}`, ''];
  for (const p of session.projectsData) {
    const size = p.ratio ? `${p.ratio}${p.width && p.height ? ` (${p.width}×${p.height})` : ''}` : 'ukuran tidak terdeteksi';
    lines.push(`P${p.index}. ${p.title} — ${size}${p.hasAudio ? ' • audio ✅' : ''}`);
  }
  const text = `${box('PILIH PROJECT', lines)}\n\nPilih project lewat tombol di bawah.\nAtau ketik: ${prefix}amrender proj <nomor>`;
  const buttons = session.projectsData.map((p) => ({
    id: `${prefix}amrender proj ${p.index}`,
    text: `🎬 P${p.index}${p.ratio ? ` • ${p.ratio}` : ''}`,
  }));
  try {
    await ui.sendQuickButtons(ctx.sock, ctx.from, ctx.msg, text, buttons, { quoted: ctx.msg });
  } catch {
    await ctx.reply(`${text}\n\n${session.projectsData.map((p) => `${p.index}. ${prefix}amrender proj ${p.index}`).join('\n')}`);
  }
}
async function sendResolutionButtons(ctx, session) {
  session.stage = 'res';
  const lines = [
    ...sessionInfoText(session),
    '',
    'Pilih resolusi lewat tombol (ukuran mengikuti rasio preset):',
  ];
  for (const r of RESOLUTIONS) {
    const dims = outputDims(core.parseResolution(r).targetHeight, session.width, session.height);
    lines.push(`• ${r}${dims ? ` → ${dims.w}×${dims.h}` : ''}`);
  }
  const text = `${box('PILIH RESOLUSI', lines)}\n\nAtau ketik: ${prefix}amrender res ${RESOLUTIONS.join(' | ')}`;
  const buttons = RESOLUTIONS.map((r) => ({ id: `${prefix}amrender res ${r}`, text: `${session.ratio ? session.ratio + ' • ' : ''}${r}` }));
  try {
    await ui.sendQuickButtons(ctx.sock, ctx.from, ctx.msg, text, buttons, { quoted: ctx.msg });
  } catch {
    await ctx.reply(`${text}\n\n${RESOLUTIONS.map((r) => `${prefix}amrender res ${r}`).join('\n')}`);
  }
}
async function sendAudioPrompt(ctx, session) {
  session.stage = 'audio';
  const text = `${box('AUDIO PRESET', [
    `Preset : ${session.title}`,
    `Resolusi : ${session.displayRes}`,
    `Ukuran : ${session.ratio || 'tidak terdeteksi'}`,
    'Audio preset : ❌ Tidak ada',
  ])}\n\nKirim/balas (reply) pesan ini dengan file *MP3 / voice note* untuk dipakai sebagai audio, atau tekan tombol *Lanjutkan tanpa audio*.`;
  try {
    await ui.sendQuickButtons(ctx.sock, ctx.from, ctx.msg, text, [
      { id: `${prefix}amrender noaudio`, text: '▶️ Lanjutkan tanpa audio' },
    ], { quoted: ctx.msg });
  } catch {
    await ctx.reply(`${text}\n\nKetik *${prefix}amrender noaudio* untuk lanjut tanpa audio.`);
  }
}
async function promptNextImage(ctx, session) {
  if (!session.groups.length) return renderWithProgress(ctx, session);
  session.stage = 'collect';
  const next = session.groups[session.currentStep];
  await ctx.reply(
    box('SESI RENDER', [
      `Preset : ${session.title}`,
      `Resolusi : ${session.displayRes}`,
      `Audio : ${session.audioSource ? '✅ Custom' : (session.hasAudio ? '✅ Bawaan preset' : '❌ Tanpa audio')}`,
      `Gambar ${next.index}/${session.groups.length} — target: ${next.name}`,
      `Total layer : ${next.slots.length}`,
    ]) + `\n\nKirim gambar ${next.index} (foto biasa). Bisa kirim satu per satu atau beberapa sekaligus sesuai slot.\nKetik ${prefix}amrender batal untuk membatalkan.`
  );
}
async function proceedAfterAudio(ctx, session) {
  await promptNextImage(ctx, session);
}
async function handleImage(ctx, session) {
  refreshTimeout(session._key);
  const target = quotedMedia(ctx, 'image') || ownMedia(ctx, 'image');
  if (!target) return false;
  const buf = await downloadTarget(ctx.sock, target);
  if (!buf) { await ctx.reply('Gagal mengunduh gambar. Coba kirim ulang sebagai foto.'); return true; }
  if (!core.imageBuffer(buf)) { await ctx.reply('File tidak valid. Kirim gambar JPG, PNG, WEBP, atau GIF.'); return true; }
  const group = session.groups[session.currentStep];
  if (!group) { clearSession(session._key); await ctx.reply('Sesi render tidak valid. Silakan mulai ulang.'); return true; }
  group.imageBuffer = buf;
  session.currentStep++;
  if (session.currentStep < session.groups.length) {
    const next = session.groups[session.currentStep];
    await ctx.reply(`✅ Gambar ${group.index}/${session.groups.length} (${group.name}) tersimpan.\n📸 Kirim gambar ${next.index}/${session.groups.length} — target: ${next.name}`);
    return true;
  }
  await renderWithProgress(ctx, session);
  return true;
}
async function handleAudio(ctx, session) {
  refreshTimeout(session._key);
  const target = quotedMedia(ctx, 'audio') || ownMedia(ctx, 'audio');
  if (!target) return false;
  const buf = await downloadTarget(ctx.sock, target);
  if (!buf) { await ctx.reply('Gagal mengunduh audio. Coba kirim ulang file MP3/voice note.'); return true; }
  session.audioSource = { type: 'buffer', value: buf, ext: audioExtOf(target.mimetype) };
  await react(ctx, '🎵');
  await ctx.reply(`🎵 Audio diterima (${(buf.length / 1024).toFixed(0)} KB) — akan dipakai saat render.`);
  await proceedAfterAudio(ctx, session);
  return true;
}

async function renderWithProgress(ctx, session) {
  session.stage = 'rendering';
  refreshTimeout(session._key);
  const prog = await startProgress(ctx, box('AMRENDER', ['⏳ Menyiapkan render...']));
  await react(ctx, '🎬');
  const startedAt = Date.now();
  let lastUpdate = 0, lastPct = -1;
  const build = (pct, status, detail = '') => {
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    const filled = Math.round(p / 10);
    const bar = '█'.repeat(filled) + '░'.repeat(10 - filled);
    let eta = 'Menghitung...';
    if (p >= 100) eta = 'Selesai';
    else if (p > 0) eta = `± ${humanDur((Date.now() - startedAt) * (100 - p) / p)}`;
    return box('AMRENDER', [
      `[${bar}] ${p}%`,
      status ? `Status : ${status}` : null,
      detail || null,
      `Estimasi selesai : ${eta}`,
    ]);
  };
  try {
    const media = [];
    for (const group of session.groups) {
      const data = `data:${core.mimeOf(group.imageBuffer)};base64,${group.imageBuffer.toString('base64')}`;
      for (const slot of group.slots) media.push({ slotId: slot.id, data });
    }
    await prog(build(0, `Mulai render ${session.displayRes}`, session.title));
    const audioBuf = session.audioSource?.type === 'buffer' ? session.audioSource.value : null;
    const result = await core.renderVideo({
      url: session.presetUrl,
      projectIndex: session.projectIndex,
      resolution: session.targetHeight,
      media,
      audioUrl: audioBuf || undefined,
      onProgress: (p) => {
        const pct = Math.max(0, Math.min(99, Number(p?.progressPct) || Number(p?.percent) || 0));
        const now = Date.now();
        if (pct === lastPct && now - lastUpdate < 2500) return;
        if (now - lastUpdate < 1800 && pct !== 100) return;
        lastUpdate = now; lastPct = pct;
        const frame = p?.currentFrame && p?.totalFrames ? `Frame ${p.currentFrame}/${p.totalFrames}` : 'Merender video';
        prog(build(pct, frame, `${session.title} • ${session.displayRes}`));
      },
    });
    if (!result?.videoBuffer?.length) throw new Error('Hasil render kosong.');
    let buffer = result.videoBuffer;
    let usedCustomAudio = false;
    if (audioBuf) {
      if (result.audioApplied) usedCustomAudio = true;
      else {
        await prog(build(99, 'Memasang audio MP3...', session.title));
        try {
          buffer = await mergeAudioWithFfmpeg(buffer, audioBuf, session.audioSource.ext);
          usedCustomAudio = true;
        } catch (e) { console.error('[amrender] mux audio gagal:', e.message); }
      }
    }
    await prog(build(100, 'Mengunggah & mengirim video...', session.title));
    const link = await core.uploadTmp(buffer);
    const caption = formatCaption(session.title, result.durationSec, session.displayRes, usedCustomAudio, link);
    try {
      await sendVideo(ctx, buffer, caption);
    } catch (e) {
      if (!link) throw e;
      await ctx.reply(`${caption}\n\nVideo gagal dikirim langsung. Silakan unduh lewat tautan di atas.`);
    }
    await prog(build(100, '✅ Selesai — video terkirim', session.title));
    await react(ctx, '✅');
  } catch (e) {
    console.error('[amrender] render error:', e?.stack || e);
    await prog(build(0, `❌ Gagal render: ${e.message}`, session.title));
    await react(ctx, '❌');
  } finally {
    clearSession(session._key);
  }
}

function helpText() {
  return box('AMRENDER — ALIGHT MOTION', [
    `Perintah : ${prefix}amrender <link preset>`,
    `Batal    : ${prefix}amrender batal`,
    `Contoh   : ${prefix}amrender https://alight.link/xxxx`,
  ]) + '\n\nBot otomatis mendeteksi jumlah project + ukuran/rasio tiap project. Kalau project lebih dari satu, pilih lewat tombol; kalau cuma satu langsung lanjut. Lalu pilih resolusi lewat tombol, cek audio, kirim gambar sesuai slot.';
}

// Dipanggil handler.js untuk pesan tanpa prefix (gambar/audio dikirim saat sesi aktif).
async function onSessionMessage(ctx) {
  const key = senderKey(ctx);
  const session = global.amRenderSessions.get(key);
  if (!session) return false;
  if (session.stage === 'collect') {
    const t = quotedMedia(ctx, 'image') || ownMedia(ctx, 'image');
    if (!t) return false;
    const run = () => handleImage(ctx, session);
    session.chain = (session.chain || Promise.resolve()).then(run, run).catch((e) => { console.error('[amrender] image:', e?.message || e); });
    await session.chain;
    return true;
  }
  if (session.stage === 'audio') {
    const t = quotedMedia(ctx, 'audio') || ownMedia(ctx, 'audio');
    if (!t) return false;
    const run = () => handleAudio(ctx, session);
    session.chain = (session.chain || Promise.resolve()).then(run, run).catch((e) => { console.error('[amrender] audio:', e?.message || e); });
    await session.chain;
    return true;
  }
  return false;
}

module.exports = async (ctx) => {
  const { command, text = '', reply } = ctx;
  if (command !== 'amrender') return false;
  const key = senderKey(ctx);
  const args = String(text || '').trim().split(/\s+/).filter(Boolean);
  const sub = (args[0] || '').toLowerCase();
  const session = global.amRenderSessions.get(key);

  if (/^(batal|cancel)$/i.test(args.join(' '))) {
    if (!session) return reply('Tidak ada sesi render yang sedang berjalan.'), true;
    clearSession(key);
    return reply('Sesi render Alight Motion berhasil dibatalkan.'), true;
  }

  if (sub === 'proj' || sub === 'project') {
    if (!session) return reply('Tidak ada sesi aktif. Mulai dengan ' + prefix + 'amrender <link preset>'), true;
    if (session.stage !== 'project') return reply('Sesi tidak sedang memilih project.'), true;
    const n = parseInt(args[1], 10);
    const proj = (session.projectsData || []).find((p) => p.index === n);
    if (!proj) return reply(`💡 Project tidak valid. Pilih 1-${(session.projectsData || []).length}.`), true;
    applyProject(session, proj);
    await react(ctx, '✅');
    await reply(box('PROJECT DIPILIH', [
      `Project : ${proj.index}/${session.projects}`,
      `Judul : ${proj.title}`,
      `Ukuran : ${aspectLabel(session)}`,
      `Audio : ${proj.hasAudio ? '✅ Ada' : '❌ Tidak ada'}`,
      `Slot gambar : ${session.groups.length}`,
    ]));
    await sendResolutionButtons(ctx, session);
    return true;
  }

  if (sub === 'res' || sub === 'resolusi') {
    if (!session) return reply('Tidak ada sesi aktif. Mulai dengan ' + prefix + 'amrender <link preset>'), true;
    const resArg = String(args[1] || '').toLowerCase();
    if (!/^(270|320|360|480|540|720)p?$/.test(resArg)) return reply(`💡 Resolusi tidak valid. Pilih: ${RESOLUTIONS.join(', ')}`), true;
    const res = core.parseResolution(resArg);
    const dims = outputDims(res.targetHeight, session.width, session.height);
    session.targetHeight = res.targetHeight;
    session.displayRes = `${res.display}${session.ratio ? ` • ${session.ratio}` : ''}${dims ? ` (${dims.w}×${dims.h})` : ''}`;
    if (session.hasAudio) {
      await reply(`🎬 Resolusi *${session.displayRes}* dipilih. Preset punya audio bawaan ✅`);
      await promptNextImage(ctx, session);
    } else {
      await reply(`🎬 Resolusi *${session.displayRes}* dipilih. Preset tidak punya audio.`);
      await sendAudioPrompt(ctx, session);
    }
    return true;
  }

  if (sub === 'noaudio' || sub === 'skipaudio') {
    if (!session) return reply('Tidak ada sesi aktif.'), true;
    if (session.stage !== 'audio') return reply('Sesi tidak sedang menunggu audio.'), true;
    session.audioSource = null;
    await reply('▶️ Lanjut tanpa audio.');
    await proceedAfterAudio(ctx, session);
    return true;
  }

  // kalau sesi ada dan user kirim gambar/audio lewat command (misal reply gambar + .amrender)
  if (session && (session.stage === 'collect' || session.stage === 'audio')) {
    const handled = await onSessionMessage(ctx);
    if (handled) return true;
  }

  const url = (args.join(' ').match(/https?:\/\/[^\s]+/i) || [])[0];
  if (!url) {
    if (session) {
      if (session.stage === 'project') return reply('Sesi aktif — pilih project dulu lewat tombol atau ' + prefix + 'amrender proj <nomor>'), true;
      if (session.stage === 'res') return reply('Sesi aktif — pilih resolusi dulu lewat tombol atau ' + prefix + 'amrender res 480p'), true;
      if (session.stage === 'audio') return reply('Sesi aktif — kirim MP3/voice note atau ketik ' + prefix + 'amrender noaudio'), true;
      const next = session.groups[session.currentStep];
      return reply(`Sesi render aktif. Menunggu gambar ${next ? `${next.index}/${session.groups.length} (${next.name})` : ''}.\nKirim gambar atau ketik ${prefix}amrender batal.`), true;
    }
    return reply(helpText()), true;
  }

  clearSession(key);
  await react(ctx, '⏳');
  const prog = await startProgress(ctx, box('AMRENDER', ['⏳ Memuat preset Alight Motion...', 'Mendeteksi project & ukuran (rasio) preset...']));
  try {
    const rawProjects = await core.inspectProjects(url);
    const projectsData = (rawProjects || []).map(projectInfo);
    if (!projectsData.length) throw new Error('Project tidak ditemukan di link preset.');
    const totalProjects = projectsData.length;
    const nextSession = {
      _key: key,
      presetUrl: url,
      projects: totalProjects,
      projectsData,
      projectIndex: projectsData[0].index,
      title: projectsData[0].title,
      hasAudio: projectsData[0].hasAudio,
      width: projectsData[0].width,
      height: projectsData[0].height,
      ratio: projectsData[0].ratio,
      groups: [],
      currentStep: 0,
      stage: 'project',
      displayRes: null,
      targetHeight: null,
      audioSource: null,
      chain: Promise.resolve(),
      timeout: setTimeout(() => clearSession(key), SESSION_TIMEOUT),
    };
    nextSession.timeout.unref?.();
    global.amRenderSessions.set(key, nextSession);

    if (totalProjects > 1) {
      await prog(box('AMRENDER', [
        `✅ Preset dimuat — ${totalProjects} project terdeteksi`,
        'Pilih project lewat tombol di bawah (ukuran tiap project tertera).',
      ]));
      await react(ctx, '📩');
      await sendProjectButtons(ctx, nextSession);
      return true;
    }

    // cuma 1 project → otomatis lanjut (ukuran kalau tidak ada tetap lanjut default)
    applyProject(nextSession, projectsData[0]);
    const ratioTxt = nextSession.ratio ? `Ukuran : ${nextSession.ratio}${nextSession.width && nextSession.height ? ` (${nextSession.width}×${nextSession.height})` : ''}` : 'Ukuran : tidak terdeteksi — lanjut default';
    await prog(box('AMRENDER', [
      `✅ Preset dimuat: ${nextSession.title}`,
      ratioTxt,
      `Audio : ${nextSession.hasAudio ? '✅ Ada' : '❌ Tidak ada — nanti bisa kirim MP3'}`,
      `Gambar : ${nextSession.groups.length} slot/grup`,
      'Langkah berikut: pilih resolusi',
    ]));
    await react(ctx, '📩');
    await sendResolutionButtons(ctx, nextSession);
    return true;
  } catch (e) {
    clearSession(key);
    console.error('[amrender]', e?.stack || e);
    await prog(box('AMRENDER', ['❌ Gagal memuat preset', e.message]));
    await react(ctx, '❌');
    return true;
  }
};

module.exports.onSessionMessage = onSessionMessage;
module.exports._test = { senderKey, clearSession, formatCaption, audioExtOf };
