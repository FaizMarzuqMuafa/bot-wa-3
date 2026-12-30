// Kartu canvas RPG (Puppeteer): banner .menu rpg + kartu .profile "Dynasty".
const config = require('../config');
const R = require('./rpg');
const D = require('./rpg-data');
const { launchBrowser } = require('./chrome-launch');

async function browser() {
  return launchBrowser();
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function ppData(sock, jid) {
  try {
    const url = await sock.profilePictureUrl(jid, 'image', 5000, true);
    if (/^https?:\/\//.test(url)) {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (r.ok) return `data:image/jpeg;base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
    }
  } catch {}
  return '';
}

async function shot(html, w, h, waitUntil = 'networkidle0') {
  const b = await browser();
  const page = await b.newPage();
  try {
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil, timeout: 20000 });
    return await page.screenshot({ type: 'png' });
  } finally { await page.close().catch(() => {}); }
}

function bar(pct, color) {
  const w = Math.max(0, Math.min(100, pct || 0));
  return `<div class="bar"><div class="fill" style="width:${w}%;background:${color}"></div></div>`;
}

// Banner lebar untuk header .menu rpg (menggantikan menu.jpg)
async function renderRpgBanner(sock, p) {
  const ms = R.maxStats(p);
  const pp = await ppData(sock, p.jid);
  const cls = D.CLASSES[p.class];
  const hpPct = (p.hp / ms.maxHp) * 100;
  const stPct = (p.stamina / ms.maxStam) * 100;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;padding:0;box-sizing:border-box;font-family:'Segoe UI',Arial,sans-serif}
