// Kartu .ping: render HTML (mengikuti identitas logo Nero-MD "biru cloud") -> PNG.
// Data: latensi (ms), riwayat latensi (grafik), RAM, disk, uptime, pengguna, waktu.
const config = require('../config');

const { launchBrowser } = require('./chrome-launch');
async function browser() {
  return launchBrowser();
}

const HISTORY = [];
const MAX_POINTS = 24;
function pushLatency(ms) {
  HISTORY.push(Number(ms) || 0);
  while (HISTORY.length > MAX_POINTS) HISTORY.shift();
  return HISTORY.slice();
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const gbNum = (bytes) => (Number(bytes || 0) / 1024 ** 3);

function toneOf(pct) {
  return pct < 60 ? '#8CFFC0' : pct < 85 ? '#FFD36B' : '#FF9A9A';
}

// Grafik garis SVG (putih → hijau) dari riwayat latensi.
function sparkline(history) {
  const w = 520, h = 240, pad = 12;
  let data = history.length ? history.slice() : [0];
  if (data.length === 1) data = [data[0], data[0]];
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const span = Math.max(max - min, 1);
  const n = data.length;
  const pts = data.map((v, i) => {
    const x = pad + (i / Math.max(n - 1, 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return [x, y];
  });
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${pad},${h - pad} ${line} ${(w - pad).toFixed(1)},${h - pad}`;
  const last = pts[pts.length - 1];
  let grid = '';
  for (let i = 1; i <= 3; i++) {
    const y = (h / 4) * i;
    grid += `<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="rgba(255,255,255,0.14)" stroke-width="1"/>`;
  }
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" preserveAspectRatio="none">
    <defs>
      <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.30"/>
        <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="stroke" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#8CFFC0"/>
      </linearGradient>
    </defs>
    ${grid}
    <polygon points="${area}" fill="url(#area)"/>
    <polyline points="${line}" fill="none" stroke="url(#stroke)" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="7" fill="#25D366" stroke="#FFFFFF" stroke-width="2.5"/>
  </svg>`;
}

function meter(pct, color) {
  const total = 26;
  const filled = Math.round((clamp(pct, 0, 100) / 100) * total);
  let cells = '';
  for (let i = 0; i < total; i++) {
    const on = i < filled;
    cells += `<span style="flex:1;height:22px;border-radius:5px;background:${on ? color : 'rgba(255,255,255,0.16)'};${on ? `box-shadow:0 0 12px ${color}66;` : ''}"></span>`;
  }
  return `<div style="display:flex;gap:5px;align-items:flex-end;height:22px">${cells}</div>`;
}

function html(d) {
  const pingInt = Math.round(d.ping);
  const st = d.ping < 120 ? { t: 'CEPAT', c: '#8CFFC0' } : d.ping < 350 ? { t: 'NORMAL', c: '#FFD36B' } : { t: 'LAMBAT', c: '#FF9A9A' };
  const hist = d.history && d.history.length ? d.history : [d.ping];
  const min = Math.min(...hist).toFixed(0);
  const max = Math.max(...hist).toFixed(0);
  const avg = (hist.reduce((a, b) => a + b, 0) / hist.length).toFixed(0);
  const ramPct = clamp(d.ramPct, 0, 100);
  const diskPct = clamp(d.diskPct, 0, 100);
  const rc = toneOf(ramPct);
  const dc = toneOf(diskPct);

  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap" rel="stylesheet">
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1080px}
body{color:#FFFFFF;font-family:'Plus Jakarta Sans',system-ui,-apple-system,sans-serif;position:relative;overflow:hidden;
  background:linear-gradient(157deg,#04165E 0%,#0A2FA8 42%,#1E63E6 78%,#3F86F5 100%)}
.sky{position:absolute;inset:0;overflow:hidden}
.glowA{position:absolute;width:820px;height:820px;top:-300px;left:-220px;border-radius:50%;
  background:radial-gradient(circle,rgba(255,255,255,.34),rgba(255,255,255,0) 62%);filter:blur(18px)}
.glowB{position:absolute;width:680px;height:680px;bottom:-260px;right:-180px;border-radius:50%;
  background:radial-gradient(circle,rgba(160,220,255,.34),rgba(160,220,255,0) 62%);filter:blur(18px)}
.glowC{position:absolute;width:420px;height:420px;top:290px;right:120px;border-radius:50%;
  background:radial-gradient(circle,rgba(255,255,255,.16),rgba(255,255,255,0) 65%);filter:blur(14px)}
/* bank awan di bawah (meniru logo "cloud") */
.bank{position:absolute;left:-10%;right:-10%;bottom:-150px;height:340px;pointer-events:none;opacity:.9}
.bank i{position:absolute;border-radius:50%;background:radial-gradient(circle at 50% 42%,rgba(255,255,255,.55),rgba(255,255,255,0) 70%);filter:blur(4px)}
.b1{width:520px;height:520px;left:2%;bottom:0}
.b2{width:420px;height:420px;left:28%;bottom:-40px}
.b3{width:560px;height:560px;left:52%;bottom:-20px}
.b4{width:380px;height:380px;left:80%;bottom:-70px}
.content{position:absolute;inset:0;padding:56px 62px;display:flex;flex-direction:column}
.top{display:flex;justify-content:space-between;align-items:center}
.brand{display:flex;align-items:center;gap:16px}
.logo{width:48px;height:48px;border-radius:14px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.5);
  display:flex;align-items:center;justify-content:center;font-family:'Outfit',sans-serif;font-weight:800;font-size:25px;
  box-shadow:inset 0 0 20px rgba(255,255,255,.15)}
.name{font-family:'Outfit',sans-serif;font-weight:800;font-size:35px;letter-spacing:.3px}
.sub{font-size:13px;letter-spacing:4px;color:rgba(255,255,255,.66);font-weight:700;margin-left:8px;margin-top:4px}
.clock{text-align:right}
.clock .date{font-size:14px;letter-spacing:2px;color:rgba(255,255,255,.7);font-weight:600;text-transform:uppercase}
.clock .time{font-family:'Outfit',sans-serif;font-size:30px;font-weight:700;margin-top:2px}
.hero{display:flex;gap:52px;flex:1;min-height:0;margin-top:34px}
.pingblock{flex:0 0 372px;display:flex;flex-direction:column;justify-content:center}
.label{font-size:14px;letter-spacing:5px;color:rgba(255,255,255,.72);font-weight:700}
.pingline{display:flex;align-items:baseline;gap:12px;margin-top:10px}
.num{font-family:'Outfit',sans-serif;font-weight:800;font-size:200px;line-height:.84;letter-spacing:-6px;
  text-shadow:0 16px 50px rgba(0,16,70,.45)}
.unit{font-family:'Outfit',sans-serif;font-size:44px;font-weight:600;color:rgba(255,255,255,.78)}
.pill{display:inline-flex;align-items:center;gap:10px;margin-top:22px;padding:10px 18px;border-radius:999px;
  font-size:16px;font-weight:700;letter-spacing:2px;width:max-content;color:${st.c};
  background:rgba(255,255,255,.10);border:1px solid ${st.c}88}
.pdot{width:10px;height:10px;border-radius:50%;background:${st.c};box-shadow:0 0 12px ${st.c}}
.chartpanel{flex:1;display:flex;flex-direction:column;min-height:0;border-radius:26px;
  background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.26);padding:24px 28px;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.2)}
.chartlabel{display:flex;justify-content:space-between;align-items:baseline;font-size:13px;letter-spacing:2px;
  color:rgba(255,255,255,.72);font-weight:700}
.chartlabel .vals b{color:#fff;font-family:'Outfit',sans-serif;font-size:17px;margin-left:6px}
.chartlabel .vals span{margin-left:20px}
.chart{margin-top:12px;flex:1;min-height:220px}
.metrics{display:flex;gap:50px;margin-top:26px;padding-top:28px;border-top:1px solid rgba(255,255,255,.28)}
.metric{flex:1}
.mhead{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:14px}
.mlabel{font-size:14px;letter-spacing:4px;color:rgba(255,255,255,.78);font-weight:700}
.pct{font-family:'Outfit',sans-serif;font-size:44px;font-weight:800;line-height:1}
.mmeta{margin-top:14px;font-size:16px;color:rgba(255,255,255,.76)}
.mmeta b{color:#fff;font-weight:700}
.foot{display:flex;align-items:center;justify-content:space-between;margin-top:28px;padding-top:20px;
  border-top:1px solid rgba(255,255,255,.28);font-size:14px;letter-spacing:2px;color:rgba(255,255,255,.72);font-weight:700}
.foot .v{color:#fff;font-family:'Outfit',sans-serif;font-size:21px;margin-left:10px}
.footbrand{color:rgba(255,255,255,.5);letter-spacing:2px}
</style></head><body>
<div class="sky">
  <div class="glowA"></div><div class="glowB"></div><div class="glowC"></div>
  <div class="bank"><i class="b1"></i><i class="b2"></i><i class="b3"></i><i class="b4"></i></div>
</div>
<div class="content">
  <div class="top">
    <div class="brand"><div class="logo">${esc((config.botShort || config.botName || 'N').charAt(0).toUpperCase())}</div><span class="name">${esc(config.botName)}</span><span class="sub">SYSTEM PULSE</span></div>
    <div class="clock"><div class="date">${esc(d.date)}</div><div class="time">${esc(d.time)} WIB</div></div>
  </div>
  <div class="hero">
    <div class="pingblock">
      <div class="label">LATENSI</div>
      <div class="pingline"><span class="num">${pingInt}</span><span class="unit">ms</span></div>
      <div class="pill"><span class="pdot"></span>${st.t}</div>
    </div>
    <div class="chartpanel">
      <div class="chartlabel">
        <span>SAMPEL ${esc(String(hist.length))}</span>
        <span class="vals"><span>MIN<b>${min}</b></span><span>RATA<b>${avg}</b></span><span>MAKS<b>${max}</b></span></span>
      </div>
      <div class="chart">${sparkline(hist)}</div>
    </div>
  </div>
  <div class="metrics">
    <div class="metric">
      <div class="mhead"><span class="mlabel">MEMORI</span><span class="pct" style="color:${rc}">${ramPct.toFixed(1)}%</span></div>
      ${meter(ramPct, rc)}
      <div class="mmeta"><b>${gbNum(d.ramUsed).toFixed(1)} GB</b> terpakai dari <b>${gbNum(d.ramTotal).toFixed(1)} GB</b></div>
    </div>
    <div class="metric">
      <div class="mhead"><span class="mlabel">PENYIMPANAN</span><span class="pct" style="color:${dc}">${diskPct.toFixed(1)}%</span></div>
      ${meter(diskPct, dc)}
      <div class="mmeta"><b>${gbNum(d.diskUsed).toFixed(1)} GB</b> terpakai dari <b>${gbNum(d.diskTotal).toFixed(1)} GB</b></div>
    </div>
  </div>
  <div class="foot">
    <div>UPTIME<span class="v">${esc(d.uptime)}</span></div>
    <div>PENGGUNA<span class="v">${esc(String(d.users))}</span></div>
    <div class="footbrand">${esc(String(config.botName).toUpperCase())} / CLOUD</div>
  </div>
</div>
</body></html>`;
}

async function renderPingCard(data) {
  const b = await browser();
  const page = await b.newPage();
  try {
    await page.setViewport({ width: 1080, height: 1080, deviceScaleFactor: 1 });
    await page.setContent(html(data), { waitUntil: 'networkidle0', timeout: 30000 }).catch(() => {});
    await page.evaluate(() => (document.fonts && document.fonts.ready ? document.fonts.ready : null)).catch(() => {});
    await new Promise((r) => setTimeout(r, 180));
    return await page.screenshot({ type: 'png' });
  } finally {
    await page.close().catch(() => {});
  }
}

module.exports = { renderPingCard, pushLatency };