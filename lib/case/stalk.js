// Kategori STALK: lookup profil publik & info domain/IP/teknologi website.
// Sumber (semua tanpa API key): Roblox APIs, api.github.com, registry.npmjs.org,
// PyPI JSON, Mojang/PlayerDB, ipwho.is, dns.google, RDAP, decapi.me (Twitch),
// lookupbotdc Discord, scraping meta publik (YouTube/Steam/X), Wallhaven-free
// endpoints, dll. Platform yang memblokir akses otomatis dari server
// (TikTok/Instagram/Facebook/Threads/Spotify user) memakai scraping meta
// best-effort dan kartu tautan sebagai fallback jujur — bukan data karangan.
// .whois tetap ditangani lib/case/tools.js (handler tools berjalan sebelum file ini).
const config = require('../../config');
const ui = require('../ui');
const sessions = require('../sessions');
const { numberOf } = require('../utils');

const prefix = config.prefix;
const UA_BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const UA_API = `${config.botName} (${config.previewUrl})`;
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const trunc = (s, n) => { s = clean(s); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; };
const cut = (s, n = 500) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n).trim() + '…' : s; };
const fmtNum = (n) => (n == null || isNaN(n) ? '-' : Number(n).toLocaleString('id-ID'));
const fmtDate = (iso) => {
  const d = new Date(iso);
  if (isNaN(d)) return String(iso || '-');
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
};
const decodeEntities = (s) => String(s || '')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16) || 0))
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')
  .replace(/&#x27;/g, "'").replace(/&#(\d+);/g, (m, c) => String.fromCodePoint(parseInt(c, 10) || 0))
  .trim();

async function fetchJson(url, { timeout = 20000, headers = {}, ua = UA_BROWSER } = {}) {
  // Roblox/GitHub dll. membatasi agresif: retry 429 sampai 4x dengan jeda naik.
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(url, { headers: { 'user-agent': ua, ...headers }, signal: AbortSignal.timeout(timeout) });
    if (r.status === 429 && attempt < 3) {
      const ra = Number(r.headers.get('retry-after')) || 0;
      const wait = Math.min(8000, ra > 0 ? ra * 1000 : 1500 * (attempt + 1) + 500);
      await new Promise((res) => setTimeout(res, wait));
      continue;
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }
  throw new Error('HTTP 429');
}
async function fetchText(url, { timeout = 25000, headers = {} } = {}) {
  const r = await fetch(url, {
    headers: { 'user-agent': UA_BROWSER, 'accept-language': 'en-US,en;q=0.9', ...headers },
    signal: AbortSignal.timeout(timeout),
  });
  const text = await r.text();
  return { status: r.status, headers: r.headers, finalUrl: r.url, text };
}
async function fetchBufSafe(url, timeout = 20000) {
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA_BROWSER }, signal: AbortSignal.timeout(timeout) });
    if (!r.ok) return null;
    return Buffer.from(await r.arrayBuffer());
  } catch { return null; }
}
function metaTag(html, prop) {
  const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']*)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${prop}["']`, 'i');
  const m = html.match(re1) || html.match(re2);
  return m ? decodeEntities(m[1]) : '';
}
async function sendStalkCard(ctx, { caption, imageUrl, buttons }) {
  const buf = imageUrl ? await fetchBufSafe(imageUrl) : null;
  return ui.sendInfoCard(ctx.sock, ctx.from, ctx.msg, caption, {
    ...(buf ? { image: buf } : {}),
    quickButtons: buttons && buttons.length ? buttons : [{ id: `${prefix}menu stalk`, text: '🕵️ Menu Stalk' }],
    footer: `Sumber: API publik • ${config.footer}`,
  });
}
const linkCard = async (ctx, { title, url, note, imageUrl }) => sendStalkCard(ctx, {
  caption: `${title}\n\n🔗 ${url}\n\n_${note}_`,
  imageUrl,
  buttons: [{ id: `${prefix}menu stalk`, text: '🕵️ Menu Stalk' }],
});

// ── Roblox ──────────────────────────────────────────────────────────────────
async function robloxSearch(name) {
  const j = await fetchJson(`https://users.roblox.com/v1/users/search?keyword=${encodeURIComponent(name)}&limit=10`);
  const list = j.data || [];
  return list.find((u) => u.name.toLowerCase() === name.toLowerCase()) || list[0] || null;
}
// Resolve ringan (1 panggilan): cukup untuk perintah yang hanya butuh ID.
async function robloxIdOnly(arg) {
  const a = clean(arg);
  const byId = a.match(/\/users\/(\d+)/) || a.match(/^(\d+)$/);
  if (byId) return { id: Number(byId[1]), name: '', displayName: '' };
  const found = await robloxSearch(a.replace(/^@/, ''));
  return found ? { id: found.id, name: found.name, displayName: found.displayName } : null;
}
async function robloxResolve(arg) {
  const a = clean(arg);
  const byId = a.match(/\/users\/(\d+)/) || a.match(/^\d{1,10}$/);
  const id = byId ? byId[1] : null;
  if (id) {
    const u = await fetchJson(`https://users.roblox.com/v1/users/${id}`);
    return u && u.id ? u : null;
  }
  const found = await robloxSearch(a);
  if (!found) return null;
  return fetchJson(`https://users.roblox.com/v1/users/${found.id}`).catch(() => found);
}
async function robloxThumb(id, mode = 'headshot') {
  const tries = mode === 'avatar'
    ? [['avatar', '720x720'], ['avatar-headshot', '420x420']]
    : [['avatar-headshot', '420x420']];
  for (const [path, size] of tries) {
    try {
      const j = await fetchJson(`https://thumbnails.roblox.com/v1/users/${path}?userIds=${id}&size=${size}&format=Png&isCircular=false`);
      const url = (j.data && j.data[0] && j.data[0].imageUrl) || '';
      if (url) return url;
    } catch {}
  }
  return '';
}

// ── YouTube (scrape halaman channel, tanpa API key) ─────────────────────────
function ytBasePath(input) {
  const t = clean(input);
  const m = t.match(/(youtube\.com\/(@[\w.\-]+|channel\/[\w\-]+|c\/[\w.\-]+|user\/[\w\-]+))/i);
  if (m) return '/' + m[2];
  if (/^UC[\w\-]{10,}$/.test(t)) return '/channel/' + t;
  if (t.startsWith('@')) return '/' + t.split(/\s+/)[0];
  return '/@' + t.split(/\s+/)[0].replace(/^@/, '');
}
function ytParse(html) {
  const out = {};
  out.title = metaTag(html, 'og:title');
  out.desc = metaTag(html, 'og:description');
  out.image = metaTag(html, 'og:image');
  const cid = html.match(/"rssUrl":"https:\/\/www\.youtube\.com\/feeds\/videos\.xml\?channel_id=([^"]+)"/)
    || html.match(/"channelId":"(UC[\w\-]{20,30})"/);
  out.channelId = cid ? cid[1] : '';
  const sub = html.match(/"subtitle":\{"content":"[^"]*@([\w.\-]+)[^"]*?•\s*([^"\\]+?)\s*subscriber/i)
    || html.match(/"subscriberCountText":\{"simpleText":"([^"]+)"}/)
    || html.match(/"subscriberCountText":"([^"]+)"/);
  out.subsText = sub ? (sub[2] || sub[1] || '').trim() : '';
  out.handle = sub && sub[2] ? '@' + sub[1] : '';
  const joined = html.match(/(?:Joined|Bergabung(?: pada)?)\s+([A-Za-z0-9 ,.]{3,32}?)(?=["<\]])/);
  out.joined = joined ? joined[1].trim() : '';
  const vc = html.match(/"viewCountText":"([^"]+)"/);
  out.viewCountText = vc ? vc[1] : '';
  const vcount = html.match(/"videoCountText":"([^"]+)"/);
  out.videoCountText = vcount ? vcount[1] : '';
  return out;
}

