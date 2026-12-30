const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');
const { uptime, jakarta, bar } = require('./utils');

// Daftar fitur per kategori: [nama perintah, deskripsi]. Harus sama dengan case di folder lib/case/
// (Setelah pemangkasan, hanya tersisa .menu dan .ping.)
const CATEGORIES = {
  downloader: {
    title: 'MENU DOWNLOADER', icon: '📥',
    cmds: [
      ['dl', 'Auto deteksi'],
      ['tiktok', 'TikTok'],
      ['instagram', 'Instagram'],
      ['yt', 'YouTube (MP4/MP3)'],
      ['ytmp3', 'YouTube MP3 langsung dari link'],
      ['ytmp4', 'YouTube MP4 langsung dari link'],
      ['facebook', 'Facebook'],
      ['twitter', 'Twitter/X'],
      ['capcut', 'CapCut'],
      ['cctemp', 'Render template CapCut dari link (otomatis)'],
      ['terabox', 'TeraBox'],
      ['mediafire', 'MediaFire'],
      ['pinterest', 'Pinterest'],
      ['bilibili', 'Bilibili'],
      ['douyin', 'Douyin'],
      ['threads', 'Threads'],
      ['pixiv', 'Pixiv'],
      ['rednote', 'RedNote'],
      ['reddit', 'Reddit'],
      ['sfile', 'SFile'],
      ['pixeldrain', 'Pixeldrain'],
      ['catbox', 'Catbox'],
      ['gdrive', 'Google Drive'],
      ['krakenfiles', 'Krakenfiles'],
      ['doodstream', 'Doodstream'],
      ['sub2unlock', 'Sub2Unlock'],
      ['rekonise', 'Rekonise'],
      ['safelinku', 'Safelinku'],
      ['unshorten', 'Buka shortlink'],
      ['cover', 'Ambil cover (tombol)'],
      ['apkmody', 'APK Mody (download APK)'],
      ['happymod', 'Cari aplikasi mod HappyMod'],
      ['likee', 'Likee downloader'],
      ['mp4upload', 'Mp4Upload downloader'],
      ['npmdl', 'Download package NPM (.tgz)'],
    ],
  },
  sound: {
    title: 'SOUND MENU', icon: '🔊',
    cmds: [
      ['spotify', 'Spotify'],
      ['soundcloud', 'SoundCloud'],
      ['applemusic', 'Apple Music'],
      ['bandcamp', 'Bandcamp'],
      ['music', 'Fitur music'],
      ['applecari', 'Fitur applemusicdl amcari <judul>'],
      ['audio', 'Ambil audio (tombol)'],
      ['spotifysearch', 'Cari lagu Spotify (fallback Deezer)'],
      ['play', 'Cari & kirim MP3 dari YouTube'],
      ['spotifyplay', 'Fitur spotifymp3 spotcari <judul>'],
      ['spotplay', 'Fitur spotifymp3 spotcari <judul>'],
      ['spplay', 'Fitur spotifymp3 spotcari <judul>'],
      ['spotifymp3', 'Fitur spotifymp3 spotcari <judul>'],
      ['spotcari', 'Fitur spotifymp3 spotcari <judul>'],
      ['spdl', 'Fitur spotifymp3 spotcari <judul>'],
      ['playncs', 'Fitur playncs'],
      ['ncssearch', 'Fitur playncs'],
      ['ncsplay', 'Fitur playncs'],
      ['playneromd', 'Fitur Play Nero MD'],
      ['lagu', 'Cari lagu di iTunes'],
      ['lyrics', 'Cari lirik lagu (LRCLIB)'],
      ['chord', 'Cari chord/kunci gitar lagu'],
      ['tomp3', 'Video jadi MP3'],
      ['toaudio', 'Video -> audio MP3'],
      ['towav', 'Audio/video -> WAV'],
      ['toogg', 'Audio/video -> OGG (voice note)'],
      ['tom4a', 'Audio/video -> M4A'],
      ['voice', 'Fitur voice'],
      ['gabungaudio', 'Fitur kumpul'],
      ['mixav', 'Fitur kumpul'],
      ['audioinfo', 'Metadata audio'],
      ['whatmusic', 'Fitur whatmusic'],
      ['shazam', 'Fitur shazam'],
      ['tts', 'Fitur tts'],
      ['ttslist', 'Fitur tts'],
      ['tts2', 'Fitur tts2 [nomor] <teks>'],
      ['tts2list', 'Fitur tts2 [nomor] <teks>'],
      ['listtts2', 'Fitur tts2 [nomor] <teks>'],
      ['animetts', 'Ubah teks jadi suara karakter anime'],
      ['transcribe', 'Ubah suara jadi teks'],
      ['elevenlabs', 'Fitur elevenlabs <teks>'],
      ['eleven', 'Fitur elevenlabs <teks>'],
      ['ttsel', 'Fitur elevenlabs <teks>'],
      ['songai', 'Fitur songai <prompt>'],
      ['songgenerator', 'Fitur songai <prompt>'],
      ['voicecover', 'Fitur songai <prompt>'],
      ['termaicover', 'Fitur songai <prompt>'],
      ['aicover', 'Fitur aicover <model> [pitch]'],
      ['covermodels', 'Fitur aicover <model> [pitch]'],
      ['listcover', 'Fitur aicover <model> [pitch]'],
      ['coverpatrick', 'Fitur aicover <model> [pitch]'],
      ['covervillager', 'Fitur aicover <model> [pitch]'],
      ['covermiku', 'Fitur aicover <model> [pitch]'],
      ['sa', 'Reply audio 1x untuk simpan suara, lalu reply foto jadi stiker bersuara'],
      ['brataudio', 'Reply MP3: lirik nyanyian jadi video brat MP4'],
      ['bratstickeraudio', 'Reply MP3: lirik nyanyian jadi stiker bersuara'],
      ['musicspotifycard', 'Kartu Spotify now-playing dari gambar + audio (MP4)'],
      ['anisong', 'Lagu tema anime [judul/ID]'],
      ['opening', 'Opening anime + preview audio'],
      ['ending', 'Ending anime + preview audio'],
      ['murottal', 'Audio murottal surah/ayat'],
      ['qari', 'Daftar qari'],
      ['listqari', 'Daftar qari'],
      ['kidungjemaat', 'Cari lagu Kidung Jemaat'],
      ['pkj', 'Cari lagu Pelengkap Kidung Jemaat'],
      ['nkb', 'Cari lagu Nyanyikanlah Kidung Baru'],
      ['lagurohani', 'Cari lagu rohani'],
      ['audio8d', 'Efek audio 8D'],
      ['apulsator', 'Efek audio apulsator'],
      ['bass', 'Efek audio bass'],
      ['blown', 'Efek audio blown'],
      ['chorus', 'Efek audio chorus'],
      ['cut', 'Potong audio'],
      ['deep', 'Efek audio deep'],
      ['distortion', 'Efek audio distortion'],
      ['earrape', 'Efek audio earrape'],
      ['fast', 'Efek audio cepat'],
      ['fat', 'Efek audio fat'],
      ['flanger', 'Efek audio flanger'],
      ['nightcore', 'Efek audio nightcore'],
      ['pitch', 'Ubah pitch audio'],
      ['reverb', 'Efek audio reverb'],
      ['robot', 'Efek audio robot'],
      ['smooth', 'Efek audio smooth'],
      ['tremolo', 'Efek audio tremolo'],
      ['tupai', 'Efek suara tupai'],
    ],
  },
  group: {
    title: 'MENU GROUP', icon: '👥',
    cmds: [
      ['add', 'Tambah anggota'],
      ['kick', 'Keluarkan anggota'],
      ['promote', 'Jadikan admin'],
      ['demote', 'Turunkan admin'],
      ['open', 'Buka grup'],
      ['close', 'Tutup grup'],
      ['tagall', 'Tag semua anggota'],
      ['hidetag', 'Tag tersembunyi'],
      ['totag', 'Tag pengirim pesan'],
      ['joincall', 'Join panggilan grup yang sedang berlangsung (admin)'],
      ['playcall', 'Putar lagu di panggilan grup (admin)'],
      ['leavecall', 'Keluar dari panggilan grup (admin)'],
      ['stopcall', 'Hentikan call bot di grup (admin)'],
      ['playlist', 'Lihat lagu yang diputar di call grup'],
      ['durasi', 'Lama bot di call grup ini'],
      ['groupinfo', 'Informasi grup'],
      ['listadmin', 'Daftar admin'],
      ['linkgroup', 'Link grup'],
      ['revoke', 'Reset link grup'],
      ['setname', 'Ubah nama grup'],
      ['setdesc', 'Ubah deskripsi grup'],
      ['welcome', 'Sambutan anggota'],
      ['goodbye', 'Pesan anggota keluar'],
      ['antilink', 'Atur antilink'],
      ['antisticker', 'Anti stiker (hapus)'],
      ['antistickerjomok', 'Anti stiker 18+'],
      ['antibot', 'Anti bot lain (kick)'],
      ['antivirtex', 'Anti virtex/bug'],
      ['antiaudio', 'Anti audio'],
      ['antidocument', 'Anti dokumen'],
      ['antiimage', 'Anti gambar'],
      ['antivideo', 'Anti video'],
      ['antinfsw', 'Anti gambar 18+ (warn)'],
      ['antitagall', 'Anti tagall'],
      ['antispam', 'Anti spam'],
      ['antibahasakasar', 'Anti bahasa kasar'],
      ['antikabur', 'Anti keluar-masuk'],
      ['antiedit', 'Anti edit pesan'],
      ['antiapus', 'Anti hapus pesan'],
      ['setjadwalgc', 'Jadwal buka/tutup grup'],
      ['setppgc', 'Set foto profil grup'],
      ['cekpp', 'Cek foto profil anggota'],
      ['autoacc', 'Auto-approve join request grup (on/off/status)'],
      ['antitagsw', 'Hapus notice tag status/status grup (on/off)'],
      ['antitoxic', 'Anti kata kasar/toxik custom (on/off/metode/warn)'],
      ['addtoxic', 'Tambah kata ke daftar toxic'],
      ['deltoxic', 'Hapus kata dari daftar toxic'],
      ['listtoxic', 'Lihat daftar kata toxic'],
      ['antidana', 'Anti link scam DANA (on/off/metode)'],
      ['antikudeta', 'Anti demote massal admin (on/off)'],
      ['addantilink', 'Tambah domain blacklist link'],
      ['delantilink', 'Hapus domain blacklist link'],
      ['listantilink', 'Lihat domain blacklist link'],
      ['antimedia', 'Blokir semua media sekaligus (on/off)'],
      ['antiswgc', 'Hapus otomatis story/status grup non-admin'],
      ['automedia', 'Stiker otomatis jadi gambar (on/off)'],
      ['autosticker', 'Gambar/video otomatis jadi stiker (on/off)'],
      ['groupadmin', 'Batasi bot hanya untuk admin grup'],
      ['gakpeduli', 'Bot diam total di grup ini (kecuali owner)'],
      ['banchat', 'Ban/buka ban grup dari bot (owner)'],
      ['warn', 'Beri warning ke member (@user alasan)'],
      ['listwarn', 'Lihat daftar warning member'],
      ['resetwarn', 'Reset warning member'],
      ['mulaiabsen', 'Mulai sesi absensi grup'],
      ['absen', 'Tandai hadir di sesi absensi'],
      ['cekabsen', 'Lihat daftar peserta absen'],
      ['hapusabsen', 'Hapus/tutup sesi absensi'],
      ['del', 'Hapus pesan yang dibalas (admin)'],
      ['kickall', 'Kick semua member non-admin (owner, konfirmasi)'],
      ['delppgc', 'Hapus foto profil grup'],
      ['slowmode', 'Batasi kecepatan pesan member (on/off/slow)'],
      ['poll', 'Buat polling/voting di grup'],
      ['giveaway', 'Sistem giveaway grup (start/join/end/reroll)'],
      ['acc', 'Kelola permintaan join manual (list/approve/reject)'],
      ['tagadmin', 'Tag semua admin grup'],
      ['tagmember', 'Tag semua member biasa'],
      ['tagsider', 'Panggil member yang tidak aktif'],
      ['spamtag', 'Spam tag ke user tertentu'],
      ['mampir', 'Tag semua anggota dengan ajakan mampir'],
      ['topchat', 'Top chat member hari ini'],
      ['topaktif', 'Top member paling aktif'],
      ['groupsummary', 'Rekap aktivitas grup hari ini'],
      ['cekonline', 'Member yang aktif 5 menit terakhir'],
      ['sider', 'Daftar member tidak aktif di periode sider'],
      ['settop', 'Atur gaya tampilan top (1/2)'],
      ['resettopchat', 'Reset statistik chat harian'],
      ['resettopaktif', 'Reset statistik aktivitas grup'],
      ['resetsider', 'Mulai ulang periode sider'],
      ['notifclosegroup', 'Notif saat grup ditutup (on/off)'],
      ['notifopengroup', 'Notif saat grup dibuka (on/off)'],
      ['notifpromote', 'Notif saat member dijadikan admin'],
      ['notifdemote', 'Notif saat admin diturunkan'],
      ['notifgantitag', 'Notif perubahan label/tag member'],
      ['notifsholat', 'Pengingat jadwal sholat di grup'],
      ['addcmdsticker', 'Jadikan stiker shortcut command (reply stiker)'],
      ['delstickercmd', 'Hapus shortcut stiker command'],
      ['autoreply', 'Autoreply/smart trigger per grup'],
      ['autoforward', 'Auto forward pesan grup ke chat lain'],
      ['autosambutowner', 'Sambut otomatis saat owner masuk/chat'],
      ['intro', 'Tampilkan pesan intro grup'],
      ['setintro', 'Set pesan intro grup custom'],
      ['resetintro', 'Reset pesan intro ke default'],
      ['rulesgrup', 'Tampilkan aturan grup'],
      ['setrulesgrup', 'Set aturan grup custom'],
      ['resetrulesgrup', 'Reset aturan grup'],
      ['resetwelcome', 'Reset teks welcome ke default'],
      ['resetgoodbye', 'Reset teks goodbye ke default'],
      ['cekidgc', 'Cek ID grup dari link/undangan'],
      ['upswgc', 'Post story grup border hijau (admin)'],
      ['upswgcv2', 'Post story grup ring pink (admin)'],
      ['idr', 'Kartu ID Room Mobile Legends + tombol salin'],
      ['clearchat', 'Bersihkan chat grup'],
      ['closetime', 'Tutup grup otomatis setelah waktu tertentu'],
      ['opentime', 'Buka grup otomatis setelah waktu tertentu'],
    ],
  },
  amrender: {
    title: 'AMRENDER', icon: '🎬',
    cmds: [
      ['amrender', 'Render video dari link preset Alight Motion (interaktif)'],
      ['presetfinder', 'Cari link preset Alight Motion di komentar kreator TikTok'],
    ],
  },
  tools: {
    title: 'TOOLS', icon: '🛠️',
    cmds: [
      ['videogif', 'Video jadi GIF'],
      ['rvo', 'Buka pesan view-once (reply foto/video/audio/dokumen)'],
      ['videotrim', 'Potong video'],
      ['hdfoto', 'Perjelas foto ke HD (3 ✦, 4x=5 ✦)'],
      ['hdvid', 'Perjelas video ke HD (10 ✦, 4x=15 ✦)'],
      ['swhd', 'Status WA HD: reply foto/video (khusus owner)'],
      ['livephoto', 'Live Photo: reply video jadi Motion Photo (alias .photolive)'],
      ['gfxanime1', 'GFX Anime: reply foto latar (karakter animasi + musik)'],
      ['sticker', 'Gambar/video jadi stiker'],
      ['toimg', 'Stiker jadi gambar'],
      ['ocr', 'Baca teks di gambar'],
      ['pdfreader', 'Baca PDF'],
      ['pdfmerge', 'Gabungkan PDF'],
      ['pdfsplit', 'Pisahkan PDF'],
      ['docx', 'Ekstrak DOCX'],
      ['excel', 'Buat Excel'],
      ['zip', 'Buat ZIP'],
      ['unzip', 'Ekstrak ZIP'],
      ['webshot', 'Screenshot website'],
      ['linkpreview', 'Preview URL'],
      ['dns', 'DNS lookup'],
      ['whois', 'Info domain'],
      ['uuid', 'ID unik'],
      ['json', 'Rapikan JSON'],
      ['passwordgen', 'Generate password'],
      ['qr', 'Buat QR code'],
      ['barcode', 'Buat barcode'],
      ['meme', 'Buat meme (custom template)'],
      ['memelist', 'Daftar template meme populer'],
      ['smeme', 'Stiker meme dari gambar sendiri (Atas|Bawah|URL)'],
      ['enc', 'Enkripsi file (AES-256)'],
      ['dec', 'Dekripsi file .enc'],
      ['tourl', 'Upload media ke Zass CDN -> URL'],
      ['tempmail', 'Buat email sementara'],
      ['tempmailinbox', 'Lihat inbox email sementara'],
      ['web2apk', 'Ubah website menjadi APK'],
      ['web2zip', 'Unduh website sebagai ZIP'],
      ['recordweb', 'Rekam tampilan website'],
      ['hash', 'Buat hash teks (md5/sha1/sha256/sha512)'],
      ['nik', 'Baca info dari nomor NIK'],
      ['currency', 'Konversi mata uang'],
      ['crypto', 'Cek harga crypto'],
      ['qr2text', 'Baca isi QR dari gambar'],
      ['comparehp', 'Bandingkan dua perangkat'],
      ['scanaislop', 'Deteksi tulisan buatan AI'],
      ['domainsec', 'Cek keamanan domain'],
      ['amfind', 'Cari preset Alight Motion'],
      ['beautify', 'Rapikan kode JS/JSON/HTML/CSS'],
      ['obfuscate', 'Obfuscate kode JavaScript'],
      ['obflua', 'Obfuscate kode Lua'],
      ['bypassouo', 'Buka link ouo.io'],
      ['ceknsfw', 'Deteksi konten dewasa pada gambar'],
      ['crm', 'Generator relay pesan interaktif (list/button/card/location/contact/newsletter/order)'],
    ],
  },
  sticker: {
    title: 'MENU STICKER', icon: '🎨',
    cmds: [
      ['brat', 'Teks BRAT: pilih berkilau / biasa / video lewat tombol'],
      ['bratg', 'Stiker teks gaya Brat Girl'],
      ['attp', 'Teks warna-warni berkedip'],
      ['ttp', 'Teks diam'],
      ['emoji', 'Emoji jadi stiker'],
      ['emojimix', 'Gabungan dua emoji (😀+😍)'],
      ['addstc', 'Simpan stiker ke koleksi reaksi (reply, maks 50)'],
      ['rstc', 'Kirim stiker sebagai reaksi (reply, bisa banyak: 1 2 3 / 1-3 / 2x5 / all)'],
      ['swm', 'Stiker dengan nama pack sendiri (reply media)'],
      ['take', 'Ganti nama pack stiker orang lain'],
      ['getexif', 'Lihat metadata stiker (pack, author, ID, emoji)'],
      ['setexif', 'Ubah metadata stiker (pack|author)'],
      ['sbg', 'Hapus background jadi stiker'],
      ['circle', 'Bentuk bulat'],
      ['rounded', 'Sudut membulat'],
      ['crop', 'Potong persegi'],
      ['full', 'Utuh tanpa dipotong'],
      ['flip', 'Balik horizontal'],
      ['rotate', 'Putar stiker (rotate 90)'],
      ['wasted', 'Efek wasted di foto jadi stiker'],
      ['triggered', 'Efek triggered jadi stiker'],
      ['jail', 'Efek jail jadi stiker'],
      ['spack', 'Buat sticker pack dari 15–30 foto (reply salah satu foto)'],
      ['stickersearch', 'Cari stiker Sticker.ly (kata kunci)'],
      ['getsticker', 'Stiker acak dari Sticker.ly'],
      ['stickerly', 'Cari/download pack Sticker.ly'],
      ['qc', 'Stiker quote gaya chat (nama + PP)'],
    ],
  },
  game: {
    title: 'MENU GAME', icon: '🎮',
    cmds: [
      ['lemparburung', 'Lempar burung interaktif (15 stage)'],
      ['tebak', 'Tebak angka interaktif (kartu)'],
      ['streak', 'Streak api harian: .streak @teman → .streak terima (khusus grup)'],
      ...require('./games/catalog').GAMES.map((g) => [g.cmd, `${g.emoji} ${g.name}`]),
    ],
  },
  fun: {
    title: 'FUN MENU', icon: '乂',
    cmds: [
      ['confess', 'Confess anonim (di grup)'],
      ['menfess', 'Confess sambil tag orang (grup)'],
      ['truth', 'Pertanyaan truth or dare'],
      ['dare', 'Tantangan dare'],
      ['wouldyourather', 'Lebih baik A atau B?'],
      ['ship', 'Cek kecocokan dua orang (@user/nama/reply)'],
      ['jodoh', 'Ramalan jodoh dua orang'],
      ['match', 'Cek match dua orang'],
      ['rate', 'Rate orang/hal (0-100)'],
      ['cekkhodam', 'Cek khodam seseorang'],
      ['quotes', 'Kata-kata bijak (quote API)'],
      ['motivasi', 'Kata motivasi (advice API)'],
      ['pantun', 'Pantun acak'],
      ['faktaunik', 'Fakta unik acak'],
      ['tebakkepribadian', 'Tebak kepribadian dari nama'],
      ['zodiak', 'Zodiak dari tanggal lahir'],
      ['ramal', 'Ramalan harian kamu'],
      ['artinama', 'Arti nama (huruf awal)'],
      ['artimimpi', 'Arti mimpi (ular, gigi, …)'],
      ['bisakah', 'Tanya "bisakah…?" ke bot'],
      ['apakah', 'Tanya ya/tidak ke bot'],
      ['kapankah', 'Kapan sesuatu terjadi? (ramalan)'],
      ['siapakah', 'Siapa jawabannya? (tebakan nama)'],
      ['bagaimanakah', 'Bagaimana caranya? (tips bot)'],
      ['cocoklogi', 'Hitung cocoklogi lucu (a+b, 18×5…)'],
      ['pickupline', 'Pickup line'],
      ['gombal', 'Gombalan'],
      ['rayuan', 'Rayuan manis'],
      ['bucin', 'Quote bucin'],
      ['galau', 'Quote galau'],
      ['sadboy', 'Quote sadboy'],
      ['sadgirl', 'Quote sadgirl'],
      ['jokes', 'Joke bahasa Inggris (JokeAPI)'],
      ['darkjokes', 'Dark joke (JokeAPI)'],
      ['roast', 'Roast orang (@user/nama)'],
      ['paprandom', 'Foto random (landscape)'],
      ['randompp', 'PP random (kotak)'],
      ['randomwaifu', 'Foto waifu random (nekos.best)'],
      ['randomhusbu', 'Foto husbando random (nekos.best)'],
      ['randomanime', 'Anime random + sinopsis (AniList)'],
      ['randomcat', 'Foto kucing random (cataas)'],
      ['randomdog', 'Foto anjing random (dog.ceo)'],
      ['randommeme', 'Meme random (imgflip)'],
      ['randomfact', 'Fakta acak (API + lokal)'],
      ['randomcolor', 'Warna acak + swatch'],
      ['randomnumber', 'Angka acak [min max]'],
      ['randomname', 'Nama Indonesia acak'],
      ['randomemoji', 'Emoji acak [jumlah]'],
      ['randomtopic', 'Topik obrolan acak'],
      ['randomquestion', 'Pertanyaan random'],
      ['fakexnxx', 'Stiker kartu quote palsu (nama|quote|likes|dislikes)'],
      ['angkaberuntung', 'Hitung angka beruntung / nomor hoki'],
      ['haribaik', 'Cari hari baik untuk keperluan'],
      ['kecocokanweton', 'Cek kecocokan weton dua tanggal lahir'],
      ['ritualprimbon', 'Cari ritual primbon berdasarkan jenis'],
      ['shio', 'Cek shio dari tahun lahir'],
      ['weton', 'Cek weton Jawa dari tanggal lahir'],
      ['blackpink', 'Gambar acak Blackpink'],
      ['lahelu', 'Meme acak dari Lahelu'],
      ['rumahmisteri', 'Cerita misteri/horor acak'],
    ],
  },
  news: {
    title: 'MENU BERITA', icon: '📰',
    cmds: [
      ['antara', 'Berita terkini ANTARA News'],
      ['cnn', 'Berita terkini CNN Indonesia'],
      ['cnbc', 'Berita terkini CNBC Indonesia'],
      ['nasional', 'Berita nasional (CNN Indonesia)'],
      ['dunia', 'Berita internasional (CNN Indonesia)'],
      ['ekonomi', 'Berita ekonomi (ANTARA News)'],
      ['cnnekonomi', 'Berita ekonomi (CNN Indonesia)'],
      ['market', 'Berita pasar & saham (CNBC Indonesia)'],
      ['investasi', 'Berita investasi (Kontan)'],
      ['bola', 'Berita bola & sport (detikSport)'],
      ['bolaokezone', 'Berita bola Okezone'],
      ['bolarepublika', 'Berita bola Republika'],
      ['olahraga', 'Berita olahraga (CNN Indonesia)'],
      ['tekno', 'Berita teknologi (CNN Indonesia)'],
      ['hiburan', 'Berita hiburan (CNN Indonesia)'],
      ['otomotif', 'Berita otomotif (ANTARA News)'],
      ['detiknews', 'Berita terbaru Detik'],
      ['kontan', 'Berita ekonomi Kontan'],
      ['tvone', 'Berita terbaru TVOne'],
    ],
  },
  search: {
    title: 'MENU SEARCH', icon: '🔎',
    cmds: [
      ['ytsearch', 'Cari video YouTube'],
      ['pinsearch', 'Cari gambar (Openverse) + carousel 4 gambar (alias .gimage)'],
      ['wallpaper', 'Cari wallpaper SFW (Wallhaven)'],
      ['google', 'Cari di web (Google/Brave API atau Bing)'],
      ['wiki', 'Cari artikel Wikipedia'],
      ['berita', 'Cari berita (GNews/NewsAPI atau Google News RSS)'],
      ['cuaca', 'Info cuaca kota (Open-Meteo)'],
      ['gempa', 'Info gempa terkini BMKG'],
      ['film', 'Cari film (TMDB atau IMDb)'],
      ['github', 'Cari repositori GitHub'],
      ['npm', 'Cari package NPM'],
      ['resep', 'Cari resep masakan (TheMealDB)'],
      ['steam', 'Cari game Steam (search/detail/specials/top-sellers)'],
      ['kbbi', 'Cari arti kata di KBBI'],
      ['fontsearch', 'Cari font'],
      ['bioskop', 'Jadwal film bioskop (Cinema21/XXI)'],
      ['sekolah', 'Cari data sekolah'],
      ['wagroup', 'Cari grup WhatsApp'],
      ['reverseimage', 'Reverse image / cari sumber gambar'],
      ['linkvertise', 'Cari link Linkvertise'],
    ],
  },
  christian: {
    title: 'MENU CHRISTIAN', icon: '✝️',
    cmds: [
      ['alkitab', 'Alkitab interaktif (kartu HTML) + cari isi (contoh: .alkitab Yohanes 3:16)'],
      ['alkitabapp', 'Alkitab TB lengkap (file HTML interaktif, offline)'],
      ['ayat', 'Tampilkan satu ayat'],
      ['pasal', 'Tampilkan satu pasal'],
      ['randomayat', 'Ayat acak'],
      ['cariayat', 'Cari ayat dari kata kunci'],
      ['renungan', 'Renungan singkat'],
      ['ayatharian', 'Ayat untuk hari ini'],
      ['doakristen', 'Kumpulan doa'],
      ['doabapakami', 'Doa Bapa Kami'],
      ['doapagi', 'Doa pagi'],
      ['doamalam', 'Doa malam'],
      ['kisahalkitab', 'Cerita dari Alkitab'],
      ['tokohalkitab', 'Info tokoh Alkitab'],
      ['quizalkitab', 'Kuis Alkitab'],
      ['tebakayat', 'Game tebak ayat'],
      ['natal', 'Ucapan dan ayat Natal'],
      ['paskah', 'Ucapan dan ayat Paskah'],
    ],
  },
  islamic: {
    title: 'ISLAMIC MENU', icon: '🕌',
    cmds: [
      ['surah', 'Buka surah (nomor/nama)'],
      ['ayat', 'Baca ayat Al-Qur\'an (.ayat 2:255) / Alkitab'],
      ['juz', 'Info juz 1-30'],
      ['tafsir', 'Tafsir ayat (Kemenag)'],
      ['randomayat', 'Ayat Al-Qur\'an acak'],
      ['surahlist', 'Daftar 114 surah'],
      ['doaharian', 'Doa harian acak'],
      ['dzikirpagi', 'Dzikir pagi'],
      ['dzikirpetang', 'Dzikir petang'],
      ['asmaulhusna', '99 nama Allah'],
      ['jadwalsholat', 'Jadwal sholat [kota]'],
      ['imsak', 'Waktu imsak & subuh [kota]'],
      ['arahkiblat', 'Arah kiblat [kota]'],
      ['hadits', 'Hadits acak / Arbain'],
      ['quizislam', 'Kuis Islam'],
      ['hafalan', 'Catatan hafalan ayat'],
      ['khatam', 'Progress khatam 30 juz'],
      ['al-quranapp', 'Al-Qur\'an lengkap (file HTML interaktif, offline)'],
    ],
  },
  convert: {
    title: 'CONVERT MENU', icon: '🔄',
    cmds: [
      ['convert', 'Konversi media otomatis (balas media / .convert mp3)'],
      ['tosticker', 'Gambar/video -> stiker'],
      ['toimage', 'Stiker -> gambar'],
      ['tovideo', 'GIF/stiker animasi -> video MP4'],
      ['togif', 'Video -> GIF'],
      ['tomedia', 'Stiker animasi -> video MP4'],
      ['topdf', 'Gambar/dokumen/teks -> PDF'],
      ['totxt', 'Dokumen/gambar -> teks (.txt)'],
      ['todocx', 'Dokumen/teks -> DOCX'],
      ['toxlsx', 'Data (teks/JSON/CSV) -> Excel'],
      ['tocsv', 'Excel/data -> CSV'],
      ['topptx', 'Dokumen/teks -> PowerPoint'],
      ['tojpg', 'Gambar -> JPG'],
      ['topng', 'Gambar -> PNG'],
      ['towebp', 'Gambar -> WebP'],
      ['tojpeg', 'Gambar -> JPEG'],
      ['toico', 'Gambar -> ikon ICO'],
      ['toavif', 'Gambar -> AVIF'],
      ['tobmp', 'Gambar -> BMP'],
      ['compress', 'Kompres gambar/video/audio [kualitas]'],
      ['resize', 'Ubah ukuran: .resize 800 / 800x600 / 50%'],
      ['crop', 'Potong gambar (persegi / WxH)'],
      ['rotate', 'Putar gambar [derajat, default 90]'],
      ['flip', 'Balik gambar horizontal'],
      ['mirror', 'Efek cermin (setengah gambar)'],
      ['blur', 'Blur gambar [1-20]'],
      ['sharpen', 'Pertajam gambar'],
      ['grayscale', 'Hitam-putih'],
      ['removebg', 'Hapus background gambar (AI)'],
      ['upscale', 'Tingkatkan resolusi gambar ke HD'],
      ['tobase64', 'File -> teks Base64'],
      ['frombase64', 'Base64 -> file'],
      ['tobinary', 'Teks -> kode biner'],
      ['tohex', 'Teks -> heksadesimal'],
      ['tomorse', 'Teks -> kode Morse'],
      ['touppercase', 'Teks -> HURUF KAPITAL'],
      ['tolowercase', 'Teks -> huruf kecil'],
      ['toqr', 'Teks/link -> QR code'],
      ['stickerinfo', 'Info stiker (pack/author)'],
      ['exif', 'Metadata EXIF foto'],
      ['metadata', 'Info detail file media'],
    ],
  },
  anime: {
    title: 'ANIME MENU', icon: '⛩️',
    cmds: [
      ['anime', 'Cari anime / detail anime (judul atau ID)'],
      ['animeinfo', 'Detail anime (ID/judul)'],
      ['animelist', 'Daftar anime trending / hasil pencarian'],
      ['animeongoing', 'Anime musim ini yang sedang tayang'],
      ['animeseason', 'Anime berdasarkan musim (.animeseason winter 2026)'],
      ['animetop', 'Anime rating tertinggi'],
      ['animerecommend', 'Rekomendasi dari anime (judul/ID)'],
      ['animenews', 'Berita/episode anime terbaru'],
      ['animetrailer', 'Trailer YouTube anime'],
      ['animecharacter', 'Cari karakter anime'],
      ['characterinfo', 'Detail karakter (nama/ID)'],
      ['charactervoice', 'Pengisi suara karakter'],
      ['seiyuu', 'Cari & detail pengisi suara'],
      ['animequote', 'Quote anime (AnimeChan)'],
      ['randomanime', 'Anime acak + poster'],
      ['randomcharacter', 'Karakter acak + detail'],
      ['randomwaifu', 'Waifu acak'],
      ['randomhusbu', 'Husbu acak'],
      ['waifurate', 'Rate waifu (gambar + skor)'],
      ['husburate', 'Rate husbu (gambar + skor)'],
      ['waifupic', 'Gambar waifu'],
      ['husbupic', 'Gambar husbu'],
      ['animewallpaper', 'Wallpaper anime (Wallhaven)'],
      ['animeposter', 'Poster anime [judul]'],
      ['animemanga', 'Cari manga'],
      ['mangainfo', 'Detail manga (ID/judul)'],
      ['mangarecommend', 'Rekomendasi manga'],
      ['topmanga', 'Manga rating tertinggi'],
      ['animegenre', 'Anime per genre (.animegenre Action)'],
      ['animeyear', 'Anime per tahun (.animeyear 2024)'],
      ['animestudio', 'Anime per studio (.animestudio MAPPA)'],
      ['animesearch', 'Pencarian anime (list tombol)'],
      ['animequiz', 'Kuis anime (tombol A-D)'],
      ['guessanime', 'Tebak anime dari poster blur'],
      ['guesscharacter', 'Tebak karakter dari gambar blur'],
      ['animefact', 'Fakta unik seputar anime'],
      ['animevs', 'Bandingkan dua anime (A | B)'],
      ['animecalendar', 'Jadwal tayang anime (WIB)'],
      ['animewatch', 'Tempat nonton resmi anime'],
      ['anichin', 'Katalog anime/donghua Anichin'],
      ['aniwaves', 'Katalog anime AniWaves'],
      ['donghub', 'Katalog anime/donghua DongHub'],
      ['dongworld', 'Katalog anime/donghua DongWorld'],
      ['nontonanimeid', 'Katalog anime NontonAnimeID'],
      ['otakudesu', 'Katalog anime Otakudesu'],
      ['samehadaku', 'Katalog anime Samehadaku'],
      ['keikomik', 'Katalog manga Keikomik'],
      ['komiku', 'Katalog manga Komiku'],
      ['mangadex', 'Katalog manga MangaDex'],
      ['softkomik', 'Katalog manga Softkomik'],
      ['webtoon', 'Webtoon (home/jadwal)'],
    ],
  },
  stalk: {
    title: 'STALK MENU', icon: '🕵️',
    cmds: [
      ['stalk', 'Stalk user WA (@user/reply/nomor)'],
      ['robloxstalk', 'Profil Roblox (username/ID)'],
      ['robloxid', 'Cari Roblox User ID dari username'],
      ['robloxgame', 'Info game Roblox (Universe ID/URL)'],
      ['robloxgroup', 'Info grup Roblox (ID/URL)'],
      ['robloxavatar', 'Avatar Roblox full-body'],
      ['robloxfriends', 'Jumlah/daftar teman publik Roblox'],
      ['robloxbadges', 'Badge Roblox user'],
      ['tiktokstalk', 'Profil TikTok publik (@user)'],
      ['instagramstalk', 'Profil Instagram publik (@user)'],
      ['githubstalk', 'Akun GitHub (username)'],
      ['npmstalk', 'Package milik maintainer NPM'],
      ['facebookstalk', 'Profil Facebook publik (username/URL)'],
      ['twitterstalk', 'Profil X/Twitter (@user)'],
      ['threadsstalk', 'Profil Threads (@user)'],
      ['youtubestalk', 'Info channel YouTube (@handle/URL)'],
      ['ytstalk', 'Statistik channel YouTube'],
      ['twitchstalk', 'Channel Twitch (status/game/live)'],
      ['discordstalk', 'Profil Discord (User ID snowflake)'],
      ['spotifystalk', 'Profil Spotify (tautan profil)'],
      ['steamstalk', 'Profil Steam (vanity/URL/SteamID64)'],
      ['minecraftstalk', 'Profil Minecraft (username)'],
      ['npmsearch', 'Cari package NPM'],
      ['pypistalk', 'Info package PyPI'],
      ['domainstalk', 'Info domain (RDAP + DNS)'],
      ['dnslookup', 'DNS domain [tipe: A/AAAA/MX/NS/TXT…]'],
      ['iplookup', 'Info IP publik (kosong = IP server)'],
      ['whois', 'Registrasi domain (via TOOLS)'],
      ['webstalk', 'Teknologi website (URL/domain)'],
      ['bloodstrike', 'Stalk profil Blood Strike'],
      ['chessstalk', 'Stalk profil Chess.com'],
      ['genshin', 'Stalk profil Genshin Impact'],
      ['hsrstalk', 'Stalk profil Honkai Star Rail'],
      ['pubg', 'Stalk profil PUBG'],
      ['ffstalk', 'Stalk profil Free Fire'],
      ['ttrepost', 'Stalk repost TikTok'],
    ],
  },
  canvas: {
    title: 'MAKER MENU', icon: '🖼️',
    cmds: [
      ['wastedimg', 'Efek WASTED (kirim/balas foto atau URL)'],
      ['toanime', 'Reply foto: pilih gaya anime lewat tombol (AnimeGANv3)'],
      ['ektp', 'E-KTP (nama | ttl | alamat)'],
      ['igcard', 'Profil IG (username | nama)'],
      ['fakech', 'Channel palsu (nama | pengikut | jam)'],
      ['fakegopay', 'GoPay palsu (saldo | koin | terpakai | bulan)'],
      ['fakeovo', 'OVO palsu (jumlah)'],
      ['petrick', 'Petrick (nama | teks)'],
      ['fakeig', 'Post IG palsu (nama | teks)'],
      ['fakedana', 'DANA palsu (saldo)'],
      ['fakeff', 'Free Fire (username)'],
      ['fakeml', 'Mobile Legends (username | rank)'],
      ['fakewafat', 'Kartu wafat (nama | lahir | wafat)'],
      ['quoteimg', 'Kutipan jadi gambar (teks | author | ukuran)'],
      ['fakecall', 'Panggilan palsu (nama | durasi)'],
      ['fakeafinitas', 'Kartu afinitas (foto/URL)'],
      ['stktolol', 'STK Tolol (nama)'],
      ['iqc', 'Chat iPhone IQC: teks|jam lalu pilih warna'],
      ['drakememe', 'Meme Drake (teks atas|teks bawah)'],
      ['fakengl', 'Fake NGL (pesan)'],
      ['ffduo', 'FF Duo (user1|user2|template)'],
      ['jarvis', 'Meme Jarvis (teks)'],
      ['twobuttons', 'Meme dua tombol (teks1|teks2|teks3)'],
      ['ultramilk', 'Pasang foto di kemasan Ultra Milk'],
    ],
  },
  canvasvideo: {
    title: 'MAKE VIDEO', icon: '🎬',
    cmds: [
      ['hamburger', 'Reply 2 foto → remove background keduanya → jadi video hamburger'],
      ['mountaincanvas', '5 foto + 1 video jadi video canvas (balas media ke-6)'],
      ['koranpaper', 'Teks jadi video koran + audio opsional (maks 21 dtk)'],
    ],
  },
  ai: {
    title: 'AI MENU', icon: '🧠',
    cmds: [
      ['ai', 'Tanya AI (model default)'],
      ['gpt', 'GPT-4.1 Nano'],
      ['gpt5', 'GPT-5 Nano'],
      ['gpt41', 'GPT-4.1 Nano (GPT 5)'],
      ['claude', 'Claude Haiku 4.5'],
      ['deepseek', 'DeepSeek V3.2'],
      ['llama', 'Llama 3.3 70B'],
      ['gemini', 'Gemini 2.5 Flash Lite'],
      ['gemma', 'Gemma 4'],
      ['qwen', 'Qwen3 Next 80B'],
      ['qwq', 'QWQ 32B (reasoning, lambat)'],
      ['gptoss', 'GPT OSS 120B'],
      ['unlimited', 'Unlimited AI'],
      ['chatgpt', 'ChatGPT'],
      ['aiimg', 'Ubah gaya foto AI (balas gambar + prompt)'],
      ['aimodel', 'Daftar model AI'],
      ['humanize', 'Ubah teks AI jadi lebih manusiawi'],
      ['paraphrase', 'Parafrase teks (santai/formal/akademik)'],
      ['summarize', 'Ringkas teks panjang'],
      ['gptimage', 'Buat gambar dari deskripsi teks (GPT Image)'],
      ['nanobanana', 'Buat gambar dari deskripsi teks (Nano Banana)'],
      ['img2vid', 'Ubah gambar menjadi video'],
      ['text2vid', 'Buat video dari deskripsi teks'],
      ['to3d', 'Gaya foto 3D AI'],
      ['tocyberpunk', 'Gaya foto cyberpunk AI'],
      ['todisney', 'Gaya foto Disney AI'],
      ['tohitam', 'Gaya foto hitam AI'],
      ['tojepang', 'Gaya foto Jepang AI'],
      ['tolego', 'Gaya foto Lego AI'],
      ['tomanga', 'Gaya foto manga AI'],
      ['tooil', 'Gaya foto oil painting AI'],
      ['topixar', 'Gaya foto Pixar AI'],
      ['tosketch', 'Gaya foto sketch AI'],
      ['kobo', 'Chat persona AI Kobo'],
      ['jokowi', 'Chat persona AI Jokowi'],
      ['prabowo', 'Chat persona AI Prabowo'],
      ['waguri', 'Chat persona AI Waguri'],
      ['wanglin', 'Chat persona AI Wang Lin'],
    ],
  },
  push: {
    title: 'PUSH MENU', icon: '📤',
    cmds: [
      ['jpm1', 'Broadcast teks ke semua grup (jeda 3 detik/grup)'],
      ['jpm2', 'Broadcast teks|jeda_ms (1000 = 1 detik)'],
      ['listgc', 'Daftar grup bot: nomor, ID, nama, jumlah member'],
      ['pushkontak', 'DM semua member grup: idgc|pesan (+ balas foto)'],
      ['pushkontak2', 'Pilih grup lewat tombol list lalu DM member (5 detik/kontak)'],
      ['stoppush', 'Hentikan JPM / pushkontak yang sedang berjalan'],
    ],
  },
  store: {
    title: 'STORE MENU', icon: '🏪',
    cmds: [
      ['store', 'Panduan store (perintah + hak akses)'],
      ['addlist', 'Tambah item: key@isi [A]'],
      ['updatelist', 'Ubah item: key@isi [A]'],
      ['dellist', 'Hapus satu item [A]'],
      ['list', 'Tampilkan semua item'],
      ['getlist', 'Lihat satu item / ketik keyword'],
      ['setlist', 'Ubah template daftar [A]'],
      ['resetlist', 'Hapus semua item [A]'],
      ['proses', 'Notif "diproses" (balas order) [A]'],
      ['done', 'Selesai + undang testimoni (balas order) [A]'],
      ['setproses', 'Ubah template proses [A]'],
      ['setdone', 'Ubah template selesai [A]'],
      ['changeproses', 'Alias setproses [A]'],
      ['changedone', 'Alias setdone [A]'],
      ['delproses', 'Reset template proses [A]'],
      ['deldone', 'Reset template selesai [A]'],
      ['pay', 'Info pembayaran'],
      ['payment', 'Info pembayaran (alias)'],
      ['qris', 'Kirim gambar QRIS'],
      ['setpay', 'Atur pembayaran/QRIS [O/A]'],
      ['delpay', 'Hapus pembayaran [O/A]'],
      ['tambah', 'Kalkulator: a + b'],
      ['kurang', 'Kalkulator: a - b'],
      ['kali', 'Kalkulator: a x b'],
      ['bagi', 'Kalkulator: a / b'],
      ['produk', 'Katalog harga'],
      ['harga', 'Katalog harga (alias)'],
      ['order', 'Form pesanan: nama [jumlah]'],
      ['cekresi', 'Cek resi: kurir noresi'],
      ['testi', 'Lihat testimoni / kirim ulasan 1-5★'],
      ['addtesti', 'Tambah testimoni + kartu [A/pelanggan]'],
      ['rekap', 'Rekap transaksi [A]'],
    ],
  },
  rpg: {
    title: 'RPG DYNASTY', icon: '🏰',
    cmds: [
      ['profile', 'Kartu profil RPG (level, saldo, HP…)'],
      ['rpg', 'Menu RPG interaktif (gambar + tombol aksi & karakter)'],
      ['daily', 'Hadiah harian'], ['weekly', 'Hadiah mingguan'], ['monthly', 'Hadiah bulanan'],
      ['adventure', 'Petualangan acak (EXP & item)'],
      ['dungeon', 'Lawan monster berlapis s/d boss'],
      ['raid', 'Serang boss dunia bareng pemain lain'],
      ['mining', 'Tambang batu/besi/emas/berlian'],
      ['fishing', 'Mancing ikan & harta karam'],
      ['hunt', 'Berburu daging & kulit'],
      ['farm', 'Lihat ladang'], ['plant', 'Tanam bibit'], ['harvest', 'Panen'],
      ['chop', 'Tebang kayu'],
      ['cook', 'Masak makanan (+stamina)'],
      ['craft', 'Buat senjata/armor/tool/potion'],
      ['upgrade', 'Tingkatkan equipment (+level)'],
      ['equip', 'Pasang senjata/armor/tool'],
      ['unequip', 'Lepas equipment'],
      ['inventory', 'Isi tas kamu'],
      ['shop', 'Toko bot'], ['buy', 'Beli dari shop'], ['sell', 'Jual ke shop'],
      ['market', 'Jual/beli antar pemain'],
      ['auction', 'Lelang item (10 menit)'],
      ['trade', 'Tawar-menawar item antar pemain'],
      ['bank', 'Saldo bank (aman dari rampok)'],
      ['deposit', 'Simpan uang ke bank'], ['withdraw', 'Tarik uang dari bank'],
      ['loan', 'Pinjam uang berbunga 20%'],
      ['transfer', 'Kirim uang/item ke pemain lain'],
      ['rob', 'Rampok wallet pemain lain (bank aman!)'],
      ['duel', 'PvP taruhan wallet'],
      ['arena', 'Peringkat PvP & lawan penjaga arena'],
      ['heal', 'Pakai potion (pulihkan HP)'],
      ['pet', 'Lihat peliharaan'], ['adopt', 'Adopsi peliharaan'],
      ['feed', 'Beri makan peliharaan'], ['petfight', 'Tarungkan peliharaanmu'],
      ['gacha', 'Undi item langka (300💰)'],
      ['skill', 'Skill & skill point'], ['learn', 'Pelajari skill'],
      ['class', 'Pilih karakter: warrior/mage/archer/golem/titan/phoenix/vampire/elf'],
      ['job', 'Pilih pekerjaan (miner/farmer/…)'],
      ['work', 'Kerja dapat gold (cd 60 dtk)'],
      ['quest', 'Quest harian + klaim hadiah'],
      ['achievement', 'Pencapaian & gelar'],
      ['guild', 'Buat/gabung/info guild'],
      ['guildwar', 'Perang antar guild'],
      ['house', 'Rumahmu'], ['build', 'Bangun rumah/bangunan'],
      ['marry', 'Lamar pemain lain'], ['cerai', 'Cerai (denda 500💰)'],
      ['rank', 'Leaderboard level/gold/duel/power'],
      ['slot', 'Slot taruhan gold'], ['casino', 'Kasino (slot)'],
      ['dice', 'Tebak dadu 1-6 (4x)'], ['suit', 'Suit vs bot (1,8x)'],
      ['coinflip', 'Koin kepala/ekor (1,9x)'],
      ['lottery', 'Undian harian berhadiah jackpot'],
      ['event', 'Event waktu terbatas saat ini'],
      ['rebirth', 'Lahir ulang dg bonus permanen (Lv5+)'],
      ['reset', 'Reset total profil RPG'],
      ['bounty', 'Papan buronan kerajaan'],
      ['limit', 'Info Limit RPG'],
      ['buylimit', 'Beli paket Limit RPG dengan gold'],
      ['keluarga', 'Kartu keluarga & status pernikahan'],
      ['kencan', 'Kencan romantis dengan pasangan'],
      ['adopsi', 'Adopsi anak ke keluarga'],
      ['nafkah', 'Beri uang belanja ke pasangan'],
      ['transactions', 'Riwayat transaksi RPG'],
    ],
  },
  owner: {
    title: 'OWNER MENU', icon: '👑',
    cmds: [
      ['ownermenu', 'Menu khusus owner ini'],
      ['public', 'Mode public (semua user)'],
      ['self', 'Mode self (hanya owner)'],
      ['addowner', 'Tambah owner (nomor)'],
      ['delowner', 'Hapus owner (nomor)'],
      ['addlimit', 'Tambah credit user: .addlimit <nomor> <jumlah>'],
      ['dellimit', 'Kurangi credit user: .dellimit <nomor> <jumlah>'],
      ['addprem', 'Jadikan premium + 500 ✦: .addprem <nomor>'],
      ['listprem', 'Lihat daftar user premium'],
      ['delprem', 'Cabut status premium: .delprem <nomor>'],
      ['setspam', 'Cooldown antar command (dtk): .setspam <detik>'],
      ['setppbot', 'Ganti PP bot (balas gambar)'],
      ['setconfig', 'Set config: .setconfig <varian> <nilai>'],
      ['setmenu', 'Ganti versi menu tampilan: .setmenu v2 / v3 / v4 (owner)'],
      ['banuser', 'Ban + blokir user (nomor/reply/mention)'],
      ['delbanuser', 'Cabut ban user'],
      ['blacklist', 'Blacklist user/grup sementara atau permanen'],
      ['unblacklist', 'Hapus user/grup dari blacklist'],
      ['listblacklist', 'Daftar blacklist aktif'],
      ['blacklistgc', 'Blacklist grup lewat picker (owner)'],
      ['unblacklistgc', 'Hapus grup dari blacklist lewat picker (owner)'],
      ['onlygroup', 'Mode hanya grup (PM non-owner diblokir): on/off'],
      ['addmoney', 'Tambah saldo RPG user: .addmoney <jumlah>'],
      ['setmoney', 'Atur saldo RPG user: .setmoney <jumlah>'],
      ['delmoney', 'Kurangi saldo RPG user: .delmoney <jumlah>'],
      ['offcommand', 'Nonaktifkan command: .offcommand <nama>'],
      ['oncommand', 'Aktifkan command lagi: .oncommand <nama>'],
      ['ceklog', 'Lihat log bot terakhir: .ceklog [n]'],
      ['cekidch', 'Cek ID & link channel WA: .cekidch [link/ID channel] (owner)'],
      ['deletecommand', 'Hapus command permanen dari case'],
      ['restart', 'Restart bot'],
    ],
  },
  nokos: {
    title: 'NOKOS PUSAT (OTP)', icon: '📱',
    cmds: [
      ['nokosmenu', 'Beli nomor virtual/OTP + top up saldo'],
      ['nokostopup', 'Top up saldo nominal lain (QRIS)'],
      ['nokosowner', 'Panel owner Nokos: mutasi, user, pesanan, webhook (owner)'],
      ['nokossaldo', 'Saldo akun API Nokos (owner)'],
      ['nokosmutasi', 'Mutasi saldo API Nokos (owner)'],
      ['nokoswebhook', 'Webhook OTP (owner)'],
      ['nokoslayanan', 'Katalog layanan API (owner)'],
      ['nokosserver', 'Penawaran server API (owner)'],
      ['nokosdeposit', 'Deposit saldo API Nokos (owner)'],
      ['nokosriwayat', 'Riwayat pesanan API (owner)'],
    ],
  },
  sewa: {
    title: 'SEWA BOT', icon: '💎',
    cmds: [
      ['sewa', 'Info & harga sewa bot'],
      ['sewamode', 'Mode penegakan sewa on/off (owner)'],
      ['addsewa', 'Aktifkan sewa di grup ini: .addsewa 30d (owner)'],
      ['perpanjang', 'Perpanjang masa sewa (owner)'],
      ['setexpired', 'Atur tanggal habis sewa (owner)'],
      ['delsewa', 'Akhiri sewa (backup + bersih + keluar) (owner)'],
      ['listsewa', 'Daftar semua sewa (owner)'],
      ['sewaexpired', 'Daftar sewa yang habis (owner)'],
      ['pausesewa', 'Pause/lanjut sewa (owner)'],
      ['pindahsewa', 'Pindah sewa ke grup lain (owner)'],
      ['cari', 'Cari sewa by nama/nomor (owner)'],
      ['statussewa', 'Status sewa grup ini'],
      ['laporan', 'Laporan sewa bot / grup ini'],
      ['riwayat', 'Riwayat kejadian sewa'],
      ['ban', 'Ban user dari bot di grup ini (owner grup)'],
      ['unban', 'Cabut ban grup (owner grup)'],
      ['setminmember', 'Member minimum agar bot aktif (owner grup)'],
      ['lockjoin', 'Kunci join: tendang member baru (owner grup)'],
      ['backupsewa', 'Backup data grup ini (zip)'],
      ['restore', 'Pulihkan backup sewa (balas file zip)'],
      ['broadcastsewa', 'Broadcast ke semua grup sewa (owner)'],
    ],
  },
  novel: {
    title: 'NOVEL MENU', icon: '📖',
    cmds: [
      ['fictionme', 'Cari novel FictionMe'],
      ['freenovel', 'Cari novel FreeNovel'],
      ['novelbin', 'Cari novel NovelBin'],
      ['webnovel', 'Cari novel WebNovel'],
      ['wtrlab', 'Cari novel WTR-LAB'],
    ],
  },
};

