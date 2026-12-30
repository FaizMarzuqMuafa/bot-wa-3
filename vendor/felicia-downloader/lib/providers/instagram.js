const { get_json } = require('../http')
const { buat_error } = require('../errors')

async function azbry_ig(url) {
  let data = null;
  try {
    data = await get_json(`https://api.azbry.com/api/download/instagramv2?url=${encodeURIComponent(url)}`);
    if (!data || !data.status || !Array.isArray(data.links) || !data.links.length) {
      throw buat_error('provider_gagal', 'azbry: gagal mengambil media instagram, pastikan akun tidak private');
    }
  } catch (e) {
    // Fallback igexport (tanpa captcha): dipakai saat azbry 403/500.
    const isReel = /instagram\.com\/(?:reel|reels|tv)\//i.test(String(url));
    const r = await get_json(`https://igexport.com/api/${isReel ? 'ig-reels' : 'ig-photo'}/?url=${encodeURIComponent(url)}`, { timeout: 30000 });
    if (!r || !r.ok) throw e;
    const items = isReel
      ? (r.media?.videoUrl ? [{ type: 'video', url: r.media.videoUrl, thumbnail: '' }] : [])
      : (r.media?.items || []).filter((i) => i?.url).map((i) => ({ type: i.type === 'video' ? 'video' : 'image', url: i.url, thumbnail: '' }));
    if (!items.length) throw e;
    return {
      title: 'Instagram',
      author: '',
      thumbnail: items[0].url,
      media: items.map((item) => ({ ...item, ext: item.type === 'video' ? 'mp4' : 'jpg' })),
      audio: null
    };
  }
  const media = data.links.map((item) => {
    const tipe = String(item.type || '').toLowerCase()
    const alamat = String(item.url || '').toLowerCase()
    const video = tipe === 'video' || tipe === 'mp4' || alamat.includes('.mp4')
    return {
      type: video ? 'video' : 'image',
      url: item.url,
      thumbnail: item.thumbnail || '',
      ext: video ? 'mp4' : 'jpg'
    }
  })
  const pertama = data.links[0] || {}
  const caption = pertama.text && pertama.text !== 'null' ? pertama.text.trim() : ''
  const author = data.author && data.author !== 'Unknown' ? data.author : ''
  return {
    title: caption || author,
    author,
    thumbnail: pertama.thumbnail || data.thumbnail || null,
    media,
    audio: null
  }
}

module.exports = [azbry_ig]
