// Pendaftaran member + limit credit untuk fitur download/tools/stiker/game.
// Belum daftar = 0 credit. Daftar otomatis (+autoCredits) / manual (+autoCredits+manualBonus,
// isi umur/kota/gender/nama -> kartu member gaya KTP via canvas).
const config = require('../config');
const sessions = require('./sessions');
const ui = require('./ui');

const AUTO_CREDITS = () => config.limits?.autoCredits ?? 100;
const MANUAL_TOTAL = () => AUTO_CREDITS() + (config.limits?.manualBonus ?? 10);
const DAILY_CREDITS = () => config.limits?.dailyCredits ?? 50;
const PREM_DAILY = () => config.limits?.premiumDailyCredits ?? 300;
const PREM_GRANT = () => config.limits?.premiumGrantCredits ?? 500;
const WIB_TZ = 'Asia/Jakarta';

// Hari kalender WIB (Asia/Jakarta) -> "YYYY-MM-DD"; dipakai untuk reset harian.
function wibDay(ms = Date.now()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(ms));
}
function wibClock(ms = Date.now()) {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: WIB_TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(new Date(ms)) + ' WIB';
}

const STEPS = [
  { key: 'umur', q: 'Berapa umur kamu? 🎂' },
  { key: 'kota', q: 'Kamu tinggal di kota mana? 🏙️' },
  { key: 'gender', q: 'Kamu cowok atau cewek? 🚻' },
  { key: 'nama', q: 'Nama panggilan kamu apa? 😊' },
];

// Form manual yang sedang berjalan per user (memory-only; restart = hilang).
const forms = new Map();

function hasForm(jid) { return forms.has(jid); }

// Deteksi "jawaban" yang sebenarnya pesan BOT yang balik lagi via sync
// (append dari device terhubung) — jangan dihitung jawaban.
// Dulu hanya startsWith pertanyaan yang dicek, sehingga pesan PENOLAKAN validasi
// ("💡 Umur wajib angka… Berapa umur kamu?") lolos -> dibaca jawaban -> ditolak
// lagi -> spam tanpa henti. Sekarang semua pesan bot during form dikenali:
// mengandung pertanyaan di mana pun, mengandung footer bot, atau diawali 💡/📍.
function isFormEcho(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  if (config.footer && t.includes(config.footer)) return true;
  if (STEPS.some((s) => t.includes(s.q))) return true;
  if (t.startsWith('💡') || t.startsWith('💡') || t.startsWith('📍')) return true;
  return false;
}

// Catat ID pesan yang DIKIRIM bot selama form berjalan. Event sync dari pesan
// bot-nya sendiri membawa key.id yang sama -> dibuang persis, sedetik apa pun isinya.
function trackSent(f, sent) {
  const id = sent && sent.key && sent.key.id;
  if (!id || !f) return;
  if (!f.sentIds) f.sentIds = new Set();
  f.sentIds.add(String(id));
  while (f.sentIds.size > 50) f.sentIds.delete(f.sentIds.values().next().value);
}
function isFormSentId(jid, id) {
  const f = forms.get(jid);
  return !!(f && id && f.sentIds && f.sentIds.has(String(id)));
}
function getUser(jid) { return sessions.getUser(jid) || {}; }
function regOf(jid) { return getUser(jid).reg || null; }
function isRegistered(jid) { return !!regOf(jid); }
function isPremium(jid) { return regOf(jid)?.status === 'premium'; }

// Premium: +300 ✦ otomatis sekali per hari kalender WIB, terpisah dari .claimdaily.
function ensurePremiumDaily(jid) {
  const reg = regOf(jid);
  if (!reg || reg.status !== 'premium') return null;
  const day = wibDay();
  if (reg.premDailyDay === day) return null;
  const amount = PREM_DAILY();
  reg.premDailyDay = day;
  reg.premDailyAt = Date.now();
  reg.credits = (Number(reg.credits) || 0) + amount;
  sessions.saveSettings();
  return { amount, day };
}

function creditsOf(jid) {
  ensurePremiumDaily(jid);
  return regOf(jid)?.credits ?? 0;
}

function register(jid, type, data = {}) {
  const u = sessions.getUser(jid) || sessions.touchUser(jid, '', null);
  u.reg = {
    type, status: 'basic', credits: type === 'manual' ? MANUAL_TOTAL() : AUTO_CREDITS(),
    data, at: Date.now(), dailyClaimDay: null,
  };
  sessions.saveSettings();
  return u.reg;
}

