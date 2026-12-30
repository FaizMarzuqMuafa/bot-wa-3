const { post_json } = require('../http')
const { buat_error } = require('../errors')
const state = require('../state')

function daftar_instance() {
  const dari_env = (process.env.FELICIA_COBALT || '').split(',').map((s) => s.trim()).filter(Boolean)
  return [...(state.cobalt_instances || []), ...dari_env]
}

async function cobalt(url, opts = {}) {
  const daftar = daftar_instance()
  const body = {
    url,
    videoQuality: opts.quality || '720',
    downloadMode: opts.audio_only ? 'audio' : 'auto',
    filenameStyle: 'basic'
  }
  const headers = state.cobalt_auth ? { authorization: state.cobalt_auth } : {}

  let terakhir = null
  for (const base of daftar) {
    let host = base
    try { host = new URL(base).hostname } catch {}
    try {
      const d = await post_json(base.replace(/\/$/, '') + '/', body, { headers })
      if (!d) throw buat_error('respons_tidak_valid', 'respons kosong')
      if (d.status === 'error') throw buat_error('provider_gagal', (d.error && d.error.code) || 'error')

      const media = []
      if (d.status === 'tunnel' || d.status === 'redirect') {
        const ext = (d.filename || '').split('.').pop() || 'mp4'
        media.push({ type: opts.audio_only ? 'audio' : 'video', url: d.url, filename: d.filename, ext })
      } else if (d.status === 'picker' && Array.isArray(d.picker)) {
        d.picker.forEach((p) => media.push({ type: p.type === 'photo' ? 'image' : (p.type || 'video'), url: p.url }))
        if (d.audio) media.push({ type: 'audio', url: d.audio, ext: 'mp3' })
      }
      if (!media.length) throw buat_error('media_kosong', 'tidak ada media')
      return { title: d.filename || '', author: '', thumbnail: null, media, audio: null }
    } catch (e) {
      terakhir = buat_error(e.code || 'provider_gagal', `cobalt (${host}): ${e.message}`)
    }
  }
  throw terakhir || buat_error('provider_gagal', 'cobalt: tidak ada instance')
}

cobalt.skip = () => daftar_instance().length === 0

module.exports = [cobalt]
