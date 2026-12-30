// Kategori GAME: arcade "Lempar Burung" (full-interaktif di kartu rich) + mini-game cepat.
// .lemparburung mengirim SATU kartu rich berisi game HTML client-side (stage 1-15 +
// tombol + fisika + animasi). Semua gameplay jalan di webview klien, tanpa command lanjutan.
const config = require('../../config');
const bird = require('../game-card');
const catalog = require('../games/catalog');
const render = require('../games/render');
const quizzes = require('../games/quiz');
const tebakCard = require('../tebak-card');
const { numberOf } = require('../utils');

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const ri = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const cap = (s) => { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); };
const Q = (ctx) => (config.quotedReply ? { quoted: ctx.msg } : undefined);

// Section primitif HTML (setara buildHtmlPrimitiveSection() di @japofc/baileys).
function htmlSection(html, trusted = []) {
  return {
    __typename: 'GenAIUnifiedResponseSection',
    view_model: {
      __typename: 'GenAISingleLayoutViewModel',
      primitive: {
        __typename: 'FOAHtmlPrimitiveDemoDONOTUSE',
        trusted_sources: Array.isArray(trusted) ? trusted : [],
        payload: html,
      },
    },
  };
}

// Kirim kartu game interaktif (blok HTML) via AIRich.
async function sendGame(ctx, opts = {}) {
  const AIRich = (globalThis.__BAILEYS__ || {}).AIRich;
  try {
    if (typeof AIRich !== 'function') throw new Error('AIRich tidak tersedia');
    const rich = new AIRich(ctx.sock);
    rich.addSection(htmlSection(bird.birdRichHtml(opts)));
    rich.addText('🎯 *Lempar Burung* — pilih stage 1-15 di bawah, geser dari katapel lalu lepas untuk menembak.');
    rich.addTip('Menang bila semua babi kena sebelum peluru habis.');
    await rich.send(ctx.from, Q(ctx));
  } catch (e) {
    console.log('[game] kartu HTML gagal:', e.message);
    await ctx.reply(`😕 Maaf, belum berhasil kirim kartu game: ${e.message}`);
  }
}

// Kirim HTML apa pun sebagai kartu rich (dipakai semua game katalog).
async function sendRich(ctx, html, trusted, caption) {
  const AIRich = (globalThis.__BAILEYS__ || {}).AIRich;
  if (typeof AIRich !== 'function') throw new Error('AIRich tidak tersedia');
  const rich = new AIRich(ctx.sock);
  rich.addSection(htmlSection(html, trusted));
  if (caption) rich.addText(caption);
  rich.addTip('Main langsung di kartu — tekan *Ulangi* untuk mulai lagi.');
  await rich.send(ctx.from, Q(ctx));
}

async function playGame(ctx, g) {
  try {
    if (g.type === 'board') {
      const html = render.renderBoard(g.impl, g.name, g.emoji);
      await sendRich(ctx, html, [], `${g.emoji} *${g.name}*`);
    } else if (g.type === 'quiz') {
      const data = await quizzes[g.impl]();
      if (!data || !data.questions || !data.questions.length) throw new Error('soal kosong');
      const html = render.renderQuiz(data);
      await sendRich(ctx, html, data.trusted || [], `${data.emoji} *${data.title}*`);
    } else {
      throw new Error('tipe game tidak dikenal');
    }
  } catch (e) {
    console.log('[game] play ' + g.cmd + ' gagal:', e.message);
    await ctx.reply(`😕 Maaf, belum berhasil memuat *${g.name}*: ${e.message}`);
  }
}

// ── Tebak Angka: solo di kartu (airich); multiplayer grup lewat command ─────
const TB_TTL = 10 * 60 * 1000;
const tbMulti = new Map();  // from(grup) -> state
const fmtNum = (n) => Number(n).toLocaleString('id-ID');

function tbMultiGuess(ctx, st, n) {
  if (n < st.min || n > st.max) return ctx.reply(`Angka harus di antara *${st.min}* dan *${st.max}*.`);
  st.used += 1; st.at = Date.now();
  const who = numberOf(ctx.senderJid);
  if (n === st.target) {
    tbMulti.delete(ctx.from);
    return ctx.reply(`🎉 *${who}* menebak benar!\nAngka rahasianya *${fmtNum(st.target)}* (${st.used} tebakan total).\nKirim *.tebak multi* untuk ronde baru.`);
  }
  tbMulti.set(ctx.from, st);
  const hint = n < st.target ? `Terlalu kecil! Angkanya lebih besar dari ${fmtNum(n)}.` : `Terlalu besar! Angkanya lebih kecil dari ${fmtNum(n)}.`;
  return ctx.reply(`${hint}\n_${who}_ menebak ${fmtNum(n)}.`);
}

// (mini-game dadu/slot/koin/suit dihapus)

module.exports = async (ctx) => {
  const { command, args } = ctx;

  const cg = catalog.BY_CMD[command];
  if (cg) { await playGame(ctx, cg); return true; }

  switch (command) {
    case 'lemparburung': {
      const stage = clamp(parseInt(args.find((a) => /^\d+$/.test(a)) || '1', 10) || 1, 1, bird.STAGE_COUNT);
      await sendGame(ctx, { stage });
      return true;
    }

    case 'tebak': {
      const a0 = (args[0] || '').toLowerCase();
      if (a0 === 'multi') {
        if (!ctx.isGroup) return ctx.reply('Mode *multi* hanya bisa di grup.'), true;
        tbMulti.set(ctx.from, { min: 1, max: 100, target: ri(1, 100), used: 0, at: Date.now(), starter: ctx.senderJid });
        return ctx.reply('🎲 *Tebak Angka — Multiplayer*\nRentang 1–100. Siapa paling cepat menebak, dia menang!\n\nBalas *.tebak <angka>*'), true;
      }
      if (['stop', 'nyerah', 'batal'].includes(a0)) {
        tbMulti.delete(ctx.from);
        return ctx.reply('🛑 Game *Tebak Angka* dihentikan.'), true;
      }
      if (ctx.isGroup && tbMulti.has(ctx.from)) {
        const ms = tbMulti.get(ctx.from);
        if (Date.now() - ms.at > TB_TTL) tbMulti.delete(ctx.from);
        else if (Number.isInteger(parseInt(a0, 10))) return (await tbMultiGuess(ctx, ms, parseInt(a0, 10))), true;
      }
      await sendRich(ctx, tebakCard.tebakRichHtml(), [], '🎯 *Tebak Angka* — main langsung di kartu: pilih mode, tekan angka, lalu Tebak.');
      return true;
    }

    default:
      return false;
  }
};