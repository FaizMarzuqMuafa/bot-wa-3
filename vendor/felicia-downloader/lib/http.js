const state = require('./state')
const { buat_error, ubah_error } = require('./errors')

const ua = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'

function host_dari(url) {
  try { return new URL(url).hostname } catch { return 'server' }
}

function cek_status(res, url) {
  if (res.ok) return
  const host = host_dari(url)
  if (res.status === 429) throw buat_error('rate_limit', `terlalu banyak permintaan ke ${host}, coba lagi nanti`)
  throw buat_error(`http_${res.status}`, `${host} membalas http ${res.status}`)
}

async function request(url, opts = {}) {
  const { timeout = state.timeout, headers = {}, ...sisa } = opts
  try {
    return await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(timeout),
      headers: { 'user-agent': ua, ...headers },
      ...sisa
    })
  } catch (e) {
    throw ubah_error(e, url)
  }
}

async function baca_json(res, url) {
  try {
    return await res.json()
  } catch {
    throw buat_error('respons_tidak_valid', `respons dari ${host_dari(url)} bukan json yang valid`)
  }
}

async function get_json(url, opts) {
  const res = await request(url, opts)
  cek_status(res, url)
  return baca_json(res, url)
}

async function get_text(url, opts) {
  const res = await request(url, opts)
  cek_status(res, url)
  return res.text()
}

async function post_json(url, body, opts = {}) {
  const res = await request(url, {
    method: 'POST',
    ...opts,
    headers: { 'content-type': 'application/json', accept: 'application/json', ...(opts.headers || {}) },
    body: JSON.stringify(body)
  })
  if (!res.ok) {
    let data = null
    try { data = await res.json() } catch {}
    if (data) return data
    cek_status(res, url)
  }
  return baca_json(res, url)
}

async function post_form(url, body, opts = {}) {
  const res = await request(url, {
    method: 'POST',
    ...opts,
    headers: { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8', ...(opts.headers || {}) },
    body: new URLSearchParams(body).toString()
  })
  cek_status(res, url)
  return baca_json(res, url)
}

module.exports = { request, get_json, get_text, post_json, post_form, cek_status, ua }
