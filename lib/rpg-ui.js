// UI interaktif RPG Dynasty:
// - Hub menu (.rpg / .menu rpg): gambar banner + single_select aksi & karakter + quick reply.
// - Pemilih karakter (.class / .karakter): kartu gambar 8 karakter + select.
// - Semua balasan aksi RPG dikirim sebagai kartu GAMBAR petualangan (bukan teks polos).
const config = require('../config');
const R = require('./rpg');
const D = require('./rpg-data');
const ui = require('./ui');
const card = require('./rpg-card');
const { ALL_CATEGORIES, CATEGORIES, ALIASES } = require('./menu');
const VXK_LIST = require('./vxk-list.json');

const P = () => config.prefix;
const clsOf = (p) => D.CLASSES[p.class] || null;

// ── Indeks seluruh fitur RPG (native + vxk) — tidak ada yang dipotong ───────
let _rpgIndex = null;
function rpgIndex() {
  if (_rpgIndex) return _rpgIndex;
  const all = (ALL_CATEGORIES.rpg?.cmds || []).map(([n, d]) => [String(n).toLowerCase(), String(d || '')]);
  const allMap = new Map(all);
  const neroCmds = new Set();
  for (const cat of Object.values(CATEGORIES)) for (const [cmd] of cat.cmds || []) neroCmds.add(String(cmd).toLowerCase());
  for (const [a, b] of Object.entries(ALIASES)) { neroCmds.add(String(a).toLowerCase()); neroCmds.add(String(b).toLowerCase()); }
  const groups = {};
  const seenVxk = new Set();
  for (const [rel, cmds, cat] of VXK_LIST) {
    if (String(cat).toLowerCase() !== 'rpg') continue;
    const g = String(rel).split('/')[0];
    for (const c of cmds || []) {
      const k = String(c).toLowerCase();
      if (!allMap.has(k) || neroCmds.has(k) || neroCmds.has(k.replace(/\s+/g, '')) || seenVxk.has(k)) continue;
      seenVxk.add(k);
      (groups[g] ||= []).push([k, allMap.get(k)]);
    }
  }
  const native = all.filter(([k]) => !seenVxk.has(k));
  _rpgIndex = { all, allMap, groups, native, vxkCount: seenVxk.size };
  return _rpgIndex;
}

const GROUP_META = {
  inti: { title: 'RPG INTI', icon: '🎮' },
  vxk: { title: 'PETUALANGAN LAINNYA', icon: '🧩' },
  clan: { title: 'CLAN', icon: '🏯' },
  koboy: { title: 'KOBOY', icon: '🤠' },
  ninja: { title: 'NINJA', icon: '🥷' },
  tycoon: { title: 'TYCOON', icon: '🏭' },
  zombie: { title: 'ZOMBIE', icon: '🧟' },
  relationship: { title: 'COUPLE & RELASI', icon: '💕' },
};
function resolveGroup(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (!s) return null;
  if (['all', 'semua', 'list', 'daftar'].includes(s)) return 'all';
  if (['inti', 'native', 'nero'].includes(s)) return 'inti';
  if (['vxk', 'lainnya', 'other', 'petualangan', 'rpg-vxk', 'judi', 'saham', 'cafe'].includes(s)) return 'vxk';
  if (['couple', 'pasangan', 'relasi', 'relationship'].includes(s)) return 'relationship';
  if (['ekonomi', 'economy'].includes(s)) return 'economy';
  const idx = rpgIndex();
  if (s === 'clan' || s === 'koboy' || s === 'ninja' || s === 'tycoon' || s === 'zombie') return idx.groups[s] ? s : null;
  if (idx.groups[s]) return s;
  return null;
}
function groupCommands(key) {
  const idx = rpgIndex();
  if (key === 'all') {
    const order = ['rpg', 'clan', 'koboy', 'ninja', 'tycoon', 'zombie', 'relationship', 'economy'];
    const vxk = order.flatMap((g) => idx.groups[g] || []);
    return { key: 'all', title: 'SEMUA FITUR RPG', icon: '📜', items: [...idx.native, ...vxk] };
  }
  if (key === 'inti') return { key, title: GROUP_META.inti.title, icon: GROUP_META.inti.icon, items: idx.native };
  if (key === 'vxk') {
    const items = [...(idx.groups.rpg || []), ...(idx.groups.economy || [])];
    return { key, title: GROUP_META.vxk.title, icon: GROUP_META.vxk.icon, items };
  }
  const meta = GROUP_META[key] || { title: String(key).toUpperCase(), icon: '🧩' };
  return { key, title: meta.title, icon: meta.icon, items: idx.groups[key] || [] };
}

