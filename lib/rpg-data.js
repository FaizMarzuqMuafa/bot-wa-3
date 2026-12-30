// Data statis RPG: item, resep, monster, class/job, skill, quest, achievement.
// Engine-nya di lib/rpg.js, perintahnya di lib/case/rpg.js.
'use strict';

// type: material | food | weapon | armor | tool | potion | seed | misc
// buy: harga beli di shop (0/null = tidak dijual shop), sell: harga jual ke shop
// atk/def: bonus saat di-equip. stam: pulihkan stamina. heal: pulihkan HP.
const ITEMS = {
  // material
  stone:      { name: 'Batu', emoji: '🪨', type: 'material', buy: 10, sell: 2 },
  wood:       { name: 'Kayu', emoji: '🪵', type: 'material', buy: 10, sell: 4 },
  iron_ore:   { name: 'Bijih Besi', emoji: '⛏️', type: 'material', buy: 60, sell: 18 },
  gold_ore:   { name: 'Bongkahan Emas', emoji: '🟡', type: 'material', buy: 180, sell: 45 },
  diamond:    { name: 'Berlian', emoji: '💎', type: 'material', buy: 0, sell: 150 },
  hide:       { name: 'Kulit Hewan', emoji: '🦌', type: 'material', buy: 30, sell: 8 },
  meat_raw:   { name: 'Daging Mentah', emoji: '🥩', type: 'material', buy: 25, sell: 6 },
  fish_raw:   { name: 'Ikan Mentah', emoji: '🐟', type: 'material', buy: 25, sell: 6 },
  wheat:      { name: 'Gandum', emoji: '🌾', type: 'material', buy: 15, sell: 5 },
  carrot:     { name: 'Wortel', emoji: '🥕', type: 'material', buy: 15, sell: 4 },
  potato:     { name: 'Kentang', emoji: '🥔', type: 'material', buy: 15, sell: 4 },
  // makanan (pulihkan stamina)
  cooked_meat: { name: 'Daging Bakar', emoji: '🍗', type: 'food', buy: 0, sell: 20, stam: 35 },
  cooked_fish: { name: 'Ikan Bakar', emoji: '🍤', type: 'food', buy: 0, sell: 18, stam: 25 },
  bread:       { name: 'Roti', emoji: '🍞', type: 'food', buy: 40, sell: 12, stam: 15 },
  pika_snack:  { name: 'Buah Hutan', emoji: '🍎', type: 'food', buy: 30, sell: 8, stam: 10 },
  // potion (heal)
  potion_hp:  { name: 'Potion Kecil', emoji: '🧪', type: 'potion', buy: 150, sell: 60, heal: 50 },
  potion_big: { name: 'Potion Besar', emoji: '🔴', type: 'potion', buy: 500, sell: 200, heal: 9999 },
  // bibit
  seed_wheat:  { name: 'Bibit Gandum', emoji: '🌱', type: 'seed', buy: 20, sell: 5, crop: 'wheat' },
  seed_carrot: { name: 'Bibit Wortel', emoji: '🌱', type: 'seed', buy: 20, sell: 5, crop: 'carrot' },
  seed_potato: { name: 'Bibit Kentang', emoji: '🌱', type: 'seed', buy: 20, sell: 5, crop: 'potato' },
  // senjata
  wooden_sword: { name: 'Pedang Kayu', emoji: '🗡️', type: 'weapon', buy: 100, sell: 30, atk: 5 },
  iron_sword:   { name: 'Pedang Besi', emoji: '⚔️', type: 'weapon', buy: 650, sell: 220, atk: 12 },
  flame_blade:  { name: 'Pedang Api', emoji: '🔥', type: 'weapon', buy: 2800, sell: 1000, atk: 26 },
  magic_staff:  { name: 'Tongkat Sihir', emoji: '🪄', type: 'weapon', buy: 650, sell: 220, atk: 14 },
  bow:          { name: 'Busur Panah', emoji: '🏹', type: 'weapon', buy: 650, sell: 220, atk: 13 },
  // armor
  leather_armor: { name: 'Armor Kulit', emoji: '🧥', type: 'armor', buy: 200, sell: 70, def: 4 },
  iron_armor:    { name: 'Armor Besi', emoji: '🛡️', type: 'armor', buy: 800, sell: 280, def: 11 },
  dragon_armor:  { name: 'Armor Naga', emoji: '🐉', type: 'armor', buy: 3500, sell: 1300, def: 26 },
  // tool
  pickaxe:    { name: 'Beliung', emoji: '⛏️', type: 'tool', buy: 250, sell: 90 },
  axe:        { name: 'Kapak', emoji: '🪓', type: 'tool', buy: 250, sell: 90 },
  fishing_rod: { name: 'Pancingan', emoji: '🎣', type: 'tool', buy: 250, sell: 90 },
  // misc/gacha
  hero_card: { name: 'Kartu Pahlawan', emoji: '🃏', type: 'misc', buy: 0, sell: 300 },
  lucky_charm: { name: 'Jimat Keberuntungan', emoji: '🍀', type: 'misc', buy: 0, sell: 250 },
};