const ALIASES = {
  help: 'menu',
  nks: 'nokosmenu', nokos: 'nokosmenu',
  tt: 'tiktok', ttdl: 'tiktok', tiktokdl: 'tiktok',
  ttmp3: 'audio', ttmusic: 'audio', ttaudio: 'audio',
  ig: 'instagram', igdl: 'instagram', instagramdl: 'instagram',
  youtube: 'yt', youtubedl: 'yt', yta: 'ytmp3', ytv: 'ytmp4',
  fb: 'facebook', fbdl: 'facebook', facebookdl: 'facebook',
  tw: 'twitter', twdl: 'twitter', twitterdl: 'twitter',
  cc: 'capcut', ccdl: 'capcut', capcutdl: 'capcut',
  tb: 'terabox', tbdl: 'terabox', teraboxdl: 'terabox',
  mf: 'mediafire', mfdl: 'mediafire', mediafiredl: 'mediafire',
  thumb: 'cover',
  sp: 'spotify', spot: 'spotify', spotifydl: 'spotify',
  scloud: 'soundcloud', scdl: 'soundcloud',
  am: 'applemusic', apple: 'applemusic',
  pin: 'pinterest', pindl: 'pinterest',
  bili: 'bilibili', dy: 'douyin', th: 'threads', px: 'pixiv',
  xhs: 'rednote', rednotedl: 'rednote',
  rd: 'reddit', redditdl: 'reddit',
  sf: 'sfile', pd: 'pixeldrain', cb: 'catbox', gd: 'gdrive',
  kf: 'krakenfiles', ds: 'doodstream', s2u: 'sub2unlock',
  rekon: 'rekonise', sfl: 'safelinku', us: 'unshorten',
  encrypt: 'enc', decrypt: 'dec', enkripsi: 'enc', dekripsi: 'dec',
  hdphoto: 'hdfoto', hdvideo: 'hdvid', upscale: 'hdfoto', hdimg: 'hdfoto',
  rps: 'suit', angka: 'tebakangka',
  profil: 'profile', leaderboard: 'rank', clan: 'guild',
  karakter: 'class', hero: 'class',
  wyr: 'wouldyourather', pickup: 'pickupline', khodam: 'cekkhodam',
  darkjoke: 'darkjokes', fakta: 'faktaunik', waifu: 'randomwaifu', husbando: 'randomhusbu',
  // CONVERT MENU: nama "to…" dirutekan ke implementasi lama yang sama
  tosticker: 'sticker', toimage: 'toimg', togif: 'videogif', toaudio: 'tomp3',
  toqr: 'qr', stickerinfo: 'getexif',
  // ANIME MENU
  topanime: 'animetop', jadwalanime: 'animecalendar', carimanga: 'animemanga', studionime: 'animestudio',
  // STALK MENU
  roblox: 'robloxstalk', igstalk: 'instagramstalk', // CATATAN: jangan alias 'tiktok' — itu perintah downloader!
  // SEARCH MENU
  yts: 'ytsearch', putar: 'play', spsearch: 'spotifysearch', lirik: 'lyrics',
  gimage: 'pinsearch', wp: 'wallpaper', search: 'google', wikipedia: 'wiki',
  news: 'berita', weather: 'cuaca', earthquake: 'gempa', movie: 'film',
  gh: 'github', recipe: 'resep',
  ytchannel: 'youtubestalk', mcstalk: 'minecraftstalk',
  // CANVAS MENU
  canvas: 'canvasmenu', gopay: 'fakegopay', ovo: 'fakeovo', dana: 'fakedana',
  mountain: 'mountaincanvas', videocanvas: 'mountaincanvas', canvasvid: 'mountaincanvas', cv: 'mountaincanvas',
  freefire: 'fakeff', mobilelegends: 'fakeml', mlbb: 'fakeml',
  igprofile: 'igcard', wafat: 'fakewafat', tolol: 'stktolol',
  // STORE MENU
  toko: 'store', payment2: 'pay',
  stickeraudio: 'sa', stikeraudio: 'sa', audsticker: 'sa', stickersound: 'sa',
  addsticker: 'addstc', stcadd: 'addstc', savestc: 'addstc',
  reactsticker: 'rstc', stcreact: 'rstc', reactstc: 'rstc',
  readviewonce: 'rvo', viewonce: 'rvo', readvo: 'rvo', openvo: 'rvo', vv: 'rvo', vo: 'rvo',
  // SEWA BOT
  addsewagc: 'addsewa', sewagc: 'addsewa', createsewa: 'addsewa',
  extsewa: 'perpanjang', unsewa: 'delsewa', stopsewa: 'delsewa',
  infosewa: 'statussewa', sewastatus: 'statussewa',
  ask: 'ai', gpt4: 'gpt',
  photolive: 'livephoto', live: 'livephoto', gfxanime: 'gfxanime1',
  koran: 'koranpaper', newspaper: 'koranpaper',
  animekan: 'toanime', animefoto: 'toanime',
  bible: 'alkitab', kj: 'kidungjemaat', doa: 'doakristen',
  bibleapp: 'alkitabapp', alkitabfile: 'alkitabapp',
  quranapp: 'al-quranapp', alquranapp: 'al-quranapp', quranfile: 'al-quranapp',
  sholat: 'jadwalsholat', kiblat: 'arahkiblat', hadis: 'hadits',
  dzikir: 'dzikirpagi', asmaul: 'asmaulhusna',
  jpm: 'jpm1', listgroup: 'listgc', listgrup: 'listgc', push: 'pushkontak2', stoppush2: 'stoppush',
  idch: 'cekidch', linkch: 'cekidch', cekchannel: 'cekidch', linkchannel: 'cekidch',
  // Tambahan hasil audit hsin
  apkmodydl: 'apkmody', likeedl: 'likee', mp4u: 'mp4upload', mp4uploaddl: 'mp4upload', npmdownload: 'npmdl',
  toupload: 'tourl', tempemail: 'tempmail', cekmail: 'tempmail', inbox: 'tempmailinbox',
  ttsanime: 'animetts', voicetotext: 'transcribe', suaraketeks: 'transcribe',
  hasher: 'hash', ceknik: 'nik', readqr: 'qr2text', komparasi: 'comparehp',
  aislop: 'scanaislop', scanaipslop: 'scanaislop', cekdomain: 'domainsec', findam: 'amfind',
  luaobf: 'obflua', ouobypass: 'bypassouo', cheknsfw: 'ceknsfw', createrelay: 'crm', relaymsg: 'crm', record: 'recordweb',
  humanizetext: 'humanize', nanobananai: 'nanobanana', imagetovideo: 'img2vid', t2v: 'text2vid', jepangstyle: 'tojepang',
  donghua: 'anichin', nontonanime: 'nontonanimeid', otaku: 'otakudesu', samehada: 'samehadaku',
  carikomik: 'komiku', linewebtoon: 'webtoon', carinovel: 'fictionme',
  nomorhoki: 'angkaberuntung', jodohweton: 'kecocokanweton', ritual: 'ritualprimbon', wetonjawa: 'weton',
  bp: 'blackpink', memelahelu: 'lahelu', ceritamisteri: 'rumahmisteri', ceritahoror: 'rumahmisteri',
  detik: 'detiknews', beritakontan: 'kontan', beritatvone: 'tvone',
  jadwalbioskop: 'bioskop', cinema21: 'bioskop', xxi: 'bioskop', kuncigitar: 'chord', chordgitar: 'chord',
  carifont: 'fontsearch', dafont: 'fontsearch', artikata: 'kbbi', carigambar: 'reverseimage', imagesearch: 'reverseimage',
  datasekolah: 'sekolah', carigrup: 'wagroup', carigc: 'wagroup',
  stalkbloodstrike: 'bloodstrike', stalkchess: 'chessstalk', chessprofile: 'chessstalk',
  genshinstalk: 'genshin', stalkgenshin: 'genshin', stalkhsr: 'hsrstalk', hsrprofile: 'hsrstalk',
  pubgstalk: 'pubg', stalkpubg: 'pubg', stalkff: 'ffstalk', tiktokrepost: 'ttrepost',
  drake: 'drakememe', ngl: 'fakengl', fakeffduo: 'ffduo', jarvismeme: 'jarvis', duatombol: 'twobuttons',
  milk: 'ultramilk', canvasmilk: 'ultramilk',
  buronan: 'bounty', belilimit: 'buylimit', dating: 'kencan',
  kk: 'keluarga', family: 'keluarga', kartukeluarga: 'keluarga', adopsianak: 'adopsi', 'angkat-anak': 'adopsi',
  berinafkah: 'nafkah', listban: 'listblacklist',
  // AMRENDER
  amvideo: 'amrender', renderam: 'amrender', amzervida: 'amrender', am5mb: 'amrender',
  findpreset: 'presetfinder', caripreset: 'presetfinder', presetsearch: 'presetfinder',
  join: 'joincall', joinvoice: 'joincall', gabungcall: 'joincall', putarcall: 'playcall',
  // FITUR GRUP TAMBAHAN (Hoshino AI)
  accall: 'acc', joinrequest: 'acc', reqjoin: 'acc',
  addstickercmd: 'addcmdsticker', setsticker: 'addcmdsticker', stickeradd: 'addcmdsticker',
  tambahtoxic: 'addtoxic', addkata: 'addtoxic',
  antiscam: 'antidana', danafilter: 'antidana',
  ak: 'antikudeta',
  addalink: 'addantilink', addblocklink: 'addantilink',
  delalink: 'delantilink', delblocklink: 'delantilink', remantilink: 'delantilink',
  antilinklist: 'listantilink', cekantilink: 'listantilink',
  nomedia: 'antimedia',
  antistatusgc: 'antiswgc', antigroupstatus: 'antiswgc',
  automedi: 'automedia',
  autostiker: 'autosticker',
  smarttrigger: 'autoreply', smarttriggers: 'autoreply',
  sambutowner: 'autosambutowner', asambutowner: 'autosambutowner',
  bangroup: 'banchat', bangrup: 'banchat', unbanchat: 'banchat', unbangroup: 'banchat',
  ignore: 'gakpeduli', silent: 'gakpeduli', cuek: 'gakpeduli',
  onlyadmingc: 'groupadmin', gadmin: 'groupadmin', adminlock: 'groupadmin', onlygroupadmin: 'groupadmin',
  warning: 'warn', peringatan: 'warn',
  warnings: 'listwarn', cekwarn: 'listwarn', warnlist: 'listwarn',
  clearwarn: 'resetwarn', hapuswarn: 'resetwarn', delwarn: 'resetwarn',
  deleteabsen: 'hapusabsen', tutupabsen: 'hapusabsen', closeabsen: 'hapusabsen', resetabsen: 'hapusabsen',
  listabsen: 'cekabsen', daftarabsen: 'cekabsen', lihathadir: 'cekabsen',
  startabsen: 'mulaiabsen', bukaabsen: 'mulaiabsen', openabsen: 'mulaiabsen',
  hadir: 'absen', present: 'absen',
  removeall: 'kickall',
  delprofilegc: 'delppgc', delppgroup: 'delppgc', hapusppgc: 'delppgc',
  slow: 'slowmode', setslowmode: 'slowmode',
  voting: 'poll', vote: 'poll', survei: 'poll',
  ga: 'giveaway', gaway: 'giveaway',
  admins: 'tagadmin', panggiladmin: 'tagadmin',
  member: 'tagmember', members: 'tagmember',
  tagnonaktif: 'tagsider', panggilsider: 'tagsider',
  spammention: 'spamtag',
  dateng: 'mampir', sayhi: 'mampir',
  chatstat: 'topchat', chatstats: 'topchat', totalchat: 'topchat',
  topactive: 'topaktif',
  topvariant: 'settop', topstyle: 'settop',
  resetchatstats: 'resettopchat', resetchat: 'resettopchat',
  resetactive: 'resettopaktif', resetleaderboard: 'resettopaktif',
  resetsiders: 'resetsider', startsider: 'resetsider', mulaisider: 'resetsider',
  notifclose: 'notifclosegroup',
  notifopen: 'notifopengroup',
  notiflabel: 'notifgantitag', notiftag: 'notifgantitag', labeltag: 'notifgantitag',
  notifsolat: 'notifsholat',
  delcmdsticker: 'delstickercmd', removesticker: 'delstickercmd', unsticker: 'delstickercmd',
  perkenalan: 'intro', selamatdatang: 'intro',
  setperkenalan: 'setintro', introset: 'setintro',
  introdel: 'resetintro', delintro: 'resetintro', deleteintro: 'resetintro',
  grouprules: 'rulesgrup', aturangrup: 'rulesgrup', grules: 'rulesgrup',
  setgrouprules: 'setrulesgrup', setaturangrup: 'setrulesgrup',
  resetgrouprules: 'resetrulesgrup',
  delwelcome: 'resetwelcome', clearwelcome: 'resetwelcome',
  delgoodbye: 'resetgoodbye', cleargoodbye: 'resetgoodbye',
  idgc: 'cekidgc', idgrup: 'cekidgc', groupid: 'cekidgc',
  swgcadmin: 'upswgc', grupstory: 'upswgc',
  swgcadminv2: 'upswgcv2', grupstoryv2: 'upswgcv2',
  copyidr: 'idr', idroom: 'idr',
  cleangc: 'clearchat', deletechat: 'clearchat', delchat: 'clearchat',
  tutuptime: 'closetime', closegrouptime: 'closetime', tutupgrouptime: 'closetime',
  bukatime: 'opentime', opengrouptime: 'opentime', bukagrouptime: 'opentime',
};