// Baris grup untuk hub (semua fitur dikelompokkan, tanpa label terpisah).
function featureGroupRows() {
  const px = P();
  const idx = rpgIndex();
  const cnt = (k) => (idx.groups[k] || []).length;
  const others = cnt('rpg') + cnt('economy');
  return [
    { title: `📜 Semua Fitur (${idx.all.length})`, description: 'Daftar lengkap semua perintah RPG', id: `${px}rpg all` },
    { title: `🏯 Clan (${cnt('clan')})`, description: 'clan-create, clan-join, clan-war, dll', id: `${px}rpg clan` },
    { title: `🤠 Koboy (${cnt('koboy')})`, description: 'koboy-daftar, koboy-kerja, koboy-rampok, dll', id: `${px}rpg koboy` },
    { title: `🥷 Ninja (${cnt('ninja')})`, description: 'ninja-daftar, ninja-misi, ninja-duel, dll', id: `${px}rpg ninja` },
    { title: `🏭 Tycoon (${cnt('tycoon')})`, description: 'tycoon-daftar, tycoon-produksi, tycoon-ipo, dll', id: `${px}rpg tycoon` },
    { title: `🧟 Zombie (${cnt('zombie')})`, description: 'zombie-daftar, zombie-jelajah, zombie-lawan, dll', id: `${px}rpg zombie` },
    { title: `💕 Couple & Relasi (${cnt('relationship')})`, description: 'couple-card, couple-date, lamar, dll', id: `${px}rpg relationship` },
    { title: `🧩 Petualangan Lainnya (${others})`, description: 'Boss, dungeon, saham, cafe, dan fitur RPG lainnya', id: `${px}rpg lainnya` },
  ].filter((r) => !/\((0)\)/.test(r.title));
}

