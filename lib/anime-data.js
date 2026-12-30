// Data lokal ANIME MENU (fallback + kuis + genre mapping ID->EN).

const GENRES = [
  'Action', 'Adventure', 'Comedy', 'Drama', 'Ecchi', 'Fantasy', 'Horror', 'Mahou Shoujo',
  'Mecha', 'Music', 'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life',
  'Sports', 'Supernatural', 'Thriller',
];

const GENRE_ID_MAP = {
  aksi: 'Action', action: 'Action', petualangan: 'Adventure', adventure: 'Adventure',
  komedi: 'Comedy', comedy: 'Comedy', drama: 'Drama', ecchi: 'Ecchi',
  fantasi: 'Fantasy', fantasy: 'Fantasy', horor: 'Horror', horror: 'Horror',
  'mahou shoujo': 'Mahou Shoujo', mecha: 'Mecha', musik: 'Music', music: 'Music',
  misteri: 'Mystery', mystery: 'Mystery', psikologi: 'Psychological', psychological: 'Psychological',
  romansa: 'Romance', romance: 'Romance', cinta: 'Romance', 'sci-fi': 'Sci-Fi', scifi: 'Sci-Fi',
  'fiksi ilmiah': 'Sci-Fi', sains: 'Sci-Fi', 'slice of life': 'Slice of Life', 'potongan hidup': 'Slice of Life',
  olahraga: 'Sports', sports: 'Sports', supernatural: 'Supernatural', thriller: 'Thriller',
  sejarah: 'Historical', historical: 'Historical',
};

const FACTS = [
  'Manga "One Piece" karya Eiichiro Oda adalah manga terlaris sepanjang sejarah dengan penjualan lebih dari 500 juta eksemplar di seluruh dunia.',
  'Anime pertama dalam sejarah adalah "Namakura Gatana" (1917), film bisu pendek tentang seorang samurai dan pedangnya.',
  'Studio Ghibli didirikan tahun 1985 oleh Hayao Miyazaki dan Isao Takahata; film "Spirited Away" memenangkan Piala Oscar untuk Film Animasi Terbaik.',
  'Karakter dengan jumlah episode terbanyak di anime umumnya dipegang tokoh dari serial panjang seperti "Sazae-san" yang tayang sejak 1969.',
  'Istilah "otaku" mulai populer di Jepang pada awal 1980-an dan kini dikenal di seluruh dunia.',
  'Anime "Naruto" membuat desa Konohagakure begitu terkenal hingga ada replika gerbangnya di berbagai negara.',
  'Pengisi suara wanita yang memainkan karakter pria disebut "yakuwaza" tidak — praktik ini lazim disebut peran lintas gender dan sangat umum di anime.',
  'Serial "Astro Boy" (1963) karya Osamu Tezuka dianggap bapak anime televisi modern karena budget rendahnya melahirkan gaya visual khas.',
  'Video musik "Haruka Kanata" dari Asian Kung-Fu Generation adalah salah satu lagu opening paling ikonik untuk anime Naruto.',
  'Manga "Berserk" karya Kentaro Miura dikenal dengan detail gambar luar biasa dan telah memengaruhi banyak kreator setelah wafatnya sang mangaka.',
  'Di Jepang, anime sering tayang larut malam (midnight anime) sehingga sponsor utamanya adalah produsen mainan dan game.',
  'Karakter Luffy dari One Piece terinspirasi bajak laut sungguhan? Tidak — Eiichiro Oda menciptakannya murni dari imajinasi anak tentang kebebasan berlayar.',
  'Jumlah studio anime di Jepang mencapai ratusan, dan industri anime menghasilkan pendapatan puluhan miliar dolar per tahun secara global.',
  'Anime "Your Name" (Kimi no Na wa) menjadi salah satu film anime terlaris sepanjang masa dan membangkitkan tren pariwisata ke lokasi-lokasinya di Jepang.',
  'Seiyuu (pengisi suara) di Jepang diperlakukan layaknya selebriti, dengan majalah, acara radio, dan konser tersendiri.',
  'Serial detektif "Detective Conan" telah berjalan lebih dari 25 tahun dan jumlah episodenya melewati 1.000 episode.',
  'Format musim anime terbagi empat: Winter (Jan–Mar), Spring (Apr–Jun), Summer (Jul–Sep), Fall (Okt–Des) mengikuti jadwal Jepang.',
  'Manga pertama yang diterjemahkan ke bahasa Inggris secara luas adalah "Golgo 13" pada awal 1980-an.',
  'Kata "waifu" berasal dari kata Inggris "wife" yang diucapkan dalam aksen Jepang, dan kini menjadi istilah global untuk karakter favorit.',
  'Anime "Attack on Titan" diadaptasi dari manga karya Hajime Isayama yang butuh waktu bertahun-tahun meyakinkan editor karena temanya yang gelap.',
];