// Item khas fitur RPG lain yang sekarang ikut tersimpan di tas RPG DYNASTY
// (dipetakan dari field datar lama; dipakai agar tampilan .inventory mengenali namanya).
const VXK_ITEM_META = {
  bibitapel: ['Bibit Apel', '🌱'], bibitjeruk: ['Bibit Jeruk', '🌱'], bibitdurian: ['Bibit Durian', '🌱'],
  bibitmangga: ['Bibit Mangga', '🌱'], bibitpisang: ['Bibit Pisang', '🌱'], bibitanggur: ['Bibit Anggur', '🌱'],
  apel: ['Apel', '🍎'], jeruk: ['Jeruk', '🍊'], durian: ['Durian', '🥝'], mangga: ['Mangga', '🥭'],
  pisang: ['Pisang', '🍌'], anggur: ['Anggur', '🍇'],
  banteng: ['Banteng', '🐂'], harimau: ['Harimau', '🐅'], gajah: ['Gajah', '🐘'], kambing: ['Kambing', '🐐'],
  panda: ['Panda', '🐼'], buaya: ['Buaya', '🐊'], kerbau: ['Kerbau', '🐃'], sapi: ['Sapi', '🐄'],
  monyet: ['Monyet', '🐒'], babihutan: ['Babi Hutan', '🐗'], babi: ['Babi', '🐖'], ayam: ['Ayam', '🐔'],
  ikan: ['Ikan', '🐟'], lele: ['Lele', '🐟'], nila: ['Nila', '🐟'], bawal: ['Bawal', '🐟'],
  udang: ['Udang', '🦐'], paus: ['Paus', '🐋'], kepiting: ['Kepiting', '🦀'],
  coal: ['Batu Bara', '⚫'], emerald: ['Zamrud', '💚'], trash: ['Sampah', '🗑️'],
  common: ['Peti Common', '🎁'], uncommon: ['Peti Uncommon', '🎁'], mythic: ['Peti Mythic', '🎁'], legendary: ['Peti Legendary', '🎁'],
  ayambakar: ['Ayam Bakar', '🍗'], ayamgoreng: ['Ayam Goreng', '🍗'], oporayam: ['Opor Ayam', '🍲'],
  gulaiayam: ['Gulai Ayam', '🍛'], steak: ['Steak', '🥩'], rendang: ['Rendang', '🍛'],
  babipanggang: ['Babi Panggang', '🍖'], ikanbakar: ['Ikan Bakar', '🍤'], lelebakar: ['Lele Bakar', '🐟'],
  nilabakar: ['Nila Bakar', '🐟'], bawalbakar: ['Bawal Bakar', '🐟'], udangbakar: ['Udang Bakar', '🍤'],
  pausbakar: ['Paus Bakar', '🐋'], kepitingbakar: ['Kepiting Bakar', '🦀'],
  string: ['Benang', '🧵'], botol: ['Botol', '🍾'], kaleng: ['Kaleng', '🥫'], kardus: ['Kardus', '📦'],
  tiketcoin: ['Tiket Koin', '🎟️'], horse: ['Kuda', '🐎'], bait: ['Umpan', '🪱'], fertilizer: ['Pupuk', '💩'],
  egg: ['Telur', '🥚'], rice: ['Beras', '🍚'], herb: ['Herbal', '🌿'], strawberry: ['Stroberi', '🍓'],
  tomato: ['Tomat', '🍅'], watermelon: ['Semangka', '🍉'], padi: ['Padi', '🌾'], jagung: ['Jagung', '🌽'],
  tebu: ['Tebu', '🎋'], kopi: ['Kopi', '☕'], kakao: ['Kakao', '🍫'], kelapa: ['Kelapa', '🥥'],
};
for (const [id, [name, emoji]] of Object.entries(VXK_ITEM_META)) {
  if (!ITEMS[id]) ITEMS[id] = { name, emoji, type: 'misc', buy: 0, sell: 0 };
}

