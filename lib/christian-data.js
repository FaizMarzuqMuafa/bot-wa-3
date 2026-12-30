// Data statis MENU CHRISTIAN: doa, kisah, tokoh, kuis, ucapan Natal/Paskah,
// dan daftar referensi ayat harian cadangan (teks Alkitab diambil dari data
// TB lokal / API Sabda).
const PRAYERS = [
  {
    title: 'Doa Bapa Kami',
    category: 'Dasar',
    ref: 'Matius 6:9-13',
    text: 'Bapa kami yang di sorga,\ndikuduskanlah nama-Mu,\ndatanglah Kerajaan-Mu,\njadilah kehendak-Mu di bumi seperti di sorga.\n\nBerikanlah kami pada hari ini makanan kami yang secukupnya\ndan ampunilah kami akan kesalahan kami,\nseperti kami juga mengampuni orang yang bersalah kepada kami;\ndan janganlah membawa kami ke dalam pencobaan,\ntetapi lepaskanlah kami daripada yang jahat.\n\nSebab Engkaulah yang empunya Kerajaan dan kuasa dan kemuliaan sampai selama-lamanya. Amin.',
  },
  {
    title: 'Doa Syukur',
    category: 'Syukur',
    ref: '1 Tesalonika 5:18',
    text: 'Tuhan Yesus, terima kasih untuk hari ini.\nTerima kasih untuk nafas, kesehatan, keluarga, pekerjaan, dan semua berkat yang sering tidak kusadari.\nAjarkan aku hidup dengan hati yang bersyukur, bukan mengeluh, karena Engkau selalu setia di setiap musim hidupku.\nDalam nama Yesus. Amin.',
  },
  {
    title: 'Doa Pengakuan Dosa',
    category: 'Pertobatan',
    ref: '1 Yohanes 1:9',
    text: 'Bapa yang penuh kasih, aku datang dengan hati yang terbuka.\nAku mengakui bahwa aku telah berdosa dalam pikiran, perkataan, dan perbuatanku.\nAmpunilah aku, bersihkanlah hatiku, dan perbarui aku dengan Roh-Mu.\nBeri aku hati yang mau berubah dan kekuatan untuk hidup sesuai kehendak-Mu.\nDalam nama Yesus. Amin.',
  },
  {
    title: 'Doa Mohon Perlindungan',
    category: 'Perlindungan',
    ref: 'Mazmur 91:1-2',
    text: 'Tuhan, Engkaulah tempat perlindunganku.\nJagalah aku dan keluargaku di setiap perjalanan, pekerjaan, dan aktivitas hari ini.\nLindungi kami dari bahaya yang kelihatan maupun yang tidak kelihatan.\nBiarkan malaikat-Mu menjaga kami dan berikan ketenangan di dalam hati kami.\nDalam nama Yesus. Amin.',
  },
  {
    title: 'Doa Kesembuhan',
    category: 'Kesembuhan',
    ref: 'Yeremia 17:14',
    text: 'Tuhan Yesus, Engkaulah Tabib yang agung.\nAku berdoa untuk mereka yang sedang sakit, termasuk diriku sendiri bila Engkau kehendaki.\nSentuhlah tubuh yang lemah, kuatkan iman, dan hiburlah hati yang cemas.\nBerikan kesembuhan menurut waktu dan cara-Mu, serta damai sejahtera yang melampaui segala akal.\nDalam nama Yesus. Amin.',
  },
  {
    title: 'Doa Keluarga',
    category: 'Keluarga',
    ref: 'Yosua 24:15',
    text: 'Bapa di sorga, terima kasih untuk keluarga yang Engkau berikan kepadaku.\nJadikan rumah kami tempat kasih, kesabaran, dan pengampunan.\nSemoga setiap anggota keluarga saling menguatkan dan bersama-sama melayani Engkau.\nJagalah komunikasi kami dan jauhkan kami dari perpecahan.\nDalam nama Yesus. Amin.',
  },
  {
    title: 'Doa untuk Anak',
    category: 'Keluarga',
    ref: 'Amsal 22:6',
    text: 'Tuhan, terima kasih untuk anak-anak yang Engkau percayakan.\nTumbuhkanlah mereka dalam kasih dan pengenalan akan Engkau.\nJagalah mereka di sekolah, pergaulan, dan setiap langkah mereka.\nBeri kami hikmat sebagai orang tua untuk mengasihi, mendidik, dan menjadi teladan yang benar.\nDalam nama Yesus. Amin.',
  },
  {
    title: 'Doa Syafaat',
    category: 'Sesama',
    ref: '1 Timotius 2:1',
    text: 'Tuhan Yesus, aku membawa sahabat, keluarga, dan orang-orang yang sedang bergumul kepada-Mu.\nMereka yang kehilangan harapan, yang sedang berduka, yang kekurangan, dan yang mencari Engkau.\nJamahlah hati mereka, bukalah jalan keluar, dan kirimkan orang-orang yang dapat menolong.\nPakailah aku menjadi berkat bagi mereka.\nDalam nama Yesus. Amin.',
  },
  {
    title: 'Doa Pengharapan',
    category: 'Pengharapan',
    ref: 'Roma 15:13',
    text: 'Tuhan, kadang aku lelah dan takut melihat hari esok.\nTolong isi hatiku dengan pengharapan yang datang dari-Mu.\nIngatkan aku bahwa Engkau memegang masa depanku dan tidak pernah meninggalkanku.\nKuatkan langkahku untuk tetap setia dan bersabar menantikan waktu-Mu.\nDalam nama Yesus. Amin.',
  },
  {
    title: 'Doa Iman',
    category: 'Iman',
    ref: 'Markus 9:24',
    text: 'Tuhan Yesus, aku percaya. Tolonglah aku yang kurang percaya.\nKetika aku ragu, tambahkan imanku.\nKetika aku takut, ingatkan aku bahwa Engkau berkuasa atas segala hal.\nAku menyerahkan hidupku ke dalam tangan-Mu dan percaya Engkau bekerja untuk kebaikanku.\nDalam nama Yesus. Amin.',
  },
  {
    title: 'Doa Pagi',
    category: 'Harian',
    ref: 'Mazmur 143:8',
    text: 'Tuhan, terima kasih untuk pagi ini.\nAku menyerahkan hari ini ke dalam tangan-Mu.\nTuntun langkahku, beri hikmat dalam setiap keputusan, dan jagalah hatiku tetap tenang.\nSemoga perkataan dan perbuatanku hari ini memuliakan nama-Mu.\nDalam nama Yesus. Amin.',
  },
  {
    title: 'Doa Malam',
    category: 'Harian',
    ref: 'Mazmur 4:9',
    text: 'Tuhan, terima kasih untuk seluruh hari yang telah kulalui.\nAmpunilah kesalahanku hari ini dan istirahatkanlah tubuh serta pikiranku.\nJagalah aku dan keluarga selama malam ini dari segala bahaya dan kekhawatiran.\nBerikan tidur yang nyenyak dan hati yang tenang, lalu bangunkan kami dengan semangat baru.\nDalam nama Yesus. Amin.',
  },
];

