const { buat_error } = require('../errors')
const { muat, batasi } = require('../btch')

async function btch_capcut(url) {
  const { capcut } = muat()
  const d = await batasi(capcut(url))
  if (!d || !d.status || !d['originalVideoUrl']) {
    throw buat_error('media_kosong', 'btch-downloader: video capcut tidak ditemukan, coba link lain')
  }
  return {
    title: d.title || '',
    author: '',
    thumbnail: d.thumbnail || null,
    media: [{ type: 'video', url: d['originalVideoUrl'], ext: 'mp4' }],
    audio: null
  }
}

module.exports = [btch_capcut]