const FOODS = Object.keys(ITEMS).filter((id) => ITEMS[id].type === 'food');
const SEEDS = Object.keys(ITEMS).filter((id) => ITEMS[id].type === 'seed');

// Resep craft: hasil -> { mats:{id:qty}, gold }
const RECIPES = {
  iron_sword:   { mats: { iron_ore: 3, wood: 2 }, gold: 200 },
  flame_blade:  { mats: { iron_ore: 5, gold_ore: 3, diamond: 1 }, gold: 800 },
  magic_staff:  { mats: { wood: 3, gold_ore: 2 }, gold: 200 },
  bow:          { mats: { wood: 4, hide: 2 }, gold: 150 },
  leather_armor: { mats: { hide: 3 }, gold: 50 },
  iron_armor:   { mats: { iron_ore: 4, gold_ore: 1 }, gold: 300 },
  dragon_armor: { mats: { diamond: 3, gold_ore: 4, hide: 4 }, gold: 1000 },
  pickaxe:      { mats: { wood: 2, stone: 2 }, gold: 50 },
  axe:          { mats: { wood: 2, stone: 1 }, gold: 50 },
  fishing_rod:  { mats: { wood: 3, hide: 1 }, gold: 50 },
  potion_hp:    { mats: { gold_ore: 1, wheat: 1 }, gold: 30 },
};

// Resep masak: nama perintah -> hasil
const COOK = {
  cooked_meat: { mats: { meat_raw: 1 }, stam: 35 },
  cooked_fish: { mats: { fish_raw: 1 }, stam: 25 },
  bread: { mats: { wheat: 2 }, stam: 15 },
};

const CLASSES = {
  warrior: { name: 'Warrior', emoji: '🗡️', atk: 12, def: 8, hp: 130, stam: 100, desc: 'HP & defense besar, serangan pedang kuat.' },
  mage:    { name: 'Mage', emoji: '🪄', atk: 17, def: 4, hp: 90, stam: 115, desc: 'Damage sihir tertinggi, defense rendah.' },
  archer:  { name: 'Archer', emoji: '🏹', atk: 14, def: 6, hp: 105, stam: 125, desc: 'Seimbang, stamina terbesar, lincah.' },
  golem:   { name: 'Golem', emoji: '🗿', atk: 10, def: 18, hp: 190, stam: 85, desc: 'Benteng batu hidup: HP & DEF tertinggi, lambat tapi susah dirobohkan.' },
  titan:   { name: 'Titan', emoji: '⚡', atk: 18, def: 12, hp: 170, stam: 95, desc: 'Raksasa petir: serangan & pertahanan seimbang.' },
  phoenix: { name: 'Phoenix', emoji: '🔥', atk: 20, def: 4, hp: 100, stam: 135, desc: 'Burung api: ATK tertinggi dan stamina besar.' },
  vampire: { name: 'Vampire', emoji: '🧛', atk: 16, def: 8, hp: 115, stam: 110, desc: 'Bangsawan malam: serangan cepat dan defense solid.' },
  elf:     { name: 'Elf', emoji: '🧝', atk: 15, def: 6, hp: 105, stam: 150, desc: 'Penjaga hutan: stamina terbesar untuk eksplorasi panjang.' },
};

const JOBS = {
  miner:      { name: 'Penambang', emoji: '⛏️', desc: 'Hasil mining +50%' },
  farmer:     { name: 'Petani', emoji: '🌾', desc: 'Panen +1 hasil tiap plot' },
  fisher:     { name: 'Nelayan', emoji: '🎣', desc: 'Hasil mancing +50%' },
  lumberjack: { name: 'Penebang', emoji: '🪓', desc: 'Kayu +50%' },
  blacksmith: { name: 'Pandai Besi', emoji: '🔨', desc: 'Biaya craft -25%' },
  adventurer: { name: 'Petualang', emoji: '🧭', desc: 'EXP semua aksi +25%' },
  merchant:   { name: 'Pedagang', emoji: '💰', desc: 'Harga jual ke shop +25%' },
};

