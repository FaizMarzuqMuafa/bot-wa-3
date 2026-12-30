import axios from 'axios'
import * as cheerio from 'cheerio'
import { wrapClassic, oneCommand } from '../../lib/engine/plugins.js'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0 Safari/537.36'

// hasil .ncssearch per user (disimpan di modul, bukan di conn)
const searchResults = new Map()

function parsePool(html) {
    const idx = String(html).indexOf('var D=')
    if (idx === -1) return []
    const start = html.indexOf('{', idx + 6)
    if (start === -1) return []
    let depth = 0, inStr = false, esc = false, end = -1
    for (let k = start; k < html.length; k++) {
        const c = html[k]
        if (inStr) {
            if (esc) esc = false
            else if (c === '\\') esc = true
            else if (c === '"') inStr = false
            continue
        }
        if (c === '"') { inStr = true; continue }
        if (c === '{') depth++
        else if (c === '}') { depth--; if (depth === 0) { end = k + 1; break } }
    }
    if (end === -1) return []
    try {
        const d = JSON.parse(html.slice(start, end))
        return Array.isArray(d.pool) ? d.pool : []
    } catch { return [] }
}

class NCS {
    constructor() {
        this.baseUrl = 'https://ncs.io'
        this.tracks = new Map()
    }

    async searchTracks(query = '') {
        try {
            // Situs NCS baru (Next.js) menaruh semua track di var D={"pool":[...]}
            const url = `${this.baseUrl}/free-music${query ? `?q=${encodeURIComponent(query)}` : ''}`
            const { data } = await axios.get(url, { headers: { 'User-Agent': UA }, timeout: 30000 })
            const html = String(data)
            const $ = cheerio.load(html)
            const rows = []
            $('.lrow').each((_, el) => {
                const $r = $(el)
                const $a = $r.find('a.t').first()
                const slug = String($a.attr('href') || '').replace(/^\//, '').trim()
                const title = $a.text().trim()
                if (!slug || !title) return
                const esc = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
                const mm = html.match(new RegExp(`https://audio\\.ncs\\.io/${esc}/original-[^"\\\\ ]+\\.mp3`))
                if (!mm) return
                rows.push({
                    tid: slug,
                    title,
                    artist: $r.find('.a a').first().text().trim() || $r.find('.a').text().trim().slice(0, 40) || '-',
                    image: $r.find('img').first().attr('src') || '',
                    releaseDate: $r.find('.lrow-d').text().trim(),
                    downloadUrl: mm[0],
                    path: `/${slug}`
                })
            })
            const pool = parsePool(html).filter((t) => t && t.mp3 && t.title).map((t) => ({
                tid: t.id || t.slug || t.path,
                title: t.title,
                artist: t.artist || '-',
                image: t.art || '',
                releaseDate: t.from || t.releaseDate || '',
                downloadUrl: t.mp3,
                path: t.path || `/${t.slug || ''}`
            }))
            const tracks = rows.length ? rows : pool
            for (const t of tracks) this.tracks.set(t.tid, t)
            const q = String(query || '').toLowerCase().trim()
            if (!q) return tracks
            const tokens = q.split(/\s+/).filter(Boolean)
            const hit = tracks.filter((t) => {
                const hay = `${t.title} ${t.artist}`.toLowerCase()
                return tokens.every((w) => hay.includes(w))
            })
            return hit.length ? hit : tracks.filter((t) => tokens.some((w) => `${t.title} ${t.artist}`.toLowerCase().includes(w)))
        } catch (err) {
            console.error('[NCS] search:', err.message)
            return []
        }
    }

    async getDownloadInfo(tid) {
        try {
            if (this.tracks.has(tid)) {
                const t = this.tracks.get(tid)
                return { tid, title: t.title, artist: t.artist, downloadUrl: t.downloadUrl, imageUrl: t.image, copyText: '' }
            }
            const tracks = await this.searchTracks('')
            const t = tracks.find((x) => x.tid === tid || x.downloadUrl)
            if (!t) return null
            return { tid, title: t.title, artist: t.artist, downloadUrl: t.downloadUrl, imageUrl: t.image, copyText: '' }
        } catch (err) {
            console.error('[NCS] info:', err.message)
            return null
        }
    }
}

const ncs = new NCS()

async function sendTrack(m, conn, track) {
    const info = await ncs.getDownloadInfo(track.tid)
    if (!info || !info.downloadUrl) return m.reply('⊘ Gagal mengambil link download lagu.')

    const caption =
        `♪ *NCS Music*\n\n` +
        `✦ Judul: ${track.title}\n` +
        `◈ Artis: ${track.artist}\n` +
        `◈ Rilis: ${track.releaseDate}\n` +
        `◈ Link: ${info.downloadUrl}\n\n` +
        `◈ Source: ncs.io`

    try {
        const cover = info.imageUrl || track.image
        if (cover) await conn.sendFile(m.chat, cover, 'ncs.jpg', caption, m)
        else await m.reply(caption)

        await conn.sendMessage(m.chat, {
            audio: { url: info.downloadUrl },
            mimetype: 'audio/mpeg',
            fileName: `${track.title} - ${track.artist}.mp3`,
            ptt: false
        }, { quoted: m })
    } catch (e) {
        console.error('[NCS] kirim:', e)
        await m.reply('◈ Gagal mengirim file audio.\nLink manual:\n' + info.downloadUrl)
    }
}

let handler = async (m, { conn, text, command, usedPrefix }) => {
    const p = usedPrefix || '.'
    const q = (text || '').trim()

    if (command === 'playncs') {
        let tracks
        if (q) {
            await m.reply('◈ Mencari lagu NCS...')
            tracks = await ncs.searchTracks(q)
            if (!tracks.length) return m.reply('◈ Tidak ada hasil ditemukan di NCS.io.')
        } else {
            await m.reply('◈ Mengambil lagu acak...')
            tracks = await ncs.searchTracks('')
            if (!tracks.length) return m.reply('◈ Tidak bisa mengambil daftar lagu NCS.')
            tracks = [tracks[Math.floor(Math.random() * tracks.length)]]
        }
        return sendTrack(m, conn, tracks[0])
    }

    if (command === 'ncssearch') {
        if (!q) return m.reply(`❀ Contoh: *${p}ncssearch Invincible*`)

        await m.reply('◈ Sedang mencari lagu di NCS.io...')
        const results = await ncs.searchTracks(q)
        if (!results.length) return m.reply('◈ Tidak ada hasil ditemukan.')

        let list = `♫ *Hasil pencarian NCS untuk:* ${q}\n\n`
        results.slice(0, 10).forEach((v, i) => {
            list += `*${i + 1}.* ${v.title} - ${v.artist}\n◈ ${v.releaseDate}\n\n`
        })
        list += `Ketik *${p}ncsplay [nomor]* untuk memutar lagu dari hasil pencarian.\nContoh: *${p}ncsplay 1*`

        searchResults.set(m.sender, results.slice(0, 10))
        return m.reply(list)
    }

    if (command === 'ncsplay') {
        const num = parseInt(q)
        if (isNaN(num)) return m.reply(`◈ Ketik nomor hasil pencarian, contoh: *${p}ncsplay 1*`)

        const results = searchResults.get(m.sender)
        if (!results) return m.reply(`◈ Kamu belum melakukan pencarian. Gunakan *${p}ncssearch [judul]* dulu.`)

        const track = results[num - 1]
        if (!track) return m.reply('△ Nomor tidak valid.')

        await m.reply('◈ Mengambil lagu...')
        return sendTrack(m, conn, track)
    }
}

handler.help = ['playncs', 'ncssearch', 'ncsplay']
handler.tags = ['download']
handler.command = ['playncs', 'ncssearch', 'ncsplay']
handler.limit = true
handler.register = true

const __plugin = wrapClassic(handler)
__plugin.tags = ['download']

// satu command = nama file; ncssearch & ncsplay jadi sub-command (tetap bisa dipanggil langsung)
export default oneCommand(__plugin, 'playncs')
