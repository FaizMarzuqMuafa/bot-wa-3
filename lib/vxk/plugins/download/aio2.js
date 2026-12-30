// ───────── aio2 ─────────
// Dipecah dari plugins/download/aio.js (dulu digabung dengan fitur lain dalam satu file)

import { wrapClassic, oneCommand } from '../../lib/engine/plugins.js'
import fetch from 'node-fetch'
import { aiodl } from '../../lib/services/scraper.js'

const _aio2 = (() => {
let handler = async (m, { conn, text, usedPrefix, command }) => {
  await m.react('✨')

  if (!text) {
    return conn.reply(
      m.chat,
      `Example : ${usedPrefix + command} https://vt.tiktok.com/xxxx`,
      m
    )
  }

  try {
    // global.APIs.faa sudah diblokir Cloudflare/timeout; pakai aiodl (fallback multi-provider).
    const result = await aiodl(text.trim())
    const media = (result?.media || []).find((x) => x && x.url && (x.type === 'video' || x.type === 'image'))
    if (!media) throw 'Gagal mengambil data.'

    await conn.sendMessage(m.chat, media.type === 'image'
      ? { image: { url: media.url }, caption: result.title || 'Media berhasil diunduh' }
      : { video: { url: media.url }, caption: result.title || 'Video berhasil diunduh' }, { quoted: m })
  } catch (e) {
    console.error(e)
    conn.reply(m.chat, '△ Gagal mengambil video.', m)
  }
}

handler.help = ['aio2 <url>']
handler.tags = ['download']
handler.command = ['aio2']
handler.limit = true

const __plugin = wrapClassic(handler)

  return __plugin
})()

_aio2.tags = ['download']   // kategori menu (dulu dari mergePlugins)

// satu command = nama file
export default oneCommand(_aio2, 'aio2')
