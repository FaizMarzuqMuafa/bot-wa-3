import { wrapPlugin } from '../../lib/engine/plugins.js'
import axios from 'axios';
const pluginConfig = {
    name: 'waifu',
    alias: [],
    category: 'anime',
    description: 'Random gambar waifu dari berbagai sumber',
    usage: '.waifu',
    example: '.waifu',
    isOwner: false,
    isPremium: false,
    isGroup: false,
    isPrivate: false,
    cooldown: 5,
    energi: 1,
    isEnabled: true
}

// Sumber aktif dicek: nekos.best + nekos.life (waifu.pics & waifu.im DNS mati).
const WAIFU_SOURCES = [
    { url: 'https://nekos.best/api/v2/waifu', source: 'nekos.best', type: 'nekos.best' },
    { url: 'https://nekos.best/api/v2/neko', source: 'nekos.best', type: 'nekos.best' },
    { url: 'https://nekos.life/api/v2/img/waifu', source: 'nekos.life', type: 'nekos.life' },
    { url: 'https://nekos.life/api/v2/img/neko', source: 'nekos.life', type: 'nekos.life' }
]

async function getRandomWaifu() {
    const order = [...WAIFU_SOURCES].sort(() => Math.random() - 0.5)
    for (const src of order) {
        try {
            const response = await axios.get(src.url, { timeout: 12000 })
            const url = src.type === 'nekos.best'
                ? response.data?.results?.[0]?.url
                : response.data?.url
            if (url) return { url, source: src.source }
        } catch (err) {
            console.error('[Waifu] Error:', err.message)
        }
    }

    // Fallback terakhir: gambar waifu dari static pinimg
    const backupImages = [
        'https://i.pinimg.com/originals/e3/30/66/e33066f3cdbddd7ba3e37d2d576e8b66.jpg',
        'https://i.pinimg.com/originals/9b/2d/65/9b2d652e8f9742d6e6767a5eb3424df6.png',
        'https://i.pinimg.com/originals/ee/c1/d8/eec1d883e44ef0a61d11fc6fe3c6d827.jpg',
        'https://i.pinimg.com/originals/7d/cd/4e/7dcd4eedebe7da3d4e9567ede11439e8.jpg',
        'https://i.pinimg.com/originals/42/ca/20/42ca20ce567b97ac89eec4e7ed79f1e1.png'
    ]
    return { url: backupImages[Math.floor(Math.random() * backupImages.length)], source: 'fallback' }
}

async function run(m, { sock }) {
    m.react('💕')
    await m.reply(`◔ *ᴘʀᴏᴄᴇꜱꜱɪɴɢ...*\n\n♡ *Nero MD:* Lagi nyari gambar waifu darling~ tunggu sebentar yaa ◈`)
    
    try {
        const result = await getRandomWaifu()
        
        if (!result || !result.url) {
            throw new Error('Gagal mengambil gambar waifu')
        }
        
        await sock.sendMessage(m.chat, {
            image: { url: result.url },
            caption: `♡ *ᴡᴀɪꜰᴜ ʀᴀɴᴅᴏᴍ* ♡\n\n` +
                    `╭━━━━━━━━━━━━━━━━━━━━━⬣\n` +
                    `┃ ▨ *ꜱᴏᴜʀᴄᴇ*: ${result.source}\n` +
                    `┃ ♡ *ᴡᴀɪꜰᴜ*: Untuk Darling tercinta~\n` +
                    `┃\n` +
                    `┃ ♡ *Nero MD:* Ini waifu nya darling~ jangan liat yang lain ya! ◈\n` +
                    `╰━━━━━━━━━━━━━━━━━━━━━⬣`
        }, { quoted: m })
        
        m.react('✅')
        
    } catch (err) {
        console.error('[Waifu] Error:', err)
        m.react('💔')
        return m.reply(
            `♡ *ᴇʀʀᴏʀ*\n\n` +
            `> ${err.message}\n\n` +
            `> Coba lagi ya darling~ ♡`
        )
    }
}

const handler = wrapPlugin(pluginConfig, (m, ctx) => run(m, { ...ctx, conn: ctx.sock, usedPrefix: ctx.prefix, args: m.args || [] }))

handler.limit = true

export default handler
