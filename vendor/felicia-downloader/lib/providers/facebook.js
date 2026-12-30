const { get_json } = require('../http')
const { buat_error } = require('../errors')
const { muat, batasi } = require('../btch')

function susun(d, sumber) {
  const hd = d['HD'] || d.hd
  const sd = d['Normal_video'] || d.normal_video || d.sd
  const media = []
  if (hd) media.push({ type: 'video', url: hd, quality: 'hd', ext: 'mp4' })
  if (sd) media.push({ type: 'video', url: sd, quality: 'sd', ext: 'mp4' })
  if (!media.length) throw buat_error('media_kosong', `${sumber}: tidak ada link video, pastikan video facebook bersifat publik`)
  return { title: d.title || '', author: '', thumbnail: d.thumbnail || null, media, audio: null }
}

async function azbry_fb(url) {
  const data = await get_json(`https://api.azbry.com/api/download/facebook?url=${encodeURIComponent(url)}`)
  if (!data || !data.status) throw buat_error('provider_gagal', 'azbry: gagal mengambil data facebook')
  return susun(data.data && typeof data.data === 'object' ? data.data : data, 'azbry')
}

async function btch_fb(url) {
  const { fbdown } = muat()
  const data = await batasi(fbdown(url))
  if (!data || !data.status) throw buat_error('provider_gagal', 'btch-downloader: gagal mengambil data facebook')
  return susun(data, 'btch-downloader')
}

module.exports = [azbry_fb, btch_fb]
