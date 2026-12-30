'use strict'
// Inti Alight Motion native renderer (window.AM lewat paket am-render) — dipakai bareng oleh
// plugins/tools/amrender.js (sesi gambar satu-satu) dan plugins/tools/jjam.js (satu baris, ada audio+fps+quality).
// Setup: npm install https://am.zervida.my.id/downloads/am-render.tgz --allow-remote=root
const fs = require('fs')
const os = require('os')
const path = require('path')
const amnative = require('./amnative')

function cleanTitle(value) {
  return String(value || 'Preset 5Mb')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&[a-zA-Z]+;/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ').trim() || 'Preset 5Mb'
}

function parseResolution(value) {
  const match = String(value || '').match(/\b(270|320|360|480|540|720)p?\b/i)
  const n = match ? Number(match[1]) : 320
  return { display: `${n}p`, targetHeight: n === 540 ? 480 : n }
}

// am-render memakai tinggi output eksplisit; H.264 menolak lebar/tinggi ganjil,
// jadi cari tinggi genap terdekat yang lebarnya (sesuai rasio preset) juga genap.
function safeHeight(target, width = 1080, height = 1920) {
  const w = Number(width) || 1080
  const h = Number(height) || 1920
  const shortSide = Math.max(2, Math.round(Number(target || 320) / 2) * 2)
  const base = h > w
    ? Math.max(2, Math.round(shortSide * h / w))
    : shortSide
  for (let d = 0; d <= 96; d++) {
    const candidates = d === 0 ? [base] : [base + d, base - d]
    for (const cand of candidates) {
      if (cand < 2) continue
      const outW = Math.round(cand * w / h)
      if (cand % 2 === 0 && outW % 2 === 0) return cand
    }
  }
  return base % 2 === 0 ? base : base + 1
}

function groupSlots(slots) {
  const groups = []
  for (const slot of slots) {
    const name = String(slot.name || slot.id || 'Media').trim()
    let group = groups.find(x => x.name.toLowerCase() === name.toLowerCase())
    if (!group) groups.push(group = { index: groups.length + 1, name, slots: [] })
    group.slots.push(slot)
  }
  return groups
}

function imageBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false
  return (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) ||
    (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') ||
    buf.toString('ascii', 8, 12) === 'WEBP' ||
    buf.toString('ascii', 0, 3) === 'GIF'
}

function videoBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false
  return buf.toString('ascii', 4, 8) === 'ftyp' || (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3)
}