// ── FITUR VXK (paket template Reze, dari lib/vxk-list.json) ──────────────────
// Engine vxk tetap berjalan lewat jembatan lib/case/vxk.js (bukan port manual).
// Perintah vxk yang BELUM ada di Nero (nama persis + semua alias, logika SAMA
// dengan lib/case/vxk.js) DIGABUNG ke kategori Nero yang semakna — jadi tidak
// ada "list menu vxk" terpisah. Kategori vxk yang tidak punya padanan di menu
// Nero (maker, cek, primbon, dll) TIDAK ditampilkan di menu, tapi perintahnya
// tetap berjalan via bridge. CATEGORIES (bawaan Nero) tidak diutak-atik;
// himpunan lengkap hasil gabungan ada di ALL_CATEGORIES.
const VXK_LIST = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'vxk-list.json'), 'utf8'));
  } catch {
    return [];
  }
})();

// Relasi kategori vxk -> kategori Nero tujuan penggabungan.
const VXK_MERGE = {
  rpg: 'rpg', game: 'game', tools: 'tools', sticker: 'sticker',
  downloader: 'downloader', ai: 'ai', fun: 'fun', search: 'search',
  anime: 'anime', stalker: 'stalk',
};

// Nama perintah Nero (kategori bawaan + alias), SET SAMA dengan lib/case/vxk.js.
const NERO_BASE = new Set();
for (const cat of Object.values(CATEGORIES)) {
  for (const [cmd] of cat.cmds || []) NERO_BASE.add(String(cmd).toLowerCase());
}
for (const [alias, canon] of Object.entries(ALIASES)) {
  NERO_BASE.add(String(alias).toLowerCase());
  NERO_BASE.add(String(canon).toLowerCase());
}

