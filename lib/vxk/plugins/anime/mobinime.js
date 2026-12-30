import { wrapPlugin } from '../../lib/engine/plugins.js'


import axios from 'axios'

/* =========================
   SCRAPE (API mobinime mati -> fallback AniList GraphQL)
========================= */
class Mobinime {
    constructor() {
        this.endpoint = 'https://graphql.anilist.co'
    }

    gql = async (query, variables) => {
        const { data } = await axios.post(this.endpoint, { query, variables }, {
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            timeout: 15000
        })
        return data.data
    }

    search = async (query, { count = 25 } = {}) => {
        if (!query) throw 'Query kosong'
        const d = await this.gql(
            `query($search: String!){ Page(perPage: ${Number(count) || 25}){ media(type: ANIME, search: $search){ id title{romaji english} episodes averageScore seasonYear } } }`,
            { search: query }
        )
        const list = (d?.Page?.media || []).map((m) => ({
            title: m.title?.english || m.title?.romaji || 'Tanpa judul',
            id: m.id,
            total_eps: m.episodes ?? '-',
            rating: m.averageScore ? (m.averageScore / 10).toFixed(1) : '-'
        }))
        return { data: list }
    }

    detail = async (id) => {
        if (isNaN(id)) throw 'ID tidak valid'
        const d = await this.gql(
            `query($id: Int!){ Media(id: $id, type: ANIME){ id title{romaji english} averageScore episodes seasonYear genres description(asHtml: false) } }`,
            { id: Number(id) }
        )
        const m = d?.Media
        if (!m) throw 'Anime tidak ditemukan'
        return {
            title: m.title?.english || m.title?.romaji || 'Tanpa judul',
            rating: m.averageScore ? (m.averageScore / 10).toFixed(1) : '-',
            total_eps: m.episodes ?? '-',
            release: m.seasonYear || '-',
            genre: m.genres || [],
            sinopsis: String(m.description || '-').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
        }
    }
}

/* =========================
   HANDLER
========================= */
const mob = new Mobinime()

const pluginConfig = {
  name: "mobinime",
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

async function run(m, { text, prefix, command }) {
    const usedPrefix = prefix || m.prefix || ".";
  try {
    if (!text)
      return m.reply(
`◈ *MOBINIME*
Gunakan:
${usedPrefix + command} search <judul>
${usedPrefix + command} detail <id>

Contoh:
${usedPrefix + command} search naruto`
      )

    const [sub, ...rest] = text.split(' ')
    const q = rest.join(' ')

    // ◈ SEARCH
    if (sub === 'search') {
      if (!q) return m.reply('Masukkan judul anime')

      const res = await mob.search(q)
      if (!res?.data?.length) return m.reply('Anime tidak ditemukan')

      let out = `◈ *Hasil Pencarian*\n\n`
      res.data.slice(0, 10).forEach((v, i) => {
        out += `${i + 1}. *${v.title}*\n`
        out += `   ID: ${v.id}\n`
        out += `   Episode: ${v.total_eps}\n\n`
      })

      return m.reply(out.trim())
    }

    // ◈ DETAIL
    if (sub === 'detail') {
      if (!q || isNaN(q)) return m.reply('Masukkan ID anime')

      const d = await mob.detail(q)

      let out = `◈ *${d.title}*\n\n`
      out += `✦ Rating : ${d.rating}\n`
      out += `◈ Episode : ${d.total_eps}\n`
      out += `◈ Rilis : ${d.release}\n`
      out += `◈ Genre : ${d.genre?.join(', ') || '-'}\n\n`
      out += `✎ Sinopsis:\n${d.sinopsis || '-'}`

      return m.reply(out)
    }

    m.reply('Sub-command tidak dikenali')
  } catch (e) {
    console.error(e)
    m.reply('✗ Terjadi error saat mengambil data anime')
  }
}

const handler = wrapPlugin(pluginConfig, (m, ctx) => run(m, { ...ctx, conn: ctx.sock, usedPrefix: ctx.prefix, args: m.args || [] }))

handler.limit = true

export default handler
