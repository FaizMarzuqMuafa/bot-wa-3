import axios from 'axios'
import * as cheerio from 'cheerio'
import { wrapPlugin } from '../../lib/engine/plugins.js'

const pluginConfig = {
    name: 'nomerhoki',
    alias: ['nomorhoki', 'ceknomor'],
    category: 'primbon',
    description: 'Cek keberuntungan nomor HP',
    usage: '.nomerhoki <nomor>',
    example: '.nomerhoki 6281234567890',
    isOwner: false,
    isPremium: false,
    isGroup: false,
    isPrivate: false,
    cooldown: 5,
    energi: 0,
    isEnabled: true
}

async function nomorHokiPrimbonCom(nomor) {
    const body = new URLSearchParams({ nomer: nomor, submit: ' Submit! ' })
    const { data: html } = await axios.post('https://primbon.com/nomor_hoki.php', body.toString(), {
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/122.0 Safari/537.36'
        },
        timeout: 20000
    })
    const $ = cheerio.load(String(html || ''))
    $('script, style').remove()
    const text = $('body').text().replace(/\s+/g, ' ').trim()
    const num = (re, fallback = 0) => {
        const m = text.match(re)
        return m ? Number(String(m[1]).replace(',', '.')) : fallback
    }
    const bagua = num(/Angka Bagua Shuzi\s*:\s*([\d.,]+)/i)
    const posPart = (text.match(/ENERGI POSITIF([\s\S]*?)%\s*=\s*([\d.,]+)/i) || [])
    const negPart = (text.match(/ENERGI NEGATIF([\s\S]*?)%\s*=\s*([\d.,]+)/i) || [])
    if (!bagua && !posPart.length) return null
    const val = (part, label) => {
        const m = String(part || '').match(new RegExp(`${label}\\s*=\\s*([\\d.,]+)`, 'i'))
        return m ? Number(m[1].replace(',', '.')) : 0
    }
    return {
        nomor,
        angka_bagua_shuzi: { value: bagua },
        energi_positif: {
            total: posPart[2] ? Number(posPart[2].replace(',', '.')) : 0,
            details: {
                kekayaan: val(posPart[1], 'Kekayaan'),
                kesehatan: val(posPart[1], 'Kesehatan'),
                cinta: val(posPart[1], 'Cinta(?:/Relasi)?'),
                kestabilan: val(posPart[1], 'Kestabilan')
            }
        },
        energi_negatif: {
            total: negPart[2] ? Number(negPart[2].replace(',', '.')) : 0,
            details: {
                perselisihan: val(negPart[1], 'Perselisihan'),
                kehilangan: val(negPart[1], 'Kehilangan'),
                malapetaka: val(negPart[1], 'Malapetaka'),
                kehancuran: val(negPart[1], 'Kehancuran')
            }
        },
        analisis: { status: !/TIDAK DISARANKAN/i.test(text) }
    }
}

async function handler(m, { sock }) {
    let nomor = m.args.join('').replace(/[^0-9]/g, '')
    if (!nomor) {
        return m.reply(`◈ *ɴᴏᴍᴏʀ ʜᴏᴋɪ*\n\n> Masukkan nomor HP\n\n\`Contoh: ${m.prefix}nomerhoki 6281234567890\``)
    }
    
    m.react('🍀')
    
    try {
        const url = `https://api.siputzx.my.id/api/primbon/nomorhoki?phoneNumber=${nomor}`
        let r = null
        try {
            const { data } = await axios.get(url, { timeout: 15000 })
            if (data?.status && data?.data) r = data.data
        } catch {}
        if (!r) {
            try { r = await nomorHokiPrimbonCom(nomor) } catch {}
        }
        
        if (!r) {
            m.react('❌')
            return m.reply(`✗ *Gomen ne~* ✦\n\n> Gagal menganalisa nomor~ ♡`)
        }
        
        const ep = r.energi_positif.details
        const en = r.energi_negatif.details
        
        const response = `◈ *ɴᴏᴍᴏʀ ʜᴏᴋɪ*\n\n` +
            `> Nomor: *${r.nomor}*\n\n` +
            `▥ *ᴀɴɢᴋᴀ ʙᴀɢᴜᴀ:* ${r.angka_bagua_shuzi.value}%\n\n` +
            `✓ *ᴇɴᴇʀɢɪ ᴘᴏꜱɪᴛɪꜰ:* ${r.energi_positif.total}%\n` +
            `├ Kekayaan: ${ep.kekayaan}\n` +
            `├ Kesehatan: ${ep.kesehatan}\n` +
            `├ Cinta: ${ep.cinta}\n` +
            `└ Kestabilan: ${ep.kestabilan}\n\n` +
            `✗ *ᴇɴᴇʀɢɪ ɴᴇɢᴀᴛɪꜰ:* ${r.energi_negatif.total}%\n` +
            `├ Perselisihan: ${en.perselisihan}\n` +
            `├ Kehilangan: ${en.kehilangan}\n` +
            `├ Malapetaka: ${en.malapetaka}\n` +
            `└ Kehancuran: ${en.kehancuran}\n\n` +
            `> Status: ${r.analisis.status ? '✓ HOKI' : '✗ TIDAK HOKI'}`
        
        m.react('✅')
        await m.reply(response)
        
    } catch (error) {
        m.react('❌')
        m.reply(`✗ *Gomen ne~* ✦\n\n> ${error.message}\n\n_Ai udah coba yang terbaik tapi gagal juga... coba lagi nanti ya~ ❀_`)
    }
}

export default wrapPlugin(pluginConfig, handler)
