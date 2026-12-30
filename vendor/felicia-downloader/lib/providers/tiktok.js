const { get_json } = require('../http')
const { buat_error } = require('../errors')

const base = 'https://www.tikwm.com'
const mutlak = (u) => (!u ? null : u.startsWith('http') ? u : base + u)

async function tikwm(url) {
  const json = await get_json(`${base}/api/?url=${encodeURIComponent(url)}&hd=1`)
  if (!json || json.code !== 0 || !json.data) {
    throw buat_error('provider_gagal', `tikwm: ${json && json.msg ? json.msg : 'respons tidak valid'}`)
  }
  const d = json.data
  const media = []
  if (Array.isArray(d.images) && d.images.length) {
    d.images.forEach((u) => media.push({ type: 'image', url: mutlak(u), ext: 'jpg' }))
  } else {
    if (d.hdplay) media.push({ type: 'video', url: mutlak(d.hdplay), quality: 'hd', ext: 'mp4' })
    if (d.play) media.push({ type: 'video', url: mutlak(d.play), quality: 'sd', ext: 'mp4' })
  }
  if (!media.length) throw buat_error('media_kosong', 'tikwm: tidak ada media')
  return {
    title: d.title || '',
    author: d.author ? (d.author.unique_id || d.author.nickname) : '',
    thumbnail: mutlak(d.cover),
    media,
    audio: d.music ? { url: mutlak(d.music), title: d.music_info && d.music_info.title, ext: 'mp3' } : null
  }
}

async function yuulabs(url) {
  const json = await get_json(`https://api.yuulabs.web.id/api/downloader/tiktok?url=${encodeURIComponent(url)}`, { timeout: 30000 })
  if (!json || !json.status || !json.result) {
    throw buat_error('provider_gagal', `yuulabs: ${(json && json.message) || 'respons tidak valid'}`)
  }
  const r = json.result
  const media = []
  if (r['hdVideo']) media.push({ type: 'video', url: r['hdVideo'], quality: 'hd', ext: 'mp4' })
  if (r['videoUrl']) media.push({ type: 'video', url: r['videoUrl'], quality: 'sd', ext: 'mp4' })
  if (!media.length) throw buat_error('media_kosong', 'yuulabs: tidak ada link video')
  return {
    title: r.description || '',
    author: r.author || '',
    thumbnail: null,
    media,
    audio: r['audioUrl'] ? { url: r['audioUrl'], ext: 'mp3' } : null
  }
}

module.exports = [tikwm, yuulabs]
