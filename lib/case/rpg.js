// Game RPG Dynasty: semua perintah .profile s/d .rebirth (kategori rpg).
// State & engine di lib/rpg.js, data statis di lib/rpg-data.js, kartu di lib/rpg-card.js.
// Ekonomi: wallet (dibawa, bisa dirampok) vs bank (aman). Semua belanja dari wallet.
const config = require('../../config');
const R = require('../rpg');
const D = require('../rpg-data');
const ui = require('../ui');
const card = require('../rpg-card');
const rpgUI = require('../rpg-ui');
const { numberOf } = require('../utils');

const RPG_CMDS = new Set([
  'profile', 'rpg', 'daily', 'weekly', 'monthly', 'adventure', 'dungeon', 'raid',
  'mining', 'fishing', 'hunt', 'plant', 'harvest', 'farm', 'chop', 'cook', 'craft',
  'upgrade', 'equip', 'unequip', 'inventory', 'shop', 'buy', 'sell', 'market',
  'auction', 'trade', 'bank', 'deposit', 'withdraw', 'loan', 'transfer', 'rob',
  'duel', 'arena', 'heal', 'pet', 'adopt', 'feed', 'petfight', 'gacha', 'skill',
  'learn', 'class', 'job', 'work', 'quest', 'achievement', 'guild', 'guildwar',
  'house', 'build', 'marry', 'cerai', 'rank', 'slot', 'casino', 'dice', 'suit',
  'coinflip', 'lottery', 'event', 'reset', 'rebirth',
  'bounty', 'limit', 'buylimit', 'keluarga', 'kencan', 'adopsi', 'nafkah', 'transactions',
]);

const STAMINA_COST = { adventure: 10, dungeon: 15, mining: 10, fishing: 8, hunt: 12, chop: 8, work: 5, raid: 10, petfight: 8, rob: 15, arena: 10 };
const CD = { adventure: 5, mining: 5, fishing: 5, hunt: 8, chop: 5, dungeon: 3, raid: 3, work: 60, arena: 30, petfight: 10, gacha: 2, slot: 2, dice: 2, coinflip: 2, suit: 2, casino: 2 };

const itemName = (id) => (D.ITEMS[id] ? `${D.ITEMS[id].emoji} ${D.ITEMS[id].name}` : id);
const fmt = R.fmt;
const bump = (p, event, n = 1) => R.bump(p, event, n);

module.exports = async (ctx) => {
  const { command } = ctx;
  if (!RPG_CMDS.has(command)) return false;

  const p = R.ensurePlayer(ctx.senderJid, ctx.name, ctx.from);
  const ms = R.regen(p);
  // Semua reply(...) di RPG dikirim sebagai kartu gambar petualangan
  // (fallback ke teks asli kalau render/kirim gambar gagal).
  const rpgCtx = { ...ctx, reply: rpgUI.makeReply(ctx, p) };
  try {
    return await handle(rpgCtx, p, ms);
  } finally {
    R.save();
  }
};

