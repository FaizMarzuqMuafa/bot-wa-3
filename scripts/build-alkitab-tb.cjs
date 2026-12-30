// Script pembangun assets/alkitab/alkitab-tb.json.gz dari XML Alkitab Terjemahan Baru.
// Sumber: https://raw.githubusercontent.com/Beblia/Holy-Bible-XML-Format/master/IndonesianBible.xml
// Jalankan manual bila data perlu diperbarui: node scripts/build-alkitab-tb.cjs
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const SRC = process.env.ALKITAB_XML || '/tmp/opencode/indo.xml';
const OUT = path.join(__dirname, '..', 'assets', 'alkitab', 'alkitab-tb.json.gz');
const BOOKS = [
  ['Kejadian', ['Kej']], ['Keluaran', ['Kel']], ['Imamat', ['Im']], ['Bilangan', ['Bil']],
  ['Ulangan', ['Ul']], ['Yosua', ['Yos']], ['Hakim-hakim', ['Hak', 'Hakim']], ['Rut', ['Rut']],
  ['1 Samuel', ['1Sam']], ['2 Samuel', ['2Sam']], ['1 Raja-raja', ['1Raj', '1 Raja']], ['2 Raja-raja', ['2Raj', '2 Raja']],
  ['1 Tawarikh', ['1Taw']], ['2 Tawarikh', ['2Taw']], ['Ezra', ['Ezr']], ['Nehemia', ['Neh']],
  ['Ester', ['Est']], ['Ayub', ['Ayb']], ['Mazmur', ['Mzm', 'Maz']], ['Amsal', ['Ams']],
  ['Pengkhotbah', ['Pkh', 'Pengkotbah']], ['Kidung Agung', ['Kid', 'Kidung']], ['Yesaya', ['Yes']],
  ['Yeremia', ['Yer']], ['Ratapan', ['Rat']], ['Yehezkiel', ['Yeh']], ['Daniel', ['Dan']],
  ['Hosea', ['Hos']], ['Yoel', ['Yl']], ['Amos', ['Am']], ['Obaja', ['Ob']], ['Yunus', ['Yun']],
  ['Mikha', ['Mi', 'Mik']], ['Nahum', ['Nah']], ['Habakuk', ['Hab']], ['Zefanya', ['Zef']], ['Hagai', ['Hag']],
  ['Zakharia', ['Zak']], ['Maleakhi', ['Mal']], ['Matius', ['Mat']], ['Markus', ['Mrk']], ['Lukas', ['Luk']],
  ['Yohanes', ['Yoh']], ['Kisah Para Rasul', ['Kis', 'Kisah', 'KPR']], ['Roma', ['Rom']],
  ['1 Korintus', ['1Kor', '1 Kor']], ['2 Korintus', ['2Kor', '2 Kor']], ['Galatia', ['Gal']], ['Efesus', ['Ef']],
  ['Filipi', ['Flp']], ['Kolose', ['Kol']], ['1 Tesalonika', ['1Tes', '1 Tes']], ['2 Tesalonika', ['2Tes', '2 Tes']],
  ['1 Timotius', ['1Tim', '1 Tim']], ['2 Timotius', ['2Tim', '2 Tim']], ['Titus', ['Tit']], ['Filemon', ['Flm']],
  ['Ibrani', ['Ibr']], ['Yakobus', ['Yak']], ['1 Petrus', ['1Ptr', '1 Ptr']], ['2 Petrus', ['2Ptr', '2 Ptr']],
  ['1 Yohanes', ['1Yoh', '1 Yoh']], ['2 Yohanes', ['2Yoh', '2 Yoh']], ['3 Yohanes', ['3Yoh', '3 Yoh']],
  ['Yudas', ['Yud']], ['Wahyu', ['Why', 'Wah']],
];

const xml = fs.readFileSync(SRC, 'utf8');
const dec = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'");
const books = [];
const bookRe = /<book number="(\d+)">([\s\S]*?)<\/book>/g;
let bm;
while ((bm = bookRe.exec(xml))) {
  const chapters = [];
  const chRe = /<chapter number="(\d+)">([\s\S]*?)<\/chapter>/g;
  let cm;
  while ((cm = chRe.exec(bm[2]))) {
    const verses = [];
    const vsRe = /<verse number="(\d+)">([\s\S]*?)<\/verse>/g;
    let vm;
    while ((vm = vsRe.exec(cm[2]))) verses.push(dec(vm[2].trim()));
    chapters.push(verses);
  }
  const [name, abbr] = BOOKS[Number(bm[1]) - 1];
  books.push({ name, abbr, chapters });
}
if (books.length !== 66) throw new Error(`Jumlah kitab tidak sesuai: ${books.length}`);
const json = JSON.stringify({ version: 'TB', source: 'Alkitab Terjemahan Baru (LAI) via Beblia/Holy-Bible-XML-Format', books });
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, zlib.gzipSync(Buffer.from(json, 'utf8'), { level: 9 }));
console.log(`OK ${books.length} kitab, ${books.reduce((a, b) => a + b.chapters.length, 0)} pasal, ${books.reduce((a, b) => a + b.chapters.reduce((x, c) => x + c.length, 0), 0)} ayat -> ${OUT}`);
