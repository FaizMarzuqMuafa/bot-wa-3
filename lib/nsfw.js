// Deteksi gambar NSFW pakai @desert-ant-labs/moderator (native, lokal).
// Buffer gambar/stiker -> decode ke RGB (ffmpeg) -> analyze.
const { ffmpegPipe } = require('./utils');

let modP = null;
function getModerator() {
  if (!modP) {
    modP = (async () => {
      const { Moderator } = await import('@desert-ant-labs/moderator/native');
      return Moderator.load();
    })();
    modP.catch(() => { modP = null; });
  }
  return modP;
}

// return { score, isNSFW, regions } atau null kalau gagal
async function checkNsfw(buffer, { threshold = 0.6, size = 256 } = {}) {
  if (!buffer || !buffer.length) return null;
  try {
    const raw = await ffmpegPipe(buffer, ['-frames:v', '1', '-vf', `scale=${size}:${size}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24']);
    const need = size * size * 3;
    if (raw.length < need) return null;
    const m = await getModerator();
    return await m.analyze({ data: raw.subarray(0, need), width: size, height: size }, { quality: 'fast', threshold });
  } catch (e) {
    console.log('nsfw check error:', e.message);
    return null;
  }
}

module.exports = { checkNsfw };