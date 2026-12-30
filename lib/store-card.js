// Kartu testimoni (canvas lokal, sharp + SVG).
// Arah desain: kartu "sertifikat toko" di atas kertas ivory — bingkai ganda,
// foto seperti cetakan dengan border putih, bintang ochre, kutipan serif,
// garis perforasi + stempel TERVERIFIKASI. Bukan gradient gelap generik.
const sharp = require('sharp');
const config = require('../config');

const W = 1080;
const H = 1350;

// Palet
const PAPER = '#F6F0E1';
const PAPER_2 = '#EFE6D2';
const INK = '#16281F';
const BRICK = '#B84A32';
const OCHRE = '#C08A2E';

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

function wrapText(text, perLine, maxLines) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((`${cur} ${w}`).length <= perLine) cur += ` ${w}`;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const out = lines.slice(0, maxLines);
    out[maxLines - 1] = out[maxLines - 1].replace(/\s+\S*$/, '') + '…';
    return out;
  }
  return lines;
}

const fmtDate = (d = new Date()) => {
  const wib = new Date(d.getTime() + 7 * 3600 * 1000);
  const tgl = wib.toLocaleDateString('id-ID', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
  const jam = `${String(wib.getUTCHours()).padStart(2, '0')}:${String(wib.getUTCMinutes()).padStart(2, '0')}`;
  return `${tgl} · ${jam} WIB`;
};

// Bintang 5-titik (viewBox 24x24).
const STAR = 'M12 2.4l2.9 6.2 6.8.8-5 4.6 1.4 6.7L12 17.5 5.9 20.7l1.4-6.7-5-4.6 6.8-.8L12 2.4z';
function starsRow(y, filled, size = 46, gap = 60, x0 = 96) {
  let out = '';
  for (let i = 0; i < 5; i++) {
    const on = i < filled;
    out += `<g transform="translate(${x0 + i * gap} ${y}) scale(${size / 24})">
      <path d="${STAR}" fill="${on ? OCHRE : 'none'}" stroke="${on ? OCHRE : 'rgba(22,40,31,0.28)'}" stroke-width="${on ? 0.6 : 1.4}" stroke-linejoin="round"/>
    </g>`;
  }
  return out;
}

async function framedPhoto(photo, w, h, border = 16) {
  const inner = await sharp(photo).resize(w, h, { fit: 'cover', position: 'attention' }).png().toBuffer();
  const fw = w + border * 2;
  const fh = h + border * 2;
  const frame = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fw}" height="${fh}">
       <rect width="${fw}" height="${fh}" fill="#ffffff"/>
       <rect x="0.75" y="0.75" width="${fw - 1.5}" height="${fh - 1.5}" fill="none" stroke="rgba(22,40,31,0.28)" stroke-width="1.5"/>
     </svg>`,
  );
  return {
    buf: await sharp(frame).composite([{ input: inner, left: border, top: border }]).png().toBuffer(),
    w: fw,
    h: fh,
  };
}

async function renderTestiCard({ text, name = 'Pelanggan', stars = 5, photo = null, storeName = '', date = new Date(), orderId = '', verified = false }) {
  const hasPhoto = !!photo;
  const photoW = 820;
  const photoH = 360;
  const photoTop = 210;
  const frame = hasPhoto ? await framedPhoto(photo, photoW, photoH) : null;

  const quoteSize = hasPhoto ? 42 : 50;
  const perLine = hasPhoto ? 38 : 34;
  const maxLines = hasPhoto ? 4 : 6;
  const lines = wrapText(text, perLine, maxLines);
  const lineH = Math.round(quoteSize * 1.42);
  const blockH = lines.length * lineH;
  const quoteY = hasPhoto ? 790 : Math.max(500, Math.round((360 + 1040 - blockH) / 2) + 40);

  const body = lines.map((l, i) => (
    `<text x="96" y="${quoteY + i * lineH}" font-family="DejaVu Serif, serif" font-size="${quoteSize}" fill="${INK}">${esc(l)}</text>`
  )).join('');

  const initials = (String(storeName || config.botName).match(/\b\p{L}/gu) || ['N'])
    .slice(0, 2).join('').toUpperCase();
  const serial = orderId || `TS-${date.getTime().toString(36).toUpperCase().slice(-6)}`;
  const stamp = verified ? 'TERVERIFIKASI' : 'TESTIMONI';
  const stampW = verified ? 332 : 268;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1" fill="${INK}" opacity="0.055"/>
    </pattern>
  </defs>

  <rect width="${W}" height="${H}" fill="${PAPER}"/>
  <rect width="${W}" height="${H}" fill="url(#dots)"/>

  <!-- bingkai ganda -->
  <rect x="26" y="26" width="${W - 52}" height="${H - 52}" fill="none" stroke="${INK}" stroke-width="2.5"/>
  <rect x="40" y="40" width="${W - 80}" height="${H - 80}" fill="none" stroke="${INK}" stroke-opacity="0.35" stroke-width="1"/>

  <!-- kepala -->
  <circle cx="104" cy="118" r="40" fill="${INK}"/>
  <text x="104" y="130" text-anchor="middle" font-family="DejaVu Serif, serif" font-size="30" font-weight="bold" fill="${PAPER}">${esc(initials)}</text>
  <text x="162" y="128" font-family="DejaVu Serif, serif" font-size="42" font-weight="bold" fill="${INK}">${esc(storeName || config.botName)}</text>
  <text x="164" y="166" font-family="DejaVu Sans, sans-serif" font-size="17" letter-spacing="3.5" fill="${BRICK}">TESTIMONI PELANGGAN</text>
  <text x="${W - 70}" y="126" text-anchor="end" font-family="DejaVu Sans Mono, monospace" font-size="17" letter-spacing="1.5" fill="rgba(22,40,31,0.45)">NO. ${esc(serial)}</text>

  <!-- bintang -->
  ${starsRow(quoteY - 104, Math.max(0, Math.min(5, stars)))}

  <!-- tanda kutip -->
  <text x="86" y="${quoteY - 54}" font-family="DejaVu Serif, serif" font-size="150" fill="${BRICK}" fill-opacity="0.15">&#8220;</text>

  ${body}

  <!-- footer gaya karcis -->
  <line x1="70" y1="${H - 300}" x2="${W - 70}" y2="${H - 300}" stroke="${INK}" stroke-opacity="0.28" stroke-width="2" stroke-dasharray="10 9"/>
  <line x1="96" y1="${H - 226}" x2="96" y2="${H - 150}" stroke="${BRICK}" stroke-width="7" stroke-linecap="round"/>
  <text x="124" y="${H - 182}" font-family="DejaVu Serif, serif" font-size="46" font-weight="bold" fill="${INK}">${esc(name)}</text>
  <text x="126" y="${H - 138}" font-family="DejaVu Sans, sans-serif" font-size="23" fill="rgba(22,40,31,0.62)">${verified ? 'Pembeli terverifikasi' : 'Pelanggan'}</text>
  <text x="126" y="${H - 100}" font-family="DejaVu Sans Mono, monospace" font-size="19" fill="rgba(22,40,31,0.48)">${esc(fmtDate(date))}</text>

  <g transform="rotate(-7 ${W - 218} ${H - 190})">
    <rect x="${W - 218 - stampW / 2}" y="${H - 190 - 44}" width="${stampW}" height="88" rx="44" fill="none" stroke="${BRICK}" stroke-width="3"/>
    <text x="${W - 218}" y="${H - 190 + 10}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="21" font-weight="bold" letter-spacing="3" fill="${BRICK}">${stamp}</text>
  </g>

  <text x="${W - 70}" y="${H - 62}" text-anchor="end" font-family="DejaVu Sans, sans-serif" font-size="18" fill="rgba(22,40,31,0.32)">${esc(config.botName)}</text>
  </svg>`;

  const composites = [];
  if (frame) composites.push({ input: frame.buf, left: Math.round((W - frame.w) / 2), top: photoTop });
  let img = sharp(Buffer.from(svg));
  if (composites.length) img = sharp(await img.png().toBuffer()).composite(composites);
  return img.png().toBuffer();
}

module.exports = { renderTestiCard };