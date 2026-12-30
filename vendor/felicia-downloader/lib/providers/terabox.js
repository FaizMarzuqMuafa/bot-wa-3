const { request, post_json, ua } = require('../http')
const { buat_error } = require('../errors')

const base = 'https://flowvideoplayer.com'

function ambil_cookie(res) {
  const mentah = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : [res.headers.get('set-cookie')].filter(Boolean)
  return mentah.map((c) => c.split(';')[0]).join('; ')
}

async function flowvideo(url) {
  const sesi = await request(base)
  if (!sesi.ok) throw buat_error(`http_${sesi.status}`, `flowvideoplayer membalas http ${sesi.status}`)
  const html = await sesi.text()
  const token = (html.match(/name=["']csrf-token["']\s+content=["']([^"']+)["']/i) || [])[1]
  if (!token) throw buat_error('provider_gagal', 'flowvideoplayer: token csrf tidak ditemukan')

  const hasil = await post_json(`${base}/telegram/bot/search/video`, { url }, {
    headers: {
      'user-agent': ua,
      'x-csrf-token': token,
      'x-requested-with': 'XMLHttpRequest',
      cookie: ambil_cookie(sesi),
      origin: base,
      referer: `${base}/`
    }
  })
  if (!hasil || hasil.error !== false || !Array.isArray(hasil.data) || !hasil.data.length) {
    throw buat_error('media_kosong', 'flowvideoplayer: file tidak ditemukan, pastikan link terabox publik')
  }
  const item = hasil.data[0]
  const alamat = item.download_url || item.stream_final_url || item.stream_url
  if (!alamat) throw buat_error('media_kosong', 'flowvideoplayer: link download kosong')
  return {
    title: item.file_name || '',
    author: '',
    thumbnail: item.thumbnail || null,
    duration: item.duration || null,
    media: [{
      type: 'file',
      url: alamat,
      stream_url: item.stream_final_url || item.stream_url || null,
      filename: item.file_name || '',
      size: item.file_size || null,
      ext: item.extension || ''
    }],
    audio: null
  }
}

module.exports = [flowvideo]
