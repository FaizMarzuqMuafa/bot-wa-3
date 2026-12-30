// Launcher Chromium bersama: puppeteer-core + binary yang sudah ada di sistem.
// Urutan pencarian: env CHROME_BIN/PUPPETEER_EXECUTABLE_PATH -> Chromium sistem
// (/usr/bin) -> cache lama puppeteer -> cache unduhan ensure-deps (~/.cache/nero-chrome).
// HTML/template render tidak berubah sama sekali; hanya cara browser dijalankan.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_ARGS = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'];

function* scanBrowser(base, innerPath) {
  try {
    for (const mid of fs.readdirSync(base, { withFileTypes: true })) {
      if (!mid.isDirectory()) continue;
      const full = path.join(base, mid.name, innerPath);
      if (fs.existsSync(full)) yield full;
    }
  } catch {}
}
const HEADLESS_SHELL = 'chrome-headless-shell-linux64/chrome-headless-shell';
const FULL_CHROME = 'chrome-linux64/chrome';

function findChromeExecutable() {
  const home = os.homedir();
  const fixed = [
    process.env.CHROME_BIN,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chrome',
  ].filter(Boolean);
  for (const f of fixed) {
    try { if (fs.existsSync(f)) return f; } catch {}
  }
  const fromCache = [
    ...scanBrowser(path.join(home, '.cache', 'nero-chrome', 'chrome-headless-shell'), HEADLESS_SHELL),
    ...scanBrowser(path.join(home, '.cache', 'puppeteer', 'chrome-headless-shell'), HEADLESS_SHELL),
    ...scanBrowser(path.join(home, '.cache', 'nero-chrome', 'chrome'), FULL_CHROME),
    ...scanBrowser(path.join(home, '.cache', 'puppeteer', 'chrome'), FULL_CHROME),
  ];
  return fromCache[0] || undefined;
}

let browserP = null;
async function launchBrowser(extraArgs = []) {
  if (browserP) {
    try { const b = await browserP; if (b && b.connected) return b; } catch {}
    browserP = null;
  }
  browserP = (async () => {
    const puppeteer = (await import('puppeteer-core')).default;
    const executablePath = findChromeExecutable();
    return puppeteer.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
      args: [...DEFAULT_ARGS, ...extraArgs],
    });
  })();
  browserP.catch(() => { browserP = null; });
  return browserP;
}

module.exports = { launchBrowser, findChromeExecutable, DEFAULT_ARGS };
