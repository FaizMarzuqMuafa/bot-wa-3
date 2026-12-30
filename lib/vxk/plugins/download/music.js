// ───────── soundcloud ─────────
// .soundcloud <judul / link SoundCloud>
// kaizenapi.my.id sudah mati (HTML 530); pakai SoundCloud API v2 lewat soundcloud-dl.
import { wrapClassic, oneCommand, mergePlugins } from '../../lib/engine/plugins.js'
import { scResolve, scSendTrack } from './soundcloud-dl.js'

const _soundcloud = (() => {

let handler = async (m, { conn, text, reply }) => {
  const q = String(text || '').trim()
  if (!q) throw 'Masukkan judul lagu atau link SoundCloud!'

  await m.react('🕒')

  try {
    let url = q
    if (!/soundcloud\.com|snd\.sc/i.test(q)) {
      const r = await fetch('https://api.siputzx.my.id/api/s/soundcloud?query=' + encodeURIComponent(q))
      const j = await r.json()
      const first = (j?.data || []).find((x) => x && x.permalink_url)
      if (!first) throw 'Lagu tidak ditemukan.'
      url = first.permalink_url
    }

    const data = await scResolve(url)
    if (data.kind !== 'track') throw 'Kirim link satu lagu SoundCloud (bukan playlist).'

    const replyFn = reply || ((t) => m.reply(t))
    const sock = conn && conn.sendMessage ? conn : m.sock
    await scSendTrack(sock, m, replyFn, data)
    await m.react('✓')
  } catch (e) {
    await m.react('✗').catch(() => {})
    throw typeof e === 'string' ? e : (e?.message || 'Yahh error.')
  }
}

handler.help = ['soundcloudplay']
handler.tags = ['download']
handler.command = ['soundcloud']
handler.limit = true

const __plugin = wrapClassic(handler)

  return __plugin
})()

const __plugin = mergePlugins(
    'download',
    _soundcloud
)

// satu command = nama file; command lama jadi sub-command
export default oneCommand(__plugin, 'music')