// Perintah vxk baru (unik, belum ada di Nero) per kategori tujuan (first-wins).
const VXK_ADD = {};
{
  const seen = new Set();
  for (const [rel, cmds, category, desc] of VXK_LIST) {
    const neroKey = VXK_MERGE[String(category || '').toLowerCase()];
    if (!neroKey) continue; // tanpa padanan menu Nero -> tidak ditampilkan
    if (!VXK_ADD[neroKey]) VXK_ADD[neroKey] = [];
    for (const c of cmds || []) {
      const n = String(c).toLowerCase();
      const nCompact = n.replace(/\s+/g, '');
      if (seen.has(n) || seen.has(nCompact)) continue;
      if (NERO_BASE.has(n) || NERO_BASE.has(nCompact)) continue;
      seen.add(n);
      VXK_ADD[neroKey].push([n, String(desc || '')]);
    }
  }
}

// Himpunan lengkap: kategori Nero, fitur vxk baru digabung ke akhir daftarnya.
const ALL_CATEGORIES = {};
for (const [k, c] of Object.entries(CATEGORIES)) {
  ALL_CATEGORIES[k] = { ...c, cmds: [...c.cmds, ...(VXK_ADD[k] || [])] };
}

// Statistik penggabungan (dipakai laporan, tidak mengubah perilaku).
const VXK_STATS = (() => {
  const seen = new Set();
  let dupNero = 0;
  let noNeroMenu = 0;
  const byCategory = {};
  for (const [rel, cmds, category] of VXK_LIST) {
    const neroKey = VXK_MERGE[String(category || '').toLowerCase()];
    for (const c of cmds || []) {
      const n = String(c).toLowerCase();
      const nCompact = n.replace(/\s+/g, '');
      if (seen.has(n) || seen.has(nCompact)) continue;
      if (NERO_BASE.has(n) || NERO_BASE.has(nCompact)) { dupNero++; continue; }
      seen.add(n);
      if (!neroKey) { noNeroMenu++; continue; }
      byCategory[neroKey] = (byCategory[neroKey] || 0) + 1;
    }
  }
  return { total: VXK_LIST.length, added: seen.size - noNeroMenu, noNeroMenu, dupNero, byCategory };
})();