function mimeOf(buf) {
  if (videoBuffer(buf)) return 'video/mp4'
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg'
  if (buf[0] === 0x89) return 'image/png'
  if (buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (buf.toString('ascii', 0, 3) === 'GIF') return 'image/gif'
  return 'image/jpeg'
}

async function getAM() {
  // native GLES addon wajib ada; kalau belum, diunduh otomatis (sekali) sebelum am-render dipakai
  try { await amnative.ensure() } catch (e) {
    throw new Error(`Native GLES belum terpasang & setup otomatis gagal: ${e.message}. Jalankan manual: npx am-render setup`)
  }
  try {
    const mod = await import('am-render')
    return mod.createAM || mod.default?.createAM || mod.default
  } catch (e) {
    throw new Error(`Paket am-render belum terpasang. Jalankan: npm install https://am.zervida.my.id/downloads/am-render.tgz --allow-remote=root. Detail: ${e.message}`)
  }
}

async function inspectPreset(url, projectIndex, projectName) {
  const createAM = await getAM()
  const am = await createAM()
  try {
    if (projectName) await am.loadPreset(url, projectName)
    else await am.loadPreset(url)
    await am.waitReady(60000)
    if (!projectName && projectIndex > 1) {
      const projects = am.getAvailableProjects() || []
      const target = projects[projectIndex - 1]
      if (!target) throw new Error(`Project nomor ${projectIndex} tidak tersedia.`)
      if (!target.selected) {
        await am.selectProject(target.name)
        await am.waitReady(60000)
      }
    }
    return { state: am.getState() || {}, slots: am.getMediaSlots() || [], projects: am.getAvailableProjects() || [] }
  } finally {
    await am.close().catch(() => {})
  }
}

// Ambil semua project dalam satu link share (masing-masing ukuran/slot/audio sendiri).
async function inspectProjects(url) {
  const createAM = await getAM()
  const am = await createAM()
  try {
    await am.loadPreset(url)
    await am.waitReady(60000)
    let list = am.getAvailableProjects() || []
    if (!Array.isArray(list) || !list.length) {
      const state = am.getState() || {}
      return [{ index: 1, name: null, title: cleanTitle(state.title), state, slots: am.getMediaSlots() || [] }]
    }
    const out = []
    for (let i = 0; i < list.length; i++) {
      const p = list[i]
      if (i > 0 && !p.selected && typeof am.selectProject === 'function') {
        try {
          await am.selectProject(p.name || p.title)
          await am.waitReady(60000)
        } catch (e) {
          console.error('[amrender:inspectProjects]', e.message)
          continue
        }
      }
      const state = am.getState() || {}
      out.push({
        index: i + 1,
        name: p.name || null,
        title: cleanTitle(p.title || state.title),
        state,
        slots: am.getMediaSlots() || [],
      })
    }
    if (!out.length) {
      const state = am.getState() || {}
      out.push({ index: 1, name: null, title: cleanTitle(state.title), state, slots: am.getMediaSlots() || [] })
    }
    return out
  } finally {
    await am.close().catch(() => {})
  }
}

// opts: { url, projectIndex, projectName, resolution, targetHeight, fps, quality, media: [{slotId,data}], audioUrl, onProgress(pct) }
async function renderVideo(opts) {
  const { url, projectIndex, projectName, resolution, targetHeight, fps = 30, quality, media, audioUrl, onProgress } = opts
  const createAM = await getAM()
  const am = await createAM()
  const output = path.join(os.tmpdir(), `reze_am_${Date.now()}_${Math.random().toString(36).slice(2)}.mp4`)
  try {
    if (projectName) await am.loadPreset(url, projectName)
    else await am.loadPreset(url)
    await am.waitReady(60000)
    if (!projectName && projectIndex > 1) {
      const projects = am.getAvailableProjects() || []
      const target = projects[projectIndex - 1]
      if (!target) throw new Error(`Project nomor ${projectIndex} tidak tersedia.`)
      if (!target.selected) {
        await am.selectProject(target.name)
        await am.waitReady(60000)
      }
    }
    let applied = 0
    if (Array.isArray(media) && media.length > 0) {
      for (const item of media) {
        if (!item?.slotId || !item?.data) continue
        try { await am.applyMedia(item.slotId, item.data); applied++ } catch (e) { console.error('[amrender:applyMedia]', e.message) }
      }
    }
    let audioApplied = false
    if (audioUrl) {
      if (typeof am.setAudio === 'function') {
        try { await am.setAudio(audioUrl); audioApplied = true } catch (e) { console.error('[amrender:setAudio]', e.message) }
      } else {
        console.error('[amrender:setAudio] paket am-render tidak punya setAudio(), audio custom dilewati')
      }
    }
    const state = am.getState() || {}
    const renderOpts = { outputFile: output, fps, overwrite: true }
    const shortSide = resolution || targetHeight
    if (shortSide) renderOpts.height = safeHeight(Number(shortSide), state.width, state.height)
    if (quality) renderOpts.quality = quality
    if (typeof onProgress === 'function') {
      renderOpts.onProgress = onProgress
      if (typeof am.onProgress === 'function') { try { am.onProgress(onProgress) } catch {} }
    }
    const result = await am.renderVideo(renderOpts)
    const buf = await fs.promises.readFile(output)
    return {
      videoBuffer: buf,
      durationSec: result?.durationSec || (state.durationMs ? state.durationMs / 1000 : 0),
      applied,
      audioApplied,
      state
    }
  } finally {
    await am.close().catch(() => {})
    await fs.promises.unlink(output).catch(() => {})
  }
}

async function uploadTmp(buffer) {
  try {
    const form = new FormData()
    form.append('file', new Blob([buffer]), 'reze-amrender.mp4')
    const res = await fetch('https://tmpfile.link/api/upload', {
      method: 'POST', body: form, signal: AbortSignal.timeout(30000)
    })
    if (!res.ok) return null
    const data = await res.json()
    return data?.downloadLink || null
  } catch { return null }
}

// error mentah am-render (libEGL hilang, ffmpeg hilang, dll) diterjemahkan jadi pesan yang bisa ditindaklanjuti
const explained = (fn) => async (...args) => {
  try { return await fn(...args) } catch (e) { throw amnative.explain(e) }
}

module.exports = {
  cleanTitle, parseResolution, safeHeight, groupSlots,
  imageBuffer, videoBuffer, mimeOf,
  getAM, inspectPreset: explained(inspectPreset), inspectProjects: explained(inspectProjects), renderVideo: explained(renderVideo), uploadTmp
}
