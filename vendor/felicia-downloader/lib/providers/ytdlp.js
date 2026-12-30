// Fallback YouTube pakai yt-dlp (untuk kasus cobalt error.api.youtube.login / instance mati).
const { buat_error } = require('../errors')
const { ytdlpGet, ytdlpFetch } = require('../../../../lib/ytdlp')

const YT_ID = /(?:youtube\.com\/(?:[^/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=|shorts\/)|youtu\.be\/)([\w-]{11})/

async function ytdlpProvider(url, opts = {}) {
  const audioOnly = !!opts.audio_only
  const info = await ytdlpGet(url, { audio: audioOnly, height: 720 })
  if (!info || !info.url) throw buat_error('provider_gagal', 'yt-dlp: gagal mengambil link YouTube')
  let buf = null
  try { buf = await ytdlpFetch(info.url, undefined, 180000) } catch (e) {
    throw buat_error('provider_gagal', `yt-dlp fetch: ${e.message}`)
  }
  const m = String(url).match(YT_ID)
  const id = m ? m[1] : null
  const media = [{
    type: audioOnly ? 'audio' : 'video',
    url: info.url,
    quality: audioOnly ? 'audio' : '720p',
    ext: audioOnly ? info.ext : 'mp4',
    buf,
    filename: `${String(info.title || 'YouTube').replace(/[\\/:*?"<>|]/g, '').slice(0, 80)}.${audioOnly ? info.ext : 'mp4'}`,
    mimetype: audioOnly ? (info.ext === 'm4a' ? 'audio/mp4' : 'audio/mpeg') : 'video/mp4',
  }]
  return {
    title: info.title || 'YouTube',
    author: '',
    thumbnail: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null,
    duration: info.duration || null,
    media,
    audio: audioOnly ? null : null,
  }
}

ytdlpProvider.skip = () => false

module.exports = [ytdlpProvider]