// Alias nama kategori untuk .menu <kategori> / saran perintah.
const CATEGORY_ALIASES = { berita: 'news', news: 'news', kristen: 'christian', islam: 'islamic', muslim: 'islamic', maker: 'canvas', soundmenu: 'sound', alight: 'amrender', audio: 'sound', music: 'sound', musik: 'sound', lagu: 'sound', suara: 'sound', tts: 'sound', voice: 'sound' };
function resolveCategoryKey(arg) {
  const k = String(arg || '').toLowerCase();
  return CATEGORY_ALIASES[k] || k;
}

function totalCommands() {
  return Object.values(ALL_CATEGORIES).reduce((a, c) => a + c.cmds.length, 0);
}

// ── Saran perintah ("mungkin maksudmu …") ───────────────────────────────────
// Jarak edit Levenshtein sederhana.
function lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  let cur = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}
const normCmd = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Perintah yang mirip dengan `input` (untuk saran tombol). Nama alias diarahkan
// ke perintah kanoniknya. Mengembalikan array nama perintah (maks `max`).
function suggestCommands(input, max = 3) {
  const q = normCmd(input);
  if (q.length < 3) return [];
  // Nama kategori persis (mis. "downloader"/"group") didahulukan: user hampir
  // pasti mau membuka `.menu <kategori>`, bukan perintah yang kebetulan mirip.
  // (Perintah valid seperti .sticker/.game tidak pernah sampai ke sini.)
  const exactCat = Object.keys(ALL_CATEGORIES).find((k) => normCmd(k) === q) || (CATEGORY_ALIASES[q] && ALL_CATEGORIES[CATEGORY_ALIASES[q]] ? CATEGORY_ALIASES[q] : null);
  if (exactCat) return [`menu ${exactCat}`];
  const best = new Map(); // perintah kanonik -> skor terbaik
  const consider = (key, canonical, allowExact = false) => {
    const t = normCmd(key);
    if (!t || canonical === q || (!allowExact && t === q)) return;
    const d = lev(q, t);
    const len = Math.max(q.length, t.length);
    let score = 1 - d / len;
    if (t.startsWith(q) || q.startsWith(t)) score += 0.25;
    else if (t.includes(q) || q.includes(t)) score += 0.12;
    if (t[0] === q[0]) score += 0.05;
    const cur = best.get(canonical);
    if (!cur || score > cur.score) best.set(canonical, { score, d, len });
  };
  for (const c of Object.values(ALL_CATEGORIES)) for (const [n] of c.cmds) consider(n, n);
  for (const [k, v] of Object.entries(ALIASES)) consider(k, v);
  const pick = () => [...best.entries()]
    .filter(([, s]) => s.d <= Math.max(2, Math.floor(s.len / 3)))
    .filter(([, s]) => s.score >= 0.52)
    .sort((a, b) => b[1].score - a[1].score || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([name]) => name);
  const cmds = pick();
  if (cmds.length) return cmds;
  // Tidak ada perintah mirip: mungkin user mengetik NAMA KATEGORI (mis. "downloader").
  // Tawarkan sebagai `.menu <kategori>`.
  best.clear();
  for (const k of Object.keys(ALL_CATEGORIES)) consider(k, `menu ${k}`, true);
  return pick();
}

