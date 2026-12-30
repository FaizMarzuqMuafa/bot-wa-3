// Kartu welcome/goodbye (canvas via Chromium) mengikuti brand "Nero-MD biru cloud".
// Termasuk foto profil anggota (avatar), nama grup, dan ucapan.
const config = require('../config');
const { launchBrowser } = require('./chrome-launch');

async function browser() {
  return launchBrowser();
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function html(d) {
  const isWelcome = d.kind === 'welcome';
  const heading = isWelcome ? 'SELAMAT DATANG' : 'SELAMAT TINGGAL';
  const sub = isWelcome ? 'Anggota baru bergabung' : 'Anggota telah keluar';
  const badge = isWelcome ? '+' : '−';
  const accent = isWelcome ? '#8CFFC0' : '#FFD36B';
  const initial = esc(String(d.memberLabel || '?').replace(/^@/, '').trim().charAt(0).toUpperCase() || '?');
  const avatar = d.avatar
    ? `<img class="avatar" src="${d.avatar}" alt="avatar">`
    : `<div class="avatar init"><svg viewBox="0 0 200 200" width="100%" height="100%"><circle cx="100" cy="74" r="34" fill="rgba(255,255,255,.92)"/><path d="M36 178c0-35 29-56 64-56s64 21 64 56" fill="rgba(255,255,255,.92)"/></svg></div>`;
  const msg = d.message ? `<div class="msg">${esc(String(d.message).slice(0, 220))}</div>` : '';

  return `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap" rel="stylesheet">
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1080px}
body{color:#fff;font-family:'Plus Jakarta Sans',system-ui,sans-serif;position:relative;overflow:hidden;
  background:linear-gradient(157deg,#04165E 0%,#0A2FA8 42%,#1E63E6 78%,#3F86F5 100%)}
.sky{position:absolute;inset:0;overflow:hidden}
.glowA{position:absolute;width:820px;height:820px;top:-300px;left:-220px;border-radius:50%;
  background:radial-gradient(circle,rgba(255,255,255,.34),rgba(255,255,255,0) 62%);filter:blur(18px)}
.glowB{position:absolute;width:720px;height:720px;bottom:-280px;right:-200px;border-radius:50%;
  background:radial-gradient(circle,rgba(160,220,255,.34),rgba(160,220,255,0) 62%);filter:blur(18px)}
.bank{position:absolute;left:-10%;right:-10%;bottom:-160px;height:340px;opacity:.9}
.bank i{position:absolute;border-radius:50%;background:radial-gradient(circle at 50% 42%,rgba(255,255,255,.55),rgba(255,255,255,0) 70%);filter:blur(5px)}
.b1{width:520px;height:520px;left:2%;bottom:0}
.b2{width:420px;height:420px;left:30%;bottom:-50px}
.b3{width:560px;height:560px;left:54%;bottom:-20px}
.b4{width:380px;height:380px;left:82%;bottom:-80px}
.content{position:absolute;inset:0;padding:56px 62px;display:flex;flex-direction:column}
.top{display:flex;justify-content:space-between;align-items:center}
.brand{display:flex;align-items:center;gap:16px}
.logo{width:48px;height:48px;border-radius:14px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.5);
  display:flex;align-items:center;justify-content:center;font-family:'Outfit';font-weight:800;font-size:25px}
.name{font-family:'Outfit';font-weight:800;font-size:34px}
.sub{font-size:13px;letter-spacing:4px;color:rgba(255,255,255,.66);font-weight:700;margin-left:8px;margin-top:4px}
.clock{text-align:right}
.clock .date{font-size:13px;letter-spacing:2px;color:rgba(255,255,255,.7);font-weight:600;text-transform:uppercase}
.clock .time{font-family:'Outfit';font-size:26px;font-weight:700;margin-top:2px}
.center{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.avatarWrap{position:relative;width:300px;height:300px;margin-bottom:34px}
.avatar{width:300px;height:300px;border-radius:50%;object-fit:cover;border:6px solid rgba(255,255,255,.85);
  box-shadow:0 20px 60px rgba(0,20,80,.45), 0 0 0 14px rgba(255,255,255,.12)}
.avatar.init{display:flex;align-items:center;justify-content:center;overflow:hidden;
  background:linear-gradient(140deg,rgba(255,255,255,.22),rgba(255,255,255,.06))}
.badge{position:absolute;right:6px;bottom:6px;width:74px;height:74px;border-radius:50%;background:${accent};color:#06235a;
  display:flex;align-items:center;justify-content:center;font-family:'Outfit';font-weight:800;font-size:44px;
  border:6px solid #0A2FA8;box-shadow:0 8px 24px rgba(0,0,0,.3)}
.chip{display:inline-flex;align-items:center;gap:10px;padding:10px 20px;border-radius:999px;background:rgba(255,255,255,.12);
  border:1px solid rgba(255,255,255,.3);font-size:17px;font-weight:700;letter-spacing:1px;margin-bottom:18px;
  max-width:820px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.heading{font-family:'Outfit';font-weight:800;font-size:78px;line-height:1;letter-spacing:-2px;color:#fff;
  text-shadow:0 14px 44px rgba(0,16,70,.45)}
.subhead{margin-top:10px;font-size:20px;color:rgba(255,255,255,.72);font-weight:600;letter-spacing:1px}
.member{margin-top:20px;font-size:30px;font-weight:800;color:${accent};font-family:'Outfit'}
.msg{margin-top:18px;max-width:760px;font-size:20px;line-height:1.5;color:rgba(255,255,255,.85)}
.foot{display:flex;align-items:center;justify-content:space-between;margin-top:26px;padding-top:20px;
  border-top:1px solid rgba(255,255,255,.28);font-size:14px;letter-spacing:2px;color:rgba(255,255,255,.72);font-weight:700}
.foot .v{color:#fff;font-family:'Outfit';font-size:20px;margin-left:10px}
.footbrand{color:rgba(255,255,255,.5)}
</style></head><body>
<div class="sky"><div class="glowA"></div><div class="glowB"></div>
<div class="bank"><i class="b1"></i><i class="b2"></i><i class="b3"></i><i class="b4"></i></div></div>
<div class="content">
  <div class="top">
    <div class="brand"><div class="logo">${esc((config.botShort || config.botName || 'N').charAt(0).toUpperCase())}</div><span class="name">${esc(config.botName)}</span><span class="sub">MEMBER UPDATE</span></div>
    <div class="clock"><div class="date">${esc(d.date)}</div><div class="time">${esc(d.time)} WIB</div></div>
  </div>
  <div class="center">
    <div class="avatarWrap">${avatar}<div class="badge">${badge}</div></div>
    <div class="chip">👥 ${esc(d.groupName || 'Grup')}</div>
    <div class="heading">${heading}</div>
    <div class="subhead">${sub}</div>
    <div class="member">${esc(d.memberLabel || '')}</div>
    ${msg}
  </div>
  <div class="foot">
    <div>ANGGOTA<span class="v">${esc(String(d.memberCount || 0))}</span></div>
    <div>${esc(d.date || '')}<span class="v">${esc(d.time || '')} WIB</span></div>
    <div class="footbrand">${esc(String(config.botName).toUpperCase())} / MEMBER UPDATE</div>
  </div>
</div>
</body></html>`;
}

async function renderWelcomeCard(data) {
  const b = await browser();
  const page = await b.newPage();
  try {
    await page.setViewport({ width: 1080, height: 1080, deviceScaleFactor: 1 });
    await page.setContent(html(data), { waitUntil: 'networkidle0', timeout: 30000 }).catch(() => {});
    await page.evaluate(() => (document.fonts && document.fonts.ready ? document.fonts.ready : null)).catch(() => {});
    await new Promise((r) => setTimeout(r, 150));
    return await page.screenshot({ type: 'png' });
  } finally {
    await page.close().catch(() => {});
  }
}

module.exports = { renderWelcomeCard };
