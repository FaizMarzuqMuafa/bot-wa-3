import { wrapClassic, oneCommand } from '../../lib/engine/plugins.js'
import { capcut } from 'btch-downloader'
import fetch from 'node-fetch'
import { createRequire } from 'node:module'
const _createRequire = createRequire(import.meta.url)

const _capcut = (() => {

async function getCapcutVideo(url) {
  // btch-downloader sudah diuji untuk link capcut.com/tv2/... (capdownloader.com mati 404)
  try {
    const data = await capcut(url)
    if (data?.status && data?.originalVideoUrl) return data.originalVideoUrl
  } catch {}

  try {
    const cc = _createRequire(import.meta.url)('../../../../lib/case/cctemp.js')
    const cct = cc._test || {}
    if (cct.resolveId && cct.scrapeTemplate) {
      const id = await cct.resolveId(url)
      if (id) {
        const info = await cct.scrapeTemplate(id)
        if (info?.videoUrl) return info.videoUrl
      }
    }
  } catch {}

  const res = await fetch(
    "https://capdownloader.com/wp-json/aio-dl/video-data/",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "origin": "https://capdownloader.com",
        "referer": "https://capdownloader.com/",
        "user-agent": "Mozilla/5.0"
      },
      body: JSON.stringify({ url })
    }
  )

  if (!res.ok) throw "Server tidak merespon"

  const data = await res.json().catch(() => ({}))
  const video = data?.medias?.[0]?.url

  if (!video) throw "Media tidak tersedia"

  return video
}

let handler = async (m, { text, conn }) => {
  if (!text) throw "Masukkan link CapCut"
  if (!/capcut\.com/.test(text)) throw "Link tidak valid"

  await m.react("✨")

  try {
    const videoUrl = await getCapcutVideo(text)

    await conn.sendMessage(
      m.chat,
      { video: { url: videoUrl } },
      { quoted: m }
    )

    await m.react("✅")
  } catch (e) {
    console.log(e)
    await m.react("❌")
    m.reply("Gagal mengambil video")
  }
}

handler.help = ["capcut <link>"]
handler.tags = ['download']
handler.command = ['capcut']
handler.limit = true
handler.register = true

const __plugin = wrapClassic(handler)

  return __plugin
})()

_capcut.tags = ['download']   // kategori menu (dulu dari mergePlugins)

// satu command = nama file
export default oneCommand(_capcut, 'capcut')