const CMD_META = {
  adventure: ['PETUALANGAN', '⚔️', 'adventure'],
  dungeon: ['DUNGEON', '🏰', 'dungeon'],
  raid: ['RAID BOSS', '👹', 'raid'],
  mining: ['TAMBANG', '⛏️', 'mine'],
  fishing: ['MEMANCING', '🎣', 'water'],
  hunt: ['BERBURU', '🏹', 'nature'],
  chop: ['MENEBANG', '🪓', 'nature'],
  farm: ['BERTANI', '🌾', 'nature'],
  plant: ['BERTANI', '🌱', 'nature'],
  harvest: ['PANEN', '🌾', 'nature'],
  cook: ['MEMASAK', '🍳', 'reward'],
  craft: ['MERACIK', '🛠️', 'mine'],
  upgrade: ['PERALATAN', '⚒️', 'mine'],
  equip: ['PERALATAN', '⚒️', 'mine'],
  unequip: ['PERALATAN', '⚒️', 'mine'],
  inventory: ['TAS', '🎒', 'adventure'],
  shop: ['TOKO', '🛒', 'reward'],
  buy: ['JUAL BELI', '🛒', 'reward'],
  sell: ['JUAL BELI', '🛒', 'reward'],
  market: ['PASAR', '🏪', 'reward'],
  auction: ['LELANG', '🔨', 'reward'],
  trade: ['TUKAR', '🤝', 'reward'],
  bank: ['BANK', '🏦', 'reward'],
  deposit: ['BANK', '🏦', 'reward'],
  withdraw: ['BANK', '🏦', 'reward'],
  loan: ['PINJAMAN', '🧾', 'reward'],
  transfer: ['TRANSFER', '💸', 'reward'],
  rob: ['RAMPOK', '🦹', 'battle'],
  duel: ['DUEL', '⚔️', 'battle'],
  arena: ['ARENA', '🏟️', 'battle'],
  heal: ['PEMULIHAN', '🩹', 'nature'],
  pet: ['PELIHARAAN', '🐾', 'nature'],
  adopt: ['ADOPSI', '🐾', 'nature'],
  feed: ['PELIHARAAN', '🍖', 'nature'],
  petfight: ['ADU PET', '🐾', 'battle'],
  gacha: ['GACHA', '🎰', 'reward'],
  skill: ['SKILL', '✨', 'dungeon'],
  learn: ['SKILL', '✨', 'dungeon'],
  class: ['KARAKTER', '🎭', 'adventure'],
  job: ['PEKERJAAN', '💼', 'reward'],
  work: ['KERJA', '💼', 'reward'],
  quest: ['MISI HARIAN', '📜', 'adventure'],
  achievement: ['PENCAPAIAN', '🏅', 'reward'],
  guild: ['GUILD', '🛡️', 'battle'],
  guildwar: ['GUILD WAR', '🛡️', 'battle'],
  house: ['RUMAH', '🏠', 'nature'],
  build: ['BANGUN', '🏠', 'nature'],
  marry: ['PERNIKAHAN', '💍', 'reward'],
  cerai: ['PERNIKAHAN', '💔', 'battle'],
  rank: ['PERINGKAT', '🏆', 'reward'],
  slot: ['JUDI', '🎰', 'reward'],
  casino: ['KASINO', '🎰', 'reward'],
  dice: ['DADU', '🎲', 'reward'],
  suit: ['SUIT', '✊', 'reward'],
  coinflip: ['KOIN', '🪙', 'reward'],
  lottery: ['LOTRE', '🎟️', 'reward'],
  event: ['EVENT', '🎉', 'reward'],
  bounty: ['BURONAN', '🎯', 'battle'],
  limit: ['LIMIT', '🎟️', 'adventure'],
  buylimit: ['LIMIT', '🎟️', 'adventure'],
  keluarga: ['KELUARGA', '👨‍👩‍👧', 'reward'],
  kencan: ['KENCAN', '💞', 'reward'],
  adopsi: ['ADOPSI ANAK', '👶', 'reward'],
  nafkah: ['NAFKAH', '💸', 'reward'],
  transactions: ['TRANSAKSI', '📒', 'reward'],
  rebirth: ['REBIRTH', '🔥', 'battle'],
  reset: ['RESET', '🗑️', 'battle'],
  daily: ['HADIAH HARIAN', '🎁', 'reward'],
  weekly: ['HADIAH MINGGUAN', '🎁', 'reward'],
  monthly: ['HADIAH BULANAN', '🎁', 'reward'],
};

function classRows(p) {
  return Object.entries(D.CLASSES).map(([id, c]) => ({
    title: `${c.emoji} ${c.name}${p.class === id ? ' ✓' : ''}`,
    description: `ATK ${c.atk} • DEF ${c.def} • HP ${c.hp} • Stam ${c.stam} — ${c.desc}`.slice(0, 96),
    id: `${P()}class ${id}`,
  }));
}