// Label biaya untuk fitur premium (yang > 1 credit) — tampil di daftar menu.
// Logika biaya sebenarnya di lib/daftar.js creditCost(); samakan labelnya di sini.
const PREMIUM_LABEL = { hdfoto: '3✦', hdvid: '10✦', brataudio: '3✦', bratstickeraudio: '3✦', webshot: '2✦', ocr: '2✦', videogif: '2✦', removebg: '2✦', togif: '2✦', upscale: '3✦' };

function section(key, prefix) {
  const c = ALL_CATEGORIES[key];
  const lines = c.cmds.map(([n]) => `┃ ◦ ${prefix}${n}${PREMIUM_LABEL[n] ? ` *(${PREMIUM_LABEL[n]})*` : ''}`).join('\n');
  return `╭━━〔 ${c.icon} *${c.title}* 〕━━⬣\n${lines}\n╰━━━━━━━━━━━━━━⬣`;
}

// Caption saat kategori dipilih dari list (format sesuai contoh user).
function kategoriCaption(key, { name, users, prefix = config.prefix, creditText, statusText, dailyText } = {}) {
  const t = jakarta();
  return [
    `◤ ⟦ 🤖 *${config.botName}* ⟧ ◢`,
    '',
    `◇ 👋 Halo, *${name || 'kak'}*`,
    `◇ 📅 ${t.date}`,
    `◇ ⏰ ${t.time} WIB`,
    `◇ 👥 Pengguna : ${users}`,
    `◇ 🔣 Prefix : ${prefix}`,
    `◇ ✦ Credit kamu : ${creditText ?? '0 ✦ (belum daftar)'}`,
    ...(statusText ? [`◇ 🎫 Status : ${statusText}`] : []),
    ...(dailyText ? [`◇ 🎁 Daily : ${dailyText}`] : []),
    '',
    section(key, prefix),
    '',
    `💡 Kalau ada kendala, ketik \`${prefix}report\``,
  ].join('\n');
}

