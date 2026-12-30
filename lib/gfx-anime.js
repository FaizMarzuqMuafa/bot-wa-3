// GFX Anime (.gfxanime1): karakter anime dari video green-screen yang di-removebg
// tiap frame, ditaruh di atas latar foto kiriman user. Tanpa card/banner MLBB.
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const sharp = require('sharp');
const { assetPath } = require('./assets-remote');

const execFileAsync = promisify(execFile);
const CHARACTER_FILE = 'assets/gfxanime1/character.mp4';
const TMP_ROOT = '/tmp/opencode';
const W = 720, H = 960;
// Karakter asli 560x704 → scale 500x629, nempel kanan-bawah.
const CW = 500, CH = 629, CX = W - CW, CY = H - CH;

async function renderGfxAnime1({ background }) {
  if (!background || !background.length) throw new Error('Foto latar kosong.');
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  const dir = fs.mkdtempSync(path.join(TMP_ROOT, 'gfxanime1-'));
  try {
    const bgFile = path.join(dir, 'bg.jpg');
    const outFile = path.join(dir, 'out.mp4');

    await sharp(background)
      .rotate()
      .resize(W, H, { fit: 'cover' })
      .modulate({ brightness: 0.86 })
      .jpeg({ quality: 92 })
      .toFile(bgFile);

    // 0 = latar foto user (loop), 1 = video karakter green-screen + audio asli.
    await execFileAsync('ffmpeg', [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-loop', '1', '-i', bgFile,
      '-i', assetPath(CHARACTER_FILE),
      '-filter_complex',
      `[0:v]zoompan=z='min(zoom+0.00012,1.04)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=30[bg];` +
      `[1:v]scale=${CW}:${CH},format=rgba,colorkey=0x00af3f:0.22:0.06,despill=type=green:mix=0.8[char];` +
      `[bg][char]overlay=${CX}:${CY}:format=auto,format=yuv420p[v]`,
      '-map', '[v]', '-map', '1:a?',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
      '-c:a', 'copy', '-movflags', '+faststart',
      '-shortest',
      outFile,
    ], { maxBuffer: 16 * 1024 * 1024 });

    return { buffer: fs.readFileSync(outFile), width: W, height: H };
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  }
}

module.exports = { renderGfxAnime1 };
