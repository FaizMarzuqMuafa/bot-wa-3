const pola = [
  ['tiktok', /(?:^|\.)(tiktok\.com)$/i],
  ['instagram', /(?:^|\.)(instagram\.com|instagr\.am)$/i],
  ['youtube', /(?:^|\.)(youtube\.com|youtu\.be)$/i],
  ['facebook', /(?:^|\.)(facebook\.com|fb\.watch|fb\.com)$/i],
  ['twitter', /(?:^|\.)(twitter\.com|x\.com)$/i],
  ['capcut', /(?:^|\.)(capcut\.com)$/i],
  ['terabox', /(?:^|\.)(terabox\.com|teraboxapp\.com|1024terabox\.com|4funbox\.com|terabox\.app|freeterabox\.com|nephobox\.com|mirrobox\.com)$/i],
  ['mediafire', /(?:^|\.)(mediafire\.com)$/i]
]

function extract_url(teks) {
  const m = String(teks || '').match(/https?:\/\/[^\s<>"']+/i)
  return m ? m[0].replace(/[.,!?;:)\]}*]+$/, '') : null
}

function detect(input) {
  const url = extract_url(input)
  if (!url) return null
  let host
  try { host = new URL(url).hostname } catch { return null }
  for (const [nama, re] of pola) if (re.test(host)) return nama
  return null
}

module.exports = { detect, extract_url }