function spend(jid, n = 1) {
  const u = sessions.getUser(jid);
  if (!u?.reg) return;
  ensurePremiumDaily(jid);
  u.reg.credits = Math.max(0, u.reg.credits - n);
  sessions.saveSettings();
}

// Tambah credit (reward fitur). Hanya untuk member terdaftar; return jumlah
// yang benar-benar masuk (0 = belum daftar / nominal tidak valid).
function addCredits(jid, n = 0) {
  const amt = Math.max(0, Math.floor(Number(n) || 0));
  if (!amt) return 0;
  const u = sessions.getUser(jid);
  if (!u?.reg) return 0;
  ensurePremiumDaily(jid);
  u.reg.credits = Math.max(0, (Number(u.reg.credits) || 0) + amt);
  sessions.saveSettings();
  return amt;
}

// Status & info daily untuk menu / daftar / balasan saldo.
function statusOf(jid, isOwner = false) { return isOwner || isPremium(jid) ? 'premium' : 'basic'; }
function statusTextOf(jid, isOwner = false) {
  if (isOwner) return 'premium 👑 (Owner)';
  if (isPremium(jid)) return 'premium 💎';
  return isRegistered(jid) ? 'basic' : 'basic (belum daftar)';
}
function dailyClaimStatus(jid, isOwner = false) {
  const amount = DAILY_CREDITS();
  if (isOwner) return { owner: true, registered: true, claimed: true, amount: 0 };
  const reg = regOf(jid);
  if (!reg) return { registered: false, claimed: false, amount };
  if (reg.status === 'premium') return { registered: true, premium: true, claimed: false, amount: PREM_DAILY() };
  const claimed = reg.dailyClaimDay === wibDay();
  return { registered: true, premium: false, claimed, amount, next: 'besok 00.00 WIB' };
}
function dailyTextOf(jid, isOwner = false) {
  const s = dailyClaimStatus(jid, isOwner);
  if (s.owner) return '∞ (Owner)';
  if (!s.registered) return `${s.amount} ✦ → .daftar dulu`;
  if (s.premium) return `+${s.amount} ✦/hari otomatis (WIB)`;
  return s.claimed ? `sudah klaim • lanjut ${s.next}` : `siap ${s.amount} ✦ → ${config.prefix}claimdaily`;
}
function premiumList() {
  const out = [];
  for (const [jid, u] of Object.entries(sessions.users())) {
    if (u?.reg?.status !== 'premium') continue;
    out.push({
      jid, num: String(jid).split('@')[0].split(':')[0], name: u.name || u.reg.data?.nama || '',
      credits: creditsOf(jid), at: u.reg.premAt || u.reg.at || 0,
    });
  }
  return out.sort((a, b) => b.at - a.at);
}

// Biaya credit per perintah. Default 1; fitur berat (CPU/render lama) lebih mahal:
//  hdfoto 2x=3 / 4x=5, hdvid 2x=10 / 4x=15 (upscale Real-ESRGAN per frame),
//  webshot/ocr/videogif=2. Sisanya 1 (override lain dari config.limits.costs).
function creditCost(command, args = []) {
  const cmd = String(command || '').toLowerCase();
  const a0 = String((args && args[0]) || '').trim();
  if (cmd === 'hdfoto') return a0 === '4' ? 5 : 3;
  if (cmd === 'hdvid') return a0 === '4' ? 15 : 10;
  const fromCfg = config.limits?.costs?.[cmd];
  return Number.isFinite(fromCfg) && fromCfg > 0 ? fromCfg : 1;
}

// Teks saldo untuk menu: owner ∞, terdaftar "XX ✦", belum daftar "0 ✦ (belum daftar)".
function creditTextOf(jid, isOwner = false) {
  if (isOwner) return '∞ ✦ (Owner)';
  if (!regOf(jid)) return '0 ✦ (belum daftar)';
  return `${creditsOf(jid)} ✦`;
}

