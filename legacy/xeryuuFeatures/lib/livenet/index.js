/*
 * Xeryuu-MD V18 | © Pix
 * Informasi bot dan konfigurasi: config.js
 */
const yt = require('./ytliveRelay'), ytT = require('./ytliveTunnel')
const pin = require('./pinliveRelay'), pinT = require('./pinliveTunnel')
const sp = require('./spotifyliveRelay'), spT = require('./spotifyliveTunnel')

let started = false
function start() {
  if (started) return
  started = true
  if (String(process.env.LIVENET || '').toLowerCase() === 'off') { console.log('[livenet] LIVENET=off — ytlive/pinlive/spotifylive tidak dinyalakan'); return }
  const jalan = (nama, r, t, ms) => setTimeout(() => { try { r.nyalakan(); t.nyalakan() } catch (e) { console.log(`[${nama}] gagal nyala:`, e.message) } }, ms)
  jalan('ytlive', yt, ytT, 1000)
  jalan('spotifylive', sp, spT, 6000)
  jalan('pinlive', pin, pinT, 11000)
}
module.exports = { start, yt, ytT, pin, pinT, sp, spT }