const DIV = '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬';

// Blok info (bot info + uptime + performa). DIKIRIM SEBAGAI FOOTER
// interactive supaya tampil ABU-ABU (WhatsApp cuma membuat footer berwarna grey).
function infoBlock(name, users, started, stats = {}) {
  const t = jakarta();
  const ramPct = stats.ramPct ?? 0;
  const diskPct = stats.diskPct ?? 0;
  return [
    `◤ ⟦ 🤖 *${config.botName}* ⟧ ◢`,
    '',
    `◇ 👋 Halo, *${name || 'kak'}*`,
    `◇ 📅 ${t.date}`,
    `◇ ⏰ ${t.time} WIB`,
    `◇ 👥 Pengguna tercatat : ${users}`,
    `◇ 🔣 Prefix : ${config.prefix}`,
    `◇ ✦ Credit kamu : ${stats.creditText ?? '0 ✦ (belum daftar)'}`,
    ...(stats.statusText ? [`◇ 🎫 Status : ${stats.statusText}`] : []),
    ...(stats.dailyText ? [`◇ 🎁 Daily : ${stats.dailyText}`] : []),
    ...(stats.rpgText ? [`◇ 🏰 RPG : ${stats.rpgText}`] : []),
    `◇ 📦 Total fitur : ${totalCommands()}`,
    '',
    DIV,
    '',
    '◤ ⏱️ *UPTIME* ◢',
    '',
    `◇ ⚡ Aktif : ${uptime((Date.now() - started) / 1000)}`,
    `◇ 🏓 Ping : ${stats.ping ?? '0.00'} ms`,
    '',
    DIV,
    '',
    '◤ 📊 *PERFORMA* ◢',
    '',
    `◇ RAM Used : ${stats.ramUsed ?? '0.00GB'}`,
    `◇ RAM Total : ${stats.ramTotal ?? '0.00GB'}`,
    `◇ RAM Usage : ${ramPct}%`,
    `◇ [${bar(ramPct)}]`,
    '',
    `◇ Disk Used : ${stats.diskUsed ?? '0.00GB'}`,
    `◇ Disk Total : ${stats.diskTotal ?? '0.00GB'}`,
    `◇ Disk Usage : ${diskPct}%`,
    `◇ [${bar(diskPct)}]`,
  ].join('\n');
}

