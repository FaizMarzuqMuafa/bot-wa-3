// Katalog game yang SUDAH jalan. Setiap game punya command sendiri.
// type: 'board' (client-side) | 'quiz' (data API/statis).
const GAMES = [
  // ── Papan / puzzle ──────────────────────────────────────────────
  { cmd: 'tictactoe', alias: ['ttt'], name: 'Tic Tac Toe', emoji: '😕⭕', type: 'board', impl: 'tictactoe' },
  { cmd: 'connect4', alias: ['c4'], name: 'Connect Four', emoji: '🔴', type: 'board', impl: 'connect4' },
  { cmd: 'gomoku', alias: [], name: 'Gomoku', emoji: '⚫', type: 'board', impl: 'gomoku' },
  { cmd: 'nim', alias: [], name: 'Nim', emoji: '🧮', type: 'board', impl: 'nim' },
  { cmd: 'minesweeper', alias: ['mines'], name: 'Minesweeper', emoji: '💣', type: 'board', impl: 'minesweeper' },
  { cmd: '2048', alias: ['g2048'], name: '2048', emoji: '🔢', type: 'board', impl: 'g2048' },
  { cmd: 'hangman', alias: ['hang'], name: 'Hangman', emoji: '🔤', type: 'board', impl: 'hangman' },
  { cmd: 'lightsout', alias: ['lights'], name: 'Lights Out', emoji: '💡', type: 'board', impl: 'lightsout' },

  // ── Kuis (30) ───────────────────────────────────────────────────
  { cmd: 'tebakbendera', alias: ['bendera'], name: 'Tebak Bendera', emoji: '🚩', type: 'quiz', impl: 'tebakbendera' },
  { cmd: 'tebaknegara', alias: ['negara'], name: 'Tebak Negara', emoji: '🌍', type: 'quiz', impl: 'tebaknegara' },
  { cmd: 'tebakibukota', alias: ['ibukota'], name: 'Tebak Ibu Kota', emoji: '🏙️', type: 'quiz', impl: 'tebakibukota' },
  { cmd: 'kuisumum', alias: ['kuis'], name: 'Kuis Pengetahuan Umum', emoji: '🧠', type: 'quiz', impl: 'kuisumum' },
  { cmd: 'kuissains', alias: ['sains'], name: 'Kuis Sains', emoji: '🔬', type: 'quiz', impl: 'kuissains' },
  { cmd: 'tebakpokemon', alias: ['pokemon'], name: 'Tebak Pokémon', emoji: '⚡', type: 'quiz', impl: 'tebakpokemon' },
  { cmd: 'tebakevolusi', alias: ['evolusi'], name: 'Tebak Evolusi Pokémon', emoji: '🧬', type: 'quiz', impl: 'tebakevolusi' },
  { cmd: 'tebakgambar', alias: ['gambar'], name: 'Tebak Gambar', emoji: '🖼️', type: 'quiz', impl: 'tebakgambar' },
  { cmd: 'tebakrickmorty', alias: ['rickmorty', 'rick'], name: 'Tebak Rick & Morty', emoji: '🛸', type: 'quiz', impl: 'tebakrickmorty' },
  { cmd: 'tebakplanet', alias: ['planet', 'swapi'], name: 'Tebak Planet Star Wars', emoji: '🪐', type: 'quiz', impl: 'tebakplanet' },
  { cmd: 'tebakkartu', alias: ['kartu', 'cards'], name: 'Tebak Kartu', emoji: '🃏', type: 'quiz', impl: 'tebakkartu' },
  { cmd: 'tebakartikata', alias: ['artikata', 'kamus'], name: 'Tebak Arti Kata', emoji: '📖', type: 'quiz', impl: 'tebakartikata' },
  { cmd: 'sambungkata', alias: ['sambung'], name: 'Sambung Kata', emoji: '🔗', type: 'quiz', impl: 'sambungkata' },
  { cmd: 'tebaksinonim', alias: ['sinonim'], name: 'Tebak Sinonim', emoji: '🔁', type: 'quiz', impl: 'tebaksinonim' },
  { cmd: 'tebakfakta', alias: ['fakta'], name: 'Tebak Fakta Unik', emoji: '💡', type: 'quiz', impl: 'tebakfakta' },
  { cmd: 'tebakangka', alias: ['angka'], name: 'Tebak Angka', emoji: '🔢', type: 'quiz', impl: 'tebakangka' },
  { cmd: 'tebakkucing', alias: ['kucing', 'cat'], name: 'Tebak Fakta Kucing', emoji: '🐱', type: 'quiz', impl: 'tebakkucing' },
  { cmd: 'tebakanjing', alias: ['anjing', 'dog'], name: 'Tebak Ras Anjing', emoji: '🐶', type: 'quiz', impl: 'tebakanjing' },
  { cmd: 'tebakrubah', alias: ['rubah', 'fox'], name: 'Tebak Rubah/Anjing', emoji: '🦊', type: 'quiz', impl: 'tebakrubah' },
  { cmd: 'tebaklelucon', alias: ['lelucon', 'joke'], name: 'Tebak Lelucon', emoji: '😂', type: 'quiz', impl: 'tebaklelucon' },
  { cmd: 'tebakchuck', alias: ['chuck', 'norris'], name: 'Tebak Chuck Norris', emoji: '🥋', type: 'quiz', impl: 'tebakchuck' },
  { cmd: 'tebaknasihat', alias: ['nasihat', 'advice'], name: 'Tebak Nasihat', emoji: '🧭', type: 'quiz', impl: 'tebaknasihat' },
  { cmd: 'tebakkomik', alias: ['komik', 'xkcd'], name: 'Tebak Komik xkcd', emoji: '🖊️', type: 'quiz', impl: 'tebakkomik' },
  { cmd: 'tebakbuku', alias: ['buku'], name: 'Tebak Buku', emoji: '📚', type: 'quiz', impl: 'tebakbuku' },
  { cmd: 'tebaknovel', alias: ['novel', 'gutendex'], name: 'Tebak Novel Klasik', emoji: '📜', type: 'quiz', impl: 'tebaknovel' },
  { cmd: 'tebakpokemontcg', alias: ['tcg'], name: 'Tebak Kartu Pokémon TCG', emoji: '🎴', type: 'quiz', impl: 'tebakpokemontcg' },
  { cmd: 'tebakyugioh', alias: ['yugioh'], name: 'Tebak Kartu Yu-Gi-Oh!', emoji: '🃏', type: 'quiz', impl: 'tebakyugioh' },
  { cmd: 'tebakmagic', alias: ['magic', 'mtg'], name: 'Tebak Kartu Magic', emoji: '✨', type: 'quiz', impl: 'tebakmagic' },
  { cmd: 'tebakanimal', alias: ['animal', 'acnh'], name: 'Tebak Karakter Animal Crossing', emoji: '🏝️', type: 'quiz', impl: 'tebakanimal' },
  { cmd: 'tebakzelda', alias: ['zelda'], name: 'Tebak Item Zelda', emoji: '🗡️', type: 'quiz', impl: 'tebakzelda' },
];

const BY_CMD = {};
for (const g of GAMES) {
  BY_CMD[g.cmd] = g;
  for (const a of g.alias || []) BY_CMD[a] = g;
}

module.exports = { GAMES, BY_CMD };