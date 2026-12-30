// Kartu STREAK API (canvas lokal, sharp + SVG — tanpa Chromium).
// Desain: api besar di tengah-atas, angka streak besar di bawahnya,
// cincin glow mengikuti warna level, progress menuju level berikutnya.
const sharp = require('sharp');
const config = require('../config');
const S = require('./streak');

const W = 1080;
const H = 1350;

// Ikon api (Material "local_fire_department", viewBox 24x24).
const FLAME_OUTER =
  'M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67z';
const FLAME_INNER =
  'M11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const cut = (s, n) => {
  const t = String(s ?? '')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trim()}…` : t;
};

const FONT = 'DejaVu Sans, Liberation Sans, Arial, sans-serif';

function svgFor({ streak, best, tier, next, nameA, nameB, groupName, restored }) {
  const black = tier.key === 'black';
  const numberColor = black ? '#F4F4F8' : tier.color;
  const stroke = black ? 'stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="0.18"' : 'stroke="#FFFFFF" stroke-opacity="0.14" stroke-width="0.14"';
  const innerColor = black ? '#8A8A9A' : tier.color2;
  const label = cut(`${nameA}  ×  ${nameB}`, 42);
  const gName = cut(groupName || 'Grup WhatsApp', 34);
  const tierLabel = `API ${tier.name}${tier.mult ? `  •  ${S.rewardOf(tier)} CREDIT` : ''}`;
  const chipW = Math.min(760, 96 + tierLabel.length * 27);

  const pct = next ? Math.max(0, Math.min(1, (streak - tier.min) / (next.min - tier.min))) : 1;
  const barW = 760;
  const fillW = Math.max(streak > 0 ? 12 : 0, Math.round(barW * pct));
  const progressText = next
    ? `MENUJU API ${next.name}  •  ${Math.max(0, next.min - streak)} HARI LAGI`
    : 'LEVEL TERTINGGI  •  API HITAM';
  const restoredNote = restored ? '  •  DIPULIHKAN' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#05070F"/>
      <stop offset="0.55" stop-color="#0B1430"/>
      <stop offset="1" stop-color="#111C3D"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="${tier.color}" stop-opacity="${black ? 0.5 : 0.62}"/>
      <stop offset="0.55" stop-color="${tier.color}" stop-opacity="0.18"/>
      <stop offset="1" stop-color="${tier.color}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="flame" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${tier.color2}"/>
      <stop offset="1" stop-color="${tier.color}"/>
    </linearGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="${tier.color2}"/>
      <stop offset="1" stop-color="${tier.color}"/>
    </linearGradient>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="540" cy="520" r="420" fill="url(#glow)"/>

  <!-- header -->
  <text x="540" y="92" text-anchor="middle" font-family="${FONT}" font-size="26" font-weight="bold" letter-spacing="14" fill="rgba(255,255,255,.55)">STREAK API</text>
  <text x="540" y="150" text-anchor="middle" font-family="${FONT}" font-size="24" fill="rgba(255,255,255,.4)">${esc(gName)}</text>
  <text x="540" y="236" text-anchor="middle" font-family="${FONT}" font-size="44" font-weight="bold" fill="#FFFFFF">${esc(label)}</text>

  <!-- api -->
  <g transform="translate(336 292) scale(17)">
    <path d="${FLAME_OUTER}" fill="url(#flame)" ${stroke} stroke-linejoin="round"/>
    <path d="${FLAME_INNER}" fill="${innerColor}" opacity="0.9"/>
  </g>

  <!-- angka streak -->
  <text x="540" y="990" text-anchor="middle" font-family="${FONT}" font-size="248" font-weight="bold" fill="${numberColor}">${streak}</text>
  <text x="540" y="1058" text-anchor="middle" font-family="${FONT}" font-size="28" font-weight="bold" letter-spacing="10" fill="rgba(255,255,255,.62)">HARI BERSAMBUNG</text>

  <!-- chip level -->
  <g transform="translate(540 1120)">
    <rect x="${-chipW / 2}" y="-38" width="${chipW}" height="76" rx="38" fill="${tier.color}" fill-opacity="${black ? 0.18 : 0.16}" stroke="${tier.color}" stroke-opacity="${black ? 0.85 : 0.7}" stroke-width="2"/>
    <text x="0" y="10" text-anchor="middle" font-family="${FONT}" font-size="30" font-weight="bold" letter-spacing="3" fill="${black ? '#FFFFFF' : tier.color}">${esc(tierLabel)}</text>
  </g>

  <!-- progress -->
  <text x="540" y="1232" text-anchor="middle" font-family="${FONT}" font-size="23" font-weight="bold" letter-spacing="3" fill="rgba(255,255,255,.55)">${esc(progressText)}</text>
  <rect x="160" y="1250" width="${barW}" height="18" rx="9" fill="rgba(255,255,255,.1)"/>
  <rect x="160" y="1250" width="${fillW}" height="18" rx="9" fill="url(#bar)"/>

  <!-- footer -->
  <text x="70" y="1316" font-family="${FONT}" font-size="22" font-weight="bold" letter-spacing="2" fill="rgba(255,255,255,.45)">REKOR ${best} HARI${restoredNote}</text>
  <text x="1010" y="1316" text-anchor="end" font-family="${FONT}" font-size="22" font-weight="bold" letter-spacing="2" fill="rgba(255,255,255,.35)">${esc(String(config.botName || 'Nero-MD').toUpperCase())}</text>
</svg>`;
}

async function renderStreakCard(data = {}) {
  const streak = Math.max(0, Number(data.streak) || 0);
  const tier = data.tier || S.tierOf(streak);
  const next = data.next !== undefined ? data.next : S.nextTierOf(streak);
  const svg = svgFor({
    streak,
    best: Math.max(streak, Number(data.best) || 0),
    tier,
    next,
    nameA: data.nameA || `@${S.numOf(data.a)}`,
    nameB: data.nameB || `@${S.numOf(data.b)}`,
    groupName: data.groupName || '',
    restored: !!data.restored,
  });
  return sharp(Buffer.from(svg)).png().toBuffer();
}

module.exports = { renderStreakCard };
