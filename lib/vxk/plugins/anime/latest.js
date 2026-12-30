import { wrapPlugin } from '../../lib/engine/plugins.js'


import fetch from 'node-fetch'

const pluginConfig = {
  name: "animelatest",
  alias: [],
  category: "anime",
  usage: "",
  example: "",
  isOwner: false,
  isPremium: false,
  isGroup: false,
  isPrivate: false,
  cooldown: 3,
  energi: 1,
  isEnabled: true,
};

async function run(m, { sock }) {
    const conn = sock;
  try {
    // Sumber: AlqAnime API (pengganti api.sansekai.my.id/anime/latest yang 404).
    const res = await fetch('https://www.sankavollerei.web.id/anime/alqanime/home')
    const json = await res.json()
    const raw = json?.data?.latest || []
    const data = raw.map((a) => ({
      judul: a.title,
      lastch: a.episode || '-',
      lastup: a.status || '-',
      url: a.url || (a.slug ? `https://alqanime.net/${a.slug}/` : ''),
      cover: a.poster || ''
    })).filter((a) => a.judul)

    if (!data.length) throw 'Anime tidak ditemukan.'

    let teks = `◈ *ANIME TERBARU*\n\n`

    data.forEach((anime, i) => {
      teks += `*${i + 1}. ${anime.judul}*\n`
      teks += `◈ Episode : ${anime.lastch}\n`
      teks += `◔ Update  : ${anime.lastup}\n`
      teks += `⌁ Link    : ${anime.url}\n\n`
    })

    await conn.sendFile(
      m.chat,
      data[0].cover,
      'anime.jpg',
      teks,
      m
    )

  } catch (e) {
    m.reply('✗ Gagal mengambil data anime terbaru')
  }
}

const handler = wrapPlugin(pluginConfig, (m, ctx) => run(m, { ...ctx, conn: ctx.sock, usedPrefix: ctx.prefix, args: m.args || [] }))

handler.limit = true

export default handler