function hubSections(p) {
  const px = P();
  const row = (title, description, cmd) => ({ title, description, id: `${px}${cmd}` });
  return [
    {
      title: '⚔️ PETUALANGAN',
      rows: [
        row('Jelajah (Adventure)', 'Cari EXP, gold & item acak — 10 stamina', 'adventure'),
        row('Dungeon', 'Naik lantai lawan monster sampai boss', 'dungeon'),
        row('Raid Boss Dunia', 'Serang boss raksasa bareng pemain lain', 'raid'),
        row('Mining', 'Tambang batu, besi, emas & berlian', 'mining'),
        row('Fishing', 'Mancing ikan & peti harta karun', 'fishing'),
        row('Hunt', 'Berburu daging & kulit hewan', 'hunt'),
        row('Farm', 'Ladang: tanam bibit & panen', 'farm'),
        row('Chop', 'Tebang pohon cari kayu', 'chop'),
      ],
    },
    {
      title: '🎭 KARAKTER',
      rows: classRows(p),
    },
    {
      title: '📈 PROGRESI',
      rows: [
        row('Profile', 'Kartu petualang: level, class, saldo & skill', 'profile'),
        row('Pilih Karakter', 'Buka kartu pilihan karakter (golem, titan, dll)', 'class'),
        row('Skill', 'Lihat & pelajari skill karakter', 'skill'),
        row('Job', 'Pilih pekerjaan (miner, petani, dll)', 'job'),
        row('Quest Harian', 'Misi harian + klaim hadiah', 'quest'),
        row('Achievement', 'Pencapaian & gelar', 'achievement'),
        row('Rebirth', 'Reset level dengan bonus permanen', 'rebirth'),
      ],
    },
    {
      title: '💰 EKONOMI & SOSIAL',
      rows: [
        row('Daily', 'Hadiah harian + streak', 'daily'),
        row('Weekly', 'Hadiah mingguan', 'weekly'),
        row('Monthly', 'Hadiah bulanan', 'monthly'),
        row('Bank', 'Saldo bank aman dari rampok', 'bank'),
        row('Shop', 'Toko item: senjata, armor, potion', 'shop'),
        row('Inventory', 'Isi tas & equipment', 'inventory'),
        row('Market', 'Jual/beli item antar pemain', 'market'),
        row('Pet', 'Lihat & rawat peliharaan', 'pet'),
        row('Duel', 'PvP taruhan wallet', 'duel'),
        row('Arena', 'Lawan penjaga arena', 'arena'),
        row('Guild', 'Guild & perang guild', 'guild'),
        row('Rank', 'Peringkat petualang', 'rank'),
      ],
    },
    {
      title: '🧩 FITUR RPG LAINNYA',
      rows: featureGroupRows(),
    },
  ];
}

// Select ringkas untuk balasan aksi (biar tiap balasan tetap interaktif).
function quickSections() {
  const px = P();
  const row = (title, description, cmd) => ({ title, description, id: `${px}${cmd}` });
  return [{
    title: '🧭 AKSI CEPAT',
    rows: [
      row('⚔️ Adventure', 'Jelajah cari EXP & item', 'adventure'),
      row('🏰 Dungeon', 'Lawan monster & boss', 'dungeon'),
      row('👹 Raid Boss', 'Serang boss dunia', 'raid'),
      row('🩹 Heal', 'Pakai potion pulihkan HP', 'heal'),
      row('🎭 Karakter', 'Ganti karakter (Golem, Titan, dll)', 'class'),
      row('👤 Profile', 'Kartu petualang', 'profile'),
      row('🛒 Shop', 'Toko item', 'shop'),
      row('🎁 Daily', 'Hadiah harian', 'daily'),
      row('🏠 Menu RPG', 'Hub RPG lengkap', 'menu rpg'),
      row(`📜 Semua Fitur (${rpgIndex().all.length})`, 'Daftar lengkap semua perintah RPG', 'rpg all'),
    ],
  }];
}

const REPEATABLE = new Set(['adventure', 'dungeon', 'raid', 'mining', 'fishing', 'hunt', 'chop', 'farm', 'work', 'petfight', 'gacha']);
function quickButtonsFor(cmd) {
  const px = P();
  const meta = CMD_META[cmd] || CMD_META.adventure;
  const first = REPEATABLE.has(cmd)
    ? { id: `${px}${cmd}`, text: `${meta[1]} Lagi` }
    : { id: `${px}adventure`, text: '⚔️ Adventure' };
  return [
    first,
    { id: `${px}profile`, text: '👤 Profil' },
    { id: `${px}menu rpg`, text: '🏠 Menu RPG' },
  ];
}

function hubCaption(p, ms) {
  const cls = clsOf(p);
  const job = D.JOBS[p.job];
  return [
    `🏰 *RPG DYNASTY — ${p.name || 'Petualang'}*`,
    `${cls ? `${cls.emoji} ${cls.name}` : 'Belum pilih karakter'} • Lv ${p.level}${job ? ` • ${job.emoji} ${job.name}` : ''}${p.rebirth ? ` • 🔥 Rebirth ×${p.rebirth}` : ''}`,
    `❤️ HP ${Math.floor(p.hp)}/${ms.maxHp} • ⚡ Stamina ${Math.floor(p.stamina)}/${ms.maxStam}`,
    `💰 Wallet ${R.fmt(p.gold)} • 🏦 Bank ${R.fmt(p.bank)} • 💥 Power ${R.fmt(ms.power)}`,
    `⚔️ ATK ${ms.atk} • 🛡️ DEF ${ms.def}`,
    `📦 Fitur RPG: ${rpgIndex().all.length} perintah aktif — satu RPG terpadu`,
    '',
    `_Pilih aksi di tombol bawah — semua aksi dibalas kartu gambar petualangan._`,
  ].join('\n');
}

