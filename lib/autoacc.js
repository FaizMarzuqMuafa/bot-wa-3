// AutoACC: setujui otomatis permintaan bergabung grup (per-grup, antrean jeda 3 detik).
// Diadaptasi dari shirokocode/hsin, memakai sessions.getGroup().autoacc.
const sessions = require('./sessions');

const APPROVAL_DELAY_MS = 3000;
const queues = new Map();
const pendingKeys = new Set();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function normalizeJid(jid) {
  if (typeof jid !== 'string' || !jid) return null;
  return jid.trim();
}
function requestJid(entry) {
  if (typeof entry === 'string') return entry;
  return entry?.jid || entry?.id || entry?.participant || entry?.phoneNumber || null;
}
function botIsAdmin(metadata, sock) {
  const botIds = [sock.user?.id, sock.user?.lid, sock.user?.phoneNumber].filter(Boolean).map((x) => String(x).split(':')[0]);
  return !!(metadata?.participants || []).some((p) => {
    const ids = [p.id, p.phoneNumber, p.lid].filter(Boolean).map((x) => String(x).split(':')[0]);
    return ids.some((id) => botIds.includes(id)) && ['admin', 'superadmin'].includes(p.admin);
  });
}
function isEnabled(groupJid) {
  return !!sessions.getGroup(groupJid).autoacc;
}
function enqueue(groupJid, requests) {
  let queue = queues.get(groupJid);
  if (!queue) { queue = []; queues.set(groupJid, queue); }
  for (const entry of requests || []) {
    const jid = requestJid(entry);
    if (!jid || !String(jid).includes('@')) continue;
    const key = `${groupJid}:${normalizeJid(jid)}`;
    if (pendingKeys.has(key)) continue;
    pendingKeys.add(key);
    queue.push(jid);
  }
  return queue;
}

async function processQueue(sock, groupJid, queue) {
  let approvedCount = 0;
  while (queue.length) {
    const jid = queue.shift();
    const key = `${groupJid}:${normalizeJid(jid)}`;
    try {
      if (!isEnabled(groupJid)) break;
      if (approvedCount > 0) await wait(APPROVAL_DELAY_MS);
      if (!isEnabled(groupJid)) break;
      if (typeof sock.groupRequestParticipantsUpdate !== 'function') break;
      const metadata = await sock.groupMetadata(groupJid).catch(() => null);
      if (!botIsAdmin(metadata, sock)) break;
      const result = await sock.groupRequestParticipantsUpdate(groupJid, [jid], 'approve');
      const failed = Array.isArray(result) && result.some((item) => item?.status && String(item.status) !== '200');
      if (!failed) approvedCount++;
    } catch (e) {
      console.log('[autoacc] gagal approve:', String(e?.message || e));
    } finally {
      pendingKeys.delete(key);
    }
  }
}

async function runQueue(sock, groupJid, queue) {
  if (!queue.length || queue.running) return;
  queue.running = true;
  try { await processQueue(sock, groupJid, queue); }
  finally {
    queue.running = false;
    if (!queue.length) queues.delete(groupJid);
  }
}

async function syncPending(sock, groupJid) {
  if (!isEnabled(groupJid)) return { queued: 0, totalPending: 0 };
  if (typeof sock.groupRequestParticipantsList !== 'function') {
    throw new Error('Library tidak menyediakan groupRequestParticipantsList()');
  }
  const requests = await sock.groupRequestParticipantsList(groupJid);
  const list = Array.isArray(requests) ? requests : [];
  const before = queues.get(groupJid)?.length || 0;
  const queue = enqueue(groupJid, list);
  const added = Math.max(0, queue.length - before);
  void runQueue(sock, groupJid, queue);
  return { queued: added, totalPending: list.length };
}

async function handleJoinRequest(sock, update) {
  try {
    const groupJid = update?.id || update?.jid;
    if (typeof groupJid !== 'string' || !groupJid.endsWith('@g.us')) return;
    if (update?.action !== 'created' || !isEnabled(groupJid)) return;
    const participants = Array.isArray(update.participants) ? update.participants : [update.participant].filter(Boolean);
    const queue = enqueue(groupJid, participants);
    await runQueue(sock, groupJid, queue);
  } catch (e) {
    console.log('[autoacc] event error:', String(e?.message || e));
  }
}

module.exports = { syncPending, handleJoinRequest, APPROVAL_DELAY_MS };