const DOA_BAPAKAMI_FALLBACK = {
  ref: 'Matius 6:9-13',
  verses: [
    'Bapa kami yang di sorga, dikuduskanlah nama-Mu,',
    'datanglah Kerajaan-Mu, jadilah kehendak-Mu di bumi seperti di sorga.',
    'Berikanlah kami pada hari ini makanan kami yang secukupnya',
    'dan ampunilah kami akan kesalahan kami, seperti kami juga mengampuni orang yang bersalah kepada kami;',
    'dan janganlah membawa kami ke dalam percobaan, tetapi lepaskanlah kami daripada yang jahat.',
  ],
};

const PRAYERS_PAGI = [
  { title: 'Pagi yang Penuh Syukur', ref: 'Mazmur 5:4', text: 'Bapa di sorga, terima kasih untuk nafas pagi ini.\nAku bangun dengan hati yang bersyukur dan siap menjalani hari bersama-Mu.\nTuntun langkahku, jaga ucapanku, dan buat aku menjadi berkat bagi orang di sekitarku.\nSertai aku dalam setiap pekerjaan dan keputusan hari ini.\nDalam nama Yesus. Amin.' },
  { title: 'Pagi yang Dikuatkan', ref: 'Yesaya 40:31', text: 'Tuhan Yesus, pagi ini aku datang kepada-Mu.\nPerbarui kekuatanku seperti rajawali, tenangkan pikiranku, dan kuatkan imanku.\nBerikan hikmat untuk menghadapi tugas yang ada dan kesabaran untuk menghadapi orang lain.\nAku percaya Engkau berjalan di depanku.\nDalam nama Yesus. Amin.' },
  { title: 'Pagi Penuh Harapan', ref: 'Ratapan 3:22-23', text: 'Tuhan, kasih setia-Mu selalu baru setiap pagi.\nTerima kasih untuk kesempatan baru hari ini.\nJauhkan aku dari rasa cemas dan ajarkan aku memusatkan pikiran pada hal-hal yang benar dan membangun.\nBimbing aku agar hari ini berkenan bagi-Mu.\nDalam nama Yesus. Amin.' },
  { title: 'Pagi untuk Berjalan Bersama Tuhan', ref: 'Amsal 3:5-6', text: 'Tuhan, aku tidak selalu tahu ke mana harus melangkah.\nPercayakan aku pada hikmat-Mu, bukan pada pengertianku sendiri.\nAku mau melangkah bersama-Mu hari ini, mendengarkan suara-Mu, dan taat pada kehendak-Mu.\nJadikan jalanku lurus sesuai rencana-Mu.\nDalam nama Yesus. Amin.' },
];

