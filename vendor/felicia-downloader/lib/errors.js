function buat_error(code, message) {
  const e = new Error(message)
  e.code = code
  return e
}

function pesan_error(e) {
  if (!e) return 'error tidak diketahui'
  return e.message || String(e)
}

function kode_error(e) {
  return (e && e.code && typeof e.code === 'string') ? e.code : 'provider_gagal'
}

function ubah_error(e, url) {
  if (e && e.code && typeof e.code === 'string' && e.code.startsWith('http_')) return e
  let host = 'server'
  try { host = new URL(url).hostname } catch {}
  if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
    return buat_error('timeout', `waktu habis saat menghubungi ${host}`)
  }
  if (e && /fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN/i.test(`${e.message} ${e.cause && e.cause.code}`)) {
    return buat_error('koneksi', `gagal terhubung ke ${host}`)
  }
  return e
}

module.exports = { buat_error, pesan_error, kode_error, ubah_error }
