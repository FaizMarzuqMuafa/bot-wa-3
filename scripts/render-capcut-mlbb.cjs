// Render lokal template CapCut "ANIME GFX MLBB" (tanpa cc-api).
// Plate animasi dari template + avatar & nama dari foto user; watermark ditutup.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const sharp = require('/root/Nero-MD/node_modules/sharp');

const OUT = '/tmp/opencode';
const PLATE = path.join(OUT, 'capcut-anime-mlbb.mp4');
const AVATAR = path.join(OUT, 'mlbb-avatar-clean.jpg');
const OVERLAY = path.join(OUT, 'mlbb-overlay.png');
const RESULT = path.join(OUT, 'capcut-anime-mlbb-rendered.mp4');
const NAME = "I'm Nugrah";

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

(async () => {
  const avatar = await sharp(AVATAR)
    .resize(136, 144, { fit: 'cover', position: 'attention' })
    .png()
    .toBuffer();

  // Overlay hanya avatar + nama; area watermark & nama lama dibersihkan via delogo.
  const patches = Buffer.from(`<svg width="720" height="960" xmlns="http://www.w3.org/2000/svg">
    <text x="146" y="417" fill="#ffffff" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" font-weight="600" stroke="#3b2417" stroke-width="1.5" paint-order="stroke">${esc(NAME)}</text>
  </svg>`);

  await sharp(patches)
    .composite([{ input: avatar, left: 150, top: 221 }])
    .png()
    .toFile(OVERLAY);

  execFileSync('ffmpeg', [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-i', PLATE, '-i', OVERLAY,
    '-filter_complex',
    '[0:v]delogo=x=541:y=6:w=173:h=70,delogo=x=2:y=890:w=183:h=64,delogo=x=139:y=387:w=153:h=38[v0];' +
    '[v0][1:v]overlay=0:0:format=auto,format=yuv420p[v]',
    '-map', '[v]', '-map', '0:a?',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
    '-c:a', 'copy', '-movflags', '+faststart',
    RESULT,
  ], { maxBuffer: 16 * 1024 * 1024 });

  const st = fs.statSync(RESULT);
  console.log('RENDERED:', RESULT, st.size, 'bytes');
})().catch((e) => { console.error('GAGAL:', e.stack || e.message); process.exit(1); });
