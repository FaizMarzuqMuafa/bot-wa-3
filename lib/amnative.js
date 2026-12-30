'use strict'
// Pastikan native GLES addon milik am-render (.native/package/dist/gles.node) sudah terpasang,
// dan siapkan env (EGL_PLATFORM, AM_FFMPEG, AM_FFPROBE) supaya render headless jalan di panel/container.
// Penyebab "Native GLES binding missing": `npx am-render setup` tidak pernah dijalankan di server.
const fs = require('fs')
const path = require('path')
const { spawn } = require('child_process')

const SETUP_TIMEOUT_MS = 180000
const MIN_GLES_BYTES = 10240
let pending = null

const usable = (p, min) => { try { return !!p && fs.statSync(p).size > min } catch { return false } }

function amRoot() {
  try { return path.resolve(path.dirname(require.resolve('am-render')), '..') } catch {}
  const fallback = path.join(process.cwd(), 'node_modules', 'am-render')
  return fs.existsSync(fallback) ? fallback : ''
}

function backendOf(root) {
  const env = String(process.env.AM_RENDER_BACKEND || '').trim()
  if (env === 'default' || env === 'android-system') return env
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(root, '.native', 'backend.json'), 'utf8'))
    if (cfg && (cfg.backend === 'default' || cfg.backend === 'android-system')) return cfg.backend
  } catch {}
  const termux = process.platform === 'android' || String(process.env.PREFIX || '').includes('com.termux')
  return termux ? 'android-system' : 'default'
}

function bindingPath(root = amRoot()) {
  if (process.env.AM_NATIVE_GLES) return path.resolve(process.env.AM_NATIVE_GLES)
  if (!root) return ''
  const parts = backendOf(root) === 'android-system' ? ['.native', 'android-system', 'package', 'dist', 'gles.node'] : ['.native', 'package', 'dist', 'gles.node']
  return path.join(root, ...parts)
}

function isInstalled() { return usable(bindingPath(), MIN_GLES_BYTES) }

function pickBinary(envNames, resolvers, systemPaths) {
  for (const n of envNames) if (process.env[n] && usable(process.env[n], 100000)) return process.env[n]
  const found = []
  for (const r of resolvers) { try { const p = r(); if (typeof p === 'string') found.push(p) } catch {} }
  found.push(...systemPaths)
  for (const c of found) if (usable(c, 100000)) { try { fs.chmodSync(c, 0o755) } catch {} return c }
  return ''
}

// Aman dipanggil berkali-kali. Tidak menimpa env yang sudah di-set manual.
function configureEnv() {
  if (process.platform === 'linux' && !process.env.EGL_PLATFORM) process.env.EGL_PLATFORM = 'surfaceless'
  if (process.platform === 'linux' && !process.env.LIBGL_ALWAYS_SOFTWARE) process.env.LIBGL_ALWAYS_SOFTWARE = '1'
  if (!process.env.AM_FFMPEG) {
    const bin = pickBinary(['FFMPEG_PATH'], [() => require('ffmpeg-static'), () => require('@ffmpeg-installer/ffmpeg').path], ['/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'])
    if (bin) process.env.AM_FFMPEG = bin
  }
  if (!process.env.AM_FFPROBE) {
    const bin = pickBinary(['FFPROBE_PATH'], [() => require('@ffprobe-installer/ffprobe').path, () => require('ffprobe-static').path], ['/usr/local/bin/ffprobe', '/usr/bin/ffprobe'])
    if (bin) process.env.AM_FFPROBE = bin
  }
}

function runSetup(root) {
  return new Promise((resolve, reject) => {
    const script = path.join(root, 'dist', 'setup-native.mjs')
    if (!fs.existsSync(script)) return reject(new Error(`setup-native.mjs tidak ada di ${root}. Pasang ulang: npm install ./library/am-render.tgz`))
    const backend = backendOf(root)
    const args = [script, '--engine', 'js', ...(backend === 'default' ? [] : ['--backend', backend])]
    const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env }, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    const take = (d) => { out = (out + d).slice(-4000) }
    child.stdout.on('data', take)
    child.stderr.on('data', take)
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('setup native timeout (180 detik) — cek koneksi server ke github.com')) }, SETUP_TIMEOUT_MS)
    child.on('error', (e) => { clearTimeout(timer); reject(e) })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) return resolve(out)
      reject(new Error(`setup native gagal (exit ${code}): ${out.trim().split('\n').slice(-3).join(' | ')}`))
    })
  })
}

// Aman dipanggil berkali-kali & paralel: setup hanya berjalan satu kali; kalau gagal boleh dicoba lagi.
function ensure() {
  configureEnv()
  if (isInstalled()) return Promise.resolve(true)
  if (pending) return pending
  const root = amRoot()
  if (!root) return Promise.reject(new Error('Paket am-render belum terpasang. Jalankan: npm install'))
  const major = Number(process.versions.node.split('.')[0])
  if (major < 24) console.warn(`[amnative] Node ${process.versions.node} terdeteksi; am-render menyarankan Node 24+ (doctor akan menolak di bawah itu).`)
  console.log(`[amnative] gles.node belum ada (${bindingPath(root)}) — mengunduh native addon (sekali saja)...`)
  pending = runSetup(root)
    .then(() => {
      if (!isInstalled()) throw new Error(`Setup selesai tapi file tidak ditemukan/rusak: ${bindingPath(root)}`)
      try { fs.chmodSync(bindingPath(root), 0o755) } catch {}
      console.log('[amnative] native addon terpasang:', bindingPath(root))
      return true
    })
    .finally(() => { pending = null })
  return pending
}

// Ubah error mentah am-render jadi pesan yang bisa ditindaklanjuti.
function explain(err) {
  const msg = String((err && err.message) || err || '')
  let hint = ''
  if (/(libEGL|libGLESv2|libGLdispatch)\.so.*cannot open shared object/i.test(msg)) {
    hint = 'Library OpenGL ES belum ada di container. Pasang paket: libegl1 libgles2 libgl1-mesa-dri (atau minta penyedia panel menambahkannya).'
  } else if (/EGL|GLES|OpenGL/i.test(msg) && /(init|context|display|surface)/i.test(msg)) {
    hint = 'Gagal membuat konteks OpenGL ES headless. Pastikan EGL_PLATFORM=surfaceless dan paket libegl1/libgles2/libgl1-mesa-dri tersedia.'
  } else if (/ffmpeg|ffprobe/i.test(msg) && /(ENOENT|not found|tidak ditemukan)/i.test(msg)) {
    hint = 'ffmpeg/ffprobe tidak ditemukan. Jalankan npm install (ffmpeg-static / @ffmpeg-installer) atau set AM_FFMPEG dan AM_FFPROBE.'
  } else if (/Native GLES binding missing/i.test(msg)) {
    hint = 'Native GLES belum terpasang. Coba lagi sebentar (unduhan otomatis) atau jalankan: npx am-render setup'
  }
  if (!hint) return err instanceof Error ? err : new Error(msg)
  const e = new Error(`${msg} — ${hint}`)
  e.cause = err
  return e
}

module.exports = { ensure, isInstalled, bindingPath, amRoot, configureEnv, explain }

// CLI: node lib/amnative.js  (dipakai postinstall; tidak pernah menggagalkan npm install)
if (require.main === module) {
  ensure().then(() => process.exit(0)).catch((e) => { console.warn('[amnative]', e.message); process.exit(0) })
}
