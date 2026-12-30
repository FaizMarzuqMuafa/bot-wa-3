const { detect, extract_url } = require('./lib/detect')
const state = require('./lib/state')
const { buat_error, pesan_error, kode_error } = require('./lib/errors')

const daftar = new Map()

function add_provider(platform, fn, { first = false } = {}) {
  if (typeof fn !== 'function') {
    throw buat_error('provider_tidak_valid', 'provider harus berupa function(url, opts)')
  }
  const list = daftar.get(platform) || []
  if (first) list.unshift(fn)
  else list.push(fn)
  daftar.set(platform, list)
}

const [cobalt] = require('./lib/providers/cobalt')
const [ytdlpProvider] = require('./lib/providers/ytdlp')

const bawaan = {
  tiktok: [...require('./lib/providers/tiktok'), cobalt],
  instagram: [...require('./lib/providers/instagram'), cobalt],
  youtube: [...require('./lib/providers/youtube'), cobalt, ytdlpProvider],
  facebook: [...require('./lib/providers/facebook'), cobalt],
  twitter: [...require('./lib/providers/twitter'), cobalt],
  capcut: require('./lib/providers/capcut'),
  terabox: require('./lib/providers/terabox'),
  mediafire: require('./lib/providers/mediafire')
}

for (const [platform, list] of Object.entries(bawaan)) {
  for (const fn of list) add_provider(platform, fn)
}

function config(opts = {}) {
  Object.assign(state, opts)
  return module.exports
}

function gagal(code, pesan, ekstra = {}) {
  return { status: false, code, error: pesan, ...ekstra }
}

async function jalankan(input, opts) {
  try {
    const url = extract_url(input)
    if (!url) return gagal('url_tidak_ditemukan', 'url tidak ditemukan, kirim link yang valid')

    const platform = opts.platform || detect(url)
    if (!platform) {
      return gagal('platform_tidak_didukung', `platform belum didukung, yang tersedia: ${[...daftar.keys()].join(', ')}`, { url })
    }

    const list = daftar.get(platform) || []
    if (!list.length) {
      return gagal('provider_tidak_ada', `belum ada provider untuk ${platform}, tambahkan lewat add_provider`, { platform, url })
    }

    const errors = []
    for (const fn of list) {
      if (typeof fn.skip === 'function' && fn.skip()) continue
      try {
        let hasil = await fn(url, opts)
        if (hasil && Array.isArray(hasil.media)) hasil = { ...hasil, media: hasil.media.filter((x) => x && x.url) }
        if (!hasil || !Array.isArray(hasil.media) || !hasil.media.length) {
          throw buat_error('media_kosong', 'provider tidak mengembalikan media')
        }
        return { status: true, platform, url, ...hasil }
      } catch (e) {
        errors.push({ provider: fn.name || 'provider', code: kode_error(e), message: pesan_error(e) })
      }
    }

    const terakhir = errors[errors.length - 1]
    const ringkas = terakhir ? terakhir.message : 'tidak ada provider yang aktif'
    return gagal('semua_provider_gagal', `gagal mengunduh dari ${platform}: ${ringkas}`, { platform, url, errors })
  } catch (e) {
    return gagal('error_internal', `terjadi kesalahan di felicia-downloader: ${pesan_error(e)}`)
  }
}

async function download(input, opts = {}) {
  const hasil = await jalankan(input, opts)
  if (!hasil.status && opts.lempar) {
    const e = new Error(hasil.error)
    e.code = hasil.code
    e.errors = hasil.errors || []
    e.platform = hasil.platform
    throw e
  }
  return hasil
}

const pintas = (platform) => (url, opts = {}) => download(url, { ...opts, platform })

module.exports = {
  download,
  detect,
  extract_url,
  config,
  add_provider,
  supported: () => [...daftar.keys()],
  tiktokdl: pintas('tiktok'),
  ttdl: pintas('tiktok'),
  instagramdl: pintas('instagram'),
  igdl: pintas('instagram'),
  youtubedl: pintas('youtube'),
  ytdl: pintas('youtube'),
  facebookdl: pintas('facebook'),
  fbdl: pintas('facebook'),
  twitterdl: pintas('twitter'),
  twdl: pintas('twitter'),
  capcutdl: pintas('capcut'),
  ccdl: pintas('capcut'),
  teraboxdl: pintas('terabox'),
  tbdl: pintas('terabox'),
  mediafiredl: pintas('mediafire'),
  mfdl: pintas('mediafire')
}

module.exports.feliciadl = module.exports