const PRAYERS_MALAM = [
  { title: 'Malam yang Tenang', ref: 'Mazmur 4:9', text: 'Tuhan, terima kasih untuk hari yang telah selesai.\nLepaskanlah aku dari beban pikiran dan penyesalan yang tidak perlu.\nAmpunilah kekuranganku hari ini dan berikan hatiku damai sejahtera.\nJagalah aku dan keluarga selama malam ini.\nDalam nama Yesus. Amin.' },
  { title: 'Malam Penuh Perlindungan', ref: 'Mazmur 121:3-4', text: 'Bapa di sorga, Engkau tidak pernah tidur dan tidak pernah lengah.\nAku menitipkan diriku dan keluargaku ke dalam penjagaan-Mu malam ini.\nLindungi kami dari bahaya, ketakutan, dan mimpi buruk.\nBerikan istirahat yang cukup agar esok kami bangun dengan segar.\nDalam nama Yesus. Amin.' },
  { title: 'Malam Syukur', ref: 'Mazmur 119:62', text: 'Tuhan, sebelum tidur aku mengingat kembali kebaikan-Mu hari ini.\nTerima kasih untuk pertolongan, orang-orang yang Engkau kirim, dan hal-hal kecil yang membuatku tersenyum.\nAjarkan aku melepaskan hal yang tidak bisa kukendalikan dan beristirahat di dalam kasih-Mu.\nDalam nama Yesus. Amin.' },
  { title: 'Malam Penyerahan Diri', ref: '1 Petrus 5:7', text: 'Tuhan Yesus, aku menyerahkan segala kekhawatiranku kepada-Mu karena Engkau memeliharaku.\nTenangkan pikiranku, redakan kecemasanku, dan berikan tidur yang nyenyak.\nPerbarui tenagaku untuk melayani-Mu esok hari.\nAku beristirahat dalam perlindungan-Mu.\nDalam nama Yesus. Amin.' },
];