// ── Steam (scrape halaman profil publik) ────────────────────────────────────
function steamParse(html) {
  const out = {};
  const rg = html.match(/g_rgProfileData\s*=\s*(\{[^;]*\})/);
  if (rg) { try { Object.assign(out, JSON.parse(rg[1])); } catch {} }
  out.persona = out.personaname || (html.match(/<span class="actual_persona_name">([^<]{1,80})<\/span>/) || [])[1]
    || (html.match(/class="persona_name[^>]*>.*?<span[^>]*>([^<]{1,80})<\/span>/s) || [])[1] || '';
  const av = html.match(/class="playerAvatarAutoSizeInner">\s*<img src="([^"]+)"/)
    || html.match(/"(https:\/\/[^"]*steamstatic\.com\/avatars\/[^"]*_full\.jpg)"/);
  out.avatar = av ? av[1] : '';
  const st = html.match(/class="profile_in_game_header">([^<]{1,40})</) || html.match(/>(Currently Online|Online|Offline|Away|Snooze|Looking to (?:trade|play))</);
  out.status = st ? clean(st[1]) : (/class="persona offline"/.test(html) ? 'Offline' : /class="persona online"/.test(html) ? 'Online' : '');
  const sum = html.match(/class="profile_summary"[^>]*>([^s][\s\S]{0,300}?)<\/div>/);
  out.summary = sum ? clean(decodeEntities(sum[1].replace(/<[^>]+>/g, ' '))) : '';
  const games = html.match(/href="https:\/\/steamcommunity\.com\/(?:id|profiles)\/[^"]*\/games"[^>]*>[\s\S]{0,200}?(\d[\d,]*)\s*(?:Games|games)/)
    || html.match(/(\d[\d,]*)\s+Games/);
  out.games = games ? games[1] : '';
  const lvl = html.match(/class="friendPlayerLevelNum"[^>]*>(\d+)<\/span>/);
  out.level = lvl ? lvl[1] : '';
  const created = html.match(/Joined\s+([A-Z][a-z]{2}\s+\d{4})/) || html.match(/Date Registered[^<]*<[^>]*>([^<]{1,40})/);
  out.joined = created ? clean(created[1]) : '';
  return out;
}

// ── DNS / RDAP ──────────────────────────────────────────────────────────────
const DNS_TYPES = { A: 1, NS: 2, CNAME: 5, SOA: 6, MX: 15, TXT: 16, AAAA: 28, SRV: 33, CAA: 257 };
async function dnsResolve(name, type = 'A') {
  const j = await fetchJson(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`, { ua: UA_API });
  return j;
}
function rdapSummary(rdap) {
  const events = {};
  (rdap.events || []).forEach((e) => { events[e.eventAction] = e.eventDate; });
  const registrarEnt = (rdap.entities || []).find((e) => (e.roles || []).includes('registrar'));
  let registrar = '';
  const vc = registrarEnt && registrarEnt.vcardArray && registrarEnt.vcardArray[1];
  if (Array.isArray(vc)) {
    const fn = vc.find((row) => row[0] === 'fn');
    if (fn) registrar = String(fn[3] || '');
  }
  return {
    name: rdap.ldhName || rdap.handle || '',
    status: (rdap.status || []).join(', '),
    registered: events.registration || '',
    expires: events.expiration || '',
    registrar,
    nameservers: (rdap.nameservers || []).map((n) => n.ldhName).filter(Boolean),
  };
}
const validDomain = (d) => /^[a-z0-9\-.]{3,253}$/i.test(String(d || '').trim()) && !String(d).includes('..');

module.exports = async (ctx) => {
  const { command, args, reply } = ctx;
  const text = clean(ctx.text);
  const quoted = String(ctx.quotedText || '').trim();

  switch (command) {
    // ── Stalk WhatsApp ──────────────────────────────────────────────────────
    case 'stalk': {
      let jid = (ctx.mentioned && ctx.mentioned[0]) || null;
      if (!jid && ctx.contextInfo && ctx.contextInfo.participant) jid = ctx.contextInfo.participant;
      let numText = '';
      if (!jid) {
        numText = text.replace(/[^\d+]/g, '');
        if (numText.length >= 8) jid = (numText.startsWith('+') ? numText.slice(1) : numText) + '@s.whatsapp.net';
      }
      if (!jid) return reply(`💡 Contoh: *${prefix}stalk @user*, balas pesan orangnya, atau *${prefix}stalk 628123456789*`), true;
      try {
        const num = numberOf(jid);
        let ppUrl = '';
        try { ppUrl = await ctx.sock.profilePictureUrl(jid, 'image'); } catch {}
        let statusText = '';
        try {
          const st = await ctx.sock.fetchStatus(jid);
          if (st && st.status) statusText = st.status;
        } catch {}
        const user = sessions.getUser(jid) || {};
        const lines = [
          `🕵️ *STALK WHATSAPP*`,
          '',
          `📱 Nomor: *+${num}*`,
          `🆔 Jenis: ${jid.endsWith('@lid') ? 'LID (WhatsApp ID baru)' : 'Nomor telepon'}`,
        ];
        if (user.name) lines.push(`📛 Nama tercatat: ${user.name}`);
        lines.push(`📸 Foto profil: ${ppUrl ? 'Ada (terlihat publik)' : 'Tidak terlihat (privasi)'}`);
        if (statusText) lines.push(`📝 Status: ${trunc(statusText, 80)}`);
        lines.push(`🤖 Member bot: ${user.reg ? `Ya (${user.reg.type})` : 'Belum terdaftar'}`);
        if (user.count) lines.push(`📊 Total perintah bot: ${user.count}`);
        lines.push('', `🔗 Chat: https://wa.me/${num}`);
        await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: ppUrl });
      } catch (e) { await reply(`😕 Maaf, belum berhasil stalk: ${e.message}`); }
      return true;
    }

    // ── Roblox ──────────────────────────────────────────────────────────────
    case 'robloxstalk': {
      if (!text) return reply(`💡 Contoh: *${prefix}robloxstalk builderman*`), true;
      try {
        const u = await robloxResolve(text);
        if (!u) return reply(`💡 User Roblox *${text}* tidak ditemukan.`), true;
        const lines = [
          `🎮 *ROBLOX STALK*`,
          '',
          `👤 Username: *${u.name}*`,
          `🏷 Display: ${u.displayName || '-'}`,
          `🆔 User ID: ${u.id}`,
          `📅 Dibuat: ${u.created ? fmtDate(u.created) : '-'}`,
          `🛡 Status: ${u.isBanned ? 'DIBAN 🚫' : 'Aktif ✅'}${u.hasVerifiedBadge ? ' • ✔ Terverifikasi' : ''}`,
        ];
        if (u.description) lines.push('', `📝 ${cut(u.description, 400)}`);
        lines.push('', `🔗 https://www.roblox.com/users/${u.id}/profile`);
        await sendStalkCard(ctx, {
          caption: lines.join('\n'), imageUrl: await robloxThumb(u.id),
          buttons: [
            { id: `${prefix}robloxavatar ${u.name}`, text: '🧍 Avatar' },
            { id: `${prefix}robloxfriends ${u.name}`, text: '👥 Teman' },
            { id: `${prefix}robloxbadges ${u.name}`, text: '🏅 Badge' },
          ],
        });
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'robloxid': {
      if (!text) return reply(`💡 Contoh: *${prefix}robloxid builderman*`), true;
      try {
        const found = await robloxSearch(text.replace(/^@/, ''));
        if (!found) return reply(`💡 Username Roblox *${text}* tidak ditemukan.`), true;
        await sendStalkCard(ctx, {
          caption: `🆔 *ROBLOX USER ID*\n\n👤 Username: *${found.name}*\n🏷 Display: ${found.displayName || '-'}\n🆔 User ID: *${found.id}*`,
          imageUrl: await robloxThumb(found.id),
          buttons: [{ id: `${prefix}robloxstalk ${found.name}`, text: '🎮 Profil Lengkap' }],
        });
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'robloxgame': {
      if (!text) return reply(`💡 Contoh: *${prefix}robloxgame 994732206* (Universe ID) atau tempel URL game Roblox-nya.`), true;
      try {
        let universeId = (text.match(/games\/(\d{6,})/) || text.match(/universeId=(\d{6,})/) || text.match(/^(\d{6,})$/))?.[1];
        if (!universeId && !/^\d+$/.test(text)) {
          try {
            const j = await fetchJson(`https://search.roblox.com/api/v1/games/search?query=${encodeURIComponent(text)}`);
            const first = (j.games || [])[0] || (j.data || [])[0];
            universeId = first && (first.universeId || first.id);
          } catch {}
        }
        if (!universeId) return reply(`💡 Universe ID game tidak ketemu. Ambil dari URL game: roblox.com/games/<angkaID>/... lalu *${prefix}robloxgame <angkaID>*`), true;
        const j = await fetchJson(`https://games.roblox.com/v1/games?universeIds=${universeId}`);
        const g = j.data && j.data[0];
        if (!g) return reply(`💡 Game (Universe ${universeId}) tidak ditemukan.`), true;
        const lines = [
          `🎮 *ROBLOX GAME*`,
          '',
          `🕹 *${g.name}*`,
          `🆔 Universe ID: ${g.id} • Place ID: ${g.rootPlaceId || '-'}`,
          `🎮 Dimainkan: ${fmtNum(g.visits)}x kunjungan`,
          `▶️ Sedang bermain: ${fmtNum(g.playing)}`,
          `❤️ Favorit: ${fmtNum(g.favoritedCount)}`,
          `👥 Max pemain: ${g.maxPlayers || '-'} • ${(g.genre || '').split('/').pop() || '-'}`,
          `📅 Dibuat: ${g.created ? fmtDate(g.created) : '-'} • Diperbarui: ${g.updated ? fmtDate(g.updated) : '-'}`,
        ];
        if (g.description) lines.push('', `📝 ${cut(g.description, 450)}`);
        lines.push('', `🔗 https://www.roblox.com/games/${g.rootPlaceId || g.id}/`);
        let thumb = '';
        try {
          const tj = await fetchJson(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${universeId}&size=512x512&format=Png&isCircular=false`);
          thumb = (tj.data && tj.data[0] && tj.data[0].imageUrl) || '';
        } catch {}
        await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: thumb });
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'robloxgroup': {
      if (!text) return reply(`💡 Contoh: *${prefix}robloxgroup 2* (ID grup) atau tempel URL grupnya.`), true;
      try {
        let gid = (text.match(/groups\/(\d+)/) || text.match(/^(\d+)$/))?.[1];
        if (!gid) {
          try {
            const j = await fetchJson(`https://groups.roblox.com/v2/groups/search?keyword=${encodeURIComponent(text)}&limit=10&sortOrder=Asc`);
            const first = (j.data || [])[0];
            gid = first && first.id;
          } catch {}
        }
        if (!gid) return reply(`💡 ID grup tidak ketemu. Ambil dari URL grup: roblox.com/groups/<angkaID>/...`), true;
        const g = await fetchJson(`https://groups.roblox.com/v1/groups/${gid}`);
        const owner = g.owner || {};
        const lines = [
          `👥 *ROBLOX GROUP*`,
          '',
          `🏷 *${g.name}*`,
          `🆔 Group ID: ${g.id}`,
          `👥 Anggota: ${fmtNum(g.memberCount)}`,
          `👑 Owner: ${owner.username || '-'}${owner.displayName ? ` (${owner.displayName})` : ''}${owner.userId ? ` • ID ${owner.userId}` : ''}`,
          `🌐 Publik: ${g.public === false ? 'Privat 🔒' : 'Ya ✅'}`,
          `📅 Dibuat: ${g.created ? fmtDate(g.created) : '-'}`,
        ];
        if (g.description) lines.push('', `📝 ${cut(g.description, 450)}`);
        lines.push('', `🔗 https://www.roblox.com/groups/${g.id}/`);
        let emblem = '';
        try {
          const tj = await fetchJson(`https://thumbnails.roblox.com/v1/groups/icons?groupIds=${g.id}&size=150x150&format=Png&isCircular=false`);
          emblem = (tj.data && tj.data[0] && tj.data[0].imageUrl) || '';
        } catch {}
        await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: emblem });
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'robloxavatar': {
      if (!text) return reply(`💡 Contoh: *${prefix}robloxavatar builderman*`), true;
      try {
        const u = await robloxIdOnly(text);
        if (!u) return reply(`💡 User Roblox *${text}* tidak ditemukan.`), true;
        const url = await robloxThumb(u.id, 'avatar');
        const buf = url ? await fetchBufSafe(url) : null;
        const label = u.name || `ID ${u.id}`;
        if (!buf) return reply(`😕 Avatar *${label}* gagal diambil (thumbnail belum siap, coba lagi sebentar).`), true;
        await ctx.sock.sendMessage(ctx.from, { image: buf, caption: `🧍 *AVATAR ROBLOX — ${label}*\n🆔 ID ${u.id}\n_Sumber: thumbnails.roblox.com_` }, config.quotedReply ? { quoted: ctx.msg } : undefined);
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'robloxfriends': {
      if (!text) return reply(`💡 Contoh: *${prefix}robloxfriends builderman*`), true;
      try {
        const u = await robloxIdOnly(text);
        if (!u) return reply(`💡 User Roblox *${text}* tidak ditemukan.`), true;
        const uName = u.name || `ID ${u.id}`;
        let count = null;
        try { const c = await fetchJson(`https://friends.roblox.com/v1/users/${u.id}/friends/count`); count = c.count; } catch {}
        try {
          const j = await fetchJson(`https://friends.roblox.com/v1/users/${u.id}/friends?limit=20&sortOrder=Asc`);
          const list = j.data || [];
          const lines = [`👥 *TEMAN ROBLOX — ${uName}*${count != null ? ` (${fmtNum(count)} teman)` : ''}`, ''];
          list.slice(0, 20).forEach((f, i) => lines.push(`${i + 1}. ${f.name}${f.displayName && f.displayName !== f.name ? ` (${f.displayName})` : ''}`));
          await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: await robloxThumb(u.id) });
        } catch {
          await sendStalkCard(ctx, {
            caption: `👥 *TEMAN ROBLOX — ${uName}*\n\nTotal teman publik: *${count != null ? fmtNum(count) : '-'}*\n\nRoblox membatasi daftar nama teman untuk akses tanpa login (403), jadi namanya tidak bisa ditarik API publik.\n\n🔗 Lihat daftarnya: https://www.roblox.com/users/${u.id}/friends`,
            imageUrl: await robloxThumb(u.id),
          });
        }
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'robloxbadges': {
      if (!text) return reply(`💡 Contoh: *${prefix}robloxbadges builderman*`), true;
      try {
        const u = await robloxIdOnly(text);
        if (!u) return reply(`💡 User Roblox *${text}* tidak ditemukan.`), true;
        const uName = u.name || `ID ${u.id}`;
        try {
          const j = await fetchJson(`https://badges.roblox.com/v1/users/${u.id}/badges?limit=20&sortOrder=Desc`);
          const list = j.data || [];
          const lines = [`🏅 *BADGE ROBLOX — ${uName}* (${list.length} ditampilkan)`, ''];
          list.forEach((b, i) => lines.push(`${i + 1}. ${b.name}${b.awardedDate ? ` — ${fmtDate(b.awardedDate)}` : ''}`));
          await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: await robloxThumb(u.id) });
        } catch {
          await sendStalkCard(ctx, {
            caption: `🏅 *BADGE ROBLOX — ${uName}*\n\nAPI badge Roblox sekarang butuh login (403 dari server publik), daftar badge tidak bisa ditarik tanpa akun.\n\n🔗 Lihat badge-nya: https://www.roblox.com/users/${u.id}/badges`,
            imageUrl: await robloxThumb(u.id),
          });
        }
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }

    // ── Sosial: TikTok / IG / FB / X / Threads ──────────────────────────────
    case 'tiktokstalk': {
      const u = (text.match(/@([\w.\-]+)/) || [])[1] || clean(text).replace(/^@/, '').split(/\s+/)[0];
      if (!u) return reply(`💡 Contoh: *${prefix}tiktokstalk @khaby.lame*`), true;
      try {
        const { text: html } = await fetchText(`https://www.tiktok.com/@${encodeURIComponent(u)}`);
        const m = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application\/json">([\s\S]*?)<\/script>/);
        if (m) {
          const data = JSON.parse(m[1]);
          const ui2 = data['__DEFAULT_SCOPE__']?.['webapp.user-detail']?.userInfo;
          const user = ui2?.user; const stats = ui2?.stats;
          if (user) {
            const lines = [
              `🎵 *TIKTOK STALK*`,
              '',
              `👤 Nama: *${user.nickname || u}* ${user.verified ? '✔' : ''}`,
              `🆔 @${user.uniqueId || u}`,
              `📝 Bio: ${cut(user.signature || '(kosong)', 200)}`,
              `👥 Pengikut: ${fmtNum(stats?.followerCount)} • Mengikuti: ${fmtNum(stats?.followingCount)}`,
              `❤️ Suka: ${fmtNum(stats?.heartCount)} • 🎬 Video: ${fmtNum(stats?.videoCount)}`,
              '',
              `🔗 https://www.tiktok.com/@${u}`,
            ];
            await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: user.avatarLarger || user.avatarMedium || '' });
            return true;
          }
        }
        throw new Error('terblokir WAF');
      } catch {
        await linkCard(ctx, {
          title: `🎵 *TIKTOK — @${u}*`,
          url: `https://www.tiktok.com/@${u}`,
          note: 'TikTok memblokir akses otomatis (WAF) dari server ini, jadi statistiknya tidak bisa ditarik. Buka profilnya langsung di tautan atas.',
        });
      }
      return true;
    }
    case 'instagramstalk': {
      const u = (text.match(/instagram\.com\/([\w.\-]+)/) || text.match(/@([\w.\-]+)/) || [])[1] || clean(text).replace(/^@/, '').split(/\s+/)[0];
      if (!u) return reply(`💡 Contoh: *${prefix}instagramstalk @nasa*`), true;
      try {
        let user = null;
        try {
          const j = await fetchJson(`https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(u)}`, {
            headers: { 'x-ig-app-id': '936619743392459', 'x-requested-with': 'XMLHttpRequest', referer: `https://www.instagram.com/${u}/` },
          });
          user = j?.data?.user || null;
        } catch {}
        if (user) {
          const lines = [
            `📸 *INSTAGRAM STALK*`,
            '',
            `👤 Nama: *${user.full_name || u}* ${user.is_verified ? '✔' : ''}`,
            `🆔 @${user.username}`,
            `📝 Bio: ${cut(String(user.biography || '').replace(/\n/g, ' • '), 200)}`,
            `👥 Pengikut: ${fmtNum(user.edge_followed_by?.count)} • Mengikuti: ${fmtNum(user.edge_follow?.count)} • Post: ${fmtNum(user.edge_owner_to_timeline_media?.count)}`,
            user.is_business_account ? `🏢 Akun bisnis${user.category_name ? ` (${user.category_name})` : ''}` : '',
            '',
            `🔗 https://www.instagram.com/${u}/`,
          ].filter((l) => l !== '');
          await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: user.profile_pic_url_hd || user.profile_pic_url || '' });
          return true;
        }
        const { text: html } = await fetchText(`https://www.instagram.com/${encodeURIComponent(u)}/`);
        const desc = metaTag(html, 'og:description');
        if (desc && !html.includes('httpErrorPage')) {
          await sendStalkCard(ctx, {
            caption: `📸 *INSTAGRAM — @${u}*\n\n${cut(desc, 350)}\n\n🔗 https://www.instagram.com/${u}/`,
            imageUrl: metaTag(html, 'og:image'),
          });
          return true;
        }
        // Fallback crawler resmi Googlebot: halaman profil publik mengirim meta followers/bio.
        const { text: ghtml } = await fetchText(`https://www.instagram.com/${encodeURIComponent(u)}/`, {
          headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
        });
        const gDesc = metaTag(ghtml, 'og:description');
        if (gDesc && /followers|pengikut/i.test(gDesc)) {
          const gTitle = metaTag(ghtml, 'og:title');
          const nm = (gTitle.match(/^(.*?)\s*\(@/) || [])[1] || u;
          const stat = gDesc.match(/([\d.,]+[KMB]?)\s+Followers,\s*([\d.,]+[KMB]?)\s+Following,\s*([\d.,]+[KMB]?)\s+Posts/i);
          let bio = '';
          const bm = ghtml.match(/"biography":"((?:\\.|[^"\\])*)"/);
          if (bm) { try { bio = JSON.parse(`"${bm[1]}"`); } catch { bio = bm[1]; } }
          const lines = [
            `📸 *INSTAGRAM STALK*`,
            '',
            `👤 Nama: *${nm}*`,
            `🆔 @${u}`,
          ];
          if (stat) lines.push(`👥 Pengikut: ${stat[1]} • Mengikuti: ${stat[2]} • Post: ${stat[3]}`);
          if (bio) lines.push(`📝 Bio: ${cut(bio.replace(/\n/g, ' • '), 200)}`);
          lines.push('', `🔗 https://www.instagram.com/${u}/`);
          await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: metaTag(ghtml, 'og:image') });
          return true;
        }
        throw new Error('login wall');
      } catch {
        await linkCard(ctx, {
          title: `📸 *INSTAGRAM — @${u}*`,
          url: `https://www.instagram.com/${u}/`,
          note: 'Instagram sekarang mewajibkan login untuk melihat profil, jadi statistiknya tidak bisa ditarik tanpa akun. Buka langsung di tautan atas.',
        });
      }
      return true;
    }
    case 'facebookstalk': {
      const inp = clean(text);
      if (!inp) return reply(`💡 Contoh: *${prefix}facebookstalk zuck* atau tempel URL profil Facebook.`), true;
      const slug = (inp.match(/facebook\.com\/([\w.\-]+)/) || [])[1] || inp.split(/\s+/)[0];
      const url = /^https?:\/\//.test(inp) ? inp.split(/\s+/)[0] : `https://www.facebook.com/${slug}`;
      try {
        const { text: html } = await fetchText(url);
        const title = metaTag(html, 'og:title');
        const desc = metaTag(html, 'og:description');
        if (title && !html.includes('Error Facebook')) {
          await sendStalkCard(ctx, {
            caption: `📘 *FACEBOOK STALK*\n\n👤 ${title}\n${desc ? `📝 ${cut(desc, 300)}\n` : ''}\n🔗 ${url}`,
            imageUrl: metaTag(html, 'og:image'),
          });
          return true;
        }
        throw new Error('blokir');
      } catch {
        await linkCard(ctx, {
          title: `📘 *FACEBOOK — ${slug}*`,
          url,
          note: 'Facebook memblokir akses publik otomatis dari server ini. Buka profilnya langsung di tautan atas.',
        });
      }
      return true;
    }
    case 'twitterstalk': {
      const u = (text.match(/(?:x\.com|twitter\.com)\/([\w]{1,15})/) || text.match(/@?([\w]{1,15})\s*$/) || [])[1];
      if (!u) return reply(`💡 Contoh: *${prefix}twitterstalk @jack*`), true;
      try {
        const j = await fetchJson(`https://cdn.syndication.twimg.com/timeline/profile?screen_name=${encodeURIComponent(u)}`, { ua: UA_API });
        if (j && (j.screen_name || j.name)) {
          const lines = [
            `🐦 *X (TWITTER) STALK*`,
            '',
            `👤 Nama: *${j.name || u}*${j.verified ? ' ✔' : ''}`,
            `🆔 @${j.screen_name || u}`,
            `📝 Bio: ${cut(j.description || '(kosong)', 220)}`,
            `👥 Pengikut: ${fmtNum(j.followers_count)} • Mengikuti: ${fmtNum(j.friends_count)}`,
            `📌 Tweet: ${fmtNum(j.statuses_count)} • ❤️ Suka: ${fmtNum(j.favourites_count)}`,
            `📅 Dibuat: ${j.created_at ? fmtDate(j.created_at) : '-'}`,
            '',
            `🔗 https://x.com/${u}`,
          ];
          await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: j.profile_image_url_https || '' });
          return true;
        }
        throw new Error('syndication kosong');
      } catch {
        try {
          const fj = await fetchJson(`https://api.fxtwitter.com/${encodeURIComponent(u)}`, { ua: UA_BROWSER, timeout: 15000 });
          const ju = fj && fj.user;
          if (fj && fj.code === 200 && ju) {
            const lines = [
              `🐦 *X (TWITTER) STALK*`,
              '',
              `👤 Nama: *${ju.name || u}*`,
              `🆔 @${ju.screen_name || u}`,
              `📝 Bio: ${cut(ju.description || '(kosong)', 220)}`,
              `👥 Pengikut: ${fmtNum(ju.followers)} • Mengikuti: ${fmtNum(ju.following)}`,
              `📌 Tweet: ${fmtNum(ju.tweets ?? ju.statuses)} • ❤️ Suka: ${fmtNum(ju.likes)}`,
              ju.joined ? `📅 Bergabung: ${fmtDate(ju.joined)}` : '',
              '',
              `🔗 https://x.com/${ju.screen_name || u}`,
            ].filter(Boolean);
            await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: ju.avatar_url || ju.profile_image_url_https || '' });
            return true;
          }
          throw new Error('fxtwitter kosong');
        } catch {}
        try {
          const { text: html } = await fetchText(`https://x.com/${encodeURIComponent(u)}`);
          const title = metaTag(html, 'og:title');
          const desc = metaTag(html, 'og:description');
          if (title || desc) {
            await sendStalkCard(ctx, {
              caption: `🐦 *X (TWITTER) — @${u}*\n\n${title ? `👤 ${title}\n` : ''}${desc ? `📝 ${cut(desc, 300)}\n` : ''}\n🔗 https://x.com/${u}`,
              imageUrl: metaTag(html, 'og:image'),
            });
            return true;
          }
          throw new Error('kosong');
        } catch {
          await linkCard(ctx, {
            title: `🐦 *X — @${u}*`,
            url: `https://x.com/${u}`,
            note: 'Profil X tidak bisa ditarik otomatis saat ini. Buka langsung di tautan atas.',
          });
          return true;
        }
      }
    }
    case 'threadsstalk': {
      const u = (text.match(/threads\.(?:net|com)\/@?([\w.\-]+)/) || text.match(/@([\w.\-]+)/) || [])[1] || clean(text).replace(/^@/, '').split(/\s+/)[0];
      if (!u) return reply(`💡 Contoh: *${prefix}threadsstalk @zuck*`), true;
      try {
        const { text: html } = await fetchText(`https://www.threads.com/@${encodeURIComponent(u)}`, {
          headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
        });
        const desc = metaTag(html, 'og:description');
        const title = metaTag(html, 'og:title');
        if ((desc || title) && !/login/i.test(title)) {
          const nm = (title.match(/^(.*?)\s*\(@/) || [])[1] || u;
          const lines = [
            `🧵 *THREADS STALK*`,
            '',
            `👤 Nama: *${nm}*`,
            `🆔 @${u}`,
          ];
          if (desc) lines.push(`📝 ${cut(desc, 320)}`);
          lines.push('', `🔗 https://www.threads.com/@${u}`);
          await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: metaTag(html, 'og:image') });
          return true;
        }
        throw new Error('login wall');
      } catch {
        await linkCard(ctx, {
          title: `🧵 *THREADS — @${u}*`,
          url: `https://www.threads.com/@${u}`,
          note: 'Threads mewajibkan login untuk data profil dari server ini. Buka langsung di tautan atas.',
        });
      }
      return true;
    }

    // ── YouTube ─────────────────────────────────────────────────────────────
    case 'youtubestalk':
    case 'ytstalk': {
      if (!text) return reply(`💡 Contoh: *${prefix}${command} @Google* atau tempel URL channel-nya.`), true;
      const base = ytBasePath(text);
      try {
        const { text: html } = await fetchText(`https://www.youtube.com${base}`, { headers: { 'accept-language': 'en-US,en;q=0.9' } });
        const info = ytParse(html);
        if (!info.channelId && !info.title) return reply(`💡 Channel *${text}* tidak ditemukan.`), true;
        const lines = [
          `📺 *YOUTUBE STALK*`,
          '',
          `👤 Nama: *${info.title || '-'}*`,
          `🆔 Handle: ${info.handle || base} • ID: ${info.channelId || '-'}`,
        ];
        if (info.subsText) lines.push(`👥 ${/subscriber|pelanggan/i.test(info.subsText) ? info.subsText : info.subsText + ' subscribers'}`);
        if (info.desc && !info.desc.includes('Enjoy the videos')) lines.push(`📝 ${cut(info.desc, 220)}`);
        lines.push('', `🔗 https://www.youtube.com${base}`);
        if (command === 'ytstalk') {
          try {
            const { text: aboutHtml } = await fetchText(`https://www.youtube.com${base}/about`, { headers: { 'accept-language': 'en-US,en;q=0.9' } });
            const about = ytParse(aboutHtml);
            lines.splice(4, 0, `📊 Statistik:`, ...(about.viewCountText ? [`• Total tayangan: ${about.viewCountText}`] : []), ...(about.joined ? [`• Bergabung: ${about.joined}`] : []), ...(about.videoCountText ? [`• Video: ${about.videoCountText}`] : []));
            if (about.subsText && !info.subsText) lines.splice(4, 0, `👥 ${/subscriber|pelanggan/i.test(about.subsText) ? about.subsText : about.subsText + ' subscribers'}`);
          } catch {}
        }
        await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: info.image });
      } catch (e) { await reply(`😕 Maaf, belum berhasil stalk YouTube: ${e.message}`); }
      return true;
    }

    // ── GitHub / NPM / PyPI ─────────────────────────────────────────────────
    case 'githubstalk': {
      const u = (text.match(/github\.com\/([\w.\-]+)/) || [])[1] || clean(text).replace(/^@/, '').split(/\s+/)[0];
      if (!u) return reply(`💡 Contoh: *${prefix}githubstalk octocat*`), true;
      try {
        const j = await fetchJson(`https://api.github.com/users/${encodeURIComponent(u)}`, { ua: UA_API, headers: { Accept: 'application/vnd.github+json' } });
        const lines = [
          `🐙 *GITHUB STALK*`,
          '',
          `👤 Nama: *${j.name || u}* (@${j.login})${j.hireable === true ? ' • 💼 Open to work' : ''}`,
          `📝 Bio: ${cut(j.bio || '(kosong)', 200)}`,
          `🏢 Perusahaan: ${j.company || '-'} • 📍 ${j.location || '-'}`,
          `🌐 Website: ${j.blog || '-'}${j.twitter_username ? ` • 🐦 @${j.twitter_username}` : ''}`,
          `📚 Repo publik: ${fmtNum(j.public_repos)}${j.public_gists ? ` • Gist: ${fmtNum(j.public_gists)}` : ''}`,
          `👥 Pengikut: ${fmtNum(j.followers)} • Mengikuti: ${fmtNum(j.following)}`,
          `📅 Bergabung: ${j.created_at ? fmtDate(j.created_at) : '-'} • Terakhir aktif: ${j.updated_at ? fmtDate(j.updated_at) : '-'}`,
          '',
          `🔗 ${j.html_url}`,
        ];
        let topRepos = '';
        try {
          const repos = await fetchJson(`https://api.github.com/users/${encodeURIComponent(u)}/repos?sort=updated&per_page=3`, { ua: UA_API, headers: { Accept: 'application/vnd.github+json' } });
          if (Array.isArray(repos) && repos.length) topRepos = '\n\n🆕 Repo terbaru:\n' + repos.map((r) => `▸ ${r.name}${r.stargazers_count ? ` ⭐${r.stargazers_count}` : ''}`).join('\n');
        } catch {}
        await sendStalkCard(ctx, { caption: lines.join('\n') + topRepos, imageUrl: j.avatar_url || '' });
      } catch (e) {
        if (/HTTP 403/.test(e.message)) return reply('💡 GitHub membatasi (rate limit 60/jam tanpa token). Coba lagi nanti ya.'), true;
        if (/HTTP 404/.test(e.message)) return reply(`💡 User GitHub *${u}* tidak ditemukan.`), true;
        return reply(`😕 Maaf, belum berhasil: ${e.message}`), true;
      }
      return true;
    }
    case 'npmstalk': {
      const u = clean(text).replace(/^@/, '').split(/\s+/)[0];
      if (!u) return reply(`💡 Contoh: *${prefix}npmstalk sindresorhus*`), true;
      try {
        const j = await fetchJson(`https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent('maintainer:' + u)}&size=20`, { ua: UA_API });
        const objects = j.objects || [];
        if (!objects.length && !j.total) return reply(`💡 Tidak ada package terindeks untuk maintainer *${u}*. Cek ejaannya ya.`), true;
        const lines = [
          `📦 *NPM STALK*`,
          '',
          `👤 Maintainer: *${u}*`,
          `📚 Total package terindeks: ${fmtNum(j.total ?? objects.length)}`,
          '',
          'Paket teratasnya:',
          ...objects.slice(0, 5).map((o) => `▸ ${o.package.name}@${o.package.version}${o.package.description ? ` — ${trunc(o.package.description, 60)}` : ''}`),
          '',
          `🔗 https://www.npmjs.com/~${u}`,
          '',
          '_Profil pengguna NPM (email/avatar) tidak tersedia publik via registry._',
        ];
        return reply(lines.join('\n')), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`), true; }
    }
    case 'npmsearch': {
      if (!text) return reply(`💡 Contoh: *${prefix}npmsearch express*`), true;
      try {
        const j = await fetchJson(`https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(text)}&size=10`, { ua: UA_API });
        const objects = j.objects || [];
        if (!objects.length) return reply(`💡 Package *${text}* tidak ditemukan di NPM.`), true;
        const lines = [`📦 *NPM SEARCH:* ${text} (${fmtNum(j.total)} hasil)`, ''];
        objects.forEach((o, i) => {
          const p = o.package;
          lines.push(`${i + 1}. *${p.name}* @${p.version}`);
          if (p.description) lines.push(`   ${trunc(p.description, 100)}`);
          lines.push(`   ⬇️ ${fmtNum(o.downloads?.monthly)} unduhan/bln • 👤 ${(p.maintainers || []).map((m) => m.username).slice(0, 2).join(', ') || '-'}`);
        });
        return reply(lines.join('\n')), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil mencari: ${e.message}`), true; }
    }
    case 'pypistalk': {
      const pkg = clean(text).split(/\s+/)[0];
      if (!pkg) return reply(`💡 Contoh: *${prefix}pypistalk requests*`), true;
      try {
        const j = await fetchJson(`https://pypi.org/pypi/${encodeURIComponent(pkg)}/json`, { ua: UA_API });
        const info = j.info || {};
        const latest = (info.version && j.releases && j.releases[info.version]) || [];
        const up = latest[0] && latest[0].upload_time;
        const lines = [
          `🐍 *PYPI PACKAGE*`,
          '',
          `📦 *${info.name || pkg}* @${info.version || '-'}`,
          `📝 ${cut(info.summary || '(tanpa ringkasan)', 220)}`,
          `👤 Penulis: ${info.author || '-'}${info.author_email ? ` <${info.author_email}>` : ''}`,
          `📄 Lisensi: ${info.license || '-'} • 🐍 Python: ${info.requires_python || '-'}`,
          up ? `📅 Rilis terakhir: ${fmtDate(up)}` : '',
          info.home_page ? `🌐 ${info.home_page}` : '',
          info.project_url ? `🔗 ${info.project_url}` : `🔗 https://pypi.org/project/${pkg}/`,
        ].filter(Boolean);
        return reply(lines.join('\n')), true;
      } catch (e) {
        if (/HTTP 404/.test(e.message)) return reply(`💡 Package PyPI *${pkg}* tidak ditemukan.`), true;
        return reply(`😕 Maaf, belum berhasil: ${e.message}`), true;
      }
    }

    // ── Twitch / Discord / Spotify / Steam / Minecraft ──────────────────────
    case 'twitchstalk': {
      const ch = (text.match(/twitch\.tv\/([\w\-]+)/i) || [])[1] || clean(text).replace(/^@/, '').split(/\s+/)[0];
      if (!ch) return reply(`💡 Contoh: *${prefix}twitchstalk shroud*`), true;
      try {
        const idTxt = await (async () => {
          const r = await fetch(`https://decapi.me/twitch/id/${encodeURIComponent(ch)}`, { headers: { 'user-agent': UA_BROWSER }, signal: AbortSignal.timeout(20000) });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return (await r.text()).trim();
        })();
        if (!/^\d+$/.test(idTxt)) return reply(`💡 Channel Twitch *${ch}* tidak ditemukan.`), true;
        let uptime = ''; let title = ''; let game = '';
        try { const r = await fetch(`https://decapi.me/twitch/uptime/${encodeURIComponent(ch)}`, { signal: AbortSignal.timeout(15000) }); const t = await r.text(); if (r.ok && !/offline/i.test(t)) uptime = t.trim(); } catch {}
        try { const r = await fetch(`https://decapi.me/twitch/title/${encodeURIComponent(ch)}`, { signal: AbortSignal.timeout(15000) }); if (r.ok) title = (await r.text()).trim(); } catch {}
        try { const r = await fetch(`https://decapi.me/twitch/game/${encodeURIComponent(ch)}`, { signal: AbortSignal.timeout(15000) }); if (r.ok) { const t = (await r.text()).trim(); if (t && !/error/i.test(t)) game = t; } } catch {}
        let ogImage = ''; let ogDesc = '';
        try { const { text: html } = await fetchText(`https://www.twitch.tv/${encodeURIComponent(ch)}`); ogImage = metaTag(html, 'og:image'); ogDesc = metaTag(html, 'og:description'); } catch {}
        const lines = [
          `🎮 *TWITCH STALK*`,
          '',
          `👤 Channel: *${ch}*`,
          `🆔 User ID: ${idTxt}`,
          uptime ? `🔴 Status: LIVE (sudah ${uptime})` : '⚫ Status: Offline',
          game ? `🕹 Game: ${trunc(game, 80)}` : '',
          title ? `📌 Judul stream: ${trunc(title, 120)}` : '',
          ogDesc ? `📝 ${cut(ogDesc, 220)}` : '',
          '',
          `🔗 https://www.twitch.tv/${ch}`,
        ].filter(Boolean);
        await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: ogImage });
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'discordstalk': {
      const idm = text.match(/\b(\d{17,20})\b/);
      if (!idm) return reply(`💡 Contoh: *${prefix}discordstalk 80351110224678912*\nLookup Discord hanya bisa lewat User ID (snowflake 17-20 digit), bukan username.`), true;
      try {
        const j = await fetchJson(`https://discord-lookup.lookupbotdc.workers.dev/search/${idm[1]}`, { ua: UA_API });
        const u = j.user || {};
        if (!u.id) return reply(`💡 User Discord ID ${idm[1]} tidak ditemukan.`), true;
        const FLAG_NAMES = [[1, 'Staff Discord'], [2, 'Partner'], [4, 'HypeSquad'], [8, 'Bug Hunter'], [64, 'HypeSquad Bravery'], [128, 'HypeSquad Brilliance'], [256, 'HypeSquad Balance'], [512, 'Early Supporter'], [1024, 'Bug Hunter (Level 2)'], [16384, 'Verified Bot'], [131072, 'Active Developer']];
        const flags = FLAG_NAMES.filter(([bit]) => (u.public_flags || 0) & bit).map(([, n]) => n);
        const createdMs = 1420070400000 + Math.floor(Number(u.id) / 4194304);
        const lines = [
          `💬 *DISCORD STALK*`,
          '',
          `👤 Username: *${u.username}*${u.global_name ? ` (${u.global_name})` : ''}`,
          `🆔 User ID: ${u.id}`,
          `🤖 Bot: ${u.bot ? 'Ya 🤖' : 'Tidak (user)'}`,
          `📅 Dibuat: ${fmtDate(new Date(createdMs).toISOString())}`,
          flags.length ? `🏅 Badge: ${flags.join(', ')}` : '',
          u.accent_color ? `🎨 Warna profil: #${Number(u.accent_color).toString(16).padStart(6, '0')}` : '',
        ].filter(Boolean);
        await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: j.avatar_url_gif || j.avatar_url || '' });
      } catch (e) {
        if (/HTTP 404/.test(e.message)) return reply(`💡 User Discord ID ${idm[1]} tidak ditemukan.`), true;
        return reply(`😕 Maaf, belum berhasil: ${e.message}`), true;
      }
      return true;
    }
    case 'spotifystalk': {
      const inp = clean(text);
      const id = (inp.match(/open\.spotify\.com\/user\/([\w]+)/) || inp.match(/spotify:user:([\w]+)/) || inp.match(/^([\w]{10,64})$/) || [])[1];
      if (!id) return reply(`💡 Contoh: *${prefix}spotifystalk https://open.spotify.com/user/<id>*\nTempel tautan profil Spotify-nya (username Spotify butuh ID dari URL profil).`), true;
      try {
        let display = '';
        try {
          const { text: html } = await fetchText(`https://open.spotify.com/embed/user/${encodeURIComponent(id)}`);
          display = (html.match(/<title>([^<]{1,80}) on Spotify<\/title>/) || [])[1] || metaTag(html, 'og:title');
        } catch {}
        await sendStalkCard(ctx, {
          caption: `🎵 *SPOTIFY STALK*\n\n👤 ${display ? `*${trunc(display.replace(/^(Spotify|Play on Spotify|Listen on Spotify).*$/i, '').trim(), 60) || id}*` : `User ID: *${id}*`}\n🆔 ID: ${id}\n\n_Follower playlist/profil pengguna tidak tersedia publik via API (hanya artist)._\n\n🔗 https://open.spotify.com/user/${id}`,
          buttons: [{ id: `${prefix}menu stalk`, text: '🕵️ Menu Stalk' }],
        });
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'steamstalk': {
      const inp = clean(text);
      if (!inp) return reply(`💡 Contoh: *${prefix}steamstalk gabelogannewell* atau tempel URL profil Steam.`), true;
      try {
        let url;
        const byId = inp.match(/profiles\/(\d{17})/) || inp.match(/^(\d{17})$/);
        const vanity = (inp.match(/id\/([\w.\-]+)/) || [])[1];
        if (byId) url = `https://steamcommunity.com/profiles/${byId[1]}`;
        else if (vanity) url = `https://steamcommunity.com/id/${vanity}`;
        else url = `https://steamcommunity.com/id/${encodeURIComponent(inp.split(/\s+/)[0])}`;
        const { text: html, finalUrl } = await fetchText(url);
        const s = steamParse(html);
        if (!s.steamid && !s.persona) return reply(`💡 Profil Steam *${inp}* tidak ditemukan atau privat.`), true;
        const lines = [
          `♨️ *STEAM STALK*`,
          '',
          `👤 Persona: *${s.persona || '-'}*`,
          `🆔 SteamID64: ${s.steamid || '-'}`,
          s.status ? `🟢 Status: ${s.status}` : '',
          s.level ? `⭐ Level: ${s.level}` : '',
          s.games ? `🎮 Games terdaftar: ${s.games}` : '',
          s.joined ? `📅 Bergabung: ${s.joined}` : '',
          s.summary ? `📝 ${cut(s.summary, 220)}` : '',
          '',
          `🔗 ${finalUrl || url}`,
        ].filter(Boolean);
        await sendStalkCard(ctx, { caption: lines.join('\n'), imageUrl: s.avatar || '' });
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }
    case 'minecraftstalk': {
      const name = clean(text).split(/\s+/)[0];
      if (!name) return reply(`💡 Contoh: *${prefix}minecraftstalk Notch*`), true;
      try {
        let uuid = ''; let avatar = '';
        try {
          const j = await fetchJson(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(name)}`, { ua: UA_API });
          uuid = j.id || ''; var mcName = j.name || name;
        } catch {}
        try {
          const j = await fetchJson(`https://playerdb.co/api/player/minecraft/${encodeURIComponent(name)}`, { ua: UA_API });
          const p = j.data && j.data.player;
          if (p) { uuid = uuid || p.raw_id || (p.id || '').replace(/-/g, ''); avatar = p.avatar || ''; var mcName2 = p.username; }
        } catch {}
        const dispName = mcName2 || mcName || name;
        if (!uuid) return reply(`💡 Pemain Minecraft *${name}* tidak ditemukan.`), true;
        const dashed = uuid.length === 32 ? `${uuid.slice(0, 8)}-${uuid.slice(8, 12)}-${uuid.slice(12, 16)}-${uuid.slice(16, 20)}-${uuid.slice(20)}` : uuid;
        await sendStalkCard(ctx, {
          caption: `⛏️ *MINECRAFT STALK*\n\n👤 Username: *${dispName}*\n🆔 UUID: ${dashed}\n\n🔗 https://namemc.com/profile/${dispName}`,
          imageUrl: avatar,
        });
      } catch (e) { await reply(`😕 Maaf, belum berhasil: ${e.message}`); }
      return true;
    }

    // ── Domain / IP / Web ───────────────────────────────────────────────────
    case 'domainstalk': {
      const domain = clean(text).split(/\s+/)[0].replace(/^https?:\/\//, '').split('/')[0].toLowerCase();
      if (!validDomain(domain)) return reply(`💡 Contoh: *${prefix}domainstalk google.com*`), true;
      try {
        await reply('⏳ Mengecek domain…');
        const rdap = await fetchJson(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { ua: UA_API });
        const s = rdapSummary(rdap);
        const lines = [
          `🌐 *DOMAIN STALK — ${domain.toUpperCase()}*`,
          '',
          `🏢 Registrar: ${s.registrar || '-'}`,
          `📅 Terdaftar: ${s.registered ? fmtDate(s.registered) : '-'} • Kedaluwarsa: ${s.expires ? fmtDate(s.expires) : '-'}`,
          `📊 Status: ${s.status || '-'}`,
          s.nameservers.length ? `🧭 Nameserver: ${s.nameservers.slice(0, 4).join(', ')}${s.nameservers.length > 4 ? ` (+${s.nameservers.length - 4} lagi)` : ''}` : '',
        ].filter(Boolean);
        try {
          const dns = await dnsResolve(domain, 'A');
          const ips = (dns.Answer || []).map((a) => a.data).join(', ');
          if (ips) lines.push(`📍 IP (A): ${ips}`);
        } catch {}
        lines.push('', `🔬 .dnslookup ${domain} — .whois ${domain} untuk detailnya`);
        return reply(lines.join('\n')), true;
      } catch (e) {
        if (/HTTP 404/.test(e.message)) return reply(`💡 Domain *${domain}* tidak ditemukan di RDAP (belum terdaftar?).`), true;
        return reply(`😕 Maaf, belum berhasil: ${e.message}`), true;
      }
    }
    case 'dnslookup': {
      const parts = clean(text).split(/\s+/).filter(Boolean);
      const domain = (parts[0] || '').replace(/^https?:\/\//, '').split('/')[0].toLowerCase();
      const typeName = (parts[1] || 'A').toUpperCase();
      if (!validDomain(domain)) return reply(`💡 Contoh: *${prefix}dnslookup google.com* atau *${prefix}dnslookup google.com MX*`), true;
      if (!DNS_TYPES[typeName]) return reply(`💡 Tipe DNS tidak dikenal. Pilihan: ${Object.keys(DNS_TYPES).join(', ')}`), true;
      try {
        const j = await dnsResolve(domain, DNS_TYPES[typeName]);
        if (j.Status !== 0) return reply(`💡 DNS *${domain}* (${typeName}) tidak ditemukan (status ${j.Status}${j.Status === 3 ? ' — NXDOMAIN' : ''}).`), true;
        const ans = (j.Answer || []).filter((a) => a.type === DNS_TYPES[typeName]);
        if (!ans.length) return reply(`💡 Tidak ada record ${typeName} untuk *${domain}*.`), true;
        const lines = [`🔎 *DNS ${typeName} — ${domain}*`, ''];
        ans.slice(0, 12).forEach((a) => lines.push(`▸ ${a.data}  (TTL ${a.TTL} dtk)`));
        if (ans.length > 12) lines.push(`…dan ${ans.length - 12} record lagi`);
        return reply(lines.join('\n')), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil DNS lookup: ${e.message}`), true; }
    }
    case 'iplookup': {
      const target = clean(text).split(/\s+/)[0] || '';
      try {
        const j = await fetchJson(`https://ipwho.is/${encodeURIComponent(target)}`, { ua: UA_API });
        if (!j.success) return reply(`💡 IP/domain *${target}* tidak ditemukan.`), true;
        const lines = [
          `📡 *IP LOOKUP*`,
          '',
          `🌐 IP: *${j.ip}* (${j.type || '-'})`,
          `📍 Lokasi: ${[j.city, j.region, j.country].filter(Boolean).join(', ')}`,
          `🏢 ISP: ${j.connection?.isp || '-'} • Org: ${j.connection?.org || '-'}`,
          `🛰 ASN: ${j.connection?.asn || '-'} (${j.connection?.isp || ''})`,
          `🧭 Koordinat: ${j.latitude}, ${j.longitude}`,
          `🗺 Peta: https://maps.google.com/?q=${j.latitude},${j.longitude}`,
        ];
        return reply(lines.join('\n')), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil: ${e.message}`), true; }
    }
    case 'webstalk': {
      let raw = clean(text).split(/\s+/)[0] || '';
      if (!raw) return reply(`💡 Contoh: *${prefix}webstalk example.com* atau tempel URL-nya.`), true;
      if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
      let urlObj;
      try { urlObj = new URL(raw); } catch { return reply('💡 URL tidak valid.'), true; }
      await reply('⏳ Menganalisis website…');
      try {
        const t0 = Date.now();
        const { status, headers, finalUrl, text: html } = await fetchText(urlObj.href);
        const ms = Date.now() - t0;
        const server = headers.get('server') || '';
        const powered = headers.get('x-powered-by') || '';
        const tech = [];
        const has = (re) => re.test(html) || re.test(server) || re.test(powered);
        if (has(/wp-content|wp-includes|wordpress/i)) tech.push('WordPress');
        if (has(/woocommerce/i)) tech.push('WooCommerce');
        if (has(/cdn\.shopify|shopify/i)) tech.push('Shopify');
        if (has(/__next|_next\/static/i)) tech.push('Next.js');
        if (has(/data-reactroot|react-dom|__reactContainer/i)) tech.push('React');
        if (has(/data-v-app|vue\.global|__VUE__/i)) tech.push('Vue.js');
        if (has(/ng-app|ng-version/i)) tech.push('Angular');
        if (has(/jquery[-.]/i)) tech.push('jQuery');
        if (has(/tailwindcss|cdn\.tailwindcss/i)) tech.push('Tailwind CSS');
        if (has(/bootstrap(\.min)?\.(css|js)|getbootstrap/i)) tech.push('Bootstrap');
        if (has(/\/vite\/|@vite\/client|vite\.config/i)) tech.push('Vite');
        if (has(/cloudflare|cf-ray|cdn-cgi/i)) tech.push('Cloudflare (CDN)');
        if (has(/gtag\(|google-analytics\.com|googletagmanager/i)) tech.push('Google Analytics');
        if (has(/fbq\(|connect\.facebook\.net/i)) tech.push('Meta Pixel');
        if (has(/recaptcha|grecaptcha/i)) tech.push('reCAPTCHA');
        if (/php/i.test(powered)) tech.push('PHP (' + powered + ')');
        if (has(/laravel/i)) tech.push('Laravel');
        const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]?.replace(/\s+/g, ' ').trim() || '';
        const desc = metaTag(html, 'og:description') || metaTag(html, 'description');
        const gen = (html.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)["']/i) || [])[1] || '';
        const lines = [
          `🕸️ *WEB STALK*`,
          '',
          `🌐 URL: ${finalUrl}`,
          `📊 Status: HTTP ${status} • Waktu respons: ${ms} ms • Ukuran: ${fmtNum(Math.round(html.length / 1024))} KB`,
          server ? `🖥 Server: ${server}` : '',
          powered ? `⚡ X-Powered-By: ${powered}` : '',
          title ? `🏷 Judul: ${trunc(title, 90)}` : '',
          desc ? `📝 ${cut(desc, 200)}` : '',
          gen ? `🔧 Generator: ${gen}` : '',
          '',
          `🧩 Teknologi terdeteksi:\n${tech.length ? tech.map((t) => `• ${t}`).join('\n') : '• (tidak ada signature umum yang dikenali)'}`,
        ].filter(Boolean);
        return reply(lines.join('\n')), true;
      } catch (e) { return reply(`😕 Maaf, belum berhasil menganalisis website: ${e.message}`), true; }
    }

    default:
      return false;
  }
};
