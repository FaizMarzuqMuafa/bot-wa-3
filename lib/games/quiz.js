// Kuis berbasis data (API + statis). Tiap fungsi -> { title, emoji, trusted, questions }.
// questions: [{ q, flag?, img?, options:[...], answer:index }]
const config = require('../../config');
const sharp = require('sharp');
const negara = [
  ['Indonesia','Jakarta','ID'],['Malaysia','Kuala Lumpur','MY'],['Singapura','Singapura','SG'],
  ['Thailand','Bangkok','TH'],['Vietnam','Hanoi','VN'],['Filipina','Manila','PH'],
  ['India','New Delhi','IN'],['Jepang','Tokyo','JP'],['Korea Selatan','Seoul','KR'],
  ['Tiongkok','Beijing','CN'],['Australia','Canberra','AU'],['Selandia Baru','Wellington','NZ'],
  ['Amerika Serikat','Washington, D.C.','US'],['Kanada','Ottawa','CA'],['Meksiko','Mexico City','MX'],
  ['Brasil','Brasilia','BR'],['Argentina','Buenos Aires','AR'],['Cile','Santiago','CL'],
  ['Peru','Lima','PE'],['Kolombia','Bogota','CO'],['Inggris','London','GB'],
  ['Prancis','Paris','FR'],['Jerman','Berlin','DE'],['Italia','Roma','IT'],
  ['Spanyol','Madrid','ES'],['Portugal','Lisboa','PT'],['Belanda','Amsterdam','NL'],
  ['Belgia','Brussel','BE'],['Swiss','Bern','CH'],['Austria','Wina','AT'],
  ['Swedia','Stockholm','SE'],['Norwegia','Oslo','NO'],['Denmark','Kopenhagen','DK'],
  ['Finlandia','Helsinki','FI'],['Polandia','Warsawa','PL'],['Rusia','Moskow','RU'],
  ['Ukraina','Kyiv','UA'],['Turki','Ankara','TR'],['Yunani','Athena','GR'],
  ['Mesir','Kairo','EG'],['Afrika Selatan','Pretoria','ZA'],['Nigeria','Abuja','NG'],
  ['Kenya','Nairobi','KE'],['Arab Saudi','Riyadh','SA'],['Uni Emirat Arab','Abu Dhabi','AE'],
  ['Iran','Teheran','IR'],['Irak','Bagdad','IQ'],['Pakistan','Islamabad','PK'],
  ['Bangladesh','Dhaka','BD'],['Sri Lanka','Kolombo','LK'],['Nepal','Kathmandu','NP'],
  ['Mongolia','Ulaanbaatar','MN'],['Kazakhstan','Astana','KZ'],['Maroko','Rabat','MA'],
  ['Aljazair','Aljir','DZ'],['Ethiopia','Addis Ababa','ET'],['Ghana','Accra','GH'],
  ['Kuba','Havana','CU'],['Venezuela','Caracas','VE'],['Uruguay','Montevideo','UY'],
].map(([nama, ibu, kode]) => ({ nama, ibu, kode }));

const BANK_EN = ['water','house','friend','night','music','animal','garden','planet','silver','thunder','coffee','window','island','river','doctor','orange','summer','pencil','rocket','market','castle','forest','dragon','shadow','candle','mountain','village','weather','teacher','morning','ladder','bottle','camera','desert','engine','flower','guitar','hunter','jacket','knight'];
const BAD = /(sex|titty|fuck|shit|dick|porn|nazi|rape|penis|vagina|boob|murder)/i;

