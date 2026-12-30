const { get_text } = require('../http')
const { buat_error } = require('../errors')

async function mediafire(url) {
  const html = await get_text(url, { timeout: 60000 })

  let langsung = null
  const acak = html.match(/data-scrambled-url="([^"]+)"/i)
  if (acak) {
    try { langsung = Buffer.from(acak[1], 'base64').toString('utf8') } catch {}
  }
  if (!langsung) {
    const m = html.match(/id="downloadButton"[^>]*href="([^"]+)"/i) || html.match(/href="(https?:\/\/download[^"]+)"/i)
    if (m) langsung = m[1]
  }
  if (!langsung || !/^https?:\/\//.test(langsung)) {
    // Fallback scrapr resolver (halaman MediaFire baru tidak selalu punya href langsung).
    try {
      const scrapr = require('@coflyn/scrapr')
      const r = await scrapr.resolver.mediafire(url)
      if (r && r.status && r.result && r.result.url) {
        const res = r.result
        return {
          title: res.filename || 'MediaFire File',
          author: '',
          thumbnail: res.thumbnail || null,
          media: [{ type: 'file', url: res.url, filename: res.filename || '', size: res.size || null, ext: res.filename && res.filename.includes('.') ? res.filename.split('.').pop().toLowerCase() : '' }],
          audio: null
        }
      }
    } catch {}
    throw buat_error('media_kosong', 'mediafire: link download tidak ditemukan, file mungkin sudah dihapus')
  }

  const judul = (html.match(/<meta property="og:title" content="([^"]+)"/i) || [])[1] || ''
  const nama = ((html.match(/<div class="filename">([^<]+)</i) || [])[1] || judul || decodeURIComponent(langsung.split('/').pop().split('?')[0] || 'file')).trim()
  const ukuran = (html.match(/Download\s*\(([^)]+)\)/i) || [])[1] || null
  const ext = nama.includes('.') ? nama.split('.').pop().toLowerCase() : ''
  const gambar = (html.match(/<meta property="og:image" content="([^"]+)"/i) || [])[1] || null

  return {
    title: nama,
    author: '',
    thumbnail: gambar,
    media: [{ type: 'file', url: langsung, filename: nama, size: ukuran, ext }],
    audio: null
  }
}

module.exports = [mediafire]
