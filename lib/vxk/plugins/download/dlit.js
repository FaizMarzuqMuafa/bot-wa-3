// ───────── dlit ─────────
// Dipecah dari plugins/download/instagram.js (dulu digabung dengan fitur lain dalam satu file)

import axios from 'axios'
import * as cheerio from 'cheerio'
import { wrapClassic, oneCommand } from '../../lib/engine/plugins.js'

const _instatiktok = (() => {
/*
fitur : InstaTiktok download
desk : support fb,ig,tiktok
source : https://whatsapp.com/channel/0029Vb7JOvhEwEjnQgO8Ui3d
*/

let handler = async (m, { conn, args, usedPrefix, command }) => {
  if (args.length < 2) return m.reply(`Contoh:\n${usedPrefix + command} tiktok https://vt.tiktok.com/ZSBKKk4HS/`)

  const platform = args[0].toLowerCase()
  const inputUrl = args[1]

  if (!['instagram', 'tiktok', 'facebook'].includes(platform))
    return m.reply('Platform tidak valid! Gunakan: instagram, tiktok, atau facebook')

  try {
    // instatiktok.com sudah tidak merespon; pakai socialdl (IG/TikTok/FB) yang sudah diuji.
    const r = await axios.get(`https://api.siputzx.my.id/api/d/socialdl?url=${encodeURIComponent(inputUrl)}`, { timeout: 30000 })
    const d = r?.data?.data
    if (!r?.data?.status || !d) throw new Error('Gagal ambil data')

    const videos = (d.videos || []).filter((v) => v && v.url).map((v) => v.url)
    const images = (d.images || []).map((im) => (typeof im === 'string' ? im : im?.url)).filter(Boolean)
    const links = videos.length ? videos : images
    if (!links.length) throw new Error('Link download tidak ditemukan')

    const isVideo = videos.length > 0
    for (const link of links.slice(0, 8)) {
      if (isVideo) await conn.sendMessage(m.chat, { video: { url: link }, caption: `✓ Hasil download dari ${platform}` }, { quoted: m })
      else await conn.sendMessage(m.chat, { image: { url: link }, caption: `✓ Hasil download dari ${platform}` }, { quoted: m })
    }
  } catch (e) {
    m.reply(`✗ Gagal: ${e.message || e}`)
  }
}

handler.help = ['dlit <platform> <url>']
handler.tags = ['download']
handler.command = ['dlit']
handler.limit = true

const __plugin = wrapClassic(handler)

  return __plugin
})()

_instatiktok.tags = ['download']   // kategori menu (dulu dari mergePlugins)

// satu command = nama file
export default oneCommand(_instatiktok, 'dlit')
