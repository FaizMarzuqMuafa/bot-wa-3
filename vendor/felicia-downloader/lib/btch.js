const { buat_error } = require('./errors')
const state = require('./state')

// Pengganti lokal btch-downloader (dependency dihapus dari package.json).
// Endpoint & header sama dengan yang dipakai btch-downloader.
const BTCH_BASE = 'https://backend1.tioo.eu.org'
const BTCH_VERSION = '6.4.0'

async function btchGet(endpoint, url) {
  const target = new URL(`${BTCH_BASE}/${endpoint}`)
  target.searchParams.append('url', url)
  const res = await fetch(target, {
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': `btch/${BTCH_VERSION}`,
      'X-Client-Version': BTCH_VERSION,
    },
    signal: AbortSignal.timeout(60000),
  })
  if (!res.ok) throw new Error(`${res.status} ${res.statusText || 'Unknown'}`)
  return await res.json()
}

async function capcut(url) {
  try {
    const data = await btchGet('capcut', url)
    return { status: true, ...(data && typeof data === 'object' ? data : {}) }
  } catch (e) {
    return { status: false, message: (e && e.message) || 'Unknown error' }
  }
}

async function fbdown(url) {
  try {
    const data = await btchGet('fbdown', url)
    return {
      status: true,
      Normal_video: data && data.Normal_video,
      HD: data && data.HD,
    }
  } catch (e) {
    return { status: false, message: (e && e.message) || 'Unknown error' }
  }
}

function muat() {
  return { capcut, fbdown }
}

async function batasi(janji) {
  let jam
  const batas = new Promise((_, tolak) => {
    jam = setTimeout(() => tolak(buat_error('timeout', 'yah waktu habis saat menghubungi btch-downloader kak')), state.timeout)
  })
  try {
    return await Promise.race([janji, batas])
  } finally {
    clearTimeout(jam)
  }
}

module.exports = { muat, batasi }
