const crypto = require('crypto')
const { post_form, ua } = require('../http')
const { buat_error } = require('../errors')

function buat_cftoken() {
  return [
    '0',
    crypto.randomBytes(16).toString('hex'),
    crypto.randomBytes(32).toString('base64url'),
    crypto.randomBytes(64).toString('base64url'),
    crypto.randomBytes(32).toString('hex')
  ].join('.')
}

async function x2twitter(url) {
  const sesi = crypto.randomBytes(16).toString('hex')
  const cari = await post_form('https://x2twitter.com/api/ajaxSearch', { q: url, lang: 'id', cftoken: buat_cftoken() }, {
    headers: {
      'x-requested-with': 'XMLHttpRequest',
      origin: 'https://x2twitter.com',
      referer: 'https://x2twitter.com/id',
      'user-agent': ua,
      cookie: `_session=${sesi}; lang=id`
    }
  })
  if (!cari || cari.status !== 'ok' || !cari.data) {
    throw buat_error('provider_gagal', 'x2twitter: gagal mengambil data, pastikan tweet publik dan memiliki video')
  }
  const html = cari.data
  const thumbnail = (html.match(/<img\s+src="([^"]+)"/) || [])[1] || null
  const token_list = [...html.matchAll(/href="https:\/\/dl\.snapcdn\.app\/get\?token=([^"]+)"/g)].map((m) => m[1])

  const media = token_list.map((token) => {
    try {
      const isi = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString('utf-8'))
      if (isi.filename && /\.(jpg|jpeg|png)$/i.test(isi.filename)) return null
      return {
        type: 'video',
        url: `https://dl.snapcdn.app/get?token=${token}`,
        quality: isi.filename ? isi.filename.split('_').pop().replace('.mp4', '') : 'unknown',
        ext: 'mp4'
      }
    } catch {
      return null
    }
  }).filter(Boolean)

  if (!media.length) throw buat_error('media_kosong', 'x2twitter: tidak ada video di tweet ini')

  let audio = null
  const audio_url = (html.match(/data-audioUrl="([^"]+)"/) || [])[1]
  const media_id = (html.match(/data-mediaId="([^"]+)"/) || [])[1]
  const host_convert = (html.match(/k_url_convert\s*=\s*"([^"]+)"/) || [])[1] || 'https://s1.twcdn.net/api/json/convert'
  const exp = (html.match(/k_exp\s*=\s*"([^"]+)"/) || [])[1]
  const token = (html.match(/k_token\s*=\s*"([^"]+)"/) || [])[1]
  if (audio_url && media_id && exp && token) {
    try {
      const konversi = await post_form(host_convert, {
        ftype: 'mp3',
        v_id: media_id,
        audioUrl: audio_url,
        audioType: 'video/mp4',
        fquality: '128',
        fname: 'X2Twitter.com',
        exp,
        token
      })
      if (konversi && konversi.status === 'success') audio = { url: konversi.result, ext: 'mp3' }
    } catch {
      audio = null
    }
  }

  return { title: '', author: '', thumbnail, media, audio }
}

module.exports = [x2twitter]