function cap(s) { s = String(s); return s.charAt(0).toUpperCase() + s.slice(1); }
function flagEmoji(kode) { try { return String.fromCodePoint(...kode.toUpperCase().split('').map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)); } catch { return '🏳️'; } }
function shuffle(a) { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; }
function sample(a, n) { return shuffle(a).slice(0, n); }
function mc(correct, pool, n = 4) {
  const opts = [correct]; const seen = {}; seen[String(correct).toLowerCase()] = 1;
  let guard = 0;
  while (opts.length < n && guard++ < 600) {
    const p = pool[Math.floor(Math.random() * pool.length)];
    if (p == null) continue;
    const k = String(p).toLowerCase();
    if (seen[k]) continue;
    seen[k] = 1; opts.push(p);
  }
  const sh = shuffle(opts);
  return { options: sh, answer: sh.indexOf(correct) };
}
function decodeEntities(s) {
  return String(s == null ? '' : s)
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&#x27;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&hellip;/g, '…').replace(/&rsquo;/g, '’')
    .replace(/&lsquo;/g, '‘').replace(/&ldquo;/g, '“').replace(/&rdquo;/g, '”').replace(/&eacute;/g, 'é')
    .replace(/&nbsp;/g, ' ').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–');
}
async function getJson(url, ms = 16000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': `${config.botName}/1.0 (+game)` } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

// Ambil gambar dari URL → resize → data URI (agar tampil di webview kartu tanpa fetch eksternal).
async function dataUri(url, w = 230) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(12000), headers: { 'user-agent': `${config.botName}/1.0` } });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (!buf.length || buf.length > 6 * 1024 * 1024) return null;
    const out = await sharp(buf).rotate().flatten({ background: '#ffffff' }).resize({ width: w, withoutEnlargement: true }).jpeg({ quality: 62 }).toBuffer();
    if (!out.length || out.length > 120 * 1024) return null;
    return 'data:image/jpeg;base64,' + out.toString('base64');
  } catch { return null; }
}
// Ganti semua q.img (URL) menjadi data URI, buang yang gagal, batasi jumlah soal.
async function embedQuestions(qs, limit = 6) {
  const withImg = qs.filter((q) => q.img).slice(0, limit);
  const others = qs.filter((q) => !q.img);
  const uris = await Promise.all(withImg.map((q) => dataUri(q.img, 230)));
  const out = [];
  for (let i = 0; i < withImg.length; i++) if (uris[i]) { withImg[i].img = uris[i]; out.push(withImg[i]); }
  const res = out.concat(others);
  if (res.length < 2) throw new Error('gambar gagal dimuat');
  return res;
}

function itemsQuiz(items, prompt, { img = false, trusted } = {}) {
  const pick = sample(items, Math.min(8, items.length));
  const names = items.map((i) => i.name);
  const questions = pick.map((it) => {
    const m = mc(it.name, names);
    const q = { q: typeof prompt === 'function' ? prompt(it) : prompt, options: m.options, answer: m.answer };
    if (img && it.img) q.img = it.img;
    return q;
  });
  return { questions, trusted };
}
function clozeQ(text, prompt) {
  const words = String(text).split(/\s+/);
  let best = null;
  for (const w of words) {
    const clean = w.replace(/[^A-Za-z]/g, '');
    if (clean.length >= 5 && (!best || clean.length > best.len)) best = { raw: w, clean, len: clean.length };
  }
  if (!best) return null;
  const blanked = String(text).split(best.raw).join('____');
  const m = mc(best.clean, BANK_EN);
  return { q: prompt + ' ' + blanked, options: m.options, answer: m.answer };
}
function clozeList(texts, prompt) {
  const qs = [];
  const seen = {};
  for (const t of texts) {
    if (BAD.test(t)) continue;
    const q = clozeQ(t, prompt);
    if (q && !seen[q.q]) { seen[q.q] = 1; qs.push(q); }
    if (qs.length >= 8) break;
  }
  if (qs.length < 2) throw new Error('teks soal tidak cukup');
  return qs;
}
async function many(urls) {
  const out = await Promise.all(urls.map(async (u) => { try { return await getJson(u); } catch { return null; } }));
  return out.filter(Boolean);
}

// ── Statis ─────────────────────────────────────────────────────────────────
async function tebakbendera() {
  const pick = sample(negara, 8);
  const names = negara.map((c) => c.nama);
  const questions = pick.map((c) => { const m = mc(c.nama, names); return { q: 'Bendera negara ini?', flag: flagEmoji(c.kode), options: m.options, answer: m.answer }; });
  return { title: 'Tebak Bendera', emoji: '🚩', questions };
}
async function tebakibukota() {
  const pick = sample(negara, 8);
  const caps = negara.map((c) => c.ibu);
  const questions = pick.map((c) => { const m = mc(c.ibu, caps); return { q: 'Ibu kota ' + c.nama + '?', options: m.options, answer: m.answer }; });
  return { title: 'Tebak Ibu Kota', emoji: '🏙️', questions };
}
async function tebaknegara() {
  const pick = sample(negara, 8);
  const names = negara.map((c) => c.nama);
  const questions = pick.map((c) => { const m = mc(c.nama, names); return { q: 'Negara dengan ibu kota ' + c.ibu + '?', options: m.options, answer: m.answer }; });
  return { title: 'Tebak Negara', emoji: '🌍', questions };
}