const STORIES = [
  { title: 'Penciptaan Alam Semesta', ref: 'Kejadian 1:1-31', summary: 'Pada mulanya Allah menciptakan langit dan bumi. Dalam enam hari, Allah menciptakan terang, cakrawala, darat dan laut, tumbuhan, matahari dan bintang, binatang, hingga manusia menurut gambar-Nya. Pada hari ketujuh Allah berhenti dan menguduskannya.', moral: 'Allah adalah Pencipta segala sesuatu dan manusia diciptakan untuk hidup dalam hubungan dengan-Nya.' },
  { title: 'Adam dan Hawa di Taman Eden', ref: 'Kejadian 2:4-3:24', summary: 'Allah membentuk manusia dari debu tanah dan memberinya taman Eden yang indah. Namun Adam dan Hawa memakan buah terlarang karena tergoda ular. Mereka berdosa, tetapi Allah tetap menyediakan jalan keselamatan.', moral: 'Ketidaktaatan mendatangkan akibat, tetapi kasih Allah tetap mencari dan memulihkan manusia.' },
  { title: 'Nuh dan Bahtera Besar', ref: 'Kejadian 6-9', summary: 'Karena kejahatan manusia semakin besar, Allah memerintahkan Nuh membangun bahtera. Hujan turun 40 hari 40 malam dan seluruh bumi terendam. Nuh, keluarganya, dan hewan-hewan yang ada di bahtera diselamatkan, lalu Allah membuat perjanjian pelangi.', moral: 'Taat kepada Allah membawa keselamatan, dan Allah setia pada janji-Nya.' },
  { title: 'Menara Babel', ref: 'Kejadian 11:1-9', summary: 'Manusia membangun menara yang menjulang ke langit untuk membuat nama bagi diri mereka sendiri. Allah mengacaukan bahasa mereka sehingga mereka tersebar ke seluruh bumi dan pembangunan berhenti.', moral: 'Kesombongan manusia tidak dapat mengalahkan rencana Allah.' },
  { title: 'Abraham dan Ujian Iman', ref: 'Kejadian 22:1-19', summary: 'Allah menguji Abraham dengan meminta Ishak, anak perjanjiannya, dipersembahkan. Abraham taat dengan iman, tetapi Allah menghentikannya dan menyediakan seekor domba jantan sebagai ganti.', moral: 'Iman sejati percaya bahwa Allah sanggup menyediakan dan memegang janji-Nya.' },
  { title: 'Yusuf di Mesir', ref: 'Kejadian 37-50', summary: 'Yusuf dijual oleh saudara-saudaranya dan dipenjara karena fitnah, tetapi Allah menyertainya. Ia menjadi penguasa Mesir yang bijak dan akhirnya menyelamatkan keluarganya dari kelaparan.', moral: 'Allah dapat mengubah hal buruk menjadi kebaikan bagi mereka yang mengasihi-Nya.' },
  { title: 'Musa dan Laut Merah', ref: 'Keluaran 12-15', summary: 'Allah memakai Musa memimpin Israel keluar dari perbudakan Mesir melalui sepuluh tulah. Ketika Firaun mengejar, Allah membelah Laut Merah sehingga bangsa Israel berjalan di tanah kering dan lolos dari pasukan Mesir.', moral: 'Allah berkuasa menyelamatkan umat-Nya dan berperang bagi mereka.' },
  { title: 'Sepuluh Perintah Allah', ref: 'Keluaran 19-20', summary: 'Di Gunung Sinai, Allah memberikan Sepuluh Perintah kepada Musa sebagai dasar perjanjian dan pedoman hidup umat-Nya, mencakup hubungan dengan Allah dan sesama.', moral: 'Hukum Allah menunjukkan kasih dan kehendak-Nya bagi kehidupan umat-Nya.' },
  { title: 'Daud Mengalahkan Goliat', ref: '1 Samuel 17', summary: 'Goliat raksasa menantang tentara Israel. Daud, gembala muda, maju dengan iman dan lima batu licin di dalam nama TUHAN semesta alam. Satu batu mengenai dahi Goliat dan ia tumbang.', moral: 'Keberanian sejati lahir dari iman kepada Allah, bukan dari kekuatan sendiri.' },
  { title: 'Salomo Memohon Hikmat', ref: '1 Raja-raja 3:1-15', summary: 'Saat diminta meminta apa saja, Salomo memohon hati yang bijak untuk memimpin umat Allah. Allah berkenan dan memberinya hikmat, kekayaan, serta kemuliaan.', moral: 'Prioritas yang benar adalah mencari hikmat Allah di atas harta.' },
  { title: 'Yunus dan Ikan Besar', ref: 'Yunus 1-4', summary: 'Yunus lari dari panggilan Allah untuk memberitakan pertobatan di Niniwe. Ia ditelan ikan besar, berdoa, lalu dimuntahkan. Akhirnya seluruh Niniwe bertobat karena pemberitaannya.', moral: 'Allah penuh belas kasihan dan selalu memberi kesempatan kedua.' },
  { title: 'Daniel di Gua Singa', ref: 'Daniel 6', summary: 'Daniel tetap berdoa kepada Allah meskipun dilarang raja. Ia dilemparkan ke gua singa, tetapi Allah mengutus malaikat-Nya menutup mulut singa-singa itu. Raja Darius memuliakan Allah Daniel.', moral: 'Kesetiaan kepada Allah tidak boleh dikompromikan, bahkan dalam ancaman.' },
  { title: 'Ester Menyelamatkan Bangsanya', ref: 'Ester 4-9', summary: 'Ester, ratu Yahudi di Persia, berani menghadap raja untuk membela bangsanya dari rencana Haman. Allah memberi kemurahan sehingga bangsa Yahudi diselamatkan.', moral: 'Allah dapat memakai keberanian dan kesempatan seseorang untuk menyelamatkan banyak orang.' },
  { title: 'Kelahiran Yesus di Betlehem', ref: 'Lukas 2:1-20', summary: 'Yesus lahir dari Maria di Betlehem dan dibaringkan di palungan. Malaikat memberitakan kabar baik kepada para gembala, yang kemudian datang menyembah Dia.', moral: 'Kabar keselamatan dibawa Allah kepada semua orang, termasuk yang sederhana.' },
  { title: 'Yesus Dibaptis', ref: 'Matius 3:13-17', summary: 'Yesus dibaptis Yohanes di Sungai Yordan. Langit terbuka, Roh Kudus turun seperti burung merpati, dan suara Bapa menyatakan bahwa Yesus adalah Anak-Nya yang dikasihi.', moral: 'Yesus menggenapkan kebenaran dan memperkenalkan misi-Nya sebagai Anak Allah.' },
  { title: 'Lima Roti dan Dua Ikan', ref: 'Yohanes 6:1-15', summary: 'Lima ribu orang lapar mengikuti Yesus. Dengan lima roti jelai dan dua ikan dari seorang anak, Yesus mengucap syukur, memecah-mecahkannya, dan semua orang makan sampai kenyang dengan sisa dua belas bakul.', moral: 'Hal kecil yang diserahkan kepada Yesus dapat menjadi berkat yang melimpah.' },
  { title: 'Anak yang Hilang', ref: 'Lukas 15:11-32', summary: 'Seorang anak meninggalkan rumah dan menghabiskan warisannya. Setelah sengsara, ia kembali kepada ayahnya yang berlari menyambutnya, memeluknya, dan mengadakan pesta. Sang kakak akhirnya diingatkan akan kasih dan kesetiaan ayah.', moral: 'Allah adalah Bapa yang penuh kasih dan mengampuni siapa pun yang kembali kepada-Nya.' },
  { title: 'Yesus Menenangkan Badai', ref: 'Markus 4:35-41', summary: 'Saat perahu diterjang angin badai hebat, Yesus tidur di buritan. Para murid ketakutan membangunkan Dia, lalu Yesus menghardik angin dan laut sehingga menjadi teduh.', moral: 'Yesus memiliki kuasa atas alam dan dapat memberi ketenangan di tengah badai hidup.' },
  { title: 'Penyaliban dan Kebangkitan Yesus', ref: 'Lukas 23-24', summary: 'Yesus disalib di Golgota untuk menanggung dosa dunia, lalu dimakamkan. Pada hari ketiga, kubur-Nya kosong dan para perempuan menemukan kubur-Nya kosong serta diberitahu bahwa Yesus telah bangkit.', moral: 'Kebangkitan Yesus adalah kemenangan atas dosa dan maut bagi semua yang percaya.' },
  { title: 'Pentakosta', ref: 'Kisah Para Rasul 2:1-41', summary: 'Pada hari Pentakosta, Roh Kudus turun atas para murid seperti lidah api. Petrus memberitakan Injil dan sekitar tiga ribu orang percaya lalu dibaptis. Gereja mula-mula bertumbuh dalam pengajaran, persekutuan, dan doa.', moral: 'Roh Kudus memberi kuasa bagi murid-murid untuk menjadi saksi Kristus.' },
  { title: 'Saulus Bertobat di Jalan Damsyik', ref: 'Kisah Para Rasul 9:1-22', summary: 'Saulus yang menganiaya pengikut Kristus dijumpai Yesus dalam kilatan cahaya di jalan menuju Damsyik. Ia buta tiga hari, lalu dikuatkan dan dibaptis, lalu menjadi Paulus yang memberitakan Injil dengan berani.', moral: 'Tidak ada orang yang terlalu jauh untuk disentuh kasih dan panggilan Allah.' },
];

