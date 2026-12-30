// ───────── aio ─────────
// Dipecah dari plugins/download/aio.js (dulu digabung dengan fitur lain dalam satu file)

import { aiodl } from '../../lib/services/scraper.js'
import { te, saluranCtx, wrapPlugin, oneCommand, sendAlbum } from '../../lib/engine/plugins.js'

const _aio = (() => {
const pluginConfig = {
  name: "aio",
  alias: [],
  category: "download",
  description:
    "All in one downloader (IG, TikTok, FB, Twitter, YouTube, Pinterest, CapCut, dll)",
  usage: ".aio <url>",
  example: ".aio https://instagram.com/p/xxx",
  isOwner: false,
  isPremium: false,
  isGroup: false,
  isPrivate: false,
  cooldown: 10,
  energi: 1,
  isEnabled: true,
};

async function handler(m, { sock }) {
  const url = m.text?.trim();

  if (!url) {
    return m.reply(
      `↓ *ᴀʟʟ ɪɴ ᴏɴᴇ ᴅᴏᴡɴʟᴏᴀᴅᴇʀ*\n\n` +
        `> Download dari berbagai platform!\n\n` +
        `╭┈┈⬡「 ◈ *ᴘʟᴀᴛꜰᴏʀᴍ* 」\n` +
        `┃ • Instagram\n` +
        `┃ • TikTok\n` +
        `┃ • Facebook\n` +
        `┃ • Twitter/X\n` +
        `┃ • YouTube\n` +
        `┃ • Pinterest\n` +
        `┃ • CapCut\n` +
        `┃ • Threads / Reddit\n` +
        `╰┈┈┈┈┈┈┈┈⬡\n\n` +
        `> *Contoh:* ${m.prefix}aio https://instagram.com/p/xxx`,
    );
  }

  if (!url.startsWith("http")) {
    return m.reply(`✗ URL tidak valid! Harus dimulai dengan http/https`);
  }

  await m.react("🕕");

  try {
    const result = await aiodl(url);

    if (!result?.media?.length) {
      await m.react("❌");
      return m.reply(`✗ Gagal mengambil media. Pastikan URL valid.`);
    }

    const ctxInfo = saluranCtx();
    const visuals = result.media.filter((it) => it.type === "video" || it.type === "image");
    const audios = result.media.filter((it) => it.type === "audio");

    if (visuals.length > 1) {
      await sendAlbum(
        sock,
        m.chat,
        visuals.map((it, i) => ({
          type: it.type === "video" ? "video" : "image",
          url: it.url,
          caption: i === 0 ? result.title || "" : "",
        })),
        { quoted: m },
      );
    } else {
      for (const item of visuals) {
        await sock.sendMedia(m.chat, item.url, result.title || null, m, {
          type: item.type === "video" ? "video" : "image",
          contextInfo: ctxInfo,
        });
      }
    }

    for (const item of audios) {
      await sock.sendMessage(
        m.chat,
        {
          audio: { url: item.url },
          mimetype: "audio/mpeg",
          contextInfo: ctxInfo,
        },
        { quoted: m },
      );
    }

    await m.react("✅");
  } catch (error) {
    await m.react("☢");
    m.reply(te(m.prefix, m.command, m.pushName));
  }
}

const __plugin = wrapPlugin(pluginConfig, handler)

  return __plugin
})()

_aio.tags = ['download']   // kategori menu (dulu dari mergePlugins)

// satu command = nama file
_aio.limit = true
export default oneCommand(_aio, 'aio')
