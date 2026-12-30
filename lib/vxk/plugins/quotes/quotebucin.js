import sharp from 'sharp'
import*as __b7 from"@whiskeysockets/baileys";const{prepareWAMessageMedia}={...__b7.default,...__b7};

const URL = global.linkChannel || 'https://whatsapp.com'
const THUMB_URL = global.kthumb?.utama || 'https://cdn.zass.in/tlQJc8Qp8I.jpg'

let handler = async (m, { conn, sock }) => {
  const client = conn || sock
  await m.react?.('✦').catch(() => {})

  // api-faa.my.id sering 530/HTML; fallback daftar lokal format sama.
  const LOCAL_QUOTES = [
    'Aku nggak janji sempurna, tapi aku janji setia.',
    'Kamu bukan yang pertama, tapi kamu yang bikin aku mau berhenti mencari.',
    'Cinta itu sederhana: ada kamu, ada aku, dan ada rasa yang sama.',
    'Kalau boleh minta, aku minta waktu kamu yang paling lama.',
    'Kamu itu alasan aku senyum tiap lihat HP, bukan karena notifikasi, tapi karena namamu.',
    'Bukan ingin memiliki, cuma ingin selalu ada di sampingmu.',
    'Kamu seperti rumah: tempat pulang paling nyaman setelah hari yang panjang.',
    'Aku suka cara kamu memperlakukanku seperti aku berharga.',
    'Tak perlu kata-kata besar, cukup kamu yang tetap tinggal.',
    'Kalau rindu bisa dikirim, aku sudah kirim seribu kali hari ini.'
  ]
  let quoteText = ''
  try {
    const url = `${global.APIs?.faa || 'https://api-faa.my.id'}/faa/quote-bucin`
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) })
    const text = await res.text()
    const json = JSON.parse(text)
    if (json?.status && json?.quote) quoteText = String(json.quote).trim()
  } catch {}
  if (!quoteText) quoteText = LOCAL_QUOTES[Math.floor(Math.random() * LOCAL_QUOTES.length)]

  const thumb = await getThumbUrl(THUMB_URL)
  const highQualityThumbnail = await createHighQualityThumbnail(client, thumb)
  const invisible = '\u200B'.repeat(400)
  const caption = `乂  *Q U O T E S  B U C I N*\n\n"${quoteText}"`

  await client.sendMessage(
    m.chat,
    {
      text: `${URL}${invisible}\n\n${caption}`,
      linkPreview: {
        'matched-text': URL,
        matchedText: URL,
        canonicalUrl: URL,
        title: '「 𝐐𝐔𝐎𝐓𝐄 𝐁𝐔𝐂𝐈𝐍 」',
        description: 'Untaian Kata Manis & Romantis',
        previewType: 0,
        jpegThumbnail: thumb,
        highQualityThumbnail,
        thumbnailUrl: THUMB_URL,
        linkPreviewMetadata: {
          linkMediaDuration: 0,
          socialMediaPostType: 4
        }
      },
      favicon: {
        url: THUMB_URL
      }
    },
    { quoted: global.kfmeta || m }
  )
}

handler.help = ['quotebucin']
handler.tags = ['quotes']
handler.command = ['quotebucin']
handler.limit = true
handler.register = true

export default handler

let cachedThumb = null
async function getThumbUrl(url) {
  if (cachedThumb) return cachedThumb
  try {
    const res = await fetch(url)
    const raw = Buffer.from(await res.arrayBuffer())

    cachedThumb = await sharp(raw)
      .resize(1280, 720, {
        fit: 'cover',
        position: 'center'
      })
      .jpeg({ quality: 90 })
      .toBuffer()
    return cachedThumb
  } catch {
    return Buffer.alloc(0)
  }
}

async function createHighQualityThumbnail(conn, thumb) {
  try {
    if (!thumb || !thumb.length) return null

    const { imageMessage } = await prepareWAMessageMedia(
      { image: thumb },
      {
        upload: conn.waUploadToServer,
        mediaTypeOverride: 'thumbnail-link'
      }
    )

    imageMessage.width = 1280
    imageMessage.height = 720

    return imageMessage
  } catch {
    return null
  }
}