const FIGURES = [
  { name: 'Adam', role: 'Manusia pertama', ref: 'Kejadian 1-5', desc: 'Diciptakan Allah dari debu tanah dan ditempatkan di Taman Eden sebagai suami Hawa serta pengelola ciptaan.' },
  { name: 'Nuh', role: 'Pembangun bahtera', ref: 'Kejadian 6-9', desc: 'Orang benar yang taat membangun bahtera dan diselamatkan Allah bersama keluarganya dari air bah.' },
  { name: 'Abraham', role: 'Bapa orang beriman', ref: 'Kejadian 12-25', desc: 'Dipanggil Allah meninggalkan negerinya, menjadi bapa bangsa Israel, dan menjadi teladan iman serta ketaatan.' },
  { name: 'Sara', role: 'Istri Abraham', ref: 'Kejadian 17-23', desc: 'Ibu Ishak, anak perjanjian yang lahir saat usia sudah tua sebagai bukti kesetiaan janji Allah.' },
  { name: 'Ishak', role: 'Anak perjanjian', ref: 'Kejadian 21-27', desc: 'Putra Abraham dan Sara yang menjadi garis kelanjutan janji Allah kepada Abraham.' },
  { name: 'Yakub', role: 'Bapa leluhur Israel', ref: 'Kejadian 25-50', desc: 'Juga disebut Israel; kedua belas anaknya menjadi leluhur suku-suku bangsa Israel.' },
  { name: 'Yusuf', role: 'Penguasa di Mesir', ref: 'Kejadian 37-50', desc: 'Dijual ke Mesir namun diangkat Allah menjadi penguasa yang bijak dan menyelamatkan keluarganya dari kelaparan.' },
  { name: 'Musa', role: 'Pemimpin pembebasan', ref: 'Keluaran 1-40', desc: 'Dipanggil Allah dari semak yang menyala, memimpin Israel keluar dari Mesir dan menerima Sepuluh Perintah di Sinai.' },
  { name: 'Harun', role: 'Imam besar pertama', ref: 'Keluaran 4; Imamat 8', desc: 'Kakak Musa yang menjadi juru bicaranya dan menjabat imam besar pertama bagi bangsa Israel.' },
  { name: 'Rahab', role: 'Wanita di Yerikho', ref: 'Yosua 2; 6; Ibrani 11:31', desc: 'Menyembunyikan pengintai Israel karena percaya kepada Allah dan tercatat dalam silsilah Yesus.' },
  { name: 'Debora', role: 'Hakim dan nabiah', ref: 'Hakim-hakim 4-5', desc: 'Hakim perempuan yang memimpin Israel dan menyanyikan lagu kemenangan setelah Barak mengalahkan Sisera.' },
  { name: 'Gideon', role: 'Hakim Israel', ref: 'Hakim-hakim 6-8', desc: 'Dipanggil Allah ketika sedang mengirik gandum; dengan tiga ratus orang ia mengalahkan orang Midian.' },
  { name: 'Simson', role: 'Hakim yang kuat', ref: 'Hakim-hakim 13-16', desc: 'Dikaruniai kekuatan luar biasa dari nazar kepada Allah, meski hidupnya penuh pergumulan.' },
  { name: 'Rut', role: 'Nenek moyang Daud', ref: 'Rut 1-4', desc: 'Perempuan Moab yang setia kepada ibu mertuanya Naomi dan kepada Allah Israel; nenek moyang Raja Daud.' },
  { name: 'Samuel', role: 'Nabi dan hakim', ref: '1 Samuel 1-25', desc: 'Dipersembahkan ibu-Nya kepada Allah sejak kecil, menjadi nabi yang diurapi Saul dan Daud sebagai raja.' },
  { name: 'Saul', role: 'Raja pertama Israel', ref: '1 Samuel 9-31', desc: 'Raja pertama Israel yang dipilih Allah, tetapi akhirnya ditolak karena tidak taat.' },
  { name: 'Daud', role: 'Raja dan pemazmur', ref: '1 Samuel 16-17; 2 Samuel; Mazmur', desc: 'Gembala yang mengalahkan Goliat dan menjadi raja Israel; banyak mazmur lahir dari hidupnya.' },
  { name: 'Salomo', role: 'Raja yang bijak', ref: '1 Raja-raja 1-11', desc: 'Putra Daud yang memohon hikmat Allah, membangun Bait Suci, dan dikenal karena kebijaksanaannya.' },
  { name: 'Elia', role: 'Nabi TUHAN', ref: '1 Raja-raja 17-19; 2 Raja-raja 2', desc: 'Nabi yang menentang nabi-nabi Baal di Gunung Karmel dan diangkat ke sorga dengan kereta api.' },
  { name: 'Elisa', role: 'Nabi penerus Elia', ref: '2 Raja-raja 2-13', desc: 'Murid Elia yang menerima dua bagian roh gurunya dan melakukan banyak mujizat di Israel.' },
  { name: 'Yesaya', role: 'Nabi besar', ref: 'Yesaya 1-66', desc: 'Nabi di Yerusalem yang menyampaikan pesan penghakiman dan penghiburan, termasuk nubuat tentang Hamba TUHAN.' },
  { name: 'Yunus', role: 'Nabi yang melarikan diri', ref: 'Yunus 1-4', desc: 'Dipanggil memberitakan pertobatan di Niniwe; ditelan ikan besar lalu taat dan menyaksikan kota itu bertobat.' },
  { name: 'Daniel', role: 'Nabi di pembuangan', ref: 'Daniel 1-12', desc: 'Pemuda Yahudi yang setia kepada Allah di Babel dan diselamatkan dari gua singa.' },
  { name: 'Ester', role: 'Ratu di Persia', ref: 'Ester 1-10', desc: 'Ratu Yahudi yang berani membela bangsanya dari rencana jahat Haman.' },
  { name: 'Nehemia', role: 'Pembangun tembok Yerusalem', ref: 'Nehemia 1-13', desc: 'Pegawai istana Persia yang berdoa, kembali ke Yerusalem, dan memimpin pembangunan kembali tembok kota.' },
  { name: 'Yohanes Pembaptis', role: 'Pelopor Kristus', ref: 'Matius 3; Lukas 1; Yohanes 1', desc: 'Nabi yang menyerukan pertobatan dan membaptis Yesus di Sungai Yordan.' },
  { name: 'Maria', role: 'Ibu Yesus', ref: 'Lukas 1-2; Yohanes 19', desc: 'Perawan Nazaret yang dipilih Allah melahirkan Yesus; teladan ketaatan dan kerendahan hati.' },
  { name: 'Yusuf', role: 'Suami Maria', ref: 'Matius 1-2; Lukas 2', desc: 'Tukang kayu di Nazaret yang taat menjaga dan membesarkan Yesus sebagai anaknya.' },
  { name: 'Petrus', role: 'Rasul', ref: 'Matius 4; 16; Kisah 2-12', desc: 'Nelayan yang dipanggil Yesus, menyangkal lalu dipulihkan, dan menjadi pemimpin gereja mula-mula.' },
  { name: 'Paulus', role: 'Rasul bangsa-bangsa', ref: 'Kisah 9; 13-28; Surat-surat Paulus', desc: 'Bekas penganiaya pengikut Kristus yang bertobat di jalan Damsyik dan menulis banyak surat Perjanjian Baru.' },
  { name: 'Yohanes', role: 'Rasul yang dikasihi', ref: 'Yohanes 13; 19; 1-3 Yohanes; Wahyu', desc: 'Murid Yesus yang dipercaya menjaga Maria dan menulis Injil Yohanes serta kitab Wahyu.' },
  { name: 'Maria Magdalena', role: 'Murid Yesus', ref: 'Lukas 8:2; Yohanes 20:1-18', desc: 'Wanita yang disembuhkan Yesus dan menjadi saksi pertama perjumpaan dengan Yesus yang bangkit.' },
  { name: 'Tomas', role: 'Rasul', ref: 'Yohanes 11:16; 20:24-29', desc: 'Rasul yang awalnya ragu akan kebangkitan, lalu mengaku "Tuhanku dan Allahku" setelah melihat Yesus.' },
  { name: 'Stefanus', role: 'Diaken dan martir pertama', ref: 'Kisah 6-7', desc: 'Salah seorang diaken yang penuh Roh Kudus dan menjadi martir pertama karena memberitakan Kristus.' },
];