const QUIZ = [
  { q: 'Siapa kapten kru Topi Jerami dalam One Piece?', options: ['Monkey D. Luffy', 'Roronoa Zoro', 'Sanji', 'Usopp'], answer: 0, explain: 'Luffy adalah kapten sekaligus pendiri kru Topi Jerami.' },
  { q: 'Desa asal Naruto Uzumaki bernama…', options: ['Sunagakure', 'Konohagakure', 'Kirigakure', 'Kumogakure'], answer: 1, explain: 'Naruto berasal dari Konohagakure, Desa Daun Tersembunyi.' },
  { q: 'Siapa pengisi suara (seiyuu) bahasa Jepang dari Goku dewasa?', options: ['Masako Nozawa', 'Noriko Hidaka', 'Mayumi Tanaka', 'Toshio Furukawa'], answer: 0, explain: 'Masako Nozawa menyuarakan Goku sejak Dragon Ball pertama.' },
  { q: 'Anime tentang pemburu iblis dengan pedang bernapas bernama Tanjiro adalah…', options: ['Jujutsu Kaisen', 'Demon Slayer', 'Black Clover', 'Fire Force'], answer: 1, explain: 'Kimetsu no Yaiba / Demon Slayer mengikuti Tanjiro Kamado.' },
  { q: 'Siapa penulis manga One Piece?', options: ['Eiichiro Oda', 'Masashi Kishimoto', 'Akira Toriyama', 'Takehiko Inoue'], answer: 0, explain: 'One Piece adalah karya Eiichiro Oda sejak 1997.' },
  { q: 'Dalam Death Note, nama siapa yang TIDAK boleh ditulis di buku catatan itu?', options: ['Siapa pun yang wajahnya terlihat', 'Hanya orang yang namanya dieja dengan benar', 'Orang yang sudah mati', 'Orang yang sedang tidur'], answer: 1, explain: 'Death Note hanya bisa membunuh jika nama dieja dengan benar dan wajah pemiliknya terbayang.' },
  { q: 'Studio animasi di balik film Spirited Away adalah…', options: ['Kyoto Animation', 'MAPPA', 'Studio Ghibli', 'Toei Animation'], answer: 2, explain: 'Spirited Away digarap Studio Ghibli dan memenangkan Oscar.' },
  { q: 'Karakter utama yang bercita-cita menjadi Raja Bajak Laut adalah…', options: ['Shanks', 'Buggy', 'Luffy', 'Roger'], answer: 2, explain: 'Monkey D. Luffy mengejar gelar Raja Bajak Laut.' },
  { q: 'Dalam Attack on Titan, dinding terluar yang melindungi umat manusia bernama…', options: ['Maria', 'Rose', 'Sina', 'Eren'], answer: 0, explain: 'Urutan dinding dari luar: Maria, lalu Rose, lalu Sina.' },
  { q: 'Siapa mangaka dari serial detektif Conan?', options: ['Gosho Aoyama', 'Yusei Matsui', 'Hiro Mashima', 'Koyoharu Gotouge'], answer: 0, explain: 'Detective Conan adalah karya Gosho Aoyama sejak 1994.' },
  { q: 'Benda yang ditelan Yuji Itadori hingga menjadi wadah Sukuna adalah…', options: ['Jari kutukan', 'Mata kutukan', 'Lidah kutukan', 'Telinga kutukan'], answer: 0, explain: 'Yuji menelan jari Ryomen Sukuna di Jujutsu Kaisen.' },
  { q: 'Lagu opening pertama Naruto yang dibawakan Asian Kung-Fu Generation berjudul…', options: ['Silhouette', 'Haruka Kanata', 'Blue Bird', 'GO!'], answer: 1, explain: 'Haruka Kanata adalah opening ikonik era awal Naruto.' },
  { q: 'Siapa protagonis Frieren: Beyond Journey\'s End?', options: ['Fern', 'Stark', 'Frieren', 'Eisen'], answer: 2, explain: 'Frieren adalah penyihir elf yang telah hidup ribuan tahun.' },
  { q: 'Dalam Spy x Family, keluarga Forgery terdiri dari mata-mata, pembunuh bayaran, dan…', options: ['Penyihir', 'Peramal telepati (Anya)', 'Robot', 'Vampir'], answer: 1, explain: 'Anya adalah telepati yang membaca pikiran keluarga palsunya.' },
  { q: 'Siapa yang membunuh orang tua Tanjiro dan mengubah Nezuko menjadi iblis?', options: ['Muzan Kibutsuji', 'Akaza', 'Doma', 'Enmu'], answer: 0, explain: 'Muzan Kibutsuji, raja iblis, bertanggung jawab atas tragedi itu.' },
  { q: 'Manga "Berserk" adalah karya…', options: ['Kentaro Miura', 'Naoki Urasawa', 'Yoshihiro Togashi', 'Hirohiko Araki'], answer: 0, explain: 'Berserk adalah mahakarya Kentaro Miura sejak 1989.' },
];

const QUOTES_FALLBACK = [
  { quote: 'Aku tidak akan menarik kembali kata-kataku. Itulah jalanku sebagai ninja!', anime: 'Naruto', character: 'Naruto Uzumaki' },
  { quote: 'Aku akan menjadi Raja Bajak Laut!', anime: 'One Piece', character: 'Monkey D. Luffy' },
  { quote: 'Suatu hal yang terlihat seperti pengorbanan bukanlah kerugian apa pun.', anime: 'Fullmetal Alchemist', character: 'Edward Elric' },
  { quote: 'Manusia tidak bisa menang melawan monster. Mereka hanya bisa memilih untuk tidak menyerah.', anime: 'Attack on Titan', character: 'Eren Yeager' },
  { quote: 'Jangan pernah menyerah pada impianmu, walau semua orang meremehkannya.', anime: 'Fairy Tail', character: 'Natsu Dragneel' },
  { quote: 'Kebenaran hanya ada satu!', anime: 'Detective Conan', character: 'Conan Edogawa' },
  { quote: 'Aku tidak peduli apa kata orang. Aku akan terus melangkah.', anime: 'Naruto: Shippuden', character: 'Naruto Uzumaki' },
  { quote: 'Dunia ini kejam, tapi juga sangat indah.', anime: 'Attack on Titan', character: 'Mikasa Ackerman' },
  { quote: 'Seseorang yang tidak bisa mengorbankan apa pun tidak akan bisa mengubah apa pun.', anime: 'Fullmetal Alchemist: Brotherhood', character: 'Edward Elric' },
  { quote: 'Berbohong adalah cara terlemah untuk menyelesaikan masalah.', anime: 'Death Note', character: 'L Lawliet' },
  { quote: 'Aku adalah orang yang akan menjadi Hokage!', anime: 'Naruto', character: 'Naruto Uzumaki' },
  { quote: 'Memori adalah harta. Sekalipun ingatan itu menyakitkan, dia tetap bagian dari hidupmu.', anime: 'Violet Evergarden', character: 'Violet Evergarden' },
];

module.exports = { GENRES, GENRE_ID_MAP, FACTS, QUIZ, QUOTES_FALLBACK };
