import axios from 'axios'
import { reactTo } from '../../lib/core/file.js'

const fmt = (n) => {
    n = Number(n)
    if (!n || isNaN(n)) return '0'
    if (n >= 1e9) return (n / 1e9).toFixed(1) + 'M'
    if (n >= 1e6) return (n / 1e6).toFixed(1) + 'jt'
    if (n >= 1e3) return (n / 1e3).toFixed(1) + 'rb'
    return String(n)
}

async function stalkX(username) {
    username = username.replace(/^@/, '')
    const url = `https://x.com/${username}`
    const p = { username, name: '', description: '', avatar: '', banner: '', posts: '0', joined: '', followers: 0, following: 0, url }

    // API publik fxtwitter (fallback vxtwitter) — halaman x.com sekarang butuh login
    try {
        const { data: j } = await axios.get(`https://api.fxtwitter.com/${encodeURIComponent(username)}`, { timeout: 12000 })
        const u = j?.user
        if (u && u.screen_name) {
            p.username = u.screen_name
            p.name = u.name || ''
            p.description = u.description || ''
            p.avatar = u.avatar_url || ''
            p.banner = u.banner_url || ''
            p.posts = u.tweets != null ? String(u.tweets) : '0'
            p.joined = u.joined ? new Date(u.joined).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
            p.followers = Number(u.followers) || 0
            p.following = Number(u.following) || 0
            p.url = u.url || url
            return p
        }
    } catch {}

    try {
        const { data: u } = await axios.get(`https://api.vxtwitter.com/${encodeURIComponent(username)}`, { timeout: 12000 })
        if (u && u.screen_name) {
            p.username = u.screen_name
            p.name = u.name || ''
            p.description = u.description || ''
            p.avatar = (u.profile_image_url || '').replace('_normal', '')
            p.banner = u.banner_url || ''
            p.posts = '0'
            p.joined = u.joined ? new Date(u.joined).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
            p.followers = Number(u.followers_count) || 0
            p.following = Number(u.following_count) || 0
            p.url = u.url || url
            return p
        }
    } catch {}

    throw new Error('Akun X tidak ditemukan.')
}

async function send(sock, m, reply, caption, photo) {
    if (photo) {
        try { return await sock.sendMessage(m.chat, { image: { url: photo }, caption }, { quoted: m }) } catch {}
    }
    return reply(caption)
}

let handler = async (m, { sock, text, prefix, command, reply }) => {
    const target = String(text || '').trim().split(/\s+/)[0]
    if (!target) return reply(`Masukkan username X (Twitter).\n\nContoh:\n${prefix}${command} mrbeast`)
    try {
        await reactTo(sock, m, '◔')
        const r = await stalkX(target)
        const caption = [
            '*𝕏 X (TWITTER) STALK*', '',
            `◉ Username : @${r.username}`,
            r.name ? `◈ Nama : ${r.name}` : '',
            `◉ Followers : ${fmt(r.followers)}`,
            `→ Following : ${fmt(r.following)}`,
            r.posts !== '0' ? `✎ Postingan : ${r.posts}` : '',
            r.joined ? `◈ Bergabung : ${r.joined}` : '',
            r.description ? `◈ Bio : ${r.description}` : '',
            `⌁ ${r.url}`,
        ].filter(Boolean).join('\n')
        await send(sock, m, reply, caption, r.avatar)
        await reactTo(sock, m, '✓')
    } catch (e) {
        await reactTo(sock, m, '✗')
        reply(`✗ ${e.message || 'Gagal mengambil profil.'}`)
    }
}

handler.command = ['xtstalk']
handler.help = ['xtstalk']
handler.tags = ['stalker']
handler.limit = true

export default handler