const QUIZ = [
  { q: 'Siapa yang membangun bahtera besar?', options: ['Nuh', 'Abraham', 'Musa', 'Daud'], answer: 0, ref: 'Kejadian 6' },
  { q: 'Berapa hari hujan turun pada zaman Nuh?', options: ['7 hari', '12 hari', '40 hari 40 malam', '100 hari'], answer: 2, ref: 'Kejadian 7:12' },
  { q: 'Siapa yang memimpin bangsa Israel keluar dari Mesir?', options: ['Yosua', 'Musa', 'Harun', 'Samuel'], answer: 1, ref: 'Keluaran 12-14' },
  { q: 'Di gunung mana Musa menerima Sepuluh Perintah Allah?', options: ['Gunung Sinai', 'Gunung Karmel', 'Gunung Sion', 'Gunung Nil'], answer: 0, ref: 'Keluaran 19-20' },
  { q: 'Siapa yang mengalahkan raksasa Goliat?', options: ['Saul', 'Yonatan', 'Daud', 'Salomo'], answer: 2, ref: '1 Samuel 17' },
  { q: 'Apa kitab pertama dalam Alkitab?', options: ['Keluaran', 'Kejadian', 'Mazmur', 'Matius'], answer: 1, ref: 'Alkitab' },
  { q: 'Apa kitab terakhir dalam Alkitab?', options: ['Wahyu', 'Yudas', 'Maleakhi', 'Kisah Para Rasul'], answer: 0, ref: 'Alkitab' },
  { q: 'Siapa ibu Yesus?', options: ['Elisabet', 'Maria', 'Marta', 'Rut'], answer: 1, ref: 'Lukas 1:31' },
  { q: 'Di kota mana Yesus dilahirkan?', options: ['Nazaret', 'Betlehem', 'Yerusalem', 'Kapernaum'], answer: 1, ref: 'Lukas 2:4-7' },
  { q: 'Siapa yang membaptis Yesus?', options: ['Petrus', 'Paulus', 'Yohanes Pembaptis', 'Yakobus'], answer: 2, ref: 'Matius 3:13-17' },
  { q: 'Berapa jumlah murid Yesus yang utama?', options: ['7', '10', '12', '70'], answer: 2, ref: 'Lukas 6:13' },
  { q: 'Siapa yang menyangkal Yesus tiga kali?', options: ['Petrus', 'Yohanes', 'Tomas', 'Yudas'], answer: 0, ref: 'Lukas 22:54-62' },
  { q: 'Siapa yang mengkhianati Yesus?', options: ['Yudas Iskariot', 'Barabas', 'Simon orang Zelot', 'Matius'], answer: 0, ref: 'Matius 26:14-16' },
  { q: 'Pada hari ke berapa Allah menciptakan manusia?', options: ['Hari ketiga', 'Hari keempat', 'Hari kelima', 'Hari keenam'], answer: 3, ref: 'Kejadian 1:26-31' },
  { q: 'Siapa yang ditelan ikan besar karena melarikan diri dari panggilan Allah?', options: ['Elia', 'Yunus', 'Amos', 'Hosea'], answer: 1, ref: 'Yunus 1:17' },
  { q: 'Siapa yang diselamatkan dari gua singa?', options: ['Daniel', 'Sadrakh', 'Yusuf', 'Nehemia'], answer: 0, ref: 'Daniel 6' },
  { q: 'Raja Israel siapa yang terkenal karena hikmatnya?', options: ['Saul', 'Daud', 'Salomo', 'Ahab'], answer: 2, ref: '1 Raja-raja 3' },
  { q: 'Siapa yang menulis sebagian besar surat Perjanjian Baru?', options: ['Petrus', 'Paulus', 'Yohanes', 'Lukas'], answer: 1, ref: 'Surat-surat Paulus' },
  { q: 'Apa mujizat pertama Yesus?', options: ['Menyembuhkan orang buta', 'Mengubah air menjadi anggur', 'Menenangkan badai', 'Membangkitkan Lazarus'], answer: 1, ref: 'Yohanes 2:1-11' },
  { q: 'Berapa roti dan ikan yang dipakai Yesus untuk memberi makan lima ribu orang?', options: ['3 roti 2 ikan', '5 roti 2 ikan', '7 roti 5 ikan', '12 roti 12 ikan'], answer: 1, ref: 'Matius 14:17' },
  { q: 'Murid siapa yang berjalan di atas air bersama Yesus?', options: ['Yohanes', 'Petrus', 'Andreas', 'Filipus'], answer: 1, ref: 'Matius 14:28-31' },
  { q: 'Siapa yang menulis sebagian besar kitab Mazmur?', options: ['Musa', 'Daud', 'Salomo', 'Asaf'], answer: 1, ref: 'Mazmur' },
  { q: 'Di taman mana Yesus berdoa sebelum ditangkap?', options: ['Taman Eden', 'Taman Getsemani', 'Taman Babel', 'Taman Zaitun'], answer: 1, ref: 'Matius 26:36' },
  { q: 'Siapa yang menjadi rasul pengganti Yudas Iskariot?', options: ['Matias', 'Barnabas', 'Silas', 'Timotius'], answer: 0, ref: 'Kisah Para Rasul 1:26' },
  { q: 'Siapa yang menafsirkan mimpi Firaun di Mesir?', options: ['Musa', 'Yusuf', 'Daniel', 'Yakub'], answer: 1, ref: 'Kejadian 41' },
  { q: 'Siapa yang memimpin Israel masuk ke Tanah Perjanjian setelah Musa?', options: ['Harun', 'Kaleh', 'Yosua', 'Gideon'], answer: 2, ref: 'Yosua 1' },
  { q: 'Siapa yang melihat Yesus bangkit lebih dahulu di pagi hari Paskah?', options: ['Petrus', 'Maria Magdalena', 'Tomas', 'Yohanes'], answer: 1, ref: 'Yohanes 20:11-18' },
  { q: 'Berapa orang yang percaya dan dibaptis setelah khotbah Petrus pada hari Pentakosta?', options: ['12 orang', '120 orang', 'sekitar 3.000 orang', '5.000 orang'], answer: 2, ref: 'Kisah Para Rasul 2:41' },
];

