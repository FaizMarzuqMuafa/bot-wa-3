// WRAPPER baileys-voip untuk fitur GROUP MENU: .joincall / .playcall
// Objek ESM baileys-voip dipasang index.mjs di globalThis.__NERO_CALLMGR__.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const sessions = new Map(); // groupJid -> { call, player, playing, title, startedAt, mp3 }

const ctx = () => globalThis.__NERO_CALLMGR__ || null;

function status() {
  const c = ctx();
  return { ready: !!c, active: sessions.size };
}

function pruneOffers() {
  const map = globalThis.__NERO_GROUP_OFFERS__;
  if (!map) return;
  const now = Date.now();
  for (const [id, e] of map) {
    if (now - (e?.at || 0) > 180000) map.delete(id);
  }
}

function findOffer(groupJid) {
  pruneOffers();
  const map = globalThis.__NERO_GROUP_OFFERS__;
  if (!map) return null;
  let best = null;
  for (const [id, e] of map) {
    if (e?.groupJid !== groupJid) continue;
    if (!best || (e.at || 0) > (best.at || 0)) best = { id, ...e };
  }
  return best;
}

function info(groupJid) {
  const s = sessions.get(groupJid);
  const call = s?.call;
  return {
    inCall: !!s,
    callId: call?.id || null,
    playing: !!s?.playing,
    title: s?.title || null,
    state: String(call?.status || '').toLowerCase(),
    ms: s ? Date.now() - s.startedAt : 0,
    pending: !!findOffer(groupJid),
  };
}

async function joinGroup(groupJid) {
  const c = ctx();
  if (!c) throw new Error('Call manager (baileys-voip) belum siap.');
  if (sessions.has(groupJid)) return { already: true, callId: sessions.get(groupJid).call.id };
  const found = findOffer(groupJid);
  if (!found) throw new Error('Tidak ada panggilan grup yang masuk. Mulai Voice Call di grup dulu, lalu ketik .joincall.');
  const { offer } = found;
  let call = null;
  try {
    call = await offer.accept();
    await c.entersState(call, c.CallStatus.Active, 30000);
  } catch (e) {
    try { await call?.hangup(); } catch {}
    throw e;
  }
  globalThis.__NERO_GROUP_OFFERS__.delete(found.id);
  const player = c.createAudioPlayer();
  call.subscribe(player);
  const session = { call, player, playing: false, title: null, startedAt: Date.now(), mp3: '' };
  sessions.set(groupJid, session);
  call.on('ended', () => {
    if (sessions.get(groupJid) === session) {
      try { player.stop(); } catch {}
      if (session.mp3) { try { fs.unlinkSync(session.mp3); } catch {} }
      sessions.delete(groupJid);
      console.log(`[call-voip] panggilan grup ${groupJid} berakhir`);
    }
  });
  call.on('stateChange', (a, b) => console.log(`[call-voip] grup ${groupJid} state ${a?.status} → ${b?.status}`));
  call.on('error', (e) => console.error('[call-voip] error:', e?.message || e));
  console.log(`[call-voip] join grup ${groupJid} callId=${call.id} status=${call.status}`);
  return { already: false, callId: call.id, status: call.status };
}

async function playCall(groupJid, query, onProgress) {
  const s = sessions.get(groupJid);
  if (!s) throw new Error('Bot belum ada di panggilan grup ini. Mulai Voice Call lalu ketik .joincall dulu.');
  if (s.playing) throw new Error(`Masih memutar lagu *${s.title || '-'}*. Tunggu sampai habis dulu ya.`);
  const c = ctx();
  if (!c) throw new Error('Call manager belum siap.');
  s.playing = true; s.title = query;
  try {
    const { findSongAudio } = require('./case/search');
    const audio = await findSongAudio(query, onProgress);
    const dir = path.join(os.tmpdir(), 'nero-call');
    fs.mkdirSync(dir, { recursive: true });
    const mp3 = path.join(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 7)}.mp3`);
    fs.writeFileSync(mp3, audio.buf);
    s.mp3 = mp3;
    const title = audio.title || query;
    s.title = title;
    const resource = c.createAudioResource(mp3);
    const done = new Promise((resolve) => {
      let played = false;
      let timer = null;
      const onState = (oldS, newS) => {
        if (newS?.status === c.AudioPlayerStatus.Playing) played = true;
        if (played && newS?.status === c.AudioPlayerStatus.Idle) {
          if (timer) clearTimeout(timer);
          s.player.off('stateChange', onState);
          resolve();
        }
      };
      s.player.on('stateChange', onState);
      timer = setTimeout(() => { s.player.off('stateChange', onState); resolve(); }, 10 * 60 * 1000);
      timer.unref?.();
    });
    s.player.play(resource);
    await done;
    try { if (fs.existsSync(mp3)) fs.unlinkSync(mp3); } catch {}
    s.mp3 = ''; s.playing = false; s.title = null;
    return { title, filename: audio.filename };
  } catch (e) {
    s.playing = false; s.title = null;
    try { if (s.mp3 && fs.existsSync(s.mp3)) fs.unlinkSync(s.mp3); } catch {}
    s.mp3 = '';
    throw e;
  }
}

async function leave(groupJid) {
  const s = sessions.get(groupJid);
  if (!s) return false;
  try { await s.call.hangup(); } catch {}
  try { s.player.stop(); } catch {}
  if (s.mp3) { try { fs.unlinkSync(s.mp3); } catch {} }
  sessions.delete(groupJid);
  return true;
}

module.exports = { status, info, joinGroup, playCall, leave, findOffer };