const NUM_FACTS = [
  ['24', 'Sehari ada ____ jam.'], ['7', 'Seminggu ada ____ hari.'], ['12', 'Satu tahun ada ____ bulan.'],
  ['3', 'Segitiga punya ____ sisi.'], ['4', 'Kucing punya ____ kaki.'], ['7', 'Pelangi punya ____ warna.'],
  ['8', 'Oktagon punya ____ sisi.'], ['60', 'Satu jam ada ____ menit.'], ['60', 'Satu menit ada ____ detik.'],
  ['10', 'Satu dekade sama dengan ____ tahun.'], ['100', 'Satu abad sama dengan ____ tahun.'], ['8', 'Laba-laba punya ____ kaki.'],
  ['2', 'Sepeda punya ____ roda.'], ['4', 'Mobil umumnya punya ____ roda.'], ['5', 'Bintang di lambang banyak negara berjumlah ____.'],
];
async function tebakangka() {
  const pick = sample(NUM_FACTS, 8);
  const nums = NUM_FACTS.map((x) => x[0]);
  const questions = pick.map(([n, text]) => {
    const m = mc(n, nums);
    return { q: text, options: m.options, answer: m.answer };
  });
  return { title: 'Tebak Angka', emoji: '🔢', questions };
}

const ZELDA = [
  ['Master Sword','Pedang legendaris yang menyegel kegelapan, bisa menembakkan cahaya.'],
  ['Hylian Shield','Perisai andalan yang sangat tahan lama dan menahan api.'],
  ['Bomb','Benda bulat yang meledak setelah beberapa saat.'],
  ['Bow','Senjata jarak jauh untuk memanah musuh dari kejauhan.'],
  ['Korok Seed','Benda kecil yang didapat dari makhluk hutan setelah puzzle.'],
  ['Sheikah Slate','Perangkat kuno bergaya tablet dengan kemampuan khusus.'],
  ['Rito','Bangsa bersayap yang tinggal di pegunungan dingin.'],
  ['Zora','Bangsa akuatik yang hidup di wilayah air.'],
  ['Goron','Bangsa batu yang kuat dan tinggal di gunung berapi.'],
  ['Gerudo','Bangsa gurun yang mayoritas pejuang perempuan.'],
  ['Hyrule','Kerajaan tempat petualangan utama berlangsung.'],
  ['Triforce','Tiga segitiga emas lambang kekuatan, keberanian, dan kebijaksanaan.'],
  ['Epona','Kuda setia sang pahlawan.'],
  ['Navi','Peri kecil yang menemani sang pahlawan.'],
  ['Ganon','Antagonis utama berwujud raja iblis.'],
  ['Zelda','Putri kerajaan yang sering menjadi kunci cerita.'],
  ['Link','Pahlawan bersenjata pedang dan perisai.'],
  ['Ocarina','Alat musik berbentuk seruling yang mengubah waktu.'],
  ['Deku Tree','Pohon raksasa penjaga hutan.'],
  ['Rupee','Mata uang berwarna-warni di dunia Hyrule.'],
];
async function tebakzelda() {
  const items = ZELDA.map(([name, desc]) => ({ name, desc }));
  const pick = sample(items, 8); const names = items.map((i) => i.name);
  const questions = pick.map((it) => { const m = mc(it.name, names); return { q: 'Item Zelda: ' + it.desc, options: m.options, answer: m.answer }; });
  return { title: 'Tebak Item Zelda', emoji: '🗡️', questions };
}