const NATAL_GREETINGS = [
  'Selamat Natal, {name}! 🎄 Semoga damai Kristus memenuhi hatimu dan rumahmu, serta sukacita Natal menyertai setiap langkahmu di tahun yang baru.',
  'Merry Christmas, {name}! ✨ Kiranya kasih Allah yang dinyatakan melalui kelahiran Yesus menghangatkan hati dan membawa pengharapan baru bagimu dan keluarga.',
  'Selamat Hari Natal, {name}! 🎁 Semoga kehangatan kasih Kristus hadir dalam setiap kebersamaan dan memberkati seluruh keluargamu.',
  'Selamat Natal, {name}! 🌟 Kiranya terang Kristus menerangi jalanmu dan damai sejahtera-Nya tinggal di dalam hatimu selalu.',
];

const PASKAH_GREETINGS = [
  'Selamat Paskah, {name}! ✝️ Kristus telah bangkit! Semoga kemenangan-Nya memberi pengharapan, kekuatan, dan damai sejahtera dalam hidupmu.',
  'Selamat Hari Paskah, {name}! 🕊️ Kiranya kebangkitan Kristus memperbarui imanmu dan menguatkan langkahmu di setiap musim kehidupan.',
  'Selamat Paskah, {name}! 🌅 Karena Kristus hidup, kita memiliki pengharapan yang tidak pernah pudar. Tuhan memberkati!',
  'Selamat Paskah, {name}! 🙏 Semoga sukacita kebangkitan Kristus memenuhi hatimu dan keluarga dengan damai dan kasih.',
];