function hubFallbackText(p, ms) {
  const px = P();
  return `${hubCaption(p, ms)}\n\n` +
    `⚔️ *Aksi:* ${px}adventure • ${px}dungeon • ${px}raid • ${px}mining • ${px}fishing • ${px}hunt\n` +
    `🎭 *Karakter:* ${px}class (${Object.values(D.CLASSES).map((c) => c.name).join(', ')})\n` +
    `📈 *Progresi:* ${px}profile • ${px}skill • ${px}job • ${px}quest • ${px}rebirth\n` +
    `💰 *Ekonomi:* ${px}daily • ${px}bank • ${px}shop • ${px}inventory • ${px}guild`;
}

async function sendRpgHub(ctx, p, ms, opts = {}) {
  const { sock, from, msg } = ctx;
  let image = opts.image || null;
  if (!image) {
    try { image = await card.renderRpgBanner(sock, p); } catch (e) { console.log('[rpg-ui] banner gagal:', e.message); }
  }
  const quickButtons = [
    { id: `${P()}adventure`, text: '⚔️ Adventure' },
    { id: `${P()}class`, text: '🎭 Karakter' },
    { id: `${P()}daily`, text: '🎁 Daily' },
  ];
  try {
    await ui.sendInfoCard(sock, from, msg, hubCaption(p, ms), {
      ...(image ? { image } : {}),
      sections: hubSections(p),
      listTitle: '🧭 Aksi RPG',
      quickButtons,
      footer: `🏰 RPG DYNASTY • ${config.botName}`,
    });
  } catch (e) {
    console.log('[rpg-ui] hub gagal, fallback teks:', e.message);
    await sock.sendMessage(from, { text: ui.withFooter(hubFallbackText(p, ms)) }, config.quotedReply ? { quoted: msg } : undefined);
  }
}

async function sendClassPicker(ctx, p, ms) {
  const { sock, from, msg } = ctx;
  const cls = clsOf(p);
  const caption = `🎭 *PILIH KARAKTER RPG*\n\n` +
    `Karakter sekarang: *${cls ? `${cls.emoji} ${cls.name}` : 'Belum pilih'}*\n` +
    `Tersedia ${Object.keys(D.CLASSES).length} karakter: Warrior, Mage, Archer, Golem, Titan, Phoenix, Vampire, Elf.\n\n` +
    `_Pilih lewat tombol di bawah. Ganti karakter setelah punya class: 1.000 💰 dari wallet._`;
  let image = null;
  try { image = await card.renderCharacterCard(p); } catch (e) { console.log('[rpg-ui] kartu karakter gagal:', e.message); }
  const quickButtons = [
    { id: `${P()}class golem`, text: '🗿 Golem' },
    { id: `${P()}class phoenix`, text: '🔥 Phoenix' },
    { id: `${P()}class titan`, text: '⚡ Titan' },
  ];
  try {
    await ui.sendInfoCard(sock, from, msg, caption, {
      ...(image ? { image } : {}),
      sections: [{ title: '🎭 Karakter', rows: classRows(p) }],
      listTitle: '🎭 Pilih Karakter',
      quickButtons,
      footer: `🎭 ${Object.keys(D.CLASSES).length} karakter • ${config.botName}`,
    });
  } catch (e) {
    console.log('[rpg-ui] picker gagal, fallback teks:', e.message);
    const list = Object.entries(D.CLASSES)
      .map(([id, c]) => `• *${P()}class ${id}* — ${c.emoji} ${c.name} (ATK ${c.atk} DEF ${c.def} HP ${c.hp} ⚡${c.stam})${p.class === id ? ' ✓' : ''}\n  _${c.desc}_`)
      .join('\n');
    await sock.sendMessage(from, { text: ui.withFooter(`🎭 *PILIH KARAKTER RPG*\n\n${list}`) }, config.quotedReply ? { quoted: msg } : undefined);
  }
}

