const crypto = require('crypto')
const { post_form } = require('../http')
const { buat_error } = require('../errors')

const base = 'https://ssyoutube.com'
const salt = '384d5028ee4a399f6cae0175025a1708aa924fc0ccb08be1aa359cd856dd1639'
const fixed_ts = '1765962059039'
const ekstensi_audio = ['mp3', 'm4a', 'opus', 'ogg', 'wav']

function format_ukuran(bytes) {
  if (!bytes) return null
  const satuan = ['b', 'kb', 'mb', 'gb']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), satuan.length - 1)
  return `${parseFloat((bytes / Math.pow(1024, i)).toFixed(2))} ${satuan[i]}`
}

async function ssyoutube(url) {
  const ts = Date.now().toString()
  const sig = crypto.createHash('sha256').update(url + ts + salt).digest('hex')
  const data = await post_form(`${base}/api/convert`, {
    sf_url: url,
    ts,
    _ts: fixed_ts,
    _tsc: '0',
    _s: sig
  }, {
    headers: {
      accept: 'application/json, text/plain, */*',
      origin: base,
      referer: `${base}/`
    }
  })
  if (!data || !Array.isArray(data.url) || !data.url.length) {
    throw buat_error('provider_gagal', 'ssyoutube: gagal mengambil data, server mungkin memblokir permintaan')
  }
  const media = data.url
    .filter((item) => item && item.url && !item.no_audio)
    .map((item) => {
      const ext = String(item.ext || '').toLowerCase()
      return {
        type: ekstensi_audio.includes(ext) ? 'audio' : 'video',
        url: item.url,
        quality: item.quality || item.subname || null,
        ext,
        size: format_ukuran(item.filesize)
      }
    })
  if (!media.length) throw buat_error('media_kosong', 'ssyoutube: tidak ada format yang bisa diunduh')
  return {
    title: (data.meta && data.meta.title) || '',
    author: '',
    thumbnail: data.thumb || null,
    duration: (data.meta && data.meta.duration) || null,
    media,
    audio: null
  }
}

module.exports = [ssyoutube]