async function handleMain(ctx, p, ms) {
  const { command, args, reply, sock } = ctx;

  // ── helper lokal ──────────────────────────────────────────────────────────
  const cdLeft = (key, sec) => {
    const last = p.cooldowns[key] || 0;
    const left = Math.ceil((last + sec * 1000 - Date.now()) / 1000);
    return left > 0 ? left : 0;
  };
  const stampCd = (key) => { p.cooldowns[key] = Date.now(); };
  const needStam = async (n) => {
    R.regen(p);
    if (p.stamina >= n) { p.stamina -= n; p.stamAt = Date.now(); return true; }
    await reply(`🥱 Stamina tidak cukup (${Math.floor(p.stamina)}/${n}). Makan makanan 🍗 / roti 🍞 atau tunggu regen ya.`);
    return false;
  };
  const lvlNote = (r) => (r && r.leveled ? `\n🎉 *LEVEL UP!* Sekarang Lv ${p.level} (+2 skill point)` : '');
  const expGain = (n) => R.addExp(p, n);
  const targetOf = () => {
    const mentioned = (ctx.mentioned || [])[0];
    if (mentioned) return R.findPlayerKey(mentioned);
    const a0 = args[0] || '';
    if (/^\d{6,16}$/.test(String(a0).replace(/\D/g, ''))) return R.findPlayerKey(String(a0).replace(/\D/g, ''));
    return null;
  };
  const notify = async (jidKey, text) => {
    const tp = R.getPlayer(jidKey);
    if (!tp || !tp.lastFrom) return;
    try { await sock.sendMessage(tp.lastFrom, { text }, ctx.msg ? { quoted: ctx.msg } : undefined); } catch {}
  };
  const parseAmt = (s, fallback) => {
    const n = parseInt(String(s || ''), 10);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  const payWallet = (n, desc = 'Pembelian') => {
    if (p.gold < n) return false;
    p.gold -= n;
    R.logTx(p, 'debit', n, desc);
    return true;
  };

  // cooldown generik untuk aksi berbatas
  if (CD[command]) {
    const left = cdLeft(command, CD[command]);
    if (left > 0) { await reply(`⏱️ Tunggu ${left} detik lagi untuk *${config.prefix}${command}* ya.`); return true; }
  }

  switch (command) {
    // ── PROFIL ──────────────────────────────────────────────────────────────
    case 'profile': {
      const cls = D.CLASSES[p.class]; const job = D.JOBS[p.job];
      let img = null;
      try { img = await card.renderProfileCard(sock, p); } catch {}
      const caption =
        `🏰 *RPG DYNASTY — ${p.name}*${p.title ? ` 🎖️_${p.title}_` : ''}\n` +
        `┃ Level : ${p.level} (EXP ${fmt(p.exp)}/${fmt(R.expNeed(p.level))})${p.rebirth ? ` 🔥Rebirth x${p.rebirth}` : ''}\n` +
        `┃ Class : ${cls ? cls.emoji + ' ' + cls.name : '-'}${job ? ` • ${job.emoji} ${job.name}` : ''}\n` +
        `┃ HP ${Math.floor(p.hp)}/${ms.maxHp} • ⚡ ${Math.floor(p.stamina)}/${ms.maxStam}\n` +
        `┃ 💰 Wallet ${fmt(p.gold)} • 🏦 Bank ${fmt(p.bank)}${p.debt ? ` • 🧾 Hutang ${fmt(p.debt)}` : ''}\n` +
        `┃ ⚔️ATK ${ms.atk} 🛡️DEF ${ms.def} 💥Power ${fmt(ms.power)}\n` +
        `┃ Mode : ${R.modeSummary(p)}\n` +
        `┃ Guild : ${p.guild || '-'} • Pet : ${p.pet ? p.pet.emoji + ' ' + p.pet.name : '-'} • Achievement ${Object.keys(p.achievements).length}/${Object.keys(D.ACHIEVEMENTS).length}`;
      if (img) {
        try {
          await ui.sendInfoCard(sock, ctx.from, ctx.msg, caption, {
            image: img,
            sections: rpgUI.quickSections(),
            listTitle: '🧭 Aksi Cepat',
            quickButtons: rpgUI.quickButtonsFor('profile'),
            footer: `🏰 RPG DYNASTY • ${config.botName}`,
          });
        } catch {
          await sock.sendMessage(ctx.from, { image: img, caption }, config.quotedReply ? { quoted: ctx.msg } : undefined);
        }
      } else await reply(caption);
      return true;
    }
    case 'rpg': {
      const sub = String(args[0] || '').toLowerCase();
      const groupKey = sub ? rpgUI.resolveGroup(sub) : null;
      if (groupKey) await rpgUI.sendFeatureList(ctx, p, groupKey);
      else await rpgUI.sendRpgHub(ctx, p, ms);
      return true;
    }

    // ── HADIAH RUTIN ────────────────────────────────────────────────────────
    case 'daily': case 'weekly': case 'monthly': {
      const today = R.todayWIB();
      const wk = (() => { const d = new Date(); const onejan = new Date(d.getFullYear(), 0, 1); const w = Math.ceil((((d - onejan) / 86400000) + onejan.getDay() + 1) / 7); return `${d.getFullYear()}-W${w}`; })();
      const mo = today.slice(0, 7);
      const field = command === 'daily' ? 'lastDaily' : command === 'weekly' ? 'lastWeekly' : 'lastMonthly';
      const cur = command === 'daily' ? today : command === 'weekly' ? wk : mo;
      if (p[field] === cur) return reply(`🎁 Hadiah *${command}* kamu hari ini sudah diambil. Besok lagi ya!`), true;
      p[field] = cur;
      let gold = command === 'daily' ? 250 + p.level * 25 : command === 'weekly' ? 1500 + p.level * 150 : 8000 + p.level * 1000;
      let exp = command === 'daily' ? 30 : command === 'weekly' ? 150 : 600;
      let extra = '';
      if (command === 'daily') {
        const y = new Date(Date.now() - 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
        p.streak = p.lastDailyPrev === y || p.streak ? (p.streak || 0) + 1 : 1;
        p.lastDailyPrev = today;
        const bonus = Math.min(7, p.streak) * 20;
        gold += bonus; extra = `\n🔥 Streak ${p.streak} hari (+${bonus} gold bonus)`;
      }
      const got = R.earnGold(p, gold);
      const r = expGain(exp);
      let limNote = '';
      if (command === 'daily') {
        p.limitCount = Math.max(0, Number(p.limitCount ?? 25)) + 15;
        limNote = ` • 🎟️ +15 Limit`;
      }
      await reply(`🎁 *Hadiah ${command} diterima!*\n💰 +${fmt(got)} gold • ⭐ +${fmt(r.gained)} EXP${limNote}${lvlNote(r)}${extra}`);
      return true;
    }

    // ── AKSI GATHERING & PETUALANGAN ────────────────────────────────────────
    case 'adventure': {
      if (!(await needStam(STAMINA_COST.adventure))) return true;
      stampCd('adventure');
      const roll = Math.random();
      let text;
      if (roll < 0.45) {
        const mon = R.monsterForFloor(R.rnd(1, 2 + p.level));
        const f = R.fightMonster(p, mon);
        if (f.win) {
          const gold = R.earnGold(p, R.rnd(30, 90) + p.level * 5);
          const r = expGain(Math.round(mon.hp / 2));
          const drops = [];
          if (Math.random() < 0.5) { const id = R.pick(['stone', 'wood', 'hide', 'meat_raw']); R.addItem(p, id, 1); drops.push(itemName(id)); }
          if (Math.random() < 0.12) { R.addItem(p, 'gold_ore', 1); drops.push(itemName('gold_ore')); }
          bump(p, 'win'); bump(p, 'adventure');
          text = `⚔️ Kamu bertemu *${mon.emoji} ${mon.name}* dan MENANG!\n💰 +${fmt(gold)} gold • ⭐ +${fmt(r.gained)} EXP${drops.length ? `\n🎁 Drop: ${drops.join(', ')}` : ''}${lvlNote(r)}\n❤️ HP tersisa ${Math.floor(p.hp)}`;
        } else {
          bump(p, 'adventure');
          text = `💀 Kamu kalah dari *${mon.emoji} ${mon.name}* dan kabur dengan luka!\n❤️ HP ${Math.floor(p.hp)} — pakai *${config.prefix}heal* atau istirahat dulu.`;
        }
      } else if (roll < 0.7) {
        const gold = R.earnGold(p, R.rnd(80, 250));
        const r = expGain(15);
        bump(p, 'adventure');
        text = `🗺️ Petualangan! Kamu menemukan peti harta karun.\n💰 +${fmt(gold)} gold • ⭐ +${fmt(r.gained)} EXP${lvlNote(r)}`;
      } else if (roll < 0.9) {
        const id = R.pick(['pika_snack', 'bread', 'seed_wheat', 'seed_carrot']);
        R.addItem(p, id, 1);
        const r = expGain(10); bump(p, 'adventure');
        text = `🌿 Di jalan kamu menemukan *${itemName(id)}*.\n⭐ +${fmt(r.gained)} EXP${lvlNote(r)}`;
      } else {
        R.hurt(p, R.rnd(5, 15));
        bump(p, 'adventure');
        text = `🪤 JEBAK! Kamu terkena jebakan di hutan.\n❤️ HP sekarang ${Math.floor(p.hp)} — hati-hati ya.`;
      }
      await reply(text);
      return true;
    }

    case 'dungeon': {
      if (args[0] === 'flee') { p.dungeon = null; await reply('🏃 Kamu kabur dari dungeon. Lantai reset ke awal.'); return true; }
      if (!(await needStam(STAMINA_COST.dungeon))) return true;
      stampCd('dungeon');
      if (!p.dungeon) p.dungeon = { floor: 1 };
      const floor = p.dungeon.floor;
      const mon = R.monsterForFloor(floor);
      const f = R.fightMonster(p, mon);
      if (!f.win) {
        p.dungeon = null;
        await reply(`💀 Tumbang di lantai ${floor} oleh *${mon.emoji} ${mon.name}*! Dungeon di-reset. HP ${Math.floor(p.hp)} — *${config.prefix}heal* dulu ya.`);
        return true;
      }
      bump(p, 'win');
      const gold = R.earnGold(p, Math.round(40 * floor * (0.8 + Math.random() * 0.5)));
      const r = expGain(Math.round(mon.hp * 0.7));
      const drops = [];
      if (Math.random() < 0.6) { const id = R.pick(['stone', 'iron_ore', 'hide']); R.addItem(p, id, 1); drops.push(itemName(id)); }
      if (mon.boss) {
        R.addItem(p, 'diamond', 1); R.diamondsSeen(p, 1);
        drops.push(itemName('diamond') + ' (BOSS!)');
      }
      p.dungeon.floor = floor + 1;
      await reply(
        `🏰 *Dungeon lantai ${floor}*\n⚔️ ${mon.emoji} *${mon.name}*${mon.boss ? ' 👑BOSS' : ''} dikalahkan!\n` +
        `💰 +${fmt(gold)} gold • ⭐ +${fmt(r.gained)} EXP${drops.length ? `\n🎁 Drop: ${drops.join(', ')}` : ''}${lvlNote(r)}\n` +
        `➡️ Lantai ${floor + 1} menanti — ketik *${config.prefix}dungeon* lagi, *${config.prefix}dungeon flee* untuk kabur.`
      );
      return true;
    }

    case 'raid': {
      const raid = R.getRaid();
      if (args[0] === 'boss') {
        await reply(`👹 *RAID BOSS*\n${raid.emoji} *${raid.name}*\n❤️ HP ${fmt(Math.max(0, raid.hp))}/${fmt(raid.maxHp)}\nSerang: *${config.prefix}raid* (10 stamina)`);
        return true;
      }
      if (!(await needStam(STAMINA_COST.raid))) return true;
      stampCd('raid');
      const msNow = R.maxStats(p);
      const dmg = Math.max(1, Math.round(msNow.atk * (0.8 + Math.random() * 0.6) - 5));
      raid.hp -= dmg;
      raid.hits[p.jid] = (raid.hits[p.jid] || 0) + dmg;
      const gold = R.earnGold(p, R.rnd(20, 60));
      const r = expGain(20);
      let extra = '';
      if (raid.hp <= 0) {
        const totalDmg = Object.values(raid.hits).reduce((a, b) => a + b, 0) || 1;
        const share = raid.hits[p.jid] / totalDmg;
        const bonus = Math.round(raid.maxHp * 0.05 * share) + 500;
        const got = R.earnGold(p, bonus);
        extra = `\n🏆 *BOSS TUMBANG!* Bonus kontribusimu +${fmt(got)} gold. Boss baru akan muncul.`;
        raid.kills += 1;
        // beri tahu kontributor lain
        for (const [jid] of Object.entries(raid.hits)) {
          if (jid !== p.jid) await notify(jid, `👹 Raid *${raid.name}* tumbang! Terima kasih partisipasinya, hadiah distribusi sudah masuk wallet kamu.`);
        }
        R.getRaid(true);
      }
      R.save();
      const cur = R.getRaid();
      await reply(`⚔️ Kamu menyerang *${cur.emoji} ${cur.name}* sebesar *${fmt(dmg)}* damage!\n💰 +${fmt(gold)} gold • ⭐ +${fmt(r.gained)} EXP${lvlNote(r)}${extra}\n❤️ Sisa HP boss: ${fmt(Math.max(0, cur.hp))}/${fmt(cur.maxHp)}`);
      return true;
    }

    case 'mining': {
      if (!(await needStam(STAMINA_COST.mining))) return true;
      stampCd('mining'); bump(p, 'mine');
      const toolBonus = p.equipment.tool === 'pickaxe' ? 1.3 : 1;
      const jobBonus = p.job === 'miner' ? 1.5 : 1;
      const frenzy = R.eventMod('mining');
      const qStone = Math.max(1, Math.round(R.rnd(2, 4) * toolBonus * jobBonus * frenzy));
      const drops = [`${itemName('stone')} x${qStone}`];
      R.addItem(p, 'stone', qStone);
      let exp = 8;
      if (Math.random() < 0.35 * toolBonus) { const q = R.rnd(1, 2); R.addItem(p, 'iron_ore', q); drops.push(`${itemName('iron_ore')} x${q}`); exp += 6; }
      if (Math.random() < 0.16) { R.addItem(p, 'gold_ore', 1); drops.push(itemName('gold_ore')); exp += 10; }
      if (Math.random() < 0.05 * frenzy) { R.addItem(p, 'diamond', 1); R.diamondsSeen(p, 1); drops.push(itemName('diamond') + ' ✨'); exp += 25; }
      const r = expGain(exp);
      await reply(`⛏️ Kamu menambang dan mendapat:\n${drops.join('\n')}\n⭐ +${fmt(r.gained)} EXP${lvlNote(r)}`);
      return true;
    }

    case 'fishing': {
      if (!(await needStam(STAMINA_COST.fishing))) return true;
      stampCd('fishing'); bump(p, 'fish');
      const rod = p.equipment.tool === 'fishing_rod' ? 1.4 : 1;
      const job = p.job === 'fisher' ? 1.5 : 1;
      const roll = Math.random();
      let text;
      if (roll < 0.12) text = '🎣 Kamu menarik... *sepatu bekas*! 🥿 (tidak dapat apa-apa, tapi tetap pengalaman hidup)';
      else if (roll < 0.2) { const g = R.earnGold(p, R.rnd(30, 120)); text = `🎣 Kamu dapat *peti karam* berisi 💰 +${fmt(g)} gold!`; }
      else {
        const q = Math.max(1, Math.round(R.rnd(1, 3) * rod * job));
        R.addItem(p, 'fish_raw', q);
        text = `🎣 Strike! Dapat ${itemName('fish_raw')} x${q}`;
      }
      const r = expGain(10);
      await reply(`${text}\n⭐ +${fmt(r.gained)} EXP${lvlNote(r)}`);
      return true;
    }

    case 'hunt': {
      if (!(await needStam(STAMINA_COST.hunt))) return true;
      stampCd('hunt'); bump(p, 'hunt');
      const tracker = p.class === 'archer' ? 1 + (p.skills.tracker || 0) * 0.2 : 1;
      const dmgTaken = Math.max(0, R.rnd(0, 12) - Math.floor(ms.def / 4));
      R.hurt(p, dmgTaken);
      const qM = Math.max(1, Math.round(R.rnd(1, 3) * tracker));
      const qH = Math.max(0, Math.round(R.rnd(0, 2) * tracker));
      R.addItem(p, 'meat_raw', qM);
      if (qH) R.addItem(p, 'hide', qH);
      const r = expGain(18);
      await reply(`🏹 Buruanmu menghasilkan:\n${itemName('meat_raw')} x${qM}${qH ? `\n${itemName('hide')} x${qH}` : ''}\n⭐ +${fmt(r.gained)} EXP${lvlNote(r)}${dmgTaken ? `\n💥 Kamu tergores (-${dmgTaken} HP)` : ''}`);
      return true;
    }

    case 'chop': {
      if (!(await needStam(STAMINA_COST.chop))) return true;
      stampCd('chop'); bump(p, 'chop');
      const mult = (p.equipment.tool === 'axe' ? 1.3 : 1) * (p.job === 'lumberjack' ? 1.5 : 1);
      const q = Math.max(1, Math.round(R.rnd(2, 4) * mult));
      R.addItem(p, 'wood', q);
      const r = expGain(8);
      await reply(`🪓 Kamu menebang pohon dan dapat ${itemName('wood')} x${q}.\n⭐ +${fmt(r.gained)} EXP${lvlNote(r)}`);
      return true;
    }

    case 'farm': case 'plant': case 'harvest': {
      const maxPlots = p.buildings.includes('farm_ext') ? 8 : 4;
      if (command === 'plant') {
        let seedId = String(args[0] || '').toLowerCase();
        if (!D.SEEDS.includes(seedId)) seedId = D.SEEDS.find((s) => s.includes(seedId)) || '';
        if (!seedId) return reply(`🌱 Pilih bibit: ${D.SEEDS.map((s) => `${config.prefix}plant ${s}`).join(' • ')}\nKamu punya: ${D.SEEDS.map((s) => `${itemName(s)} ${R.countItem(p, s)}`).join(' • ')}`), true;
        if (R.countItem(p, seedId) < 1) return reply(`💡 Bibit *${itemName(seedId)}* habis. Beli di *${config.prefix}shop*.`), true;
        if (p.farm.length >= maxPlots) return reply(`💡 Ladang penuh (${maxPlots} plot). Panen dulu atau bangun *Lahan Luas* via *${config.prefix}build farm_ext*.`), true;
        R.removeItem(p, seedId, 1);
        p.farm.push({ seed: seedId, crop: D.ITEMS[seedId].crop, plantedAt: Date.now(), readyAt: Date.now() + 60000 });
        await reply(`🌱 Menanam ${itemName(seedId)}… siap panen dalam ~60 detik. Cek: *${config.prefix}farm*`);
        return true;
      }
      if (command === 'harvest') {
        const now = Date.now();
        const ready = p.farm.filter((f) => f.readyAt <= now);
        if (!ready.length) return reply('🌾 Belum ada yang siap panen. Tanam dulu: *' + config.prefix + 'plant seed_wheat*'), true;
        const got = {};
        for (const f of ready) {
          let q = R.rnd(2, 3) + (p.job === 'farmer' ? 1 : 0);
          q = Math.round(q * R.eventMod('harvest'));
          R.addItem(p, f.crop, q); got[f.crop] = (got[f.crop] || 0) + q;
          bump(p, 'harvest');
        }
        p.farm = p.farm.filter((f) => f.readyAt > now);
        const r = expGain(ready.length * 6);
        await reply(`🌾 Panen ${ready.length} plot:\n${Object.entries(got).map(([id, q]) => `${itemName(id)} x${q}`).join('\n')}\n⭐ +${fmt(r.gained)} EXP${lvlNote(r)}`);
        return true;
      }
      // .farm: tampilkan ladang
      if (!p.farm.length) { await reply(`🚜 Ladangmu kosong (maks ${maxPlots} plot).\nTanam: *${config.prefix}plant seed_wheat*`); return true; }
      const now = Date.now();
      const lines = p.farm.map((f, i) => {
        const ready = f.readyAt <= now;
        return `${i + 1}. ${itemName(f.crop)} — ${ready ? '✅ SIAP PANEN' : '⏳ ' + Math.ceil((f.readyAt - now) / 1000) + ' dtk'}`;
      });
      await reply(`🚜 *Ladangmu* (${p.farm.length}/${maxPlots})\n${lines.join('\n')}\nPanen: *${config.prefix}harvest*`);
      return true;
    }

    case 'cook': {
      let foodId = String(args[0] || '').toLowerCase();
      if (!D.COOK[foodId]) foodId = Object.keys(D.COOK).find((k) => k.includes(foodId));
      if (!foodId) return reply(`🍳 Masak apa? Pilihan: ${Object.keys(D.COOK).map((k) => `*${config.prefix}cook ${k}* (${Object.entries(D.COOK[k].mats).map(([m, q]) => `${itemName(m)}x${q}`).join('+')})`).join(' • ')}`), true;
      const rec = D.COOK[foodId];
      for (const [m, q] of Object.entries(rec.mats)) {
        if (R.countItem(p, m) < q) return reply(`💡 Bahan kurang: butuh ${itemName(m)} x${q} (punya ${R.countItem(p, m)}).`), true;
      }
      for (const [m, q] of Object.entries(rec.mats)) R.removeItem(p, m, q);
      R.addItem(p, foodId, 1);
      bump(p, 'cook');
      const r = expGain(8);
      await reply(`🍳 Kamu memasak *${itemName(foodId)}*! Makan kapan saja: *${config.prefix}cook makan ${foodId}* (⚡+${rec.stam} stamina)\n⭐ +${fmt(r.gained)} EXP${lvlNote(r)}`);
      return true;
    }

    case 'craft': {
      let itemId = String(args[0] || '').toLowerCase();
      if (!D.RECIPES[itemId]) itemId = Object.keys(D.RECIPES).find((k) => k.includes(itemId)) || '';
      if (!itemId) return reply(`🔨 Resep: ${Object.entries(D.RECIPES).map(([id, r]) => `\n• *${id}* ${itemName(id)} — ${Object.entries(r.mats).map(([m, q]) => `${itemName(m)}x${q}`).join('+')} + ${fmt(r.gold)}💰`).join('')}`), true;
      const rec = D.RECIPES[itemId];
      const goldCost = p.job === 'blacksmith' ? Math.round(rec.gold * 0.75) : rec.gold;
      for (const [m, q] of Object.entries(rec.mats)) {
        if (R.countItem(p, m) < q) return reply(`💡 Bahan kurang untuk ${itemName(itemId)}: butuh ${itemName(m)} x${q} (punya ${R.countItem(p, m)}). Dapat dari *${config.prefix}mining/hunt/chop*.`), true;
      }
      if (!payWallet(goldCost)) return reply(`💡 Gold kurang: butuh ${fmt(goldCost)} 💰 di wallet (bank tidak terpakai untuk belanja — *${config.prefix}withdraw* dulu).`), true;
      for (const [m, q] of Object.entries(rec.mats)) R.removeItem(p, m, q);
      R.addItem(p, itemId, 1);
      p.stats.craft = (p.stats.craft || 0) + 1;
      const r = expGain(15);
      await reply(`🔨 *${itemName(itemId)}* berhasil dibuat! Pasang: *${config.prefix}equip ${itemId}*\n⭐ +${fmt(r.gained)} EXP${lvlNote(r)}`);
      return true;
    }

    case 'upgrade': {
      let itemId = String(args[0] || '').toLowerCase();
      if (!itemId || !D.ITEMS[itemId]) return reply(`⬆️ Upgrade peralatan (weapon/armor/tool yang dimiliki). Contoh: *${config.prefix}upgrade iron_sword*\nPunya: ${Object.keys(p.inventory).filter((i) => ['weapon', 'armor', 'tool'].includes(D.ITEMS[i].type)).map((i) => `${itemName(i)} +${p.upgrades[i] || 0}`).join(' • ') || '-'}`), true;
      const it = D.ITEMS[itemId];
      if (!['weapon', 'armor', 'tool'].includes(it.type) || R.countItem(p, itemId) < 1) return reply(`💡 Kamu tidak punya *${itemName(itemId)}* yang bisa di-upgrade.`), true;
      const cur = p.upgrades[itemId] || 0;
      if (cur >= 10) return reply(`💡 *${itemName(itemId)}* sudah +10 (maksimum).`), true;
      const cost = 150 * (cur + 1) * (cur + 1);
      if (!payWallet(cost)) return reply(`💡 Butuh ${fmt(cost)} 💰 untuk upgrade ke +${cur + 1}.`), true;
      const chance = Math.max(0.4, 0.85 - cur * 0.05);
      if (Math.random() > chance) { await reply(`💥 Upgrade *${itemName(itemId)}* ke +${cur + 1} GAGAL! ${fmt(cost)} gold hangus, item tetap +${cur}.`); return true; }
      p.upgrades[itemId] = cur + 1;
      await reply(`✨ Upgrade berhasil! *${itemName(itemId)}* sekarang *+${cur + 1}*.`);
      return true;
    }

    case 'equip': case 'unequip': {
      if (command === 'equip') {
        let itemId = String(args[0] || '').toLowerCase();
        if (!itemId) return reply(`🎒 Pakai: *${config.prefix}equip <item>*\nPeralatan di tas: ${Object.keys(p.inventory).filter((i) => ['weapon', 'armor', 'tool'].includes(D.ITEMS[i].type)).map((i) => itemName(i)).join(' • ') || '(kosong — craft dulu)'}`), true;
        const it = D.ITEMS[itemId];
        if (!it || !['weapon', 'armor', 'tool'].includes(it.type)) return reply('💡 Itu bukan peralatan (weapon/armor/tool).'), true;
        if (R.countItem(p, itemId) < 1) return reply(`💡 *${itemName(itemId)}* tidak ada di tas. Beli/craft dulu.`), true;
        p.equipment[it.type] = itemId;
        await reply(`✅ *${itemName(itemId)}* dipasang sebagai ${it.type}${p.upgrades[itemId] ? ' (+' + p.upgrades[itemId] + ')' : ''}.`);
        return true;
      }
      let slot = String(args[0] || '').toLowerCase();
      if (['weapon', 'armor', 'tool'].includes(slot)) p.equipment[slot] = null;
      else if (D.ITEMS[slot]) { for (const s of ['weapon', 'armor', 'tool']) if (p.equipment[s] === slot) p.equipment[s] = null; }
      else return reply(`🎒 Lepas: *${config.prefix}unequip <weapon|armor|tool|namaItem>*`), true;
      await reply('✅ Peralatan dilepas.');
      return true;
    }

    case 'inventory': {
      const entries = Object.entries(p.inventory || {}).filter(([, q]) => Number(q) > 0);
      const lootCounts = {};
      for (const item of (Array.isArray(p.loot) ? p.loot : [])) lootCounts[String(item)] = (lootCounts[String(item)] || 0) + 1;
      const lootEntries = Object.entries(lootCounts);
      if (!entries.length && !lootEntries.length) { await reply('🎒 Tas kosong. Mulai dari *' + config.prefix + 'adventure* / *' + config.prefix + 'mining*.'); return true; }
      const lines = entries.map(([id, q]) => {
        const it = D.ITEMS[id] || { name: id, emoji: '📦', type: 'misc' };
        const eq = ['weapon', 'armor', 'tool'].includes(it.type) && p.equipment[it.type] === id;
        return `• ${itemName(id)} x${q}${eq ? ' *EQUIPPED*' : ''}${p.upgrades[id] ? ' +' + p.upgrades[id] : ''}${it.type === 'food' ? ` (⚡+${it.stam})` : ''}${it.type === 'potion' ? ' (❤️heal)' : ''}`;
      });
      for (const [name, q] of lootEntries) lines.push(`• 📦 ${name} x${q}`);
      await reply(`🎒 *Isi Tas ${p.name}*\n${lines.join('\n')}\n\nPakai makanan: *${config.prefix}cook makan <makanan>* • Potion: *${config.prefix}heal* • Pasang: *${config.prefix}equip <item>*`);
      return true;
    }

    // ── SHOP & MARKET ───────────────────────────────────────────────────────
    case 'shop': {
      const lines = Object.values(Object.entries(D.ITEMS).filter(([, v]) => v.buy > 0)).map(([id, v]) => `• ${itemName(id)} — 💰${fmt(v.buy)}`);
      await reply(`🛒 *TOKO*\nBayar dari wallet (bank tidak terpakai).\n${lines.join('\n')}\n\nBeli: *${config.prefix}buy <item> [qty]* • Jual: *${config.prefix}sell <item> [qty]*`);
      return true;
    }
    case 'buy': case 'sell': {
      let itemId = String(args[0] || '').toLowerCase();
      if (!D.ITEMS[itemId]) itemId = Object.keys(D.ITEMS).find((k) => k.includes(itemId)) || '';
      if (!itemId) return reply(`💡 Contoh: *${config.prefix}${command} potion_hp 2* — lihat *${config.prefix}shop*`), true;
      const qty = Math.max(1, Math.min(999, parseAmt(args[1], 1)));
      const it = D.ITEMS[itemId];
      if (command === 'buy') {
        if (!it.buy) return reply(`🚫 *${itemName(itemId)}* tidak dijual di shop. Dapat dari craft/drop/gacha.`), true;
        let price = it.buy * qty;
        if (p.job === 'merchant') price = Math.round(price * 0.9);
        if (!payWallet(price)) return reply(`💡 Gold wallet kurang: butuh ${fmt(price)} 💰 (punya ${fmt(p.gold)}). Bank tidak terpakai — *${config.prefix}withdraw* dulu.`), true;
        R.addItem(p, itemId, qty);
        await reply(`🛒 Membeli *${itemName(itemId)} x${qty}* seharga ${fmt(price)} 💰.`);
        return true;
      }
      if (R.countItem(p, itemId) < qty) return reply(`💡 Kamu hanya punya ${itemName(itemId)} x${R.countItem(p, itemId)}.`), true;
      const equippedSole = (p.equipment.weapon === itemId || p.equipment.armor === itemId || p.equipment.tool === itemId) && R.countItem(p, itemId) <= qty;
      if (equippedSole) return reply(`💡 *${itemName(itemId)}* sedang terpasang. Lepas dulu: *${config.prefix}unequip ${itemId}*`), true;
      if (!it.sell) return reply(`🚫 *${itemName(itemId)}* tidak bisa dijual.`), true;
      R.removeItem(p, itemId, qty);
      let price = it.sell * qty;
      if (p.job === 'merchant') price = Math.round(price * 1.25);
      const got = R.earnGold(p, price);
      await reply(`🤝 Menjual *${itemName(itemId)} x${qty}* seharga ${fmt(got)} 💰.`);
      return true;
    }

    case 'market': {
      const data = R.data;
      const sub = (args[0] || 'list').toLowerCase();
      if (sub === 'sell') {
        let itemId = String(args[1] || '').toLowerCase();
        if (!D.ITEMS[itemId]) itemId = Object.keys(D.ITEMS).find((k) => k.includes(itemId)) || '';
        const qty = parseAmt(args[2], 0); const price = parseAmt(args[3], 0);
        if (!itemId || !qty || !price) return reply(`🏪 Format: *${config.prefix}market sell <item> <qty> <hargaTotal>*`), true;
        if (R.countItem(p, itemId) < qty) return reply('💡 Item di tas kurang.'), true;
        R.removeItem(p, itemId, qty);
        const id = R.nextId();
        data.listings.push({ id, seller: p.jid, sellerName: p.name, item: itemId, qty, price, at: Date.now() });
        await reply(`🏪 Listing #${id}: *${itemName(itemId)} x${qty}* seharga ${fmt(price)} 💰.\nOrang lain beli: *${config.prefix}market buy ${id}*`);
        return true;
      }
      if (sub === 'buy') {
        const id = parseInt(args[1], 10);
        const idx = data.listings.findIndex((l) => l.id === id);
        if (idx < 0) return reply('💡 Listing tidak ditemukan (mungkin sudah terjual).'), true;
        const l = data.listings[idx];
        if (l.seller === p.jid) return reply('💡 Itu listing kamu sendiri.'), true;
        if (!payWallet(l.price)) return reply(`💡 Gold kurang: butuh ${fmt(l.price)} 💰 di wallet.`), true;
        data.listings.splice(idx, 1);
        R.addItem(p, l.item, l.qty);
        const seller = R.getPlayer(l.seller);
        if (seller) { const fee = Math.round(l.price * 0.95); seller.gold += fee; await notify(l.seller, `🏪 Barangmu *${itemName(l.item)} x${l.qty}* terjual seharga ${fmt(l.price)} 💰 (fee 5%, kamu terima ${fmt(fee)}).`); }
        await reply(`✅ Kamu membeli *${itemName(l.item)} x${l.qty}* seharga ${fmt(l.price)} 💰.`);
        return true;
      }
      if (sub === 'cancel') {
        const id = parseInt(args[1], 10);
        const idx = data.listings.findIndex((l) => l.id === id && l.seller === p.jid);
        if (idx < 0) return reply('💡 Listing milikmu tidak ditemukan.'), true;
        const [l] = data.listings.splice(idx, 1);
        R.addItem(p, l.item, l.qty);
        await reply(`↩️ Listing #${id} dibatalkan, ${itemName(l.item)} x${l.qty} kembali ke tas.`);
        return true;
      }
      if (!data.listings.length) { await reply(`🏪 Market kosong.\nJual barangmu: *${config.prefix}market sell <item> <qty> <harga>*`); return true; }
      await reply(`🏪 *MARKET PEMAIN*\n${data.listings.slice(0, 15).map((l) => `• #${l.id} ${itemName(l.item)} x${l.qty} — ${fmt(l.price)}💰 (${l.sellerName})`).join('\n')}\nBeli: *${config.prefix}market buy <id>*`);
      return true;
    }

    case 'auction': {
      const data = R.data;
      const settle = async () => {
        const now = Date.now();
        for (let i = data.auctions.length - 1; i >= 0; i--) {
          const a = data.auctions[i];
          if (a.endsAt > now) continue;
          data.auctions.splice(i, 1);
          if (!a.highestJid) {
            const s = R.getPlayer(a.seller);
            if (s) { R.addItem(s, a.item, a.qty); await notify(a.seller, `🔨 Lelang ${itemName(a.item)} x${a.qty} berakhir tanpa penawaran — item kembali ke tasmu.`); }
          } else {
            const s = R.getPlayer(a.seller); const w = R.getPlayer(a.highestJid);
            if (s) { const fee = Math.round(a.highest * 0.95); s.gold += fee; await notify(a.seller, `🔨 Lelangmu menang: ${itemName(a.item)} x${a.qty} laku ${fmt(a.highest)} 💰 (fee 5%, terima ${fmt(fee)}).`); }
            if (w) { R.addItem(w, a.item, a.qty); await notify(a.highestJid, `🏆 Kamu memenangkan lelang *${itemName(a.item)} x${a.qty}* seharga ${fmt(a.highest)} 💰!`); }
          }
          R.save();
        }
      };
      await settle();
      const sub = (args[0] || 'list').toLowerCase();
      if (sub === 'create') {
        // .auction create <item> <qty> <hargaAwal>
        let itemId = String(args[1] || '').toLowerCase();
        if (!D.ITEMS[itemId]) itemId = Object.keys(D.ITEMS).find((k) => k.includes(itemId)) || '';
        const qty = parseAmt(args[2], 0); const start = parseAmt(args[3], 0);
        if (!itemId || !qty || !start) return reply(`🔨 Format: *${config.prefix}auction create <item> <qty> <hargaAwal>* (durasi 10 menit)`), true;
        if (R.countItem(p, itemId) < qty) return reply('💡 Item di tas kurang.'), true;
        R.removeItem(p, itemId, qty);
        const id = R.nextId();
        data.auctions.push({ id, seller: p.jid, sellerName: p.name, item: itemId, qty, start, highest: 0, highestJid: null, endsAt: Date.now() + 600000 });
        await reply(`🔨 Lelang #${id} dibuka: *${itemName(itemId)} x${qty}* mulai ${fmt(start)} 💰 (10 menit).\nBid: *${config.prefix}auction bid ${id} <jumlah>*`);
        return true;
      }
      if (sub === 'bid') {
        const id = parseInt(args[1], 10); const amt = parseAmt(args[2], 0);
        const a = data.auctions.find((x) => x.id === id);
        if (!a) return reply('💡 Lelang tidak ditemukan/berakhir.'), true;
        if (a.seller === p.jid) return reply('💡 Tidak bisa bid barang sendiri.'), true;
        const minBid = a.highestJid ? a.highest + Math.max(10, Math.round(a.highest * 0.05)) : a.start;
        if (!amt || amt < minBid) return reply(`💡 Bid minimal ${fmt(minBid)} 💰.`), true;
        if (p.gold < amt) return reply('💡 Gold wallet kurang untuk bid sebesar itu.'), true;
        if (a.highestJid) { const prev = R.getPlayer(a.highestJid); if (prev) prev.gold += a.highest; await notify(a.highestJid, `🔨 Bid kamu di lelang #${id} terlampaui (${fmt(amt)} 💰). Uangmu dikembalikan.`); }
        p.gold -= amt;
        a.highest = amt; a.highestJid = p.jid;
        await reply(`✅ Bid ${fmt(amt)} 💰 masuk untuk lelang #${id} ${itemName(a.item)}.`);
        return true;
      }
      if (!data.auctions.length) { await reply(`🔨 Belum ada lelang aktif.\nBuat: *${config.prefix}auction create <item> <qty> <hargaAwal>*`); return true; }
      await reply(`🔨 *LELANG AKTIF*\n${data.auctions.map((a) => `• #${a.id} ${itemName(a.item)} x${a.qty} — tertinggi ${fmt(a.highest || a.start)}💰 (${a.highestJid ? 'ada penawaran' : 'belum ada'}) • sisa ${Math.max(0, Math.ceil((a.endsAt - Date.now()) / 60000))} mnt`).join('\n')}\nBid: *${config.prefix}auction bid <id> <jumlah>*`);
      return true;
    }

    case 'trade': {
      const data = R.data;
      const sub = (args[0] || '').toLowerCase();
      if (sub === 'accept') {
        const id = parseInt(args[1], 10);
        const t = data.trades[id];
        if (!t || t.expires < Date.now()) { if (t) delete data.trades[id]; return reply('💡 Penawaran trade tidak ditemukan/kedaluwarsa.'), true; }
        if (t.from === p.jid) return reply('💡 Itu tawaranmu sendiri.'), true;
        if (!payWallet(t.price)) return reply(`💡 Gold kurang: butuh ${fmt(t.price)} 💰.`), true;
        delete data.trades[id];
        R.addItem(p, t.item, t.qty);
        const seller = R.getPlayer(t.from);
        if (seller) { const fee = Math.round(t.price * 0.95); seller.gold += fee; await notify(t.from, `🤝 Trade selesai: ${itemName(t.item)} x${t.qty} dibeli ${p.name} seharga ${fmt(t.price)} 💰 (terima ${fmt(fee)}).`); }
        await reply(`🤝 Trade diterima: *${itemName(t.item)} x${t.qty}* seharga ${fmt(t.price)} 💰.`);
        return true;
      }
      if (sub === 'list') {
        const list = Object.values(data.trades).filter((t) => t.expires > Date.now());
        if (!list.length) { await reply('🤝 Belum ada tawaran trade.'); return true; }
        await reply(`🤝 *TAWARAN TRADE*\n${list.map((t) => `• #${t.id} ${itemName(t.item)} x${t.qty} — ${fmt(t.price)}💰`).join('\n')}\nAmbil: *${config.prefix}trade accept <id>*`);
        return true;
      }
      // .trade <item> <qty> <harga>
      {
        let itemId = String(args[0] || '').toLowerCase();
        if (!D.ITEMS[itemId]) itemId = Object.keys(D.ITEMS).find((k) => k.includes(itemId)) || '';
        const qty = parseAmt(args[1], 0); const price = parseAmt(args[2], 0);
        if (!itemId || !qty || !price) return reply(`🤝 Format: *${config.prefix}trade <item> <qty> <harga>*\nLihat: *${config.prefix}trade list* • Ambil: *${config.prefix}trade accept <id>*`), true;
        if (R.countItem(p, itemId) < qty) return reply('💡 Item di tas kurang.'), true;
        R.removeItem(p, itemId, qty);
        const id = R.nextId();
        data.trades[id] = { id, from: p.jid, item: itemId, qty, price, expires: Date.now() + 900000 };
        await reply(`🤝 Tawaran #${id}: *${itemName(itemId)} x${qty}* seharga ${fmt(price)} 💰 (15 menit).\nPemain lain: *${config.prefix}trade accept ${id}*`);
        return true;
      }
    }

    // ── BANK / LOAN / TRANSFER ──────────────────────────────────────────────
    case 'bank': case 'deposit': case 'withdraw': {
      // bunga bank 1%/hari dihitung malas saat akses bank
      const now = Date.now();
      if (!p.bankInterestAt) p.bankInterestAt = now;
      const days = Math.floor((now - p.bankInterestAt) / 86400000);
      if (days > 0 && p.bank > 0) {
        const gain = Math.floor(p.bank * 0.01 * days);
        p.bank += gain; p.bankInterestAt = now - (now - p.bankInterestAt) % 86400000;
        if (gain > 0) await reply(`🏦 Bunga bank masuk: +${fmt(gain)} 💰`);
      }
      const amtAllOrNum = (s) => (String(s || '').toLowerCase() === 'all' ? Infinity : parseAmt(s, 0));
      if (command === 'deposit') {
        let n = amtAllOrNum(args[0]);
        if (!n) return reply(`🏦 Format: *${config.prefix}deposit <jumlah|all>*\nWallet: ${fmt(p.gold)} 💰 • Bank: ${fmt(p.bank)} 💰`), true;
        n = Math.min(n, p.gold);
        if (n < 1) return reply('💡 Wallet kosong, tidak ada yang bisa disimpan.'), true;
        p.gold -= n; p.bank += n;
        await reply(`🏦 Disimpan ${fmt(n)} 💰 ke bank. (Aman dari *${config.prefix}rob*)\nWallet ${fmt(p.gold)} • Bank ${fmt(p.bank)}`);
        return true;
      }
      if (command === 'withdraw') {
        let n = amtAllOrNum(args[0]);
        if (!n) return reply(`🏦 Format: *${config.prefix}withdraw <jumlah|all>*\nWallet: ${fmt(p.gold)} 💰 • Bank: ${fmt(p.bank)} 💰`), true;
        n = Math.min(n, p.bank);
        if (n < 1) return reply('💡 Bank kosong.'), true;
        p.bank -= n; p.gold += n;
        await reply(`🏦 Tarik ${fmt(n)} 💰 dari bank ke wallet.\nWallet ${fmt(p.gold)} • Bank ${fmt(p.bank)}`);
        return true;
      }
      await reply(`🏦 *BANK*\n💰 Wallet (dibawa, bisa dirampok): ${fmt(p.gold)}\n🏦 Bank (AMAN dari rampok): ${fmt(p.bank)}\n🧾 Hutang: ${fmt(p.debt)}\nBunga +1%/hari.\nSimpan: *${config.prefix}deposit <jml|all>* • Tarik: *${config.prefix}withdraw <jml|all>*`);
      return true;
    }

    case 'loan': {
      if ((args[0] || '').toLowerCase() === 'repay') {
        let n = String(args[1] || '').toLowerCase() === 'all' ? p.debt : parseAmt(args[1], 0);
        if (!n || p.debt <= 0) return reply(`🧾 Hutangmu: ${fmt(p.debt)} 💰. Format bayar: *${config.prefix}loan repay <jml|all>*`), true;
        n = Math.min(n, p.debt, p.gold);
        if (n < 1) return reply('💡 Wallet tidak cukup untuk membayar (bank tidak terpakai).'), true;
        p.gold -= n; p.debt -= n;
        await reply(`🧾 Hutang dibayar ${fmt(n)} 💰. Sisa hutang: ${fmt(p.debt)} 💰.`);
        return true;
      }
      const amt = parseAmt(args[0], 0);
      const limit = 5000 + p.level * 1000;
      if (!amt) return reply(`🧾 *Pinjaman*\nHutang sekarang: ${fmt(p.debt)} 💰 (batas ${fmt(limit)})\nPinjam: *${config.prefix}loan <jumlah>* — kembali 120% (bunga 20%).\nBayar: *${config.prefix}loan repay <jml|all>*`), true;
      if (p.debt + Math.round(amt * 1.2) > limit) return reply(`💡 Pinjaman melebihi batas ${fmt(limit)} 💰 (hutangmu ${fmt(p.debt)}).`), true;
      const debtAdd = Math.round(amt * 1.2);
      p.gold += amt; p.debt += debtAdd;
      await reply(`🧾 Pinjaman ${fmt(amt)} 💰 masuk wallet. Hutangmu sekarang ${fmt(p.debt)} 💰 (termasuk bunga 20%).`);
      return true;
    }

    case 'transfer': {
      // .transfer <nomor/mention> <jumlah>  (uang, dari wallet)
      // .transfer item <item> <qty> <nomor>
      if ((args[0] || '').toLowerCase() === 'item') {
        const itemId = String(args[1] || '').toLowerCase();
        const qty = parseAmt(args[2], 0);
        const numArg = String(args[3] || '').replace(/\D/g, '');
        const tk = numArg ? R.findPlayerKey(numArg) : targetOf();
        const tp = tk && R.getPlayer(tk);
        if (!itemId || !D.ITEMS[itemId] || !qty || !tp || tk === p.jid) return reply(`🎁 Format: *${config.prefix}transfer item <item> <qty> <nomor tujuan>*`), true;
        if (R.countItem(p, itemId) < qty) return reply('💡 Item di tas kurang.'), true;
        R.removeItem(p, itemId, qty); R.addItem(tp, itemId, qty);
        await notify(tk, `🎁 ${p.name} mengirimmu *${itemName(itemId)} x${qty}*.`);
        await reply(`🎁 Mengirim *${itemName(itemId)} x${qty}* ke ${tp.name}.`);
        return true;
      }
      const amt = parseAmt(args[1], 0);
      const tk = targetOf();
      const tp = tk && R.getPlayer(tk);
      if (!amt || !tp || tk === p.jid) return reply(`💸 Format: *${config.prefix}transfer <nomor/mention> <jumlah>* (dari wallet, bank tidak ikut).`), true;
      if (!payWallet(amt)) return reply(`💡 Wallet kurang: butuh ${fmt(amt)} 💰.`), true;
      tp.gold += amt;
      await notify(tk, `💸 ${p.name} mentransfer ${fmt(amt)} 💰 ke wallet kamu.`);
      await reply(`💸 Transfer ${fmt(amt)} 💰 ke ${tp.name} berhasil.`);
      return true;
    }

    // ── ROB: hanya wallet yang bisa diambil, bank aman ─────────────────────
    case 'rob': {
      const tk = targetOf();
      const tp = tk && R.getPlayer(tk);
      if (!tp || tk === p.jid) return reply(`🥷 Rampok siapa? Sebut pemain: *${config.prefix}rob <nomor/mention>*`), true;
      if (tp.gold < 1) return reply(`🥷 ${tp.name} wallet-nya kosong — tidak ada yang bisa dirampok. (Bank-nya memang tidak akan pernah bisa dirampok.)`), true;
      const cdKey = 'rob:' + R.num(tk);
      const left = cdLeft(cdKey, 60);
      if (left > 0) return reply(`⏱️ Kamu baru saja menarget ${tp.name}, tunggu ${left} detik lagi.`), true;
      if (!(await needStam(STAMINA_COST.rob))) return true;
      stampCd(cdKey);
      const chance = Math.max(0.25, Math.min(0.85, 0.55 + (ms.power - R.maxStats(tp).power) / 400));
      if (Math.random() < chance) {
        const cap = 5000 + tp.level * 500;
        const stolen = Math.min(tp.gold, Math.max(10, Math.round(tp.gold * (0.15 + Math.random() * 0.25))), cap);
        tp.gold -= stolen; p.gold += stolen;
        p.stats.robWins = (p.stats.robWins || 0) + 1;
        await notify(tk, `🥷 *KAMU DIRAMPOK!* ${p.name} mengambil ${fmt(stolen)} 💰 dari wallet-mu.\n💡 Uang di bank selalu aman — simpan di *${config.prefix}bank*.`);
        await reply(`🥷 *BERHASIL!* Kamu merampok ${fmt(stolen)} 💰 dari wallet ${tp.name}.\n🏦 Ingat: uang bank target tidak pernah bisa diambil — hanya wallet yang kena.`);
      } else {
        const fine = Math.min(p.gold, 200 + p.level * 20);
        p.gold -= fine; tp.gold += fine;
        R.hurt(p, 12);
        tp.stats.robbed = (tp.stats.robbed || 0) + 1;
        await notify(tk, `🛡️ ${p.name} gagal merampokmu dan membayar denda ${fmt(fine)} 💰 kepadamu!`);
        await reply(`🛡️ *GAGAL!* ${tp.name} melawan balik. Kamu membayar denda ${fmt(fine)} 💰 dan kehilangan 12 HP.`);
      }
      return true;
    }

    // ── DUEL & ARENA ────────────────────────────────────────────────────────
    case 'duel': {
      const data = R.data;
      const sub = (args[0] || '').toLowerCase();
      if (sub === 'accept') {
        const ch = Object.values(data.challenges).find((c) => c.to === p.jid && c.expires > Date.now());
        if (!ch) return reply('🥊 Tidak ada tantangan duel untukmu.'), true;
        const from = R.getPlayer(ch.from);
        if (!from) { delete data.challenges[ch.id]; return reply('💡 Penantang tidak ditemukan lagi.'), true; }
        if (from.gold < ch.bet || p.gold < ch.bet) { delete data.challenges[ch.id]; return reply('💡 Gold salah satu pihak tidak cukup — duel dibatalkan.'), true; }
        from.gold -= ch.bet; p.gold -= ch.bet;
        delete data.challenges[ch.id];
        const winA = R.playerVsPlayer(from, p);
        const winner = winA ? from : p; const loser = winA ? p : from;
        winner.gold += ch.bet * 2;
        winner.duelWins = (winner.duelWins || 0) + 1;
        bump(winner, 'win'); R.hurt(loser, 15);
        await notify(ch.from, `🥊 Duel vs ${p.name} (taruhan ${fmt(ch.bet)} 💰): ${winA ? 'KAMU MENANG! +pot' : 'kamu kalah.'}`);
        await reply(`🥊 Duel vs ${from.name} (taruhan ${fmt(ch.bet)} 💰): ${winA ? `kamu kalah. ${from.name} membawa pot ${fmt(ch.bet * 2)} 💰.` : `*KAMU MENANG!* Pot ${fmt(ch.bet * 2)} 💰 masuk wallet.`}`);
        return true;
      }
      if (sub === 'decline' || sub === 'tolak') {
        for (const [id, c] of Object.entries(data.challenges)) if (c.to === p.jid) delete data.challenges[id];
        await reply('🥊 Tantangan duel ditolak.');
        return true;
      }
      const tk = targetOf(); const tp = tk && R.getPlayer(tk);
      const bet = parseAmt(args[1], 100);
      if (!tp || tk === p.jid) return reply(`🥊 Format: *${config.prefix}duel <nomor/mention> <taruhan>*\nLawan harus menerima: *${config.prefix}duel accept*`), true;
      if (p.gold < bet) return reply(`💡 Gold wallet kamu kurang untuk taruhan ${fmt(bet)} 💰.`), true;
      const id = R.nextId();
      data.challenges[id] = { id, from: p.jid, to: tk, bet, expires: Date.now() + 120000 };
      await notify(tk, `🥊 ${p.name} menantangmu duel taruhan ${fmt(bet)} 💰!\nTerima: *${config.prefix}duel accept* • Tolak: *${config.prefix}duel decline*`);
      await reply(`🥊 Tantangan duel ke ${tp.name} terkirim (taruhan ${fmt(bet)} 💰 dari wallet). Menunggu *${config.prefix}duel accept* dari dia.`);
      return true;
    }

    case 'arena': {
      if ((args[0] || '').toLowerCase() === 'fight') {
        if (!(await needStam(STAMINA_COST.arena))) return true;
        stampCd('arena');
        const guardian = { name: 'Penjaga Arena', emoji: '🛡️', hp: Math.round(ms.power * 3), atk: Math.round(ms.atk * 0.9) };
        const f = R.fightMonster(p, guardian);
        if (f.win) {
          p.arenaWins = (p.arenaWins || 0) + 1; p.arenaRating = (p.arenaRating || 1000) + 15;
          bump(p, 'win');
          const gold = R.earnGold(p, 150 + p.level * 20);
          const r = expGain(35);
          await reply(`🏟️ *ARENA MENANG* vs Penjaga Arena!\n💰 +${fmt(gold)} gold • ⭐ +${fmt(r.gained)} EXP${lvlNote(r)}\n📈 Rating ${p.arenaRating}`);
        } else {
          p.arenaRating = Math.max(100, (p.arenaRating || 1000) - 10);
          await reply(`🏟️ Kalah dari Penjaga Arena. Rating ${p.arenaRating} (-10). HP ${Math.floor(p.hp)}`);
        }
        return true;
      }
      const all = Object.values(R.data.players).sort((a, b) => ((b.arenaRating || 1000) + (b.duelWins || 0)) - ((a.arenaRating || 1000) + (a.duelWins || 0)));
      const lines = all.slice(0, 10).map((x, i) => `${i + 1}. ${x.name} — Rating ${x.arenaRating || 1000} • Duel win ${x.duelWins || 0}/${x.arenaWins || 0}`);
      await reply(`🏟️ *ARENA — Peringkat PvP*\n${lines.join('\n') || '(belum ada pemain)'}\n\nLawan Penjaga: *${config.prefix}arena fight* (10 ⚡, cd 30 dtk)`);
      return true;
    }

    // ── HEAL ────────────────────────────────────────────────────────────────
    case 'heal': {
      const itemId = args[0] && D.ITEMS[args[0].toLowerCase()] ? args[0].toLowerCase() : 'potion_hp';
      const it = D.ITEMS[itemId];
      if (!it || it.type !== 'potion') return reply(`🧪 Pakai potion: *${config.prefix}heal* (potion kecil) atau *${config.prefix}heal potion_big*.`), true;
      if (p.hp >= ms.maxHp) return reply('❤️ HP kamu sudah penuh.'), true;
      if (R.countItem(p, itemId) < 1) return reply(`💡 Tidak punya ${itemName(itemId)}. Beli di *${config.prefix}shop* atau craft.`), true;
      R.removeItem(p, itemId, 1);
      R.heal(p, it.heal >= 9999 ? ms.maxHp : it.heal);
      await reply(`🧪 Meminum *${itemName(itemId)}*: HP sekarang ${Math.floor(p.hp)}/${ms.maxHp}.`);
      return true;
    }

    // ── PET ─────────────────────────────────────────────────────────────────
    case 'pet': {
      if (!p.pet) return reply(`🐾 Kamu belum punya peliharaan.\nAdopsi: ${Object.entries(D.PET_TYPES).map(([t, v]) => `*${config.prefix}adopt ${t}* ${v.emoji}${v.name} ${fmt(v.cost)}💰`).join(' • ')}`), true;
      await reply(`🐾 *${p.pet.emoji} ${p.pet.name}* (${D.PET_TYPES[p.pet.type].name})\n⭐ Pet Lv ${p.pet.level} • EXP ${fmt(p.pet.exp)}\n🍖 Kenyang ${Math.floor(p.pet.satiety ?? 80)}%\nBonus: ${D.PET_TYPES[p.pet.type].bonus}\nBeri makan: *${config.prefix}feed* • Tarung: *${config.prefix}petfight*`);
      return true;
    }
    case 'adopt': {
      const type = String(args[0] || '').toLowerCase();
      if (p.pet) return reply(`🐾 Kamu sudah punya *${p.pet.emoji} ${p.pet.name}*. Lepas dulu tidak bisa — sayangilah dia 😊`), true;
      if (!D.PET_TYPES[type]) return reply(`🐾 Pilih peliharaan: ${Object.entries(D.PET_TYPES).map(([t, v]) => `*${config.prefix}adopt ${t}* ${v.emoji}${v.name} ${fmt(v.cost)}💰`).join(' • ')}`), true;
      const cost = D.PET_TYPES[type].cost;
      if (!payWallet(cost)) return reply(`💡 Butuh ${fmt(cost)} 💰 di wallet untuk mengadopsi.`), true;
      p.pet = { type, name: args.slice(1).join(' ').trim().slice(0, 20) || D.PET_TYPES[type].name, emoji: D.PET_TYPES[type].emoji, level: 1, exp: 0, satiety: 80 };
      R.checkAchievements(p);
      await reply(`🐾 *${p.pet.emoji} ${p.pet.name}* resmi jadi peliharaanmu! Bonus: ${D.PET_TYPES[type].bonus}.`);
      return true;
    }
    case 'feed': {
      if (!p.pet) return reply('🐾 Belum punya peliharaan. *' + config.prefix + 'pet* untuk lihat pilihan adopsi.'), true;
      const foodId = D.FOODS.find((f) => R.countItem(p, f) > 0);
      if (!foodId) return reply(`🍖 Tidak ada makanan di tas. Masak/beli dulu: *${config.prefix}cook*, *${config.prefix}shop*`), true;
      R.removeItem(p, foodId, 1);
      p.pet.satiety = Math.min(100, (p.pet.satiety ?? 80) + 40);
      p.pet.exp += 25;
      let note = '';
      while (p.pet.exp >= p.pet.level * 50) { p.pet.exp -= p.pet.level * 50; p.pet.level += 1; note = `\n🎉 ${p.pet.name} naik ke Pet Lv ${p.pet.level}!`; }
      await reply(`🍖 ${p.pet.name} makan *${itemName(foodId)}*. Kenyang ${Math.floor(p.pet.satiety)}% • EXP pet +25${note}`);
      return true;
    }
    case 'petfight': {
      if (!p.pet) return reply('🐾 Belum punya peliharaan untuk bertarung. *' + config.prefix + 'adopt wolf*'), true;
      if (!(await needStam(STAMINA_COST.petfight))) return true;
      stampCd('petfight');
      const wildPower = 6 + p.level * 3 + R.rnd(0, 20);
      const petPower = 10 + p.pet.level * 6 + (p.pet.type === 'dragon' ? 10 : 0);
      if (petPower >= wildPower) {
        p.pet.exp += 30; p.pet.satiety = Math.max(0, (p.pet.satiety ?? 80) - 10);
        const gold = R.earnGold(p, R.rnd(40, 120));
        const r = expGain(15); bump(p, 'win');
        await reply(`🐾 ${p.pet.emoji} ${p.pet.name} MENANG melawan pet liar!\n💰 +${fmt(gold)} gold • ⭐ +${fmt(r.gained)} EXP${lvlNote(r)}`);
      } else {
        p.pet.satiety = Math.max(0, (p.pet.satiety ?? 80) - 20);
        await reply(`🐾 ${p.pet.name} kalah dari pet liar. Beri makan & naikkan levelnya dulu (*${config.prefix}feed*).`);
      }
      return true;
    }

    // ── GACHA / SKILL / CLASS / JOB ─────────────────────────────────────────
    case 'gacha': {
      const COST = 300;
      if (!payWallet(COST)) return reply(`💡 Gacha butuh ${fmt(COST)} 💰 di wallet.`), true;
      stampCd('gacha');
      p.gachaPity = (p.gachaPity || 0) + 1;
      const roll = Math.random();
      let text;
      const grant = (id, q = 1) => { R.addItem(p, id, q); if (id === 'diamond') R.diamondsSeen(p, q); };
      if (p.gachaPity >= 20 || roll < 0.04) {
        p.gachaPity = 0; grant('hero_card'); p.collection.hero_card = (p.collection.hero_card || 0) + 1;
        text = '🃏 *LEGENDARY!* Kamu dapat *Kartu Pahlawan*! Koleksi bertambah.';
      } else if (roll < 0.14) {
        grant('lucky_charm'); p.collection.lucky_charm = (p.collection.lucky_charm || 0) + 1;
        text = '🍀 *RARE!* Kamu dapat *Jimat Keberuntungan*!';
      } else if (roll < 0.3) {
        grant('potion_hp', 2); text = '🧪 Dapat Potion Kecil x2.';
      } else if (roll < 0.55) {
        grant('gold_ore', 2); text = `🟡 Dapat ${itemName('gold_ore')} x2.`;
      } else {
        grant('wood', 3); grant('stone', 2); text = '🪵 Material dasar: Kayu x3, Batu x2.';
      }
      R.checkAchievements(p);
      await reply(`🎰 *GACHA* (-${fmt(COST)} 💰)\n${text}\nPity: ${p.gachaPity}/20`);
      return true;
    }

    case 'skill': {
      const lines = Object.entries(D.SKILLS).map(([id, s]) => {
        const lv = p.skills[id] || 0;
        const allowed = s.class === '*' || s.class === p.class;
        return `${s.emoji} *${s.name}* Lv${lv}/5 ${allowed ? '' : '(butuh class ' + s.class + ')'} — ${s.desc}`;
      });
      await reply(`✨ *SKILL*\nSkill point: *${p.skillPoints || 0}*\n${lines.join('\n')}\n\nBelajar: *${config.prefix}learn <namaSkill>* (1 point per level, maks 5)`);
      return true;
    }
    case 'learn': {
      let sid = String(args[0] || '').toLowerCase();
      if (!D.SKILLS[sid]) sid = Object.keys(D.SKILLS).find((k) => k.includes(sid)) || '';
      if (!sid) return reply(`✨ Pilih skill: ${Object.keys(D.SKILLS).join(', ')} — lihat *${config.prefix}skill*`), true;
      const sk = D.SKILLS[sid];
      if (sk.class !== '*' && sk.class !== p.class) return reply(`💡 Skill *${sk.name}* khusus class ${sk.class}. Pilih class dulu: *${config.prefix}class ${sk.class}*`), true;
      if ((p.skillPoints || 0) < 1) return reply('💡 Skill point habis. Naik level untuk mendapat +2 point.'), true;
      if ((p.skills[sid] || 0) >= 5) return reply('💡 Skill itu sudah maksimal Lv5.'), true;
      p.skills[sid] = (p.skills[sid] || 0) + 1;
      p.skillPoints -= 1;
      await reply(`✨ *${sk.emoji} ${sk.name}* naik ke Lv${p.skills[sid]}! ${sk.desc}.`);
      return true;
    }

    case 'class': {
      const pickCls = String(args[0] || '').toLowerCase();
      if (!D.CLASSES[pickCls]) {
        await rpgUI.sendClassPicker(ctx, p, ms);
        return true;
      }
      if (p.class && p.class !== pickCls) {
        if (!payWallet(1000)) return reply('💡 Ganti karakter butuh 1000 💰 di wallet.'), true;
      }
      p.class = pickCls;
      const c = D.CLASSES[pickCls];
      const clsSkills = Object.entries(D.SKILLS)
        .filter(([, s]) => s.class === pickCls)
        .map(([id, s]) => `${s.emoji} ${id}`).join(', ');
      await reply(`${c.emoji} *Karakter ${c.name} dipilih!*\n${c.desc}\nATK ${c.atk} • DEF ${c.def} • HP ${c.hp} • Stamina ${c.stam}${clsSkills ? `\n✨ Skill karakter: ${clsSkills}` : ''}\nBelajar skill: *${config.prefix}skill*`);
      return true;
    }

    case 'job': {
      const pickJob = String(args[0] || '').toLowerCase();
      if (!D.JOBS[pickJob]) return reply(`💼 *Pilih Pekerjaan*\n${Object.entries(D.JOBS).map(([id, j]) => `• *${config.prefix}job ${id}* ${j.emoji} ${j.name} — ${j.desc}`).join('\n')}\nGanti pekerjaan: 500 💰`), true;
      if (p.job && p.job !== pickJob && !payWallet(500)) return reply('💡 Ganti pekerjaan butuh 500 💰 di wallet.'), true;
      p.job = pickJob;
      await reply(`💼 Pekerjaan: *${D.JOBS[pickJob].emoji} ${D.JOBS[pickJob].name}* — ${D.JOBS[pickJob].desc}`);
      return true;
    }

    case 'work': {
      if (cdLeft('work', CD.work) > 0) { await reply(`⏱️ Kamu masih istirahat kerja, tunggu ${cdLeft('work', CD.work)} detik.`); return true; }
      if (!(await needStam(STAMINA_COST.work))) return true;
      stampCd('work');
      const gold = R.earnGold(p, R.rnd(60, 160) + p.level * 8);
      const r = expGain(10);
      await reply(`💼 Kerja selesai: +${fmt(gold)} 💰 • ⭐ +${fmt(r.gained)} EXP${lvlNote(r)}\n(Cooldown 60 detik)`);
      return true;
    }

    // ── QUEST / ACHIEVEMENT ─────────────────────────────────────────────────
    case 'quest': {
      const q = R.ensureQuests(p);
      if ((args[0] || '').toLowerCase() === 'claim') {
        let gold = 0; let exp = 0; let n = 0;
        for (const item of q.list) {
          if (!item.claimed && item.prog >= item.target) { item.claimed = true; gold += item.gold; exp += item.exp; n += 1; }
        }
        if (!n) return reply('📜 Belum ada quest selesai hari ini. Kerjakan dulu: mining/fishing/hunt/adventure/dll.'), true;
        const got = R.earnGold(p, gold);
        const r = expGain(exp);
        await reply(`📜 *${n} quest diklaim!*\n💰 +${fmt(got)} gold • ⭐ +${fmt(r.gained)} EXP${lvlNote(r)}`);
        return true;
      }
      await reply(`📜 *QUEST HARI INI*\n${q.list.map((item, i) => `${item.claimed ? '✅' : item.prog >= item.target ? '🎁' : '▫️'} ${i + 1}. ${item.text} — ${item.prog}/${item.target} (hadiah ${fmt(item.gold)}💰 + ${fmt(item.exp)}⭐)`).join('\n')}\nKlaim: *${config.prefix}quest claim*`);
      return true;
    }

    case 'achievement': {
      if ((args[0] || '').toLowerCase() === 'set') {
        const want = args.slice(1).join(' ');
        const found = p.titles.find((t) => t.toLowerCase() === want.toLowerCase());
        if (!found) return reply(`🎖️ Gelar tidak dimiliki. Punya: ${p.titles.join(' • ') || '(belum ada)'}`), true;
        p.title = found;
        await reply(`🎖️ Gelar aktif: *${found}*`);
        return true;
      }
      const lines = Object.entries(D.ACHIEVEMENTS).map(([id, a]) => `${p.achievements[id] ? '✅' : '▫️'} ${a.emoji} *${a.name}* — ${a.desc}${p.achievements[id] ? ` (gelar: ${a.title})` : ''}`);
      await reply(`🏆 *ACHIEVEMENT* (${Object.keys(p.achievements).length}/${Object.keys(D.ACHIEVEMENTS).length})\n${lines.join('\n')}\n\nGelar dimiliki: ${p.titles.join(' • ') || '-'}\nPakai gelar: *${config.prefix}achievement set <gelar>*`);
      return true;
    }

    // ── GUILD ───────────────────────────────────────────────────────────────
    case 'guild': {
      const data = R.data;
      const sub = (args[0] || 'info').toLowerCase();
      if (sub === 'create') {
        const name = args.slice(1).join(' ').trim().slice(0, 24);
        if (!name) return reply(`🛡️ Format: *${config.prefix}guild create <nama guild>* (2000 💰)`), true;
        if (p.guild) return reply(`💡 Kamu sudah di guild *${p.guild}*. Keluar dulu: *${config.prefix}guild leave*`), true;
        if (data.guilds[name.toLowerCase()]) return reply('💡 Nama guild sudah dipakai.'), true;
        if (!payWallet(2000)) return reply('💡 Buat guild butuh 2000 💰 di wallet.'), true;
        data.guilds[name.toLowerCase()] = { name, leader: p.jid, members: [p.jid], createdAt: Date.now(), wins: 0, warAt: 0 };
        p.guild = name; p.guildLeader = true;
        R.checkAchievements(p);
        await reply(`🛡️ Guild *${name}* resmi dibuat! Kamu pemimpinnya.\nAjak teman: *${config.prefix}guild join ${name}*`);
        return true;
      }
      if (sub === 'join') {
        const g = data.guilds[(args.slice(1).join(' ') || '').toLowerCase()];
        if (!g) return reply('💡 Guild tidak ditemukan.'), true;
        if (p.guild) return reply(`💡 Kamu sudah di *${p.guild}*. Keluar dulu: *${config.prefix}guild leave*`), true;
        if (g.members.length >= 20) return reply('💡 Guild sudah penuh (20).'), true;
        g.members.push(p.jid); p.guild = g.name;
        await reply(`🛡️ Selamat datang di guild *${g.name}*!`);
        return true;
      }
      if (sub === 'leave') {
        if (!p.guild) return reply('💡 Kamu tidak di guild mana pun.'), true;
        const g = data.guilds[p.guild.toLowerCase()];
        if (g) {
          g.members = g.members.filter((m) => m !== p.jid);
          if (p.guildLeader) { delete data.guilds[p.guild.toLowerCase()]; for (const m of g.members) { const mp = R.getPlayer(m); if (mp) mp.guild = null; } p.guildLeader = false; await reply(`🛡️ Kamu keluar dan guild *${g.name}* dibubarkan (kamu pemimpin).`); }
          else await reply(`🛡️ Keluar dari guild *${g.name}*.`);
        }
        p.guild = null;
        return true;
      }
      // info
      if (!p.guild) return reply(`🛡️ Kamu belum di guild.\nBuat: *${config.prefix}guild create <nama>* (2000💰) • Gabung: *${config.prefix}guild join <nama>*`), true;
      const g = data.guilds[p.guild.toLowerCase()];
      if (!g) { p.guild = null; return reply('🛡️ Guild lamamu sudah tidak ada.'); }
      const memberLines = g.members.slice(0, 20).map((j) => { const mp = R.getPlayer(j); return `• ${mp ? mp.name + ' Lv' + mp.level : j}`; });
      await reply(`🛡️ *GUILD ${g.name}*\nPemimpin: ${(R.getPlayer(g.leader) || {}).name || '-'}\nAnggota (${g.members.length}/20):\n${memberLines.join('\n')}\nPerang: *${config.prefix}guildwar <nama guild musuh>*`);
      return true;
    }

    case 'guildwar': {
      const data = R.data;
      if (!p.guild) return reply('🛡️ Kamu belum di guild. *' + config.prefix + 'guild*'), true;
      const targetName = args.join(' ');
      const enemy = data.guilds[targetName.toLowerCase()];
      const mine = data.guilds[p.guild.toLowerCase()];
      if (!enemy || !mine) return reply(`⚔️ Format: *${config.prefix}guildwar <nama guild musuh>*`), true;
      if (enemy.name.toLowerCase() === mine.name.toLowerCase()) return reply('💡 Tidak bisa perang melawan guild sendiri.'), true;
      if (Date.now() - (mine.warAt || 0) < 600000) return reply('⚔️ Guild-mu masih cooldown perang (10 menit antar guildwar).'), true;
      mine.warAt = Date.now();
      const powerOf = (g) => g.members.reduce((sum, j) => { const mp = R.getPlayer(j); return sum + (mp ? R.maxStats(mp).power : 0); }, 0);
      const myScore = powerOf(mine) * (0.75 + Math.random() * 0.5);
      const enScore = powerOf(enemy) * (0.75 + Math.random() * 0.5);
      const win = myScore >= enScore;
      if (win) mine.wins += 1;
      for (const j of mine.members) {
        const mp = R.getPlayer(j); if (!mp) continue;
        if (win) { mp.gold += 300; R.addExp(mp, 30); }
      }
      await reply(`⚔️ *GUILD WAR*\n${mine.name} (${fmt(myScore)}) vs ${enemy.name} (${fmt(enScore)})\n${win ? '🏆 *MENANG!* Semua anggota +300💰 +30 EXP.' : '💔 Kalah kali ini. Latihan lagi lalu balas!'}`);
      return true;
    }

    // ── RUMAH ───────────────────────────────────────────────────────────────
    case 'house': {
      if ((args[0] || '').toLowerCase() === 'name') {
        const nm = args.slice(1).join(' ').trim().slice(0, 24);
        if (!nm) return reply(`🏠 Format: *${config.prefix}house name <nama rumah>*`), true;
        p.houseName = nm;
        await reply(`🏠 Rumahmu sekarang bernama *${nm}*.`);
        return true;
      }
      const list = p.buildings.length ? p.buildings.map((b) => `${D.BUILDINGS[b].emoji} ${D.BUILDINGS[b].name}`).join(' • ') : '(belum ada bangunan)';
      await reply(`🏠 *RUMAH${p.houseName ? ': ' + p.houseName : ''}*\n${list}\nBonus stamina terpasang dari bangunan tertinggi.\nBangun: *${config.prefix}build <${Object.keys(D.BUILDINGS).join('|')}>*\nGanti nama: *${config.prefix}house name <nama>*`);
      return true;
    }
    case 'build': {
      const id = String(args[0] || '').toLowerCase();
      const b = D.BUILDINGS[id];
      if (!b) return reply(`🏗️ Bangunan: ${Object.entries(D.BUILDINGS).map(([k, v]) => `*${config.prefix}build ${k}* ${v.emoji}${v.name} (${fmt(v.cost)}💰) — ${v.desc}`).join('\n')}`), true;
      if (p.buildings.includes(id)) return reply(`💡 *${b.name}* sudah dibangun. Max stamina sekarang ${ms.maxStam}.`), true;
      for (const [m, q] of Object.entries(b.mats)) {
        if (R.countItem(p, m) < q) return reply(`💡 Bahan kurang: butuh ${itemName(m)} x${q}.`), true;
      }
      if (!payWallet(b.cost)) return reply(`💡 Butuh ${fmt(b.cost)} 💰 di wallet.`), true;
      for (const [m, q] of Object.entries(b.mats)) R.removeItem(p, m, q);
      p.buildings.push(id);
      await reply(`🏗️ *${b.emoji} ${b.name}* selesai dibangun! Bonus: ${b.desc}.`);
      return true;
    }

    // ── MENIKAH ─────────────────────────────────────────────────────────────
    case 'marry': {
      if ((args[0] || '').toLowerCase() === 'accept') {
        const prop = R.data.proposals[p.jid];
        if (!prop || prop.expires < Date.now()) { delete R.data.proposals[p.jid]; return reply('💍 Tidak ada lamaran untukmu.'), true; }
        const from = R.getPlayer(prop.from);
        if (!from) { delete R.data.proposals[p.jid]; return reply('💡 Pelamar tidak ditemukan lagi.'), true; }
        if (p.spouse || from.spouse) { delete R.data.proposals[p.jid]; return reply('💍 Salah satu sudah menikah.'), true; }
        p.spouse = from.jid; from.spouse = p.jid;
        p.family ||= { harmony: 0, children: [], lastDating: 0, marriedAt: 0, parents: [] };
        from.family ||= { harmony: 0, children: [], lastDating: 0, marriedAt: 0, parents: [] };
        p.family.marriedAt = Date.now(); from.family.marriedAt = Date.now();
        p.family.harmony = 0; from.family.harmony = 0;
        delete R.data.proposals[p.jid];
        R.checkAchievements(p); R.checkAchievements(from);
        await notify(prop.from, `💍 ${p.name} MENERIMA lamaranmu! Kalian resmi menikah. Bonus EXP kecil untuk pasangan aktif.`);
        await reply(`💍 Selamat! Kamu dan ${from.name} resmi menikah. (Profil menampilkan status menikah)`);
        return true;
      }
      const tk = targetOf(); const tp = tk && R.getPlayer(tk);
      if (!tp || tk === p.jid) return reply(`💍 Lamar pemain: *${config.prefix}marry <nomor/mention>* — dia balas *${config.prefix}marry accept*`), true;
      if (p.spouse) return reply('💍 Kamu sudah menikah. *' + config.prefix + 'cerai* dulu kalau mau ganti.'), true;
      if (tp.spouse) return reply(`💍 ${tp.name} sudah menikah dengan orang lain.`), true;
      R.data.proposals[tk] = { from: p.jid, at: Date.now(), expires: Date.now() + 300000 };
      await notify(tk, `💍 ${p.name} MELAMARMU! Terima: *${config.prefix}marry accept*`);
      await reply(`💍 Lamaran terkirim ke ${tp.name}. Menunggu *${config.prefix}marry accept*.`);
      return true;
    }
    case 'cerai': {
      if (!p.spouse) return reply('💍 Kamu belum menikah.'), true;
      if (!payWallet(500)) return reply('💡 Cerai butuh denda 500 💰 di wallet.'), true;
      const ex = R.getPlayer(p.spouse);
      const exName = ex ? ex.name : '-';
      if (ex) { ex.spouse = null; }
      p.spouse = null;
      p.family ||= { harmony: 0, children: [], lastDating: 0, marriedAt: 0, parents: [] };
      p.family.marriedAt = 0; p.family.harmony = 0; p.family.children = []; p.family.lastDating = 0;
      if (ex) {
        ex.family ||= { harmony: 0, children: [], lastDating: 0, marriedAt: 0, parents: [] };
        ex.family.marriedAt = 0; ex.family.harmony = 0; ex.family.children = []; ex.family.lastDating = 0;
        await notify(ex.jid, `💔 ${p.name} menceraikanmu.`);
      }
      await reply(`💔 Kamu bercerai dari ${exName}. (Denda 500 💰)`);
      return true;
    }

    // ── RANK ────────────────────────────────────────────────────────────────
    case 'rank': {
      const cat = (args[0] || 'level').toLowerCase();
      const all = Object.values(R.data.players);
      const sorts = {
        level: (x) => x.level * 100000 + x.exp,
        gold: (x) => x.gold + x.bank,
        duel: (x) => (x.duelWins || 0) * 100 + (x.arenaRating || 1000),
        power: (x) => R.maxStats(x).power,
      };
      const key = sorts[cat] ? cat : 'level';
      const top = all.sort((a, b) => sorts[key](b) - sorts[key](a)).slice(0, 10);
      const val = (x) => key === 'level' ? 'Lv ' + x.level : key === 'gold' ? fmt(x.gold + x.bank) + '💰' : key === 'duel' ? (x.arenaRating || 1000) + ' rating' : 'Power ' + fmt(R.maxStats(x).power);
      await reply(`🏆 *LEADERBOARD ${key.toUpperCase()}*\n${top.map((x, i) => `${i + 1}. ${x.name} — ${val(x)}`).join('\n') || '(belum ada pemain)'}\n\nKategori: *${config.prefix}rank level|gold|duel|power*`);
      return true;
    }

    // ── JUDI RINGAN ─────────────────────────────────────────────────────────
    case 'slot': case 'casino': {
      const bet = parseAmt(args[0], 100);
      if (!payWallet(bet)) return reply(`💡 Taruhan slot butuh ${fmt(bet)} 💰 di wallet.`), true;
      stampCd('slot');
      const syms = ['🍒', '🍋', '🍇', '🔔', '💎', '7️⃣'];
      const weights = [30, 28, 22, 12, 6, 2];
      const spin = () => { const t = weights.reduce((a, b) => a + b, 0); let r = Math.random() * t; for (let i = 0; i < syms.length; i++) { r -= weights[i]; if (r <= 0) return syms[i]; } return syms[0]; };
      const r1 = spin(), r2 = spin(), r3 = spin();
      let mult = 0; let note = '';
      if (r1 === r2 && r2 === r3) { mult = r1 === '7️⃣' ? 50 : r1 === '💎' ? 25 : 10; note = '🎉 *JACKPOT TRIPLE!*'; }
      else if (r1 === r2 || r2 === r3 || r1 === r3) { mult = 1.5; note = '✨ Dua sama — sebagian balik modal + untung kecil.'; }
      const win = Math.floor(bet * mult);
      if (win > 0) { p.gold += win; R.bump(p, 'earn', 0); }
      await reply(`🎰 *SLOT* (-${fmt(bet)} 💰)\n[${r1}] [${r2}] [${r3}]\n${note}\n${win > 0 ? `💰 Menang ${fmt(win)} 💰 (x${mult})` : '💸 Zonk. Coba lagi ya.'}`);
      return true;
    }
    case 'dice': {
      const guess = parseAmt(args[0], 0);
      const bet = parseAmt(args[1], 100);
      if (!guess || guess < 1 || guess > 6) return reply(`🎲 Format: *${config.prefix}dice <angka 1-6> [taruhan]* — kena tepat dibayar 4x.`), true;
      if (!payWallet(bet)) return reply(`💡 Taruhan dadu butuh ${fmt(bet)} 💰.`), true;
      stampCd('dice');
      const roll = R.rnd(1, 6);
      if (roll === guess) { p.gold += bet * 4; await reply(`🎲 Dadu menggelinding… *${roll}*!\n🎉 TEPAT! +${fmt(bet * 4)} 💰`); }
      else await reply(`🎲 Dadu menggelinding… *${roll}* (tebakanmu ${guess}). 💸 -${fmt(bet)} 💰`);
      return true;
    }
    case 'coinflip': {
      const side = String(args[0] || '').toLowerCase();
      const bet = parseAmt(args[1], 100);
      if (!['h', 't', 'head', 'tail', 'kepala', 'ekor'].includes(side)) return reply(`🪙 Format: *${config.prefix}coinflip <kepala|ekor> [taruhan]* — menang dibayar 1,9x.`), true;
      if (!payWallet(bet)) return reply(`💡 Taruhan coinflip butuh ${fmt(bet)} 💰.`), true;
      stampCd('coinflip');
      const result = Math.random() < 0.5 ? 'kepala' : 'ekor';
      const winPick = (side === 'h' || side === 'head' || side === 'kepala') ? 'kepala' : 'ekor';
      if (result === winPick) { const win = Math.floor(bet * 1.9); p.gold += win; await reply(`🪙 Koin: *${result.toUpperCase()}*!\n🎉 Menang! +${fmt(win)} 💰`); }
      else await reply(`🪙 Koin: *${result.toUpperCase()}*.\n💸 -${fmt(bet)} 💰`);
      return true;
    }
    case 'suit': {
      const hand = String(args[0] || '').toLowerCase();
      const bet = parseAmt(args[1], 100);
      const map = { batu: 'batu', gunting: 'gunting', kertas: 'kertas', rock: 'batu', scissors: 'gunting', paper: 'kertas' };
      if (!map[hand]) return reply(`✂️ Format: *${config.prefix}suit <batu|gunting|kertas> [taruhan]* — menang 1,8x, seri refund.`), true;
      if (!payWallet(bet)) return reply(`💡 Taruhan suit butuh ${fmt(bet)} 💰.`), true;
      stampCd('suit');
      const botHand = R.pick(['batu', 'gunting', 'kertas']);
      const mine = map[hand];
      const emoji = { batu: '✊', gunting: '✌️', kertas: '✋' };
      let outcome;
      if (mine === botHand) { p.gold += bet; outcome = `🤝 SERI! Taruhan ${fmt(bet)} 💰 dikembalikan.`; }
      else if ((mine === 'batu' && botHand === 'gunting') || (mine === 'gunting' && botHand === 'kertas') || (mine === 'kertas' && botHand === 'batu')) {
        const win = Math.floor(bet * 1.8); p.gold += win; outcome = `🎉 MENANG! +${fmt(win)} 💰`;
      } else outcome = `💸 Kalah. -${fmt(bet)} 💰`;
      await reply(`✂️ *SUIT*\nKamu: ${emoji[mine]} ${mine}\nBot: ${emoji[botHand]} ${botHand}\n${outcome}`);
      return true;
    }

    case 'lottery': {
      const lot = R.getLottery();
      const sub = (args[0] || '').toLowerCase();
      if (sub === 'buy') {
        const qty = Math.max(1, Math.min(20, parseAmt(args[1], 1)));
        const price = 200 * qty;
        if (!payWallet(price)) return reply(`🎟️ Tiket butuh ${fmt(price)} 💰 di wallet.`), true;
        const mine = [];
        for (let i = 0; i < qty; i++) {
          const num = R.rnd(0, 999);
          lot.tickets[p.jid] = lot.tickets[p.jid] || [];
          lot.tickets[p.jid].push(num);
          mine.push(String(num).padStart(3, '0'));
        }
        lot.pool += price;
        await reply(`🎟️ Tiket (#${mine.join(', #')}) dibeli seharga ${fmt(price)} 💰.\n🏆 Pool hari ini: ${fmt(lot.pool)} 💰 — klaim: *${config.prefix}lottery claim*`);
        return true;
      }
      if (sub === 'claim') {
        if (lot.claimed) return reply('🎟️ Jackpot hari ini sudah diklaim. Besok undian baru!'), true;
        const mine = lot.tickets[p.jid] || [];
        if (!mine.includes(lot.winner)) return reply(`🎟️ Belum beruntung. Nomor pemenang hari ini bukan punyamu. Coba lagi besok!`), true;
        lot.claimed = true;
        const jackpot = lot.pool;
        p.gold += jackpot;
        await reply(`🎉 *JACKPOT LOTTERY!* Nomor ${lot.winner}!\n💰 +${fmt(jackpot)} 💰 masuk wallet.`);
        return true;
      }
      const mine = lot.tickets[p.jid] || [];
      await reply(`🎟️ *LOTTERY HARIAN*\n🏆 Pool: ${fmt(lot.pool)} 💰 • Tiket: 200 💰\nTiketmu: ${mine.length ? mine.map((n) => '#' + n).join(' ') : '(belum ada)'}\nBeli: *${config.prefix}lottery buy [qty]* • Klaim: *${config.prefix}lottery claim*`);
      return true;
    }

    case 'event': {
      const ev = R.currentEvent();
      const remain = Math.ceil((3600000 - (Date.now() % 3600000)) / 60000);
      await reply(`🎪 *EVENT AKTIF*\n${ev.emoji} *${ev.name}* — ${ev.desc}\n⏳ Berganti dalam ~${remain} menit.\n\n${D.EVENTS.map((e) => `${e.emoji} ${e.name}: ${e.desc}`).join('\n')}`);
      return true;
    }

    // ── TAMBAHAN RPG (port fitur hsin): beg/bounty/limit/keluarga ──────────
    case 'bounty': {
      const monsters = [
        { name: 'Naga Purba Lembah Kematian', reward: 50000, difficulty: 'S-Rank' },
        { name: 'Raksasa Gunung Es', reward: 35000, difficulty: 'A-Rank' },
        { name: 'Siluman Serigala Berbulu Perak', reward: 20000, difficulty: 'B-Rank' },
        { name: 'Goblin Pencuri Permata', reward: 10000, difficulty: 'C-Rank' },
      ];
      const t = R.pick(monsters);
      return reply(`📜 *PAPAN BURONAN KERAJAAN*\n\nTarget: *${t.name}*\nRank Kesulitan: *${t.difficulty}*\n💰 Hadiah Sayembara: *${fmt(t.reward)} 💰*\n\nKalahkan target melalui *.dungeon*, *.raid*, atau *.adventure*!`), true;
    }

    case 'limit': {
      p.limitCount = Number.isFinite(Number(p.limitCount)) ? Number(p.limitCount) : 25;
      return reply(`🎟️ *LIMIT RPG*\n\n👤 Pemain : ${p.name}\n🎟️ Sisa Limit : *${p.limitCount}*\n\n💡 Cara mendapatkannya:\n• Klaim *.daily* (+15 Limit/hari)\n• Beli paket dengan *.shop* / *.buylimit <id>*\n• Selesaikan *.quest*\n\n_Paket Limit:\n1. Paket Kecil — 10 Limit (1.000 💰)\n2. Paket Sedang — 25 Limit (2.500 💰)\n3. Paket Besar — 50 Limit (5.000 💰)_`), true;
    }

    case 'buylimit': {
      const packages = [
        { id: '1', name: 'Paket Kecil', amount: 10, price: 1000 },
        { id: '2', name: 'Paket Sedang', amount: 25, price: 2500 },
        { id: '3', name: 'Paket Besar', amount: 50, price: 5000 },
      ];
      const pkg = packages.find((x) => x.id === String(args[0] || '').trim());
      if (!pkg) return reply(`💡 Format: *${config.prefix}buylimit <1|2|3>*\n1. Paket Kecil — 10 Limit (1.000 💰)\n2. Paket Sedang — 25 Limit (2.500 💰)\n3. Paket Besar — 50 Limit (5.000 💰)`), true;
      if (p.gold < pkg.price) return reply(`💡 Saldo tidak cukup. Harga *${fmt(pkg.price)} 💰*, saldo kamu *${fmt(p.gold)} 💰*.`), true;
      if (!payWallet(pkg.price, `Beli ${pkg.name}`)) return reply('💡 Saldo tidak cukup.'), true;
      p.limitCount = Math.max(0, Number(p.limitCount ?? 25)) + pkg.amount;
      return reply(`🛍️ *PEMBELIAN BERHASIL*\n\n📦 Paket: ${pkg.name}\n🎟️ Limit masuk: +${pkg.amount}\n💵 Biaya: ${fmt(pkg.price)} 💰\n🎟️ Sisa limit: ${p.limitCount}\n💰 Sisa wallet: ${fmt(p.gold)} 💰`), true;
    }

    case 'keluarga': {
      p.family ||= { harmony: 0, children: [], lastDating: 0, marriedAt: 0, parents: [] };
      const fam = p.family;
      if (!p.spouse) {
        return reply(`💍 *KARTU KELUARGA*\n\nStatus : *Lajang / Belum Menikah*\nTempat huni : *${p.houseName || (p.buildings?.length ? p.buildings[p.buildings.length - 1] : 'Gubuk Sederhana')}*\n\n💡 Lamar pasangan dengan *${config.prefix}marry <nomor/mention>* lalu dia balas *${config.prefix}marry accept*.`), true;
      }
      const sp = R.getPlayer(p.spouse);
      const dur = fam.marriedAt ? R.fmt(Math.max(0, Math.floor((Date.now() - fam.marriedAt) / 86400000))) + ' hari' : '-';
      const harmony = Math.max(0, Math.min(100, Number(fam.harmony) || 0));
      const bar = '█'.repeat(Math.round(harmony / 10)) + '░'.repeat(10 - Math.round(harmony / 10));
      const kids = fam.children || [];
      const kidNames = kids.map((j) => { const k = R.getPlayer(j); return k ? k.name : R.num(j); }).join(', ') || '-';
      return reply(`💍 *KARTU KELUARGA*\n\n• Pasangan : *${sp ? sp.name : R.num(p.spouse)}*\n• Usia pernikahan : *${dur}*\n• Keharmonisan : ❤️ ${bar} ${harmony}%\n• Tempat tinggal : *${p.houseName || (p.buildings?.length ? p.buildings[p.buildings.length - 1] : 'Rumah Sederhana')}*\n• Jumlah anak : *${kids.length}*\n• Anak : ${kidNames}\n\n💡 *${config.prefix}kencan* • *${config.prefix}nafkah <jumlah>* • *${config.prefix}adopsi @user* • *${config.prefix}cerai*`), true;
    }

    case 'kencan': {
      p.family ||= { harmony: 0, children: [], lastDating: 0, marriedAt: 0, parents: [] };
      if (!p.spouse) return reply(`💡 Fitur kencan hanya untuk pasangan yang sudah menikah! Ketik *${config.prefix}keluarga*.`), true;
      const partner = R.getPlayer(p.spouse);
      if (!partner) return reply('😕 Data pasangan tidak ditemukan.'), true;
      const now = Date.now();
      const cooldown = 30 * 60 * 1000;
      if (now - (p.family.lastDating || 0) < cooldown) {
        const sisa = Math.ceil((cooldown - (now - p.family.lastDating)) / 60000);
        return reply(`⏳ Kalian baru saja kencan! Tunggu *${sisa} menit* lagi.`), true;
      }
      const places = [
        { name: 'Pantai Sunset', cost: 1000, harmony: 20, bonus: 3000, exp: 200, desc: 'menikmati pemandangan matahari terbenam' },
        { name: 'Restoran Bintang Lima', cost: 2500, harmony: 25, bonus: 5000, exp: 350, desc: 'makan malam romantis dengan lilin temaram' },
        { name: 'Taman Sakura', cost: 500, harmony: 15, bonus: 2000, exp: 150, desc: 'berjalan santai di bawah bunga sakura' },
        { name: 'Bioskop Premier', cost: 1500, harmony: 20, bonus: 3500, exp: 250, desc: 'menonton film romantis bersama' },
      ];
      const place = R.pick(places);
      if (p.gold < place.cost) return reply(`💡 Uangmu tidak cukup untuk biaya kencan ke *${place.name}* (${fmt(place.cost)} 💰).`), true;
      if (!payWallet(place.cost, `Kencan ${place.name}`)) return reply('💡 Saldo tidak cukup.'), true;
      p.gold += place.bonus; partner.gold += place.bonus;
      R.logTx(p, 'credit', place.bonus, `Hadiah kencan ${place.name}`);
      R.logTx(partner, 'credit', place.bonus, `Hadiah kencan ${place.name}`);
      const r1 = R.addExp(p, place.exp); const r2 = R.addExp(partner, place.exp);
      partner.family ||= { harmony: 0, children: [], lastDating: 0, marriedAt: 0, parents: [] };
      p.family.harmony = Math.min(100, (p.family.harmony || 0) + place.harmony);
      partner.family.harmony = p.family.harmony;
      p.family.lastDating = now; partner.family.lastDating = now;
      await notify(p.spouse, `💞 ${p.name} mengajakmu kencan ke *${place.name}*! Keharmonisan +${place.harmony}%.`);
      return reply(`💞 *KENCAN ROMANTIS*\n\nKamu dan *${partner.name}* berkencan ke *${place.name}* — ${place.desc}.\n\n🎁 Keharmonisan: +${place.harmony}%\n💵 Hadiah: +${fmt(place.bonus)} 💰 masing-masing\n⭐ EXP: +${r1.gained}/${r2.gained}${lvlNote(r1)}`), true;
    }

    case 'adopsi': {
      p.family ||= { harmony: 0, children: [], lastDating: 0, marriedAt: 0, parents: [] };
      if (!p.spouse) return reply(`💡 Hanya pasangan menikah yang bisa mengadopsi anak. Ketik *${config.prefix}keluarga*.`), true;
      const tk = targetOf();
      const child = tk && R.getPlayer(tk);
      if (!child || tk === p.jid || tk === p.spouse) {
        return reply(`💡 Tag atau balas pesan calon anak.\nContoh: *${config.prefix}adopsi @user*`), true;
      }
      const kids = p.family.children || [];
      if (kids.includes(tk)) return reply(`💡 ${child.name} sudah menjadi anak dalam keluargamu.`), true;
      if (kids.length >= 5) return reply('💡 Maksimal 5 anak yang bisa diadopsi.'), true;
      kids.push(tk); p.family.children = kids;
      const partner = R.getPlayer(p.spouse);
      if (partner) { partner.family ||= { harmony: 0, children: [], lastDating: 0, marriedAt: 0, parents: [] }; partner.family.children = kids; }
      child.family ||= { harmony: 0, children: [], lastDating: 0, marriedAt: 0, parents: [] };
      child.family.parents = [p.jid, p.spouse];
      await notify(tk, `👶 Kamu resmi diadopsi oleh ${p.name}${partner ? ' & ' + partner.name : ''}.`);
      return reply(`👶 *ADOPSI BERHASIL*\n\n*${child.name}* resmi menjadi anak dari *${p.name}*${partner ? ` & *${partner.name}*` : ''}.`), true;
    }

    case 'nafkah': {
      p.family ||= { harmony: 0, children: [], lastDating: 0, marriedAt: 0, parents: [] };
      if (!p.spouse) return reply(`💡 Fitur nafkah hanya untuk yang sudah menikah. Ketik *${config.prefix}keluarga*.`), true;
      const partner = R.getPlayer(p.spouse);
      if (!partner) return reply('😕 Data pasangan tidak ditemukan.'), true;
      const amount = parseAmt(args[0], 0);
      if (!amount) return reply(`💡 Format: *${config.prefix}nafkah <jumlah>*\nContoh: *${config.prefix}nafkah 5000*`), true;
      if (p.gold < amount) return reply(`💡 Wallet tidak cukup. Saldo kamu: *${fmt(p.gold)} 💰*.`), true;
      if (!payWallet(amount, `Nafkah untuk ${partner.name}`)) return reply('💡 Wallet tidak cukup.'), true;
      partner.gold += amount;
      R.logTx(partner, 'credit', amount, `Nafkah dari ${p.name}`);
      partner.family ||= { harmony: 0, children: [], lastDating: 0, marriedAt: 0, parents: [] };
      p.family.harmony = Math.min(100, (p.family.harmony || 0) + 15);
      partner.family.harmony = p.family.harmony;
      const r1 = R.addExp(p, 150); const r2 = R.addExp(partner, 150);
      await notify(p.spouse, `❤️ ${p.name} memberimu nafkah *${fmt(amount)} 💰*. Keharmonisan +15%.`);
      return reply(`❤️ *NAFKAH TERKIRIM*\n\nBerhasil memberi *${fmt(amount)} 💰* kepada *${partner.name}*.\n• Keharmonisan: +15%\n• EXP: +${r1.gained}/${r2.gained}`), true;
    }

    case 'transactions': {
      const txs = Array.isArray(p.tx) ? p.tx.slice(-10).reverse() : [];
      if (!txs.length) return reply('📜 Belum ada catatan riwayat transaksi untuk akunmu.'), true;
      const lines = [`📜 *RIWAYAT TRANSAKSI* (10 terakhir)`, ''];
      txs.forEach((t, i) => {
        const icon = t.type === 'credit' ? '🟢 (+)' : '🔴 (-)';
        const time = new Date(t.at || Date.now()).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false });
        lines.push(`${i + 1}. ${icon} *${fmt(t.amount)} 💰* [${time} WIB]`);
        lines.push(`   ↳ _${t.desc || 'Transaksi'}_`);
      });
      return reply(lines.join('\n')), true;
    }

    // ── REBIRTH / RESET ─────────────────────────────────────────────────────
    case 'rebirth': {
      if (p.level < 5) return reply(`🔥 Rebirth butuh Level 5 (kamu Lv ${p.level}). Naikkan level dulu via *${config.prefix}adventure/dungeon*.`), true;
      R.doRebirth(p);
      await reply(`🔥 *REBIRTH SELESAI!* Rebirth ×${p.rebirth}\nLevel & item di-reset, achievement/guild/pet/istri tetap.\nBonus permanen: EXP & gold +${p.rebirth * 10}% selamanya. Mulai lagi dari *${config.prefix}profile*`);
      return true;
    }
    case 'reset': {
      if ((args[0] || '').toLowerCase() !== 'confirm') return reply(`💡 *RESET TOTAL* menghapus profil RPG-mu (level, gold, item, guild, pet) TANPA bonus.\nYakin? Ketik: *${config.prefix}reset confirm*\n(Mau bonus permanen? Pakai *${config.prefix}rebirth* Lv5+)`), true;
      R.hardReset(p.jid);
      await reply('🗑️ Profil RPG dihapus total. Ketik *' + config.prefix + 'profile* untuk mulai dari nol.');
      return true;
    }

    default:
      // .cook makan <makanan> ditangani sebelum switch utama di bawah
      return false;
  }
}

// Makan makanan untuk stamina: .cook makan <foodId> — dicegat sebelum switch
// (command tetap 'cook', args[0]==='makan').
async function handle(ctx, p, ms) {
  if (ctx.command === 'cook' && (ctx.args[0] || '').toLowerCase() === 'makan') {
    return _handleEat(ctx, p);
  }
  return handleMain(ctx, p, ms);
}
async function _handleEat(ctx, p) {
  const { args, reply } = ctx;
  let foodId = String(args[1] || '').toLowerCase();
  const foods = D.FOODS.filter((f) => R.countItem(p, f) > 0);
  if (!D.ITEMS[foodId] || D.ITEMS[foodId].type !== 'food') foodId = foods[0] || '';
  if (!foodId) return reply(`🍗 Tidak ada makanan di tas. Masak dulu: *${config.prefix}cook cooked_meat*`), true;
  R.regen(p);
  const it = D.ITEMS[foodId];
  if (p.stamina >= R.maxStats(p).maxStam) return reply('⚡ Stamina sudah penuh.'), true;
  R.removeItem(p, foodId, 1);
  p.stamina = Math.min(R.maxStats(p).maxStam, p.stamina + (it.stam || 0));
  p.stamAt = Date.now();
  await reply(`🍗 Makan *${itemName(foodId)}*: ⚡ +${it.stam} stamina (sekarang ${Math.floor(p.stamina)}/${R.maxStats(p).maxStam}).`);
  return true;
}

module.exports.RPG_CMDS = RPG_CMDS;
module.exports._handleEat = _handleEat;
