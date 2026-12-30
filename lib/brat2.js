// BRAT2: animasi teks brat bergaya "bounce tiap kata + kilau" (port dari
// shirokocode/hsin plugins/fun/brat2.js). Render 512x512 @30fps pakai
// @napi-rs/canvas + emoji Apple dari brat-canvas, lalu dirangkai ffmpeg jadi MP4.
// Tidak mengunduh apa pun saat runtime: font Impact ada di assets/brat2/.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');

const execFileAsync = promisify(execFile);
const FFMPEG_BIN = process.env.FFMPEG_PATH || 'ffmpeg';

const FONT_PATH = path.join(__dirname, '..', 'assets', 'brat2', 'impact.ttf');
const EMOJI_JSON_PATH = path.join(
  path.dirname(require.resolve('brat-canvas/image')), '..', '..',
  'assets', 'emoji', 'emoji-apple-image.json'
);

const THEMES = {
  black: { bg: '#000000', text: '#ffffff' },
  white: { bg: '#ffffff', text: '#000000' },
  green: { bg: '#8ace00', text: '#000000' },
};

let fontReady = false;
let emojiMap = null;
const emojiImageCache = new Map();

function ensureFont() {
  if (fontReady) return;
  GlobalFonts.registerFromPath(FONT_PATH, 'Impact');
  fontReady = true;
}

function emojiToUnicode(emoji) {
  return [...emoji].map((c) => c.codePointAt(0).toString(16).padStart(4, '0')).join('-');
}

function loadEmojiMap() {
  if (emojiMap) return emojiMap;
  emojiMap = JSON.parse(fs.readFileSync(EMOJI_JSON_PATH, 'utf8'));
  return emojiMap;
}

async function getEmojiImage(emoji) {
  if (emojiImageCache.has(emoji)) return emojiImageCache.get(emoji);
  const map = loadEmojiMap();
  const base = emojiToUnicode(emoji);
  const noFe0f = base.replace(/-fe0f/gi, '');
  const variants = [
    base, noFe0f, `${noFe0f}-fe0f`,
    base.toUpperCase(), noFe0f.toUpperCase(), `${noFe0f.toUpperCase()}-FE0F`,
  ];
  let b64 = null;
  for (const v of variants) {
    if (map[v]) { b64 = map[v]; break; }
  }
  if (!b64) { emojiImageCache.set(emoji, null); return null; }
  const img = await loadImage(Buffer.from(b64, 'base64'));
  emojiImageCache.set(emoji, img);
  return img;
}

async function drawAppleEmoji(ctx, emoji, x, y, size) {
  const img = await getEmojiImage(emoji);
  if (!img) ctx.fillText(emoji, x, y);
  else ctx.drawImage(img, x, y, size, size);
}

const EMOJI_REGEX = /(\p{Emoji_Modifier_Base}\p{Emoji_Modifier}|\p{Emoji_Presentation}\uFE0F?|\p{Emoji}\uFE0F|[\u{1F1E0}-\u{1F1FF}]{2}|\p{Extended_Pictographic}\uFE0F?)/gu;

function measureTextCustom(ctx, text, fontSize) {
  let w = 0;
  for (const part of text.split(EMOJI_REGEX)) {
    if (!part) continue;
    EMOJI_REGEX.lastIndex = 0;
    if (EMOJI_REGEX.test(part)) w += fontSize;
    else w += ctx.measureText(part).width;
    EMOJI_REGEX.lastIndex = 0;
  }
  return w;
}

async function drawTextWithEmojis(ctx, text, x, y, fontSize) {
  let curX = x;
  for (const part of text.split(EMOJI_REGEX)) {
    if (!part) continue;
    EMOJI_REGEX.lastIndex = 0;
    if (EMOJI_REGEX.test(part)) {
      await drawAppleEmoji(ctx, part, curX, y, fontSize);
      curX += fontSize;
    } else {
      ctx.fillText(part, curX, y);
      curX += ctx.measureText(part).width;
    }
    EMOJI_REGEX.lastIndex = 0;
  }
}

function wrapText(ctx, text, maxWidth, fontSize) {
  ctx.font = `${fontSize}px Impact`;
  const lines = [];
  let cur = '';
  for (const word of text.split(' ')) {
    const test = cur ? `${cur} ${word}` : word;
    if (measureTextCustom(ctx, test, fontSize) > maxWidth && cur) {
      lines.push(cur);
      cur = word;
    } else cur = test;
  }
  if (cur) lines.push(cur);
  return lines;
}

function fitsAt(ctx, text, fontSize, maxWidth, maxHeight, lineGap) {
  const lines = wrapText(ctx, text, maxWidth, fontSize);
  const longestWord = Math.max(...text.split(' ').map((w) => measureTextCustom(ctx, w, fontSize)));
  const totalHeight = lines.length * (fontSize + lineGap) - lineGap;
  return longestWord <= maxWidth && totalHeight <= maxHeight;
}

function findBestFontSize(ctx, text, maxWidth, maxHeight, lineGap) {
  let lo = 10;
  let hi = 350;
  let best = lo;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (fitsAt(ctx, text, mid, maxWidth, maxHeight, lineGap)) { best = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  return best;
}

function easeOutBack(x) {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function calculateWordLayout(ctx, fullText, maxWidth, maxHeight, lineGap, margin, padding, boxSize) {
  const fontSize = findBestFontSize(ctx, fullText, maxWidth, maxHeight, lineGap);
  ctx.font = `${fontSize}px Impact`;
  const defaultSpaceWidth = ctx.measureText(' ').width;
  const fullLines = wrapText(ctx, fullText, maxWidth, fontSize);
  const totalTextHeight = fullLines.length * (fontSize + lineGap) - lineGap;
  const startY = margin + (boxSize - totalTextHeight) / 2;

  const wordLayouts = [];
  let currentY = startY;
  for (let l = 0; l < fullLines.length; l++) {
    const lineWords = fullLines[l].split(' ').filter(Boolean);
    const isLastLine = l === fullLines.length - 1;
    const totalWordsW = lineWords.reduce((acc, w) => acc + measureTextCustom(ctx, w, fontSize), 0);
    let spaceBetween = defaultSpaceWidth;
    if (!isLastLine && lineWords.length > 1) {
      spaceBetween = (maxWidth - totalWordsW) / (lineWords.length - 1);
    }
    let currentX = margin + padding;
    for (const word of lineWords) {
      wordLayouts.push({ text: word, x: currentX, y: currentY, w: measureTextCustom(ctx, word, fontSize), h: fontSize });
      currentX += wordLayouts[wordLayouts.length - 1].w + spaceBetween;
    }
    currentY += fontSize + lineGap;
  }
  return { fontSize, wordLayouts };
}

async function renderCanvas({ wordLayouts, fontSize, wordStates, theme, blurAmount, highlightProgress = 0, margin = 35, size = 512 }) {
  const selected = THEMES[theme] || THEMES.white;
  const boxSize = size - margin * 2;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = selected.bg;
  ctx.fillRect(0, 0, size, size);
  if (!wordLayouts || !wordLayouts.length) return canvas;

  ctx.save();
  ctx.beginPath();
  ctx.rect(margin, margin, boxSize, boxSize);
  ctx.clip();
  ctx.fillStyle = selected.text;
  ctx.font = `${fontSize}px Impact`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  if (blurAmount > 0) ctx.filter = `blur(${blurAmount}px)`;

  for (let idx = 0; idx < wordLayouts.length; idx++) {
    const item = wordLayouts[idx];
    const state = wordStates[idx] || { scale: 0, alpha: 0, visible: false };
    if (!state.visible) continue;
    const centerX = item.x + item.w / 2;
    const centerY = item.y + fontSize / 2;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, state.alpha));
    if (state.scale !== 1.0) {
      ctx.translate(centerX, centerY);
      ctx.scale(state.scale, state.scale);
      ctx.translate(-centerX, -centerY);
    }
    await drawTextWithEmojis(ctx, item.text, item.x, item.y, fontSize);
    ctx.restore();
  }

  if (highlightProgress > 0 && highlightProgress <= 1) {
    const totalDist = boxSize * 2.8;
    const curr = margin - boxSize * 1.0 + highlightProgress * totalDist;
    const sweepW = boxSize * 0.95;
    const grad = ctx.createLinearGradient(curr, curr, curr + sweepW, curr + sweepW);
    for (const [stop, alpha] of [
      [0.00, 0], [0.10, 0.35], [0.25, 0.95], [0.38, 0.35],
      [0.45, 0.05], [0.52, 0.05],
      [0.60, 0.35], [0.75, 0.95], [0.88, 0.35], [1.00, 0],
    ]) grad.addColorStop(stop, `rgba(255, 255, 255, ${alpha})`);
    ctx.fillStyle = grad;
    ctx.fillRect(margin, margin, boxSize, boxSize);
  }
  ctx.restore();
  return canvas;
}