body{width:1200px;height:520px;overflow:hidden;background:#0b1020}
.wrap{width:1200px;height:520px;background:linear-gradient(135deg,#111827,#1e293b 55%,#312e81);color:#fff;padding:36px 44px;display:flex;gap:30px}
.photo{width:230px;height:230px;border-radius:24px;overflow:hidden;border:5px solid #f2b705;background:#1f2937;display:flex;align-items:center;justify-content:center;font-size:100px;flex:none}
.photo img{width:100%;height:100%;object-fit:cover}
.main{flex:1;display:flex;flex-direction:column;gap:14px}
.title{font-size:26px;color:#fbbf24;font-weight:800;letter-spacing:3px}
.name{font-size:52px;font-weight:900;line-height:1.05}
.sub{font-size:24px;color:#cbd5e1;font-weight:600}
.bar{width:100%;height:26px;background:rgba(255,255,255,.15);border-radius:999px;overflow:hidden}
.fill{height:100%;border-radius:999px}
.lbl{font-size:20px;font-weight:700;color:#fff}
.money{display:flex;gap:16px;margin-top:4px}
.chip{background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);padding:10px 18px;border-radius:999px;font-size:20px;font-weight:700;color:#fff}
</style></head><body><div class="wrap">
<div class="photo">${pp ? `<img src="${pp}">` : '🧙'}</div>
<div class="main">
  <div class="title">⚔️ NERO-MD RPG ⚔️</div>
  <div class="name">${esc(p.name)}</div>
  <div class="sub">Lv ${p.level} ${cls ? cls.emoji + ' ' + cls.name : '• Belum pilih class'}${p.title ? ' • 🎖️ ' + esc(p.title) : ''}${p.rebirth ? ` • 🔥 Rebirth x${p.rebirth}` : ''}</div>
  <div><div class="lbl">❤️ HP ${Math.floor(p.hp)}/${ms.maxHp}</div>${bar(hpPct, 'linear-gradient(90deg,#ef4444,#f87171)')}</div>
  <div><div class="lbl">⚡ Stamina ${Math.floor(p.stamina)}/${ms.maxStam}</div>${bar(stPct, 'linear-gradient(90deg,#22c55e,#4ade80)')}</div>
  <div class="money"><div class="chip">💰 Wallet ${R.fmt(p.gold)}</div><div class="chip">🏦 Bank ${R.fmt(p.bank)}</div><div class="chip">💥 Power ${R.fmt(ms.power)}</div></div>
</div>
</div></body></html>`;
  return shot(html, 1200, 520);
}

// Kartu profil lengkap untuk .profile ("RPG Dynasty")
async function renderProfileCard(sock, p) {
  const ms = R.maxStats(p);
  const pp = await ppData(sock, p.jid);
  const cls = D.CLASSES[p.class];
  const job = D.JOBS[p.job];
  const need = R.expNeed(p.level);
  const expPct = need ? (p.exp / need) * 100 : 0;
  const hpPct = (p.hp / ms.maxHp) * 100;
  const stPct = (p.stamina / ms.maxStam) * 100;
  const achCount = Object.keys(p.achievements || {}).length;
  const skillsTxt = Object.entries(p.skills || {}).filter(([, v]) => v > 0)
    .map(([id, v]) => `${(D.SKILLS[id] || {}).emoji || '✨'} ${id} Lv${v}`).join(' • ') || '-';
  const equipTxt = ['weapon', 'armor', 'tool'].map((s) => {
    const id = p.equipment[s];
    return id ? `${D.ITEMS[id].emoji} ${D.ITEMS[id].name}${p.upgrades[id] ? ' +' + p.upgrades[id] : ''}` : `${s === 'weapon' ? '🗡️' : s === 'armor' ? '🛡️' : '🧰'} kosong`;
  }).join('<br>');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;padding:0;box-sizing:border-box;font-family:'Segoe UI',Arial,sans-serif}
body{width:1200px;height:840px;overflow:hidden;background:#0b1020;color:#fff}
.wrap{width:1200px;height:840px;display:flex;flex-direction:column}
.head{height:130px;background:linear-gradient(135deg,#7c2d12,#b45309 55%,#f59e0b);display:flex;align-items:center;justify-content:space-between;padding:0 44px}
.head .t1{font-size:40px;font-weight:900;letter-spacing:2px}
.head .t2{font-size:22px;color:#fde68a;font-weight:700;margin-top:4px}
.emblem{width:84px;height:84px;border-radius:50%;background:#fff;color:#92400e;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:900}
.body{flex:1;display:flex;gap:34px;padding:30px 44px;background:linear-gradient(180deg,#111827,#0f172a)}
.photo{width:270px;height:270px;border-radius:22px;overflow:hidden;border:5px solid #f59e0b;background:#1f2937;display:flex;align-items:center;justify-content:center;font-size:120px;flex:none}
.photo img{width:100%;height:100%;object-fit:cover}
.info{flex:1;display:flex;flex-direction:column;gap:12px;justify-content:center}
.row{display:flex;align-items:baseline;gap:14px;border-bottom:2px dotted #475569;padding-bottom:7px}
.lbl{width:170px;color:#94a3b8;font-size:20px;font-weight:700;letter-spacing:1px;flex:none}
.val{color:#f8fafc;font-size:25px;font-weight:800}
.bar{height:22px;background:rgba(255,255,255,.14);border-radius:999px;overflow:hidden;margin-top:4px}
.fill{height:100%}
.foot{height:70px;background:#111827;border-top:3px solid #b45309;display:flex;align-items:center;justify-content:space-between;padding:0 44px;font-size:20px;font-weight:700;color:#fcd34d}
</style></head><body><div class="wrap">
<div class="head"><div><div class="t1">🏰 RPG DYNASTY</div><div class="t2">${esc(config.botName)} • Kartu Petualang Resmi</div></div><div class="emblem">Lv${p.level}</div></div>
<div class="body">
  <div class="photo">${pp ? `<img src="${pp}">` : '🧙'}</div>
  <div class="info">
    <div class="row"><div class="lbl">NAMA</div><div class="val">${esc(p.name)}${p.title ? ` 🎖️${esc(p.title)}` : ''}</div></div>
    <div class="row"><div class="lbl">CLASS</div><div class="val">${cls ? cls.emoji + ' ' + esc(cls.name) : '—'}${job ? ` • ${job.emoji} ${esc(job.name)}` : ''}</div></div>
    <div><div class="row" style="border:0;padding-bottom:2px"><div class="lbl">EXP</div><div class="val">Lv ${p.level} — ${R.fmt(p.exp)}/${R.fmt(need)}</div></div><div class="bar"><div class="fill" style="width:${Math.min(100,expPct)}%;background:linear-gradient(90deg,#8b5cf6,#c084fc)"></div></div></div>
    <div><div class="row" style="border:0;padding-bottom:2px"><div class="lbl">HP</div><div class="val">❤️ ${Math.floor(p.hp)}/${ms.maxHp}</div></div><div class="bar"><div class="fill" style="width:${Math.min(100,hpPct)}%;background:linear-gradient(90deg,#ef4444,#f87171)"></div></div></div>
    <div><div class="row" style="border:0;padding-bottom:2px"><div class="lbl">STAMINA</div><div class="val">⚡ ${Math.floor(p.stamina)}/${ms.maxStam}</div></div><div class="bar"><div class="fill" style="width:${Math.min(100,stPct)}%;background:linear-gradient(90deg,#22c55e,#4ade80)"></div></div></div>
    <div class="row"><div class="lbl">SALDO</div><div class="val">💰 ${R.fmt(p.gold)} &nbsp; 🏦 ${R.fmt(p.bank)}${p.debt ? ` &nbsp; 🧾 -${R.fmt(p.debt)}` : ''}</div></div>
    <div class="row"><div class="lbl">STAT</div><div class="val">⚔️ ${ms.atk} &nbsp; 🛡️ ${ms.def} &nbsp; 💥 ${R.fmt(ms.power)}</div></div>
    <div class="row"><div class="lbl">PERALATAN</div><div class="val" style="font-size:21px;line-height:1.35">${equipTxt}</div></div>
    <div class="row"><div class="lbl">SKILL</div><div class="val" style="font-size:21px;line-height:1.35">${esc(skillsTxt)}</div></div>
    <div class="row"><div class="lbl">SUB-MODE</div><div class="val" style="font-size:19px;line-height:1.35">${esc(R.modeSummary(p).slice(0, 110))}</div></div>
    <div class="row" style="border:0"><div class="lbl">LAINNYA</div><div class="val" style="font-size:21px;line-height:1.35">${p.guild ? '🛡️ ' + esc(p.guild) : 'Guild: —'} • ${p.pet ? p.pet.emoji + ' ' + esc(p.pet.name) : 'Pet: —'} • 🏆 ${achCount} achievement${p.spouse ? ' • 💍 menikah' : ''}</div></div>
  </div>
</div>
<div class="foot"><div>💰 Wallet ${R.fmt(p.gold)} • 🏦 Bank ${R.fmt(p.bank)}</div><div>Rebirth ×${p.rebirth || 0} • ${esc(config.botName)}</div></div>
</div></body></html>`;
  return shot(html, 1200, 840);
}

// ── Kartu "Petualangan": balasan gambar semua aksi RPG ──────────────────────
const TONES = {
  adventure: { a: '#f59e0b', b: '#38bdf8', sky1: '#0b1020', sky2: '#1d4ed8' },
  dungeon:   { a: '#a855f7', b: '#6d28d9', sky1: '#0b1020', sky2: '#3b0764' },
  raid:      { a: '#ef4444', b: '#f97316', sky1: '#140b10', sky2: '#7f1d1d' },
  battle:    { a: '#ef4444', b: '#f59e0b', sky1: '#150d0d', sky2: '#7f1d1d' },
  nature:    { a: '#22c55e', b: '#a3e635', sky1: '#08140d', sky2: '#14532d' },
  water:     { a: '#22d3ee', b: '#3b82f6', sky1: '#07131c', sky2: '#0c4a6e' },
  mine:      { a: '#94a3b8', b: '#f59e0b', sky1: '#101014', sky2: '#3f3f46' },
  reward:    { a: '#fbbf24', b: '#f472b6', sky1: '#15100b', sky2: '#78350f' },
};
function richTextHtml(text) {
  const escLine = (line) => esc(line)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*([^*]+)\*/g, '<b>$1</b>')
    .replace(/_([^_]+)_/g, '<i>$1</i>');
  return String(text || '').split('\n').map((line) => `<div class="ln">${line ? escLine(line) : '&nbsp;'}</div>`).join('');
}
function timeWib() {
  const d = new Date();
  const t = d.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false });
  const dt = d.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric' });
  return `${dt} • ${t} WIB`;
}

async function renderAdventureCard(p, opts = {}) {
  const ms = R.maxStats(p);
  const cls = D.CLASSES[p.class] || { emoji: '🧙', name: 'Petualang' };
  const job = D.JOBS[p.job];
  const tone = TONES[opts.tone] || TONES.adventure;
  const title = String(opts.title || 'PETUALANGAN');
  const icon = String(opts.icon || '⚔️');
  const plain = String(opts.text || '').replace(/[*_`]/g, '');
  const est = plain.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil((l.length || 1) / 52)), 0);
  const fontSize = est > 38 ? 19 : est > 24 ? 21 : 23;
  const lineH = Math.round(fontSize * 1.44);
  const logH = 74 + est * lineH + 26;
  const bodyH = Math.max(500, logH);
  const H = 76 + 170 + 24 + bodyH + 24 + 54;
  const hpPct = Math.max(0, Math.min(100, (p.hp / ms.maxHp) * 100));
  const stPct = Math.max(0, Math.min(100, (p.stamina / ms.maxStam) * 100));
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;padding:0;box-sizing:border-box;font-family:'Segoe UI',Arial,sans-serif}
body{width:1200px;background:#0b1020;color:#fff}
.wrap{width:1200px;min-height:${H}px;display:flex;flex-direction:column;background:linear-gradient(180deg,#0b1020,#0f172a)}
.top{height:76px;background:linear-gradient(90deg,#111827,#1e293b);border-bottom:3px solid ${tone.a};display:flex;align-items:center;justify-content:space-between;padding:0 36px}
.brand{font-size:26px;font-weight:900;letter-spacing:2px;color:${tone.a}}
.brand span{color:#e2e8f0;font-weight:700;letter-spacing:1px}
.badge{background:rgba(255,255,255,.1);border:2px solid ${tone.a};border-radius:999px;padding:10px 20px;font-size:20px;font-weight:800}
.scene{position:relative;height:170px;overflow:hidden;background:linear-gradient(180deg,${tone.sky1},${tone.sky2})}
.sun{position:absolute;right:120px;top:26px;width:76px;height:76px;border-radius:50%;background:radial-gradient(circle,#fde68a,${tone.a});box-shadow:0 0 46px ${tone.a}}
.m1{position:absolute;bottom:34px;left:-40px;width:520px;height:120px;background:linear-gradient(180deg,#334155,#1e293b);clip-path:polygon(0 100%,18% 30%,34% 62%,52% 8%,72% 58%,86% 34%,100% 100%)}
.m2{position:absolute;bottom:34px;right:-60px;width:600px;height:150px;background:linear-gradient(180deg,#475569,#1e293b);clip-path:polygon(0 100%,14% 48%,30% 18%,48% 66%,64% 26%,82% 60%,100% 100%)}
.ground{position:absolute;left:0;right:0;bottom:0;height:42px;background:linear-gradient(180deg,#166534,#052e16)}
.scene-in{position:absolute;inset:0;display:flex;align-items:center;gap:22px;padding:0 46px}
.bigicon{font-size:84px;line-height:1;filter:drop-shadow(0 4px 10px rgba(0,0,0,.55))}
.stitle{font-size:42px;font-weight:900;letter-spacing:2px;text-shadow:0 3px 10px rgba(0,0,0,.7)}
.ssub{font-size:20px;font-weight:700;color:#e2e8f0;margin-top:4px;opacity:.92}
.body{display:flex;gap:24px;padding:24px 28px;flex:1}
aside{width:300px;flex:none;background:linear-gradient(180deg,#111827,#0b1220);border:2px solid rgba(255,255,255,.12);border-radius:20px;padding:20px;display:flex;flex-direction:column;gap:10px}
.ava{width:96px;height:96px;border-radius:24px;background:rgba(255,255,255,.08);border:3px solid ${tone.a};display:flex;align-items:center;justify-content:center;font-size:54px;margin:0 auto}
.pname{font-size:26px;font-weight:900;text-align:center;line-height:1.1;word-break:break-word}
.pclass{font-size:17px;font-weight:700;color:#cbd5e1;text-align:center}
.bar{height:16px;border-radius:999px;background:rgba(255,255,255,.14);overflow:hidden}
.fill{height:100%;border-radius:999px}
.plbl{font-size:16px;font-weight:700;color:#e2e8f0;display:flex;justify-content:space-between}
.pstat{background:rgba(255,255,255,.07);border-radius:12px;padding:9px 12px;font-size:18px;font-weight:800;display:flex;justify-content:space-between}
.log{flex:1;background:rgba(15,23,42,.92);border:2px solid rgba(255,255,255,.12);border-radius:20px;padding:20px 24px;display:flex;flex-direction:column}
.ltitle{font-size:18px;font-weight:900;letter-spacing:2px;color:${tone.a};border-bottom:2px dashed rgba(255,255,255,.18);padding-bottom:10px;margin-bottom:12px}
.lbody{color:#f8fafc;font-weight:600}
.ln{min-height:${lineH}px}
.lbody b{color:#fde68a}
.lbody i{color:#93c5fd;font-style:italic}
.lbody code{background:rgba(255,255,255,.12);padding:1px 7px;border-radius:6px;font-family:monospace;color:#86efac}
.foot{height:54px;background:#111827;border-top:3px solid ${tone.a};display:flex;align-items:center;justify-content:space-between;padding:0 36px;font-size:17px;font-weight:700;color:#cbd5e1}
</style></head><body><div class="wrap">
<div class="top"><div class="brand">⚔️ RPG DYNASTY <span>• ${esc(title)}</span></div><div class="badge">Lv ${p.level} • ${cls.emoji} ${esc(cls.name)}</div></div>
<div class="scene"><div class="sun"></div><div class="m1"></div><div class="m2"></div><div class="ground"></div>
  <div class="scene-in"><div class="bigicon">${icon}</div><div><div class="stitle">${esc(title)}</div><div class="ssub">${esc(config.botName)} • ${esc(p.name)}${p.rebirth ? ` • 🔥 Rebirth ×${p.rebirth}` : ''}</div></div></div>
</div>
<div class="body">
  <aside>
    <div class="ava">${cls.emoji}</div>
    <div class="pname">${esc(p.name)}</div>
    <div class="pclass">${esc(cls.name)}${job ? ` • ${job.emoji} ${esc(job.name)}` : ''}</div>
    <div><div class="plbl"><span>❤️ HP</span><span>${Math.floor(p.hp)}/${ms.maxHp}</span></div><div class="bar"><div class="fill" style="width:${hpPct}%;background:linear-gradient(90deg,#ef4444,#f87171)"></div></div></div>
    <div><div class="plbl"><span>⚡ Stamina</span><span>${Math.floor(p.stamina)}/${ms.maxStam}</span></div><div class="bar"><div class="fill" style="width:${stPct}%;background:linear-gradient(90deg,#22c55e,#4ade80)"></div></div></div>
    <div class="pstat"><span>💰 Wallet</span><span>${R.fmt(p.gold)}</span></div>
    <div class="pstat"><span>🏦 Bank</span><span>${R.fmt(p.bank)}</span></div>
    <div class="pstat"><span>⚔️ ATK / 🛡️ DEF</span><span>${ms.atk} / ${ms.def}</span></div>
    <div class="pstat"><span>💥 Power</span><span>${R.fmt(ms.power)}</span></div>
  </aside>
  <main class="log">
    <div class="ltitle">📜 CATATAN PETUALANGAN</div>
    <div class="lbody" style="font-size:${fontSize}px;line-height:${lineH}px">${richTextHtml(opts.text)}</div>
  </main>
</div>
<div class="foot"><span>🏰 ${esc(config.botName)} • RPG DYNASTY</span><span>${timeWib()}</span></div>
</div></body></html>`;
  return shot(html, 1200, H, 'load');
}

// Kartu pilih karakter (8 class: warrior, mage, archer, golem, titan, phoenix, vampire, elf)
async function renderCharacterCard(p) {
  const list = Object.entries(D.CLASSES);
  const active = p.class;
  const cards = list.map(([id, c]) => {
    const on = id === active;
    return `<div class="cc${on ? ' on' : ''}">
      <div class="ce">${c.emoji}</div>
      <div class="cn">${esc(c.name)}</div>
      <div class="cst"><span>⚔️ ${c.atk}</span><span>🛡️ ${c.def}</span><span>❤️ ${c.hp}</span><span>⚡ ${c.stam}</span></div>
      <div class="cd">${esc(c.desc)}</div>
      ${on ? '<div class="cb">✓ DIPAKAI</div>' : ''}
    </div>`;
  }).join('');
  const H = 900;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;padding:0;box-sizing:border-box;font-family:'Segoe UI',Arial,sans-serif}
body{width:1200px;height:${H}px;overflow:hidden;background:#0b1020;color:#fff}
.wrap{width:1200px;height:${H}px;display:flex;flex-direction:column;background:linear-gradient(180deg,#111827,#0f172a)}
.head{height:110px;background:linear-gradient(135deg,#4c1d95,#7c3aed 60%,#c084fc);display:flex;align-items:center;justify-content:space-between;padding:0 40px}
.t1{font-size:38px;font-weight:900;letter-spacing:2px}
.t2{font-size:20px;color:#e9d5ff;font-weight:700;margin-top:4px}
.who{background:rgba(255,255,255,.15);border:2px solid #fff;border-radius:16px;padding:12px 20px;font-size:20px;font-weight:800}
.grid{flex:1;display:grid;grid-template-columns:repeat(4,1fr);gap:16px;padding:22px 30px}
.cc{position:relative;background:linear-gradient(180deg,#1e293b,#111827);border:2px solid rgba(255,255,255,.14);border-radius:18px;padding:14px 14px 10px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px}
.cc.on{border-color:#fbbf24;box-shadow:0 0 0 2px rgba(251,191,36,.35),0 10px 26px rgba(251,191,36,.25);background:linear-gradient(180deg,#2a2412,#111827)}
.ce{font-size:56px;line-height:1.05}
.cn{font-size:24px;font-weight:900;color:#f8fafc}
.cst{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;font-size:15px;font-weight:800;color:#cbd5e1}
.cst span{background:rgba(255,255,255,.08);border-radius:8px;padding:3px 7px}
.cd{font-size:14px;line-height:1.3;color:#94a3b8;font-weight:600}
.cb{position:absolute;top:8px;right:8px;background:#fbbf24;color:#422006;font-size:12px;font-weight:900;padding:4px 8px;border-radius:999px}
.foot{height:56px;background:#111827;border-top:3px solid #7c3aed;display:flex;align-items:center;justify-content:space-between;padding:0 40px;font-size:18px;font-weight:700;color:#c4b5fd}
</style></head><body><div class="wrap">
<div class="head"><div><div class="t1">🎭 PILIH KARAKTER RPG</div><div class="t2">Pilih lewat tombol di bawah • ganti karakter 1.000 💰</div></div><div class="who">${active ? (D.CLASSES[active].emoji + ' ' + esc(D.CLASSES[active].name)) : 'Belum pilih'}</div></div>
<div class="grid">${cards}</div>
<div class="foot"><span>🏰 ${esc(config.botName)} • RPG DYNASTY</span><span>${esc(p.name)} • Lv ${p.level} • ${timeWib()}</span></div>
</div></body></html>`;
  return shot(html, 1200, 900, 'load');
}

// Kartu daftar perintah (dipakai .rpg all / .rpg <grup>): grid rapat, 2-4 kolom.
async function renderCommandCard(p, opts = {}) {
  const ms = R.maxStats(p);
  const cls = D.CLASSES[p.class] || { emoji: '🧙', name: 'Petualang' };
  const title = String(opts.title || 'DAFTAR FITUR');
  const icon = String(opts.icon || '📜');
  const note = String(opts.note || '');
  const items = (opts.commands || []).map((c) => (Array.isArray(c)
    ? { name: String(c[0] || ''), desc: String(c[1] || '') }
    : { name: String(c.name || c), desc: String(c.desc || '') }));
  const n = items.length;
  const showDesc = n <= 80;
  const cols = n > 120 ? 4 : n > 60 ? 3 : 2;
  const rowH = showDesc ? 82 : 30;
  const gap = showDesc ? 10 : 6;
  const rows = Math.max(1, Math.ceil(n / cols));
  const gridH = rows * rowH + (rows - 1) * gap;
  const H = 84 + 142 + 16 + 30 + gridH + 32 + 52;
  const itemsHtml = items.map((it) => {
    if (showDesc) {
      return `<div class="it d"><div class="in">▸ .${esc(it.name)}</div><div class="idesc">${esc(it.desc || '—')}</div></div>`;
    }
    return `<div class="it p${cols === 4 ? ' s4' : ''}">▸ .${esc(it.name)}</div>`;
  }).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{margin:0;padding:0;box-sizing:border-box;font-family:'Segoe UI',Arial,sans-serif}
body{width:1200px;height:${H}px;overflow:hidden;background:#0b1020;color:#fff}
.wrap{width:1200px;height:${H}px;display:flex;flex-direction:column;background:linear-gradient(180deg,#0b1020,#0f172a)}
.top{height:84px;background:linear-gradient(90deg,#111827,#1e293b);border-bottom:3px solid #f59e0b;display:flex;align-items:center;justify-content:space-between;padding:0 34px}
.brand{font-size:24px;font-weight:900;letter-spacing:2px;color:#f59e0b}
.brand span{color:#e2e8f0}
.badge{background:rgba(255,255,255,.1);border:2px solid #f59e0b;border-radius:999px;padding:8px 18px;font-size:19px;font-weight:800}
.scene{height:142px;background:linear-gradient(135deg,#312e81,#0f172a 55%,#7c2d12);display:flex;align-items:center;gap:20px;padding:0 40px;position:relative;overflow:hidden}
.scene:after{content:'';position:absolute;right:-40px;bottom:-60px;width:420px;height:240px;background:rgba(255,255,255,.05);clip-path:polygon(0 100%,18% 30%,36% 65%,55% 8%,74% 58%,90% 32%,100% 100%)}
.scene .ic{font-size:74px;line-height:1}
.scene .tt{font-size:40px;font-weight:900;letter-spacing:2px}
.scene .ns{font-size:19px;font-weight:700;color:#fde68a;margin-top:4px}
.note{height:46px;display:flex;align-items:center;justify-content:space-between;padding:0 30px;font-size:19px;font-weight:800;color:#cbd5e1}
.grid{flex:1;display:grid;grid-template-columns:repeat(${cols},1fr);gap:${gap}px 12px;padding:0 30px;align-content:start}
.it{overflow:hidden;border-radius:10px;background:rgba(255,255,255,.055);border-left:3px solid #f59e0b;color:#f8fafc;font-weight:800}
.it.p{height:${rowH}px;display:flex;align-items:center;padding:0 10px;font-size:17px;white-space:nowrap;text-overflow:ellipsis}
.it.p.s4{font-size:15px;padding:0 8px;letter-spacing:.2px}
.it.d{height:${rowH}px;padding:7px 11px;display:flex;flex-direction:column;justify-content:center;gap:2px}
.it.d .in{font-size:19px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#fde68a}
.it.d .idesc{font-size:13px;font-weight:600;color:#94a3b8;line-height:1.25;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.foot{height:52px;background:#111827;border-top:3px solid #f59e0b;display:flex;align-items:center;justify-content:space-between;padding:0 34px;font-size:17px;font-weight:700;color:#cbd5e1}
</style></head><body><div class="wrap">
<div class="top"><div class="brand">⚔️ RPG DYNASTY <span>• DAFTAR FITUR</span></div><div class="badge">Lv ${p.level} • ${cls.emoji} ${esc(cls.name)}</div></div>
<div class="scene"><div class="ic">${icon}</div><div><div class="tt">${esc(title)}</div><div class="ns">${esc(note || `${n} perintah`)}</div></div></div>
<div class="note"><span>📦 Total perintah di daftar ini: <b>${n}</b></span><span>Pilih grup lewat tombol di bawah ⬇️</span></div>
<div class="grid">${itemsHtml}</div>
<div class="foot"><span>🏰 ${esc(config.botName)} • RPG DYNASTY</span><span>${esc(p.name)} • ${timeWib()}</span></div>
</div></body></html>`;
  return shot(html, 1200, H, 'load');
}

module.exports = { renderRpgBanner, renderProfileCard, renderAdventureCard, renderCharacterCard, renderCommandCard };
