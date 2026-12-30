import { wrapPlugin } from '../../lib/engine/plugins.js'


import axios from 'axios';
import * as cheerio from 'cheerio';
import fetch from 'node-fetch';

const ANILIST_API = 'https://graphql.anilist.co';
const ANILIST_FIELDS = `id title{romaji english native} coverImage{extraLarge large} bannerImage siteUrl format episodes status season seasonYear averageScore popularity genres studios{nodes{name}} description(asHtml:false)`;

async function gql(query, variables = {}) {
  const { data } = await axios.post(ANILIST_API, { query, variables }, {
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    timeout: 20000
  });
  if (data?.errors?.length) throw new Error(data.errors[0].message || 'AniList error');
  return data.data;
}

const mapCard = (m, rank) => ({
  title: m.title?.english || m.title?.romaji || m.title?.native || 'Tanpa judul',
  link: m.siteUrl || `https://anilist.co/anime/${m.id}`,
  image: m.coverImage?.large || m.coverImage?.extraLarge || '',
  ...(rank ? { rank: String(rank) } : {})
});

async function populer() {
  try {
    const data = await gql(`query{
      trending: Page(perPage:5){ media(type:ANIME, sort:TRENDING_DESC){ ${ANILIST_FIELDS} } }
      populer: Page(perPage:5){ media(type:ANIME, sort:POPULARITY_DESC){ ${ANILIST_FIELDS} } }
      upcoming: Page(perPage:5){ media(type:ANIME, status:NOT_YET_RELEASED, sort:POPULARITY_DESC){ ${ANILIST_FIELDS} } }
      top: Page(perPage:5){ media(type:ANIME, sort:SCORE_DESC){ ${ANILIST_FIELDS} } }
    }`);
    const pickList = (k, withRank = false) => (data?.[k]?.media || []).map((m, i) => mapCard(m, withRank ? i + 1 : 0));
    return {
      trending: pickList('trending'),
      populer: pickList('populer'),
      upcoming: pickList('upcoming'),
      top: pickList('top', true)
    };
  } catch (error) {
    console.error('Error fetching AniList populer:', error.message);
    return null;
  }
}

async function search(query) {
  try {
    const data = await gql(
      `query($q:String!){ Page(perPage:10){ media(type:ANIME, search:$q){ ${ANILIST_FIELDS} } } }`,
      { q: query }
    );
    return (data?.Page?.media || []).map((m, i) => ({ ...mapCard(m), rank: i + 1 }));
  } catch (error) {
    console.error('Error fetching AniList search:', error.message);
    return null;
  }
}

async function translate(text, lang = 'id') {
  try {
    const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${lang}&dt=t&q=${encodeURIComponent(text)}`);
    const data = await res.json();
    const hasil = data[0][0][0];
    return { status: true, result: { tr: hasil } };
  } catch {
    return { status: false, result: { tr: text } };
  }
}

async function detail(url) {
  try {
    const raw = String(url || '').trim();
    let id = (raw.match(/\/anime\/(\d+)/i) || [])[1] || (/^\d+$/.test(raw) ? raw : '');
    if (!id) {
      const found = await search(raw);
      if (found?.length) {
        const cardId = (String(found[0].link).match(/\/anime\/(\d+)/) || [])[1];
        if (cardId) id = cardId;
      }
    }
    if (!id) return { error: 'URL/ID anime tidak dikenali.' };

    const data = await gql(`query($id:Int!){ Media(id:$id, type:ANIME){ ${ANILIST_FIELDS} } }`, { id: Number(id) });
    const m = data?.Media;
    if (!m) return { error: 'Anime tidak ditemukan.' };

    const cleanText = (text) => String(text || '').replace(/<[^>]+>/g, ' ').replace(/\n\s+/g, ' ').replace(/\s+/g, ' ').trim();
    const safeTranslate = async (text) => {
      if (!text) return '';
      const translation = await translate(text);
      return translation?.result?.tr || text;
    };

    const descriptionText = cleanText(m.description);
    const translated = await safeTranslate(descriptionText);
    const genres = m.genres || [];
    const studios = (m.studios?.nodes || []).map((s) => s.name).filter(Boolean);
    return {
      title: {
        romaji: m.title?.romaji || '',
        english: m.title?.english || '',
        native: m.title?.native || '',
        translated: {
          romaji: await safeTranslate(m.title?.romaji || ''),
          english: await safeTranslate(m.title?.english || m.title?.romaji || ''),
          native: await safeTranslate(m.title?.native || '')
        }
      },
      description: {
        original: descriptionText,
        translated,
        paragraphs: { original: descriptionText ? [descriptionText] : [], translated: translated ? [translated] : [] }
      },
      cover: m.coverImage?.extraLarge || m.coverImage?.large || null,
      banner: m.bannerImage || null,
      details: {
        format: m.format || '-',
        episodes: m.episodes ?? '-',
        status: m.status || '-',
        season: m.season ? `${m.season}${m.seasonYear ? ' ' + m.seasonYear : ''}` : (m.seasonYear || '-'),
        averageScore: m.averageScore ? `${m.averageScore}%` : '-',
        popularity: m.popularity ?? '-'
      },
      genres: {
        original: genres.join(', '),
        translated: await Promise.all(genres.map((g) => safeTranslate(g)))
      },
      studios: {
        original: studios,
        translated: await Promise.all(studios.map((s) => safeTranslate(s)))
      }
    };
  } catch (error) {
    return { error: error.message };
  }
}

const pluginConfig = {
  name: "anilist",
  alias: [],
  category: "anime",
  usage: "",
  example: "",
  isOwner: false,
  isPremium: false,
  isGroup: false,
  isPrivate: false,
  cooldown: 3,
  energi: 0,
  isEnabled: true,
};

const run = async (m, { conn, usedPrefix, command, args }) => {
  try {
    if (command === 'anilist') {
      if (!args[0]) {
        return m.reply(`Contoh penggunaan: ${usedPrefix}anilist search <query>`);
      }

      const subCommand = args[0].toLowerCase();
      const query = args.slice(1).join(' ');

      switch (subCommand) {
        case 'search':
          if (!query) return m.reply('Masukkan query pencarian!');
          const searchResults = await search(query);
          if (!searchResults || searchResults.length === 0) {
            return m.reply('Tidak ada hasil ditemukan.');
          }
          const searchMessage = searchResults
            .map((result, index) => `${index + 1}. ${result.title}\nLink: ${result.link}`)
            .join('\n\n');
          await conn.sendMessage(
            m.chat,
            {
              image: { url: searchResults[0].imageUrl }, // Menggunakan gambar pertama dari hasil pencarian
              caption: `Hasil pencarian:\n\n${searchMessage}`,
            },
            { quoted: m }
          );
          break;

        case 'detail':
          if (!query) return m.reply('Masukkan URL anime!');
          const detailResults = await detail(query);
          if (detailResults.error) {
            return m.reply('Gagal mengambil detail anime.');
          }
          const detailMessage = `
◈ *Judul:*
- Romaji: ${detailResults.title.romaji}
- English: ${detailResults.title.english}
- Native: ${detailResults.title.native}

✎ *Deskripsi:*
${detailResults.description.translated}

◈ *Detail:*
- Format: ${detailResults.details.format}
- Episodes: ${detailResults.details.episodes}
- Status: ${detailResults.details.status}
- Season: ${detailResults.details.season}
- Score: ${detailResults.details.averageScore}
- Popularity: ${detailResults.details.popularity}

◈ *Genres:*
${detailResults.genres.translated.join(', ')}

◈ *Studios:*
${detailResults.studios.translated.join(', ')}
`;
          await conn.sendMessage(
            m.chat,
            {
              image: { url: detailResults.cover }, // Menggunakan gambar cover dari detail anime
              caption: detailMessage,
            },
            { quoted: m }
          );
          break;

        case 'populer':
          const populerResults = await populer();
          if (!populerResults) {
            return m.reply('Gagal mengambil data anime populer.');
          }
          const populerMessage = `
✦ *Trending Anime:*
${populerResults.trending.map((anime, index) => `${index + 1}. ${anime.title}`).join('\n')}

◆ *Populer Anime:*
${populerResults.populer.map((anime, index) => `${index + 1}. ${anime.title}`).join('\n')}

◈ *Upcoming Anime:*
${populerResults.upcoming.map((anime, index) => `${index + 1}. ${anime.title}`).join('\n')}

◆ *Top Anime:*
${populerResults.top.map((anime, index) => `${index + 1}. ${anime.title} (Rank: ${anime.rank})`).join('\n')}
`;
          await conn.sendMessage(
            m.chat,
            {
              image: { url: populerResults.trending[0].image }, // Menggunakan gambar dari anime trending pertama
              caption: populerMessage,
            },
            { quoted: m }
          );
          break;

        default:
          return m.reply(`Subcommand tidak valid. Gunakan ${usedPrefix}anilist search, detail, atau populer.`);
      }
    }
  } catch (error) {
    console.error('Error:', error);
    m.reply('Terjadi kesalahan saat memproses permintaan.');
  }
};

const handler = wrapPlugin(pluginConfig, (m, ctx) => run(m, { ...ctx, conn: ctx.sock, usedPrefix: ctx.prefix, args: m.args || [] }))

handler.limit = true

export default handler