// ── OpenTDB ────────────────────────────────────────────────────────────────
async function opentdb(category, title) {
  const url = 'https://opentdb.com/api.php?amount=8&type=multiple&encode=url3986' + (category ? '&category=' + category : '');
  let j = null;
  for (let i = 0; i < 3; i++) {
    try {
      j = await getJson(url);
      if (j && j.response_code !== 5 && j.results && j.results.length) break;
    } catch { j = null; }
    if (i < 2) await new Promise((r) => setTimeout(r, 5000));
  }
  if (!j || !j.results || !j.results.length) throw new Error('OpenTDB sibuk (rate-limit), coba lagi sebentar');
  const questions = j.results.map((r) => {
    const q = decodeURIComponent(r.question), correct = decodeURIComponent(r.correct_answer);
    const wrong = r.incorrect_answers.map((x) => decodeURIComponent(x));
    const m = mc(correct, wrong.concat([correct]));
    return { q, options: m.options, answer: m.answer };
  });
  return { title, emoji: '🧠', questions };
}
async function kuisumum() { return opentdb(null, 'Kuis Pengetahuan Umum'); }
async function kuissains() { return opentdb(17, 'Kuis Sains'); }

// ── PokéAPI ────────────────────────────────────────────────────────────────
async function tebakpokemon() {
  const j = await getJson('https://pokeapi.co/api/v2/pokemon?limit=151');
  const list = (j.results || []).map((p) => { const m = /\/pokemon\/(\d+)\/?$/.exec(p.url || ''); return { name: cap(p.name), id: m ? Number(m[1]) : 0 }; }).filter((p) => p.id);
  const pick = sample(list, 8); const names = list.map((p) => p.name);
  const questions = await embedQuestions(pick.map((p) => {
    const m = mc(p.name, names);
    return { q: 'Pokémon ini siapa?', img: 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/' + p.id + '.png', options: m.options, answer: m.answer };
  }));
  return { title: 'Tebak Pokémon', emoji: '⚡', questions };
}
async function tebakevolusi() {
  const list = await getJson('https://pokeapi.co/api/v2/evolution-chain?limit=25');
  const pick = sample(list.results || [], 8);
  const pairs = (await many(pick.map((c) => c.url))).map((j) => {
    const b = j.chain;
    if (!b || !b.evolves_to || !b.evolves_to.length) return null;
    return { base: cap(b.species.name), next: cap(b.evolves_to[0].species.name) };
  }).filter(Boolean);
  if (pairs.length < 2) throw new Error('data evolusi kurang');
  const names = pairs.map((p) => p.next).concat(pairs.map((p) => p.base));
  const questions = pairs.slice(0, 8).map((p) => {
    const m = mc(p.next, names);
    return { q: 'Evolusi berikutnya dari ' + p.base + '?', options: m.options, answer: m.answer };
  });
  return { title: 'Tebak Evolusi Pokémon', emoji: '🧬', questions };
}

// ── API lain ───────────────────────────────────────────────────────────────
const FAMOUS = ['Eiffel Tower','Great Wall of China','Taj Mahal','Statue of Liberty','Colosseum','Machu Picchu','Great Pyramid of Giza','Sydney Opera House','Big Ben','Golden Gate Bridge','Mount Everest','Niagara Falls','Santorini','Petra','Christ the Redeemer','Burj Khalifa','Stonehenge','Angkor Wat','Hagia Sophia','Mount Fuji','Louvre','Buckingham Palace','Victoria Falls','Tower Bridge','Alhambra','Neuschwanstein Castle','Grand Canyon','Uluru','Yellowstone National Park','Times Square'];
async function tebakgambar() {
  const titles = sample(FAMOUS, 18);
  const url = 'https://en.wikipedia.org/w/api.php?action=query&format=json&prop=pageimages&piprop=thumbnail&pithumbsize=600&titles=' + encodeURIComponent(titles.join('|'));
  const j = await getJson(url);
  const pages = (j.query && j.query.pages) ? Object.values(j.query.pages) : [];
  const items = pages.filter((p) => p.thumbnail && p.thumbnail.source && p.title).map((p) => ({ img: p.thumbnail.source, name: p.title }));
  if (items.length < 4) throw new Error('gambar kurang');
  const r = itemsQuiz(items, 'Tempat/benda terkenal apakah ini?', { img: true });
  const questions = await embedQuestions(r.questions);
  return { title: 'Tebak Gambar', emoji: '🖼️', questions };
}
async function tebakrickmorty() {
  const j = await getJson('https://rickandmortyapi.com/api/character');
  const items = (j.results || []).map((c) => ({ img: c.image, name: c.name }));
  const r = itemsQuiz(items, 'Karakter Rick and Morty ini siapa?', { img: true });
  const questions = await embedQuestions(r.questions);
  return { title: 'Tebak Karakter Rick & Morty', emoji: '🛸', questions };
}
async function tebakplanet() {
  const j = await getJson('https://swapi.info/api/planets');
  const items = (j || []).map((p) => ({ name: p.name, clue: 'Iklim: ' + (p.climate || '-') + ' • Medan: ' + (p.terrain || '-') + ' • Diameter: ' + (p.diameter || '-') + ' km' }));
  const pick = sample(items, 8); const names = items.map((i) => i.name);
  const questions = pick.map((it) => { const m = mc(it.name, names); return { q: 'Planet Star Wars: ' + it.clue, options: m.options, answer: m.answer }; });
  return { title: 'Tebak Planet Star Wars', emoji: '🪐', questions };
}
async function tebakkartu() {
  const j = await getJson('https://deckofcardsapi.com/api/deck/new/draw/?count=12');
  const items = (j.cards || []).map((c) => ({ img: c.image, name: c.value + ' of ' + c.suit }));
  const r = itemsQuiz(items, 'Kartu apakah ini?', { img: true });
  const questions = await embedQuestions(r.questions);
  return { title: 'Tebak Kartu', emoji: '🃏', questions };
}
async function tebakartikata() {
  const words = sample(['serendipity','ephemeral','ubiquitous','resilient','candid','lucid','vivid','frugal','ardent','luminous','benevolent','gloomy','nimble','witty'], 6);
  const arr = (await many(words.map((w) => 'https://api.dictionaryapi.dev/api/v2/entries/en/' + w)))
    .map((j) => { try { return { name: j[0].word, def: j[0].meanings[0].definitions[0].definition }; } catch { return null; } })
    .filter(Boolean);
  if (arr.length < 3) throw new Error('kamus kurang');
  const defs = arr.map((a) => a.def);
  const questions = arr.map((a) => { const m = mc(a.def, defs); return { q: 'Arti kata "' + a.name + '"?', options: m.options, answer: m.answer }; });
  return { title: 'Tebak Arti Kata', emoji: '📖', questions };
}
async function datamuseQuiz(rel, title, emoji, promptFn) {
  const bases = sample(['happy','fast','big','smart','angry','calm','brave','rich','cold','bright','quiet','strong'], 6);
  const arr = await many(bases.map((b) => 'https://api.datamuse.com/words?max=8&' + rel + '=' + encodeURIComponent(b)));
  const items = arr.map((j, i) => (j && j.length ? { base: bases[i], word: j[0].word } : null)).filter(Boolean);
  if (items.length < 3) throw new Error('data kurang');
  const words = items.map((i) => i.word);
  const questions = items.map((it) => { const m = mc(it.word, words.concat(BANK_EN).filter((w) => w !== it.base)); return { q: promptFn(it.base), options: m.options, answer: m.answer }; });
  return { title, emoji, questions };
}
async function tebaksinonim() { return datamuseQuiz('rel_syn', 'Tebak Sinonim', '🔁', (b) => 'Sinonim dari "' + b + '"?'); }
async function sambungkata() { return datamuseQuiz('rel_trg', 'Sambung Kata', '🔗', (b) => 'Kata yang berhubungan dengan "' + b + '"?'); }

async function tebakfakta() {
  const texts = [];
  for (const j of await many(Array.from({ length: 8 }, () => 'https://uselessfacts.jsph.pl/api/v2/facts/random'))) if (j.text) texts.push(j.text);
  return { title: 'Tebak Fakta Unik', emoji: '💡', questions: clozeList(texts, 'Lengkapi fakta:') };
}
async function tebakkucing() {
  const j = await getJson('https://catfact.ninja/facts?limit=10');
  const texts = ((j && j.data) || []).map((x) => x.fact);
  return { title: 'Tebak Fakta Kucing', emoji: '🐱', questions: clozeList(texts, 'Lengkapi fakta kucing:') };
}
async function tebaklelucon() {
  const texts = [];
  for (const j of await many(Array.from({ length: 8 }, () => 'https://v2.jokeapi.dev/joke/Any?type=single&blacklistFlags=nsfw,religious,political,racist,sexist,explicit'))) if (j.joke) texts.push(j.joke);
  return { title: 'Tebak Lelucon', emoji: '😂', questions: clozeList(texts, 'Lengkapi lelucon:') };
}
async function tebakchuck() {
  const texts = [];
  for (const j of await many(Array.from({ length: 8 }, () => 'https://api.chucknorris.io/jokes/random'))) if (j.value) texts.push(j.value);
  return { title: 'Tebak Kutipan Chuck Norris', emoji: '🥋', questions: clozeList(texts, 'Lengkapi:') };
}
async function tebaknasihat() {
  const texts = [];
  for (const j of await many(Array.from({ length: 8 }, () => 'https://api.adviceslip.com/advice'))) if (j.slip && j.slip.advice) texts.push(j.slip.advice);
  return { title: 'Tebak Nasihat', emoji: '🧭', questions: clozeList(texts, 'Lengkapi nasihat:') };
}
async function tebakanjing() {
  const urls = Array.from({ length: 10 }, () => 'https://dog.ceo/api/breeds/image/random');
  const imgs = (await many(urls)).map((j) => j.message).filter(Boolean);
  const items = imgs.map((u) => {
    const m = /\/breeds\/([^/]+)/.exec(u);
    const breed = m ? m[1].split('-').reverse().join(' ') : 'Anjing';
    return { img: u, name: cap(breed) };
  }).filter((x) => x.img);
  const r = itemsQuiz(items, 'Ras anjing ini?', { img: true });
  const questions = await embedQuestions(r.questions);
  return { title: 'Tebak Ras Anjing', emoji: '🐶', questions };
}
async function tebakrubah() {
  const foxes = (await many(Array.from({ length: 5 }, () => 'https://randomfox.ca/floof/'))).map((j) => j.image).filter(Boolean);
  const dogs = (await many(Array.from({ length: 5 }, () => 'https://dog.ceo/api/breeds/image/random'))).map((j) => j.message).filter(Boolean);
  if (foxes.length < 2 || dogs.length < 2) throw new Error('gambar kurang');
  const mix = shuffle(foxes.map((u) => ({ img: u, ans: 'Rubah' })).concat(dogs.map((u) => ({ img: u, ans: 'Anjing' })))).slice(0, 8);
  const questions = mix.map((m) => {
    const opts = shuffle(['Rubah', 'Anjing']);
    return { q: 'Hewan apa ini?', img: m.img, options: opts, answer: opts.indexOf(m.ans) };
  });
  return { title: 'Tebak Rubah / Anjing', emoji: '🦊', questions: await embedQuestions(questions) };
}
async function tebakkomik() {
  const top = await getJson('https://xkcd.com/info.0.json');
  const nums = sample(Array.from({ length: Math.min(400, top.num - 1) }, (_, i) => i + 1), 8);
  const arr = (await many(nums.map((n) => 'https://xkcd.com/' + n + '/info.0.json'))).map((j) => ({ img: j.img, name: j.safe_title }));
  const items = arr.filter((x) => x.img && x.name);
  if (items.length < 3) throw new Error('komik kurang');
  const r = itemsQuiz(items, 'Judul komik xkcd ini?', { img: true });
  const questions = await embedQuestions(r.questions);
  return { title: 'Tebak Komik xkcd', emoji: '🖊️', questions };
}
async function tebakbuku() {
  let items = [];
  const queries = sample(['love','war','magic','ocean','dragon','garden','winter','mystery','star','night'], 2);
  for (const q of queries) {
    try {
      const j = await getJson('https://openlibrary.org/search.json?limit=20&q=' + q, 12000);
      const arr = (j.docs || []).filter((d) => d.cover_i && d.title).map((d) => ({ img: 'https://covers.openlibrary.org/b/id/' + d.cover_i + '-M.jpg', name: d.title.slice(0, 60) }));
      const uniq = []; const seen = {};
      for (const it of arr) { if (!seen[it.name]) { seen[it.name] = 1; uniq.push(it); } }
      items = uniq;
      if (items.length >= 4) break;
    } catch { /* coba query lain */ }
  }
  if (items.length < 4) throw new Error('buku kurang');
  const r = itemsQuiz(items, 'Judul buku ini?', { img: true });
  const questions = await embedQuestions(r.questions);
  return { title: 'Tebak Buku', emoji: '📚', questions };
}
async function tebaknovel() {
  let items = [];
  const pages = [1, 1 + Math.floor(Math.random() * 8), 1 + Math.floor(Math.random() * 20)];
  for (const page of pages) {
    if (items.length >= 4) break;
    try {
      const j = await getJson('https://gutendex.com/books/?page=' + page, 12000);
      items = (j.results || []).filter((b) => b.formats && b.formats['image/jpeg'] && b.title).map((b) => ({ img: b.formats['image/jpeg'], name: b.title.slice(0, 60) }));
    } catch { /* halaman ini lambat, coba berikutnya */ }
  }
  if (items.length < 4) throw new Error('novel kurang');
  const r = itemsQuiz(items, 'Judul novel klasik ini?', { img: true });
  const questions = await embedQuestions(r.questions);
  return { title: 'Tebak Novel Klasik', emoji: '📜', questions };
}
async function tebakpokemontcg() {
  const page = 1 + Math.floor(Math.random() * 40);
  const list = await getJson('https://api.tcgdex.net/v2/en/cards?pagination:page=' + page + '&pagination:itemsPerPage=40');
  const ids = (list || []).map((c) => c.id).filter(Boolean);
  if (ids.length < 4) throw new Error('kartu kurang');
  const details = await many(sample(ids, 10).map((id) => 'https://api.tcgdex.net/v2/en/cards/' + encodeURIComponent(id)));
  const items = details.filter((d) => d.image && d.name).map((d) => ({ img: d.image + '/high.png', name: d.name }));
  if (items.length < 4) throw new Error('kartu kurang');
  const r = itemsQuiz(items, 'Kartu Pokémon ini siapa?', { img: true });
  const questions = await embedQuestions(r.questions);
  return { title: 'Tebak Kartu Pokémon TCG', emoji: '🃏', questions };
}
async function tebakyugioh() {
  const off = Math.floor(Math.random() * 12000);
  const j = await getJson('https://db.ygoprodeck.com/api/v7/cardinfo.php?num=30&offset=' + off);
  const items = (j.data || []).filter((c) => c.card_images && c.card_images[0] && c.name).map((c) => ({ img: c.card_images[0].image_url, name: c.name }));
  if (items.length < 4) throw new Error('kartu kurang');
  const r = itemsQuiz(items, 'Kartu Yu-Gi-Oh! ini?', { img: true });
  const questions = await embedQuestions(r.questions);
  return { title: 'Tebak Kartu Yu-Gi-Oh!', emoji: '🎴', questions };
}
async function tebakmagic() {
  const j = await getJson('https://api.scryfall.com/cards/search?q=type%3Acreature&order=random&page=1');
  const items = (j.data || []).filter((c) => c.name && c.image_uris && c.image_uris.normal).map((c) => ({ img: c.image_uris.normal, name: c.name }));
  if (items.length < 4) throw new Error('kartu kurang');
  const r = itemsQuiz(items, 'Kartu Magic ini?', { img: true });
  const questions = await embedQuestions(r.questions);
  return { title: 'Tebak Kartu Magic', emoji: '✨', questions };
}
async function tebakanimal() {
  const j = await getJson('https://raw.githubusercontent.com/alexislours/ACNHAPI/master/villagers.json');
  const items = Object.values(j || {}).map((v) => {
    const name = v && v.name && v.name['name-USen'];
    return name ? { name, species: v.species, personality: v.personality } : null;
  }).filter(Boolean);
  if (items.length < 4) throw new Error('data kurang');
  const pick = sample(items, 8); const names = items.map((i) => i.name);
  const questions = pick.map((it) => { const m = mc(it.name, names); return { q: 'Villager Animal Crossing — spesies ' + it.species + ', kepribadian ' + it.personality + '. Siapa?', options: m.options, answer: m.answer }; });
  return { title: 'Tebak Karakter Animal Crossing', emoji: '🏝️', questions };
}

module.exports = {
  tebakbendera, tebakibukota, tebaknegara, tebakangka, tebakzelda,
  kuisumum, kuissains, tebakpokemon, tebakevolusi,
  tebakgambar, tebakrickmorty, tebakplanet, tebakkartu, tebakartikata,
  tebaksinonim, sambungkata, tebakfakta, tebakkucing, tebaklelucon,
  tebakchuck, tebaknasihat, tebakanjing, tebakrubah, tebakkomik,
  tebakbuku, tebaknovel, tebakpokemontcg, tebakyugioh, tebakmagic, tebakanimal,
  _negara: negara, flagEmoji,
};