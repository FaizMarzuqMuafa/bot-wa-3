// ───────── douyin2 ─────────
// Dipecah dari plugins/download/video.js (dulu digabung dengan fitur lain dalam satu file)

import { wrapClassic, oneCommand } from '../../lib/engine/plugins.js'
import fetch from 'node-fetch'
import { createRequire } from 'node:module'
const _require = createRequire(import.meta.url)

const _douyin = (() => {
// Douyin downloader
// API : api.siputzx.my.id (api-faa.my.id diblokir Cloudflare/timeout)

let handler = async (m, { conn, args }) => {
  if (!args[0]) {
    return m.reply('Masukkan link Douyin!\n\nContoh:\n.douyin https://v.douyin.com/xxxxx')
  }

  try {
    let url = encodeURIComponent(args[0])
    let title = '-'
    let thumbnail = null
    let videoUrl = null

    try {
      let res = await fetch(`https://api.siputzx.my.id/api/d/douyin?url=${url}`)
      let json = await res.json()
      let data = json?.data
      let dl = (data?.downloads || []).find((x) => x && x.url)
      if (json?.status && dl) {
        title = data.title || title
        thumbnail = data.thumbnail || null
        videoUrl = dl.url
      }
    } catch {}

    if (!videoUrl) {
      const { douyin } = _require('btch-downloader')
      const r = await douyin(args[0])
      const d = r?.result?.data
      const link = (d?.links || []).find((x) => x && x.url)
      if (!d || !link) throw 'Gagal mengambil data Douyin'
      title = d.title || title
      thumbnail = d.thumbnail || null
      videoUrl = link.url
    }

    let caption = `
*DOUYIN DOWNLOADER*

◈ *Judul:* ${title}
`.trim()

    let thumbBuffer = null
    if (thumbnail) {
      try {
        let t = await fetch(thumbnail)
        thumbBuffer = await t.buffer()
      } catch {}
    }

    await conn.sendMessage(m.chat, {
      video: { url: videoUrl },
      caption,
      jpegThumbnail: thumbBuffer
    }, { quoted: m })
  } catch (e) {
    console.error(e)
    m.reply('Terjadi kesalahan saat mengambil video')
  }
}

handler.help = ['douyin <url>']
handler.tags = ['download']
handler.command = ['douyin']
handler.limit = true

const __plugin = wrapClassic(handler)

  return __plugin
})()

_douyin.tags = ['download']   // kategori menu (dulu dari mergePlugins)

// satu command = nama file
export default oneCommand(_douyin, 'douyin2', { subs: false, as: 'douyin' })