async function replyAdventure(ctx, p, text, opts = {}) {
  const cmd = String(opts.command || ctx.command || '').toLowerCase();
  const meta = CMD_META[cmd] || CMD_META.adventure;
  const title = opts.title || meta[0];
  const icon = opts.icon || meta[1];
  const tone = opts.tone || meta[2];
  let image = null;
  try { image = await card.renderAdventureCard(p, { title, icon, tone, text }); } catch (e) { console.log('[rpg-ui] kartu petualangan gagal:', e.message); }
  const quick = quickButtonsFor(cmd);
  const sections = quickSections();
  const base = {
    ...(image ? { image } : {}),
    sections,
    listTitle: '🧭 Aksi Cepat',
    quickButtons: quick,
    footer: `🏰 RPG DYNASTY • ${config.botName}`,
  };
  const raw = String(text ?? '');
  // Caption media WA praktis aman di bawah ~1024 karakter; teks lengkap tetap ada di gambar.
  const caption = raw.length > 950 ? `${raw.slice(0, 900).replace(/\s+\S*$/, '')}\n… (teks lengkap ada di gambar)` : raw;
  await ui.sendInfoCard(ctx.sock, ctx.from, ctx.msg, caption, base);
}

async function sendFeatureList(ctx, p, key) {
  const { sock, from, msg } = ctx;
  const grp = groupCommands(key);
  const idx = rpgIndex();
  const items = grp.items;
  const title = key === 'all' ? `SEMUA FITUR RPG (${items.length})` : `${grp.title} (${items.length})`;
  const note = key === 'all'
    ? `${items.length} perintah RPG aktif — semua dalam satu RPG DYNASTY`
    : `${items.length} perintah • total RPG ${idx.all.length} fitur`;
  let image = null;
  try { image = await card.renderCommandCard(p, { title, icon: grp.icon, note, commands: items }); }
  catch (e) { console.log('[rpg-ui] kartu daftar gagal:', e.message); }
  const quickButtons = [
    ...(key !== 'all' ? [{ id: `${P()}rpg all`, text: '📜 Semua Fitur' }] : []),
    { id: `${P()}rpg`, text: '🏠 Menu RPG' },
    { id: `${P()}class`, text: '🎭 Karakter' },
    { id: `${P()}adventure`, text: '⚔️ Adventure' },
  ].slice(0, 4);
  const caption = [
    `📜 *${grp.icon} ${grp.title} — ${items.length} perintah*`,
    key === 'all' ? `Semua fitur RPG ada di daftar ini (${items.length} perintah).` : `Bagian dari ${idx.all.length} fitur RPG DYNASTY.`,
    '',
    `_Pilih grup lain lewat tombol di bawah._`,
  ].join('\n');
  try {
    await ui.sendInfoCard(sock, from, msg, caption, {
      ...(image ? { image } : {}),
      sections: quickSections(),
      listTitle: '🧭 Aksi Cepat',
      quickButtons,
      footer: `🏰 RPG DYNASTY • ${idx.all.length} fitur`,
    });
  } catch (e) {
    console.log('[rpg-ui] kirim daftar gagal, fallback teks:', e.message);
    const text = items.map(([n, d]) => `• ${P()}${n}${d ? ` — ${d}` : ''}`).join('\n');
    await sock.sendMessage(from, { text: ui.withFooter(`${grp.icon} *${title}*\n\n${text}`) }, config.quotedReply ? { quoted: msg } : undefined);
  }
}

// Bungkus reply teks RPG agar semuanya dikirim sebagai kartu gambar petualangan.
function makeReply(ctx, p) {
  const orig = typeof ctx.reply === 'function' ? ctx.reply.bind(ctx) : async () => {};
  return async (text, opts) => {
    const s = String(text ?? '');
    if (!s.trim()) return undefined;
    try {
      await replyAdventure(ctx, p, s, opts || {});
      return undefined;
    } catch (e) {
      console.log('[rpg-ui] balasan gambar gagal, fallback teks:', e.message);
      try { return await orig(s); } catch { return undefined; }
    }
  };
}

module.exports = {
  hubSections, quickSections, quickButtonsFor, hubCaption,
  sendRpgHub, sendClassPicker, sendFeatureList, replyAdventure, makeReply,
  rpgIndex, resolveGroup, groupCommands,
};