async function generateBrat2({ text = '', theme = 'white', blur = 0, holdDuration = 1.2 } = {}) {
  const blurAmount = [0, 1, 2, 3].includes(blur) ? blur : 0;
  ensureFont();
  if (/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/u.test(text)) loadEmojiMap();

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brat2-'));
  const FPS = 30;
  const frameStepTime = 1 / FPS;
  const tasks = [];
  const size = 512;
  const margin = 35;
  const padding = 20;
  const boxSize = size - margin * 2;
  const lineGap = 8;
  const maxWidth = boxSize - padding * 2;
  const maxHeight = boxSize - padding * 2;

  const dummyCtx = createCanvas(size, size).getContext('2d');
  const { fontSize, wordLayouts } = calculateWordLayout(
    dummyCtx, text, maxWidth, maxHeight, lineGap, margin, padding, boxSize
  );
  const totalWords = wordLayouts.length;

  tasks.push({ wordStates: wordLayouts.map(() => ({ scale: 0, alpha: 0, visible: false })), highlightProgress: 0, duration: 0.1 });

  const staggerFrames = 3;
  const bounceFramesCount = 18;
  const totalBounceFrames = Math.max(0, totalWords - 1) * staggerFrames + bounceFramesCount;
  for (let f = 0; f < totalBounceFrames; f++) {
    const wordStates = wordLayouts.map((_, i) => {
      const currentFrame = f - i * staggerFrames;
      if (currentFrame < 0) return { scale: 0, alpha: 0, visible: false };
      if (currentFrame >= bounceFramesCount) return { scale: 1.0, alpha: 1.0, visible: true };
      const prog = currentFrame / (bounceFramesCount - 1);
      return {
        scale: 0.2 + 0.8 * easeOutBack(prog),
        alpha: Math.min(1.0, prog * 1.8),
        visible: true,
      };
    });
    tasks.push({ wordStates, highlightProgress: (f + 1) / totalBounceFrames, duration: frameStepTime });
  }

  const allVisibleStates = wordLayouts.map(() => ({ scale: 1.0, alpha: 1.0, visible: true }));
  const secondHighlightFrames = 20;
  for (let hf = 0; hf < secondHighlightFrames; hf++) {
    tasks.push({ wordStates: allVisibleStates, highlightProgress: (hf + 1) / secondHighlightFrames, duration: frameStepTime });
  }
  tasks.push({ wordStates: allVisibleStates, highlightProgress: 0, duration: holdDuration });

  try {
    const frames = await Promise.all(tasks.map(async (task, index) => {
      const canvas = await renderCanvas({
        wordLayouts, fontSize, wordStates: task.wordStates, theme,
        blurAmount, highlightProgress: task.highlightProgress, margin, size,
      });
      const framePath = path.join(tmpDir, `frame-${String(index + 1).padStart(5, '0')}.png`);
      fs.writeFileSync(framePath, await canvas.encode('png'));
      return { path: framePath, duration: task.duration };
    }));

    const manifestLines = [];
    for (const f of frames) {
      manifestLines.push(`file '${f.path.replace(/'/g, "'\\''")}'`);
      manifestLines.push(`duration ${f.duration}`);
    }
    manifestLines.push(`file '${frames[frames.length - 1].path.replace(/'/g, "'\\''")}'`);
    const concatPath = path.join(tmpDir, 'concat.txt');
    fs.writeFileSync(concatPath, manifestLines.join('\n'));
    const outPath = path.join(tmpDir, `brat-${Date.now()}.mp4`);

    await execFileAsync(FFMPEG_BIN, [
      '-y', '-loglevel', 'error',
      '-f', 'concat', '-safe', '0', '-i', concatPath,
      '-vf', 'fps=30,scale=512:512',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outPath,
    ]);
    return fs.readFileSync(outPath);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

module.exports = { generateBrat2, THEMES };