// Skill per class + universal. Efek diterjemahkan di engine (bonus angka).
const SKILLS = {
  power:     { name: 'Power Strike', emoji: '💥', class: '*', desc: 'ATK +2 per level' },
  vitality:  { name: 'Vitality', emoji: '❤️', class: '*', desc: 'Max HP +20 per level' },
  stamina_up: { name: 'Endurance', emoji: '⚡', class: '*', desc: 'Max stamina +10 per level' },
  lucky:     { name: 'Lucky', emoji: '🍀', class: '*', desc: 'Peluang hasil ekstra +4%/level' },
  cleave:    { name: 'Cleave', emoji: '🪓', class: 'warrior', desc: 'ATK +4 per level (warrior)' },
  shieldwall: { name: 'Shield Wall', emoji: '🛡️', class: 'warrior', desc: 'DEF +3 per level (warrior)' },
  fireball:  { name: 'Fireball', emoji: '🔥', class: 'mage', desc: 'ATK +5 per level (mage)' },
  frostbite: { name: 'Frostbite', emoji: '❄️', class: 'mage', desc: 'Damage dungeon/raid +3 per level (mage)' },
  doubleshot: { name: 'Double Shot', emoji: '🏹', class: 'archer', desc: 'ATK +4 per level (archer)' },
  tracker:   { name: 'Tracker', emoji: '🎯', class: 'archer', desc: 'Hasil hunt/fishing +20% per level (archer)' },
  stone_skin: { name: 'Stone Skin', emoji: '🪨', class: 'golem', desc: 'DEF +4 per level (golem)' },
  titan_smash: { name: 'Titan Smash', emoji: '🌩️', class: 'titan', desc: 'ATK +5 per level (titan)' },
  solar_flare: { name: 'Solar Flare', emoji: '🔥', class: 'phoenix', desc: 'ATK +5 per level (phoenix)' },
  night_fang: { name: 'Night Fang', emoji: '🦇', class: 'vampire', desc: 'ATK +4 per level (vampire)' },
  wind_shot: { name: 'Wind Shot', emoji: '🌪️', class: 'elf', desc: 'ATK +4 per level (elf)' },
};

// Monster per lantai dungeon (siklus). hp/atk diskalakan lantai di engine.
const MONSTERS = [
  { name: 'Slime', emoji: '🟢', hp: 30, atk: 6 },
  { name: 'Goblin', emoji: '👺', hp: 45, atk: 9 },
  { name: 'Serigala', emoji: '🐺', hp: 55, atk: 11 },
  { name: 'Orc', emoji: '👹', hp: 75, atk: 14 },
  { name: 'Golem Batu', emoji: '🗿', hp: 110, atk: 16 },
  { name: 'Penyihir Gelap', emoji: '🧙', hp: 90, atk: 20 },
  { name: 'Dark Knight', emoji: '🖤', hp: 140, atk: 22 },
  { name: 'NAGA KUNO', emoji: '🐉', hp: 220, atk: 28, boss: true },
];

const RAID_BOSSES = [
  { name: 'Raja Goblin', emoji: '👑', baseHp: 3000 },
  { name: 'Golem Raksasa', emoji: '🗿', baseHp: 6000 },
  { name: 'Naga Kuno', emoji: '🐉', baseHp: 10000 },
  { name: 'Lord Kegelapan', emoji: '🌑', baseHp: 16000 },
];

// Template quest harian: key harus sama dengan event di bumpQuest engine.
const QUEST_TEMPLATES = [
  { key: 'mine', text: 'Tambang {n}x', target: 5, gold: 150, exp: 20 },
  { key: 'chop', text: 'Tebang kayu {n}x', target: 5, gold: 120, exp: 20 },
  { key: 'fish', text: 'Mancing {n}x', target: 4, gold: 150, exp: 25 },
  { key: 'hunt', text: 'Berburu {n}x', target: 4, gold: 180, exp: 30 },
  { key: 'adventure', text: 'Adventure {n}x', target: 3, gold: 150, exp: 30 },
  { key: 'cook', text: 'Masak {n}x', target: 3, gold: 100, exp: 15 },
  { key: 'win', text: 'Menang combat {n}x', target: 3, gold: 250, exp: 40 },
  { key: 'earn', text: 'Dapatkan {n} gold', target: 500, gold: 100, exp: 20 },
  { key: 'harvest', text: 'Panen {n}x', target: 3, gold: 120, exp: 20 },
];

