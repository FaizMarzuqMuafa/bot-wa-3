// Restart bot: spawn proses baru (detached, mewarisi fd log nohup) lalu exit proses lama.
// Dipakai .restart dan setelah .deletecommand berhasil.
const { spawn } = require('node:child_process');
const sessions = require('./sessions');

function flushAndRespawn(delayMs = 600) {
  sessions.flushSaves();
  setTimeout(() => {
    try {
      const child = spawn(process.execPath, process.argv.slice(1), {
        cwd: process.cwd(),
        detached: true,
        stdio: 'inherit',
        env: process.env,
      });
      child.unref();
    } catch {}
    process.exit(0);
  }, delayMs);
}

async function restartBot(reply, note) {
  if (reply) { try { await reply(note || '🔄 *Restarting bot…*'); } catch {} }
  flushAndRespawn(700);
}

module.exports = { restartBot, flushAndRespawn };