// Blok info RINGKAS (tanpa uptime/performa) untuk LIST MENU — tetap abu-abu (footer).
function infoBlockSimple(name, users, creditText, statusText, dailyText) {
  const t = jakarta();
  return [
    `◤ ⟦ 🤖 *${config.botName}* ⟧ ◢`,
    '',
    `◇ 👋 Halo, *${name || 'kak'}*`,
    `◇ 📅 ${t.date}`,
    `◇ ⏰ ${t.time} WIB`,
    `◇ 👥 Pengguna : ${users}`,
    `◇ 🔣 Prefix : ${config.prefix}`,
    `◇ ✦ Credit kamu : ${creditText ?? '0 ✦ (belum daftar)'}`,
    ...(statusText ? [`◇ 🎫 Status : ${statusText}`] : []),
    ...(dailyText ? [`◇ 🎁 Daily : ${dailyText}`] : []),
  ].join('\n');
}

function header(name, users, started, stats = {}) {
  return [
    infoBlock(name, users, started, stats),
    '',
    DIV,
    '',
    `💡 Ketik *${config.prefix}menu* untuk daftar fitur`,
  ].join('\n');
}

// Daftar menu sebagai SATU list interactive (single_select): seksi tunggal
// "ALL MENU", baris pertama = daftar penuh semua perintah (.menu allmenu),
// diikuti satu baris per kategori. Tidak ada lagi seksi "Kategori Lanjutan".
function menuSections() {
  const special = { ai: 'ai_menu', islamic: 'islamic_menu', tools: 'tools_menu' };
  const row = (k) => ({ id: special[k] || `menu_${k}`, title: `${ALL_CATEGORIES[k].icon} ${ALL_CATEGORIES[k].title}`, description: `${ALL_CATEGORIES[k].cmds.length} fitur` });
  return [{
    title: 'MENU',
    rows: [
      ...Object.keys(ALL_CATEGORIES).map(row),
      { id: 'menu_allmenu', title: '📋 ALL MENU', description: `Semua ${totalCommands()} fitur` },
    ],
  }];
}

// Teks daftar penuh SEMUA perintah dari semua kategori (untuk satu pesan ALL MENU).
function buildAllMenuText(prefix = config.prefix) {
  return Object.keys(ALL_CATEGORIES).map((k) => section(k, prefix)).join('\n\n');
}

// Untuk kartu menu: info (grey footer) + sections (list button).
function buildMenuCard({ name, users, started, stats = {}, creditText, statusText, dailyText } = {}) {
  const s = {
    ...stats,
    creditText: creditText ?? stats.creditText,
    statusText: statusText ?? stats.statusText,
    dailyText: dailyText ?? stats.dailyText,
  };
  return { info: infoBlock(name, users, started, s), infoSimple: infoBlockSimple(name, users, s.creditText, s.statusText, s.dailyText), sections: menuSections() };
}

// Menu utama: ringkasan kategori. Argumen: nama kategori atau "all"
function buildMenu({ name, arg, users, started, prefix = config.prefix, stats = {}, creditText, statusText, dailyText } = {}) {
  const head = header(name, users, started, { ...stats, creditText: creditText ?? stats.creditText, statusText: statusText ?? stats.statusText, dailyText: dailyText ?? stats.dailyText });
  const key = resolveCategoryKey(arg);
  if (key === 'all' || key === 'allmenu') {
    return [head, ...Object.keys(ALL_CATEGORIES).map((k) => section(k, prefix))].join('\n\n');
  }
  if (ALL_CATEGORIES[key]) {
    return `${head}\n\n${section(key, prefix)}\n\nKembali: ${prefix}menu`;
  }
  const list = Object.entries(ALL_CATEGORIES)
    .map(([k, c]) => `┃ ${c.icon} *${c.title}* — ${c.cmds.length} fitur\n┃    ➜ ${prefix}menu ${k}`)
    .join('\n┃\n');
  return [
    head,
    '',
    `╭━━〔 📚 KATEGORI (${totalCommands()} fitur) 〕━━⬣`,
    list,
    '╰━━━━━━━━━━━━━━━━⬣',
    '',
    `💡 Ketik *${prefix}menu allmenu* untuk semua fitur sekaligus`,
  ].join('\n');
}

module.exports = { CATEGORIES, ALL_CATEGORIES, VXK_STATS, ALIASES, CATEGORY_ALIASES, resolveCategoryKey, buildMenu, buildMenuCard, menuSections, buildAllMenuText, section, kategoriCaption, infoBlockSimple, totalCommands, suggestCommands };