// ── validasi jawaban per langkah ────────────────────────────────────────────
// umur wajib angka (1–120); kota wajib diisi; gender cowok/cewek (tombol/ketik,
// dinormalisasi); nama panggilan min 5 huruf, maks 32 karakter.
function validateAnswer(key, raw) {
  const t = String(raw ?? '').trim();
  if (!t) return { ok: false, msg: 'Jawabannya kosong nih 😅 ketik dulu ya.' };
  if (key === 'umur') {
    if (!/^\d+$/.test(t)) return { ok: false, msg: '💡 Umur wajib angka ya, contoh ketik: 17\nBerapa umur kamu? 🎂' };
    const n = parseInt(t, 10);
    if (n < 1 || n > 120) return { ok: false, msg: '💡 Umur harus antara 1–120 ya.\nBerapa umur kamu? 🎂' };
    return { ok: true, value: String(n) };
  }
  if (key === 'kota') {
    const letters = (t.match(/\p{L}/gu) || []).length;
    if (letters < 2 || /[^\p{L}\s.'-]/u.test(t)) return { ok: false, msg: '💡 Nama kota wajib diisi (huruf saja ya).\nKamu tinggal di kota mana? 🏙️' };
    return { ok: true, value: t.replace(/\s+/g, ' ') };
  }
  if (key === 'gender') {
    const s = t.toLowerCase();
    if (/(cewe|perempuan|wanita|girl|female)/.test(s)) return { ok: true, value: 'Cewek' };
    if (/(cowo|cowok|laki|pria|boy|male)/.test(s)) return { ok: true, value: 'Cowok' };
    return { ok: false, genderButtons: true, msg: '💡 Pilih *Cowok* atau *Cewek* ya — pencet tombol di bawah atau ketik 👇' };
  }
  if (key === 'nama') {
    const letters = (t.match(/\p{L}/gu) || []).length;
    if (letters < 5) return { ok: false, msg: `💡 Nama panggilan wajib minimal 5 huruf (punya kamu baru ${letters}).\nNama panggilan kamu apa? 😊` };
    if (t.length > 32) return { ok: false, msg: `💡 Nama panggilan maksimal 32 karakter (punya kamu ${t.length}).\nNama panggilan kamu apa? 😊` };
    return { ok: true, value: t };
  }
  return { ok: true, value: t.slice(0, 60) };
}

// Fakta unik kota dari API gratis tanpa key: Wikipedia (kalimat pertama) →
// fallback Open-Meteo geocoding (provinsi/populasi/zona waktu). Kosong = tidak ketemu.
async function fetchCityFact(city) {
  try {
    const r = await fetch(`https://id.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(city)}`, {
      headers: { 'User-Agent': 'Nero-MD/1.0 (WhatsApp bot)' }, signal: AbortSignal.timeout(8000),
    });
    if (r.ok) {
      const j = await r.json();
      const ex = String(j.extract || '').replace(/\s+/g, ' ').trim();
      if (ex && !j.disambiguation) {
        const cut = ex.slice(0, 220);
        const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
        return (end > 60 ? cut.slice(0, end + 1) : cut).trim();
      }
    }
  } catch {}
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=id&format=json`, { signal: AbortSignal.timeout(8000) });
    if (r.ok) {
      const j = await r.json();
      const p = j.results && j.results[0];
      if (p) {
        const admin = String(p.admin1 || '').replace(/^Daerah Tingkat I\s+/i, '').replace(/^Provinsi\s+/i, '');
        const pop = p.population ? ` • populasi ±${(p.population / 1e6).toFixed(2).replace('.', ',')} jt` : '';
        const tz = p.timezone && p.timezone !== 'Asia/Jakarta' ? ` • zona ${p.timezone}` : '';
        return `${p.name}${admin ? `, ${admin}` : ''}${p.country ? `, ${p.country}` : ''}${pop}${tz}`;
      }
    }
  } catch {}
  return '';
}

// Kirim pertanyaan langkah i: gender pakai tombol reply Cowok/Cewek, lainnya teks.
async function askStep(f, extra) {
  const step = STEPS[f.i];
  const head = extra ? `${extra}\n\n` : '';
  if (step.key === 'gender') {
    trackSent(f, await ui.sendInfoCard(f.sock, f.from, f.msg, `${head}${step.q}\nPencet tombol atau ketik: cowok / cewek`, {
      quickButtons: [
        { id: 'cowok', text: '🚹 Cowok' },
        { id: 'cewek', text: '🚺 Cewek' },
      ],
    }));
    return;
  }
  trackSent(f, await f.reply(`${head}${step.q}`));
}

// ── jawab form manual (teks polos, tanpa prefix) ────────────────────────────
async function onAnswer({ senderJid, reply, text }) {
  const f = forms.get(senderJid);
  if (!f) return;
  if (isFormEcho(text)) return; // pertanyaan bot yang terpantul — abaikan, jangan loncat langkah
  if (!String(text || '').trim()) return; // pesan kosong/sync — bukan jawaban (dulu bikin langkah terakhir kosong)
  const step = STEPS[f.i];
  const v = validateAnswer(step.key, text);
  if (!v.ok) {
    if (v.genderButtons) await askStep(f, v.msg);
    else trackSent(f, await reply(v.msg));
    return;
  }
  f.data[step.key] = v.value;
  f.i += 1;
  if (f.i < STEPS.length) {
    if (step.key === 'kota') {
      const fakta = await fetchCityFact(v.value).catch(() => '');
      f.data.fakta = fakta;
      const note = fakta
        ? `📍 *Fakta kota ${v.value}:* ${fakta}`
        : `📍 Kota *${v.value}* dicatat ya (belum ketemu di database, gapapa 😊)`;
      f.reply = reply;
      await askStep(f, note);
    } else {
      f.reply = reply;
      await askStep(f, '');
    }
    return;
  }
  forms.delete(senderJid);
  const reg = register(senderJid, 'manual', f.data);
  await completeCard({ sock: f.sock, from: f.from, senderJid, msg: f.msg, reg });
}

// ── .daftar [auto|manual] ───────────────────────────────────────────────────
async function daftarCommand(ctx) {
  const reg = regOf(ctx.senderJid);
  if (reg) {
    const lines = [
      '✅ *Kamu sudah terdaftar!*',
      `┃ Status : ${statusTextOf(ctx.senderJid, ctx.isOwner)}`,
      `┃ Metode : ${reg.type === 'manual' ? 'Manual 📝' : 'Otomatis ⚡'}`,
      `┃ Credit : ${creditsOf(ctx.senderJid)} ✦`,
      `┃ Daily  : ${dailyTextOf(ctx.senderJid, ctx.isOwner)}`,
    ];
    if (reg.data?.nama) lines.push(`┃ Nama   : ${reg.data.nama}`);
    lines.push('', `Tarif credit: ${(config.limits?.cats || []).join(', ')} — umumnya 1 ✦ per pemakaian.`);
    lines.push('Fitur berat lebih mahal: hdfoto 3 ✦ (4x=5), hdvid 10 ✦ (4x=15), webshot/ocr/videogif 2 ✦, brataudio/bratstickeraudio 3 ✦.');
    return ctx.reply(lines.join('\n')), true;
  }
  await ui.sendInfoCard(ctx.sock, ctx.from, ctx.msg,
    `📝 *Pendaftaran member ${config.botName}*\n\nPilih cara daftar di bawah — credit langsung masuk! 🎁`, {
      sections: [{
        title: '📝 Cara Daftar',
        rows: [
          { id: `${config.prefix}daftar auto`, title: '⚡ Daftar Otomatis', description: `Langsung jadi member • +${AUTO_CREDITS()} credit` },
          { id: `${config.prefix}daftar manual`, title: '📝 Daftar Manual', description: `Isi data singkat • +${MANUAL_TOTAL()} credit` },
        ],
      }],
      listTitle: '📝 Pilih Cara Daftar',
    });
  return true;
}

async function daftarAuto(ctx) {
  if (isRegistered(ctx.senderJid)) return daftarCommand(ctx);
  const reg = register(ctx.senderJid, 'auto');
  await ui.sendInfoCard(ctx.sock, ctx.from, ctx.msg,
    `⚡ *Daftar otomatis selesai!* 🎉\n\nHai ${ctx.name || 'kamu'}! Credit *${reg.credits} ✦* sudah masuk ke akun kamu (status *basic*).\nSemua fitur download, tools, stiker & game siap dipakai 💫\n\n🎁 Tiap hari ketik *${config.prefix}claimdaily* buat ambil *${DAILY_CREDITS()} ✦* gratis (reset 00.00 WIB).`, {
      quickButtons: [{ id: `${config.prefix}claimdaily`, text: '🎁 Claim Daily' }, { id: `${config.prefix}menu`, text: '📋 Buka Menu' }],
      footer: `Yeay selamat datang member baru 🥳 Hadiah ${reg.credits} credit sudah mendarat di dompet kamu~\nJangan lupa claim daily tiap hari ya! 💖`,
    });
  return true;
}

async function daftarManual(ctx) {
  if (isRegistered(ctx.senderJid)) return daftarCommand(ctx);
  const f = { i: 0, data: {}, sock: ctx.sock, from: ctx.from, msg: ctx.msg, reply: ctx.reply };
  forms.set(ctx.senderJid, f);
  await askStep(f, '');
  return true;
}

// ── kartu member (canvas, gaya KTP) ─────────────────────────────────────────
const { launchBrowser } = require('./chrome-launch');
async function browser() {
  return launchBrowser();
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

async function renderMemberCard(sock, jid, data, credits, status = 'basic') {
  let photo = '';
  try {
    const url = await sock.profilePictureUrl(jid, 'image', 5000, true);
    if (/^https?:\/\//.test(url)) {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (r.ok) photo = `data:image/jpeg;base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`;
    }
  } catch {}
  const d = data || {};
  const no = String(Math.floor(1e11 + Math.random() * 9e11));
  const now = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
* { margin:0; padding:0; box-sizing:border-box; font-family:'Segoe UI',Arial,sans-serif; }
html,body { width:1000px; height:630px; overflow:hidden; background:#0d1b2a; }
.wrap { width:1000px; height:630px; display:flex; flex-direction:column; }
.head { height:120px; background:linear-gradient(135deg,#14532d,#1a6b54 60%,#15803d); display:flex; align-items:center; justify-content:space-between; padding:0 44px; }
.head .t1 { color:#fff; font-size:34px; font-weight:800; letter-spacing:1px; }
.head .t2 { color:#d9f99d; font-size:20px; font-weight:600; margin-top:4px; }
.head .emblem { width:76px; height:76px; border-radius:50%; background:#fff; color:#14532d; display:flex; align-items:center; justify-content:center; font-size:34px; font-weight:900; }
.body { flex:1; background:#f6f8f6; display:flex; gap:36px; padding:34px 44px; }
.photo { width:220px; height:280px; border:5px solid #14532d; border-radius:14px; overflow:hidden; background:#e2e8f0; display:flex; align-items:center; justify-content:center; }
.photo img { width:100%; height:100%; object-fit:cover; }
.photo .ph { font-size:90px; }
.fields { flex:1; display:flex; flex-direction:column; justify-content:center; gap:16px; }
.row { display:flex; align-items:baseline; gap:14px; border-bottom:2px dotted #94a3b8; padding-bottom:8px; }
.lbl { width:150px; color:#475569; font-size:19px; font-weight:700; letter-spacing:1.5px; }
.val { color:#0f172a; font-size:26px; font-weight:800; }
.credit { display:inline-block; margin-top:6px; background:#f2b705; color:#0f172a; font-size:24px; font-weight:900; padding:8px 22px; border-radius:999px; }
.foot { height:64px; background:#14532d; color:#d9f99d; display:flex; align-items:center; justify-content:space-between; padding:0 44px; font-size:18px; font-weight:600; }
</style></head><body><div class="wrap">
<div class="head">
  <div><div class="t1">KARTU MEMBER ${esc(config.botName.toUpperCase())}</div><div class="t2">NERO-PROJECT • resmi & seumur hidup 💚</div></div>
  <div class="emblem">${esc((config.botShort || config.botName || 'N').slice(0, 1).toUpperCase())}</div>
</div>
<div class="body">
  <div class="photo">${photo ? `<img src="${photo}">` : '<div class="ph">🙂</div>'}</div>
  <div class="fields">
    <div class="row"><div class="lbl">NAMA</div><div class="val">${esc(d.nama || '-')}</div></div>
    <div class="row"><div class="lbl">UMUR</div><div class="val">${esc(d.umur || '-')} tahun</div></div>
    <div class="row"><div class="lbl">KOTA</div><div class="val">${esc(d.kota || '-')}</div></div>
    <div class="row"><div class="lbl">GENDER</div><div class="val">${esc(d.gender || '-')}</div></div>
    <div><span class="credit">✦ ${credits} CREDIT • ${esc(status.toUpperCase())}</span></div>
  </div>
</div>
<div class="foot"><div>No. ${no}</div><div>Terbit: ${now}</div></div>
</div></body></html>`;
  const b = await browser();
  const page = await b.newPage();
  try {
    await page.setViewport({ width: 1000, height: 630, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 20000 });
    return await page.screenshot({ type: 'png' });
  } finally { await page.close().catch(() => {}); }
}

async function completeCard({ sock, from, senderJid, msg, reg }) {
  const d = reg.data || {};
  let img = null;
  try { img = await renderMemberCard(sock, senderJid, reg.data, reg.credits, statusOf(senderJid)); } catch {}
  const faktaLine = d.fakta ? `\n📍 *Fakta kota ${esc(d.kota || '')}:* ${esc(d.fakta)}` : '';
  const caption = `🎉 *Pendaftaran manual selesai!* 🎉\n\nHai *${esc(d.nama || 'kamu')}* dari ${esc(d.kota || '-')}! Credit *${reg.credits} ✦* sudah masuk ke akun kamu (status *basic*) 💰\nKartu member di atas adalah bukti keanggotaan kamu~${faktaLine}\n\n🎁 Tiap hari ketik *${config.prefix}claimdaily* buat ambil *${DAILY_CREDITS()} ✦* gratis (reset 00.00 WIB).`;
  await ui.sendInfoCard(sock, from, msg, caption, {
    ...(img ? { image: img } : {}),
    quickButtons: [{ id: `${config.prefix}claimdaily`, text: '🎁 Claim Daily' }, { id: `${config.prefix}menu`, text: '📋 Buka Menu' }],
    footer: `Hadiah ${reg.credits} credit sudah resmi masuk ke kantong ${d.nama || 'kamu'} 🎁💖\nJangan lupa claim daily tiap hari ya~ ✨`,
  });
}

// ── .claimdaily: daily credit basic (1x per hari WIB) ───────────────────────
async function claimDailyCommand(ctx) {
  const { senderJid, isOwner, sock, from, msg } = ctx;
  const P = config.prefix;
  ensurePremiumDaily(senderJid);
  if (isOwner) {
    return ui.sendInfoCard(sock, from, msg,
      `👑 *Owner tidak perlu claim daily*\n\nSaldo kamu *∞ ✦* dan tidak terikat jadwal *${P}claimdaily*.`, {
        quickButtons: [{ id: `${P}menu`, text: '📋 Buka Menu' }],
      }), true;
  }
  const reg = regOf(senderJid);
  if (!reg) {
    return ui.sendInfoCard(sock, from, msg,
      `🎁 *Daily credit belum bisa diklaim*\n\nKamu belum terdaftar. Daftar dulu gratis, lalu tiap hari bisa ketik *${P}claimdaily* buat ambil *${DAILY_CREDITS()} ✦* (reset 00.00 WIB).`, {
        quickButtons: [{ id: `${P}daftar`, text: '📝 Daftar • Gratis Credit 🎁' }],
      }), true;
  }
  if (reg.status === 'premium') {
    return ui.sendInfoCard(sock, from, msg,
      `💎 *Kamu status premium!*\n\nCredit *${PREM_DAILY()} ✦* masuk otomatis tiap hari WIB tanpa perlu *${P}claimdaily*.\nSaldo sekarang: *${reg.credits} ✦*\nWaktu: ${wibClock()}`, {
        quickButtons: [{ id: `${P}menu`, text: '📋 Buka Menu' }],
      }), true;
  }
  const day = wibDay();
  if (reg.dailyClaimDay === day) {
    return ui.sendInfoCard(sock, from, msg,
      `⏳ *Daily credit sudah diklaim hari ini*\n\nSaldo kamu *${reg.credits} ✦* (status *basic*).\nKlaim berikutnya: *Besok 00.00 WIB*.\nSekarang: ${wibClock()}`, {
        quickButtons: [{ id: `${P}menu`, text: '📋 Buka Menu' }],
      }), true;
  }
  const amount = DAILY_CREDITS();
  reg.dailyClaimDay = day;
  reg.dailyClaimAt = Date.now();
  reg.credits = (Number(reg.credits) || 0) + amount;
  sessions.saveSettings();
  return ui.sendInfoCard(sock, from, msg,
    `🎁 *Daily credit berhasil diklaim!*\n\n┃ Bonus : *+${amount} ✦*\n┃ Saldo : *${reg.credits} ✦*\n┃ Status : *basic*\n┃ Waktu : ${wibClock()}\n\nKlaim lagi besok 00.00 WIB ya~`, {
      quickButtons: [{ id: `${P}menu`, text: '📋 Buka Menu' }],
      footer: `Jangan lupa claim tiap hari buat dapet ${amount} ✦ gratis ✨`,
    }), true;
}

// ── gate limit untuk handler ────────────────────────────────────────────────
async function promptRegister(ctx) {
  const cost = ctx.creditCost || creditCost(ctx.command, ctx.args);
  const costLine = cost > 1 ? `\nPerintah ini butuh *${cost} ✦*.` : '';
  await ui.sendInfoCard(ctx.sock, ctx.from, ctx.msg,
    `💡 *Credit kamu masih kosong*\n\nFitur ${(config.limits?.cats || []).join(', ')} pakai credit.${costLine} Yuk daftar dulu biar dapat credit *gratis* 🎁\nSetelah daftar, tiap hari ketik *${config.prefix}claimdaily* buat ambil *${DAILY_CREDITS()} ✦* (reset 00.00 WIB).`, {
      quickButtons: [{ id: `${config.prefix}daftar`, text: '📝 Daftar • Gratis Credit 🎁' }],
      footer: `Ayo gabung jadi member ${config.botName}~ daftar 10 detik, credit langsung cair 💸✨`,
    });
}

// Terdaftar tapi saldo kurang untuk fitur ini.
async function promptInsufficient(ctx, cost) {
  const saldo = creditsOf(ctx.senderJid);
  const st = dailyClaimStatus(ctx.senderJid);
  const claimLine = st.premium
    ? `Premium dapat +${st.amount} ✦ otomatis tiap hari WIB.`
    : st.claimed
      ? `Daily credit hari ini sudah diklaim — lanjut ${st.next}.`
      : `Koin habis? Ketik *${config.prefix}claimdaily* buat ambil *${st.amount} ✦* gratis (1x per hari WIB).`;
  await ui.sendInfoCard(ctx.sock, ctx.from, ctx.msg,
    `💡 *Credit kamu belum cukup*\n\nSaldo kamu *${saldo} ✦*, perintah *${config.prefix}${ctx.command}* butuh *${cost} ✦*.\n${claimLine}`, {
      quickButtons: [
        ...(st.premium ? [] : [{ id: `${config.prefix}claimdaily`, text: `🎁 Claim Daily ${st.amount} ✦` }]),
        { id: `${config.prefix}menu`, text: '📋 Buka Menu' },
      ],
      footer: `Tips hemat: hdfoto 3 ✦, hdvid 10 ✦, sisanya umumnya 1 ✦ — cek label ✦ di daftar menu 💡`,
    });
}

// Map perintah -> kategori (untuk gate credit). Di-cache sekali.
let cmdCatMap = null;
function cmdCategoryMap() {
  if (cmdCatMap) return cmdCatMap;
  const { CATEGORIES, ALIASES, ALL_CATEGORIES } = require('./menu');
  const m = {};
  // Fitur vxk sudah DIGABUNG ke kategori Nero (lihat lib/menu.js ALL_CATEGORIES),
  // jadi tarif credit-nya ikut kategori tujuan (vxk-downloader -> downloader, dst).
  // Kategori vxk tanpa list menu (maker/cek/primbon/dll) tidak ada di sini -> gratis,
  // meski perintahnya tetap berjalan lewat bridge.
  const baseOf = (k) => (k.startsWith('vxk-') ? k.slice(4) : k);
  for (const [k, c] of Object.entries(ALL_CATEGORIES)) {
    const catKey = baseOf(k);
    for (const entry of c.cmds || []) m[String(entry[0]).toLowerCase()] = catKey;
  }
  for (const [alias, target] of Object.entries(ALIASES)) {
    if (!m[alias]) m[alias] = m[target] || null;
  }
  // Perintah yang tidak terdaftar di menu tapi nyata di file case.
  Object.assign(m, { auto: 'downloader', ytget: 'ytdl' });
  cmdCatMap = m;
  return m;
}

module.exports = {
  hasForm, isFormEcho, isFormSentId, validateAnswer, fetchCityFact, onAnswer, daftarCommand, daftarAuto, daftarManual, renderMemberCard,
  isRegistered, creditsOf, creditCost, creditTextOf, register, spend, addCredits, promptRegister, promptInsufficient, cmdCategoryMap,
  wibDay, wibClock, isPremium, statusOf, statusTextOf, dailyClaimStatus, dailyTextOf, ensurePremiumDaily, claimDailyCommand, premiumList,
  DAILY_CREDITS, PREM_DAILY, PREM_GRANT,
};