// Achievement: id -> cek di engine via stats. title = gelar yang bisa dipakai.
const ACHIEVEMENTS = {
  first_steps: { name: 'Langkah Pertama', emoji: '👣', desc: 'Buat profil RPG', title: 'Petualang Baru' },
  rich_10k:  { name: 'Kantong Tebal', emoji: '💰', desc: 'Total uang (wallet+bank) 10.000', title: 'Hartawan' },
  rich_100k: { name: 'Juragan', emoji: '🏆', desc: 'Total uang 100.000', title: 'Juragan' },
  level_10:  { name: 'Naik Daun', emoji: '⭐', desc: 'Level 10', title: 'Bintang Bersinar' },
  level_25:  { name: 'Veteran', emoji: '🎖️', desc: 'Level 25', title: 'Veteran' },
  level_50:  { name: 'Legenda', emoji: '👑', desc: 'Level 50', title: 'Legenda Hidup' },
  diamonds_10: { name: 'Pemburu Berlian', emoji: '💎', desc: 'Pernah punya 10 berlian', title: 'Pemburu Berlian' },
  cook_10:   { name: 'Koki Amatir', emoji: '🍳', desc: 'Masak 10x', title: 'Koki' },
  harvest_25: { name: 'Petani Ulung', emoji: '🌾', desc: 'Panen 25x', title: 'Petani Ulung' },
  slayer_50: { name: 'Pembasmi Monster', emoji: '⚔️', desc: 'Menang combat 50x', title: 'Pembasmi' },
  duelist_10: { name: 'Duelist', emoji: '🥊', desc: 'Menang duel/arena 10x', title: 'Duelist' },
  married:   { name: 'Berjodoh', emoji: '💍', desc: 'Menikah dengan pemain lain', title: 'Pasangan Bahagia' },
  pet_owner: { name: 'Sahabat Hewan', emoji: '🐾', desc: 'Punya peliharaan', title: 'Penyayang Hewan' },
  rebirth_1: { name: 'Lahir Kembali', emoji: '🔥', desc: 'Rebirth 1x', title: 'Phoenix' },
  gacha_5:   { name: 'Kolektor', emoji: '🃏', desc: 'Koleksi 5 kartu gacha', title: 'Kolektor' },
  guild_leader: { name: 'Pemimpin', emoji: '🛡️', desc: 'Buat guild', title: 'Pemimpin Guild' },
};

// Event global bergilir per jam (seed dari waktu): key = pengali yg dicek engine.
const EVENTS = [
  { id: 'double_exp', name: 'Berkah Dewi', emoji: '🌟', desc: 'EXP semua aksi x2', mod: { exp: 2 } },
  { id: 'mining_frenzy', name: 'Mining Frenzy', emoji: '⛏️', desc: 'Hasil mining x2', mod: { mining: 2 } },
  { id: 'gold_rush', name: 'Gold Rush', emoji: '💰', desc: 'Gold dari aksi x1.5', mod: { gold: 1.5 } },
  { id: 'harvest_fest', name: 'Festival Panen', emoji: '🌾', desc: 'Hasil farm & hunt x2', mod: { harvest: 2 } },
  { id: 'calm', name: 'Hari Tenang', emoji: '🍃', desc: 'Tidak ada bonus — stamina regen 2x', mod: { regen: 2 } },
];

const PET_TYPES = {
  wolf:  { name: 'Serigala', emoji: '🐺', cost: 1000, bonus: 'ATK +4' },
  cat:   { name: 'Kucing', emoji: '🐱', cost: 800, bonus: 'Lucky +10%' },
  dragon: { name: 'Naga Mini', emoji: '🐲', cost: 5000, bonus: 'ATK +10, EXP +10%' },
  owl:   { name: 'Burung Hantu', emoji: '🦉', cost: 1500, bonus: 'EXP +15%' },
};

const BUILDINGS = {
  hut:      { name: 'Gubuk', emoji: '🛖', cost: 500, mats: {}, desc: 'Stamina maks +20' },
  house:    { name: 'Rumah Kayu', emoji: '🏠', cost: 3000, mats: { wood: 20 }, desc: 'Stamina maks +50' },
  mansion:  { name: 'Mansion', emoji: '🏰', cost: 15000, mats: { wood: 40, stone: 30, gold_ore: 10 }, desc: 'Stamina maks +100' },
  farm_ext: { name: 'Lahan Luas', emoji: '🚜', cost: 4000, mats: { wood: 15 }, desc: 'Plot farm +4 (total 8)' },
};

module.exports = {
  ITEMS, FOODS, SEEDS, RECIPES, COOK, CLASSES, JOBS, SKILLS,
  MONSTERS, RAID_BOSSES, QUEST_TEMPLATES, ACHIEVEMENTS, EVENTS, PET_TYPES, BUILDINGS,
};