const NATAL_REFS = ['Lukas 2:8-14', 'Yesaya 9:6', 'Matius 1:23', 'Yohanes 3:16', '2 Korintus 9:15'];
const PASKAH_REFS = ['Matius 28:5-6', 'Lukas 24:5-7', '1 Korintus 15:20-22', 'Yohanes 11:25-26', 'Roma 6:9'];

const DAILY_REFS = [
  'Yohanes 3:16', 'Mazmur 23:1-3', 'Yesaya 41:10', 'Filipi 4:13', 'Yeremia 29:11',
  'Amsal 3:5-6', 'Roma 8:28', 'Yosua 1:9', 'Matius 11:28-30', '1 Korintus 13:4-7',
  'Mazmur 119:105', '2 Timotius 3:16', 'Ibrani 11:1', 'Yakobus 1:5', '1 Petrus 5:7',
  'Matius 6:33', 'Galatia 5:22-23', 'Efesus 2:8-9', 'Mazmur 46:2', 'Yesaya 40:31',
  'Roma 12:12', 'Yohanes 14:6', 'Mazmur 37:4', '2 Korintus 5:17', 'Efesus 6:10-11',
  'Kolose 3:23', '1 Tesalonika 5:16-18', 'Yakobus 1:22', 'Mazmur 34:9', 'Yesaya 26:3',
  'Matius 5:16', 'Roma 15:13', 'Mazmur 121:1-2', '1 Yohanes 4:19', 'Yohanes 16:33',
  'Lukas 1:37', 'Mikha 6:8', 'Zefanya 3:17', 'Mazmur 143:8', '2 Korintus 12:9',
];

module.exports = {
  PRAYERS, DOA_BAPAKAMI_FALLBACK, PRAYERS_PAGI, PRAYERS_MALAM,
  STORIES, FIGURES, QUIZ, NATAL_GREETINGS, PASKAH_GREETINGS,
  NATAL_REFS, PASKAH_REFS, DAILY_REFS,
};
