// Spesifikasi fitur tambahan yang diadaptasi dari repo shirokocode/hsin (MIT).
// Dipakai oleh lib/kyzzz.js dan lib/case/hsin.js.
module.exports = {
  features: {
    kobo: {
      title: "Persona AI",
      desc: "Ngobrol dengan karakter AI. Sesi percakapan tersimpan per pengguna.",
      tag: "ai",
      cmds: ["kobo", "jokowi", "prabowo", "waguri", "wanglin"],
      path: ((command) => `/api/ai/${command.toLowerCase()}`),
      args: [{
  key: "message",
  label: "pesan",
  example: "halo"
}],
      quotedText: true,
      extra: ((m) => ({ session: m.sender }))
    },
    jokowi: {
      title: "Persona AI",
      desc: "Ngobrol dengan karakter AI. Sesi percakapan tersimpan per pengguna.",
      tag: "ai",
      cmds: ["kobo", "jokowi", "prabowo", "waguri", "wanglin"],
      path: ((command) => `/api/ai/${command.toLowerCase()}`),
      args: [{
  key: "message",
  label: "pesan",
  example: "halo"
}],
      quotedText: true,
      extra: ((m) => ({ session: m.sender }))
    },
    prabowo: {
      title: "Persona AI",
      desc: "Ngobrol dengan karakter AI. Sesi percakapan tersimpan per pengguna.",
      tag: "ai",
      cmds: ["kobo", "jokowi", "prabowo", "waguri", "wanglin"],
      path: ((command) => `/api/ai/${command.toLowerCase()}`),
      args: [{
  key: "message",
  label: "pesan",
  example: "halo"
}],
      quotedText: true,
      extra: ((m) => ({ session: m.sender }))
    },
    waguri: {
      title: "Persona AI",
      desc: "Ngobrol dengan karakter AI. Sesi percakapan tersimpan per pengguna.",
      tag: "ai",
      cmds: ["kobo", "jokowi", "prabowo", "waguri", "wanglin"],
      path: ((command) => `/api/ai/${command.toLowerCase()}`),
      args: [{
  key: "message",
  label: "pesan",
  example: "halo"
}],
      quotedText: true,
      extra: ((m) => ({ session: m.sender }))
    },
    wanglin: {
      title: "Persona AI",
      desc: "Ngobrol dengan karakter AI. Sesi percakapan tersimpan per pengguna.",
      tag: "ai",
      cmds: ["kobo", "jokowi", "prabowo", "waguri", "wanglin"],
      path: ((command) => `/api/ai/${command.toLowerCase()}`),
      args: [{
  key: "message",
  label: "pesan",
  example: "halo"
}],
      quotedText: true,
      extra: ((m) => ({ session: m.sender }))
    },
    humanize: {
      title: "Humanize Text",
      desc: "Ubah teks AI menjadi terdengar lebih manusiawi.",
      tag: "ai",
      cmds: ["humanize", "humanizetext"],
      path: "/api/ai/humanize-text",
      args: [{
  key: "text",
  label: "teks",
  example: "halo dunia"
}],
      quotedText: true
    },
    humanizetext: {
      title: "Humanize Text",
      desc: "Ubah teks AI menjadi terdengar lebih manusiawi.",
      tag: "ai",
      cmds: ["humanize", "humanizetext"],
      path: "/api/ai/humanize-text",
      args: [{
  key: "text",
  label: "teks",
  example: "halo dunia"
}],
      quotedText: true
    },
    paraphrase: {
      title: "Paraphrase",
      desc: "",
      tag: "ai",
      cmds: ["paraphrase"],
      path: "/api/ai/paraphrase",
      args: [{
  key: "text",
  label: "teks",
  example: "halo dunia"
}],
      quotedText: true,
      parse: ((input) => {
    const m = input.match(/^(santai|formal|akademik)\s+([\s\S]+)$/i)
    const text = (m ? m[2] : input).trim()
    return text ? { text, style: m ? m[1].toLowerCase() : 'santai' } : null
  }),
      notes: "Gaya: santai (default), formal, atau akademik.",
      example: "formal teks yang ingin diparafrase",
      usage: "[santai|formal|akademik] <teks>"
    },
    summarize: {
      title: "Summarize",
      desc: "Ringkas teks panjang.",
      tag: "ai",
      cmds: ["summarize"],
      path: "/api/ai/summarize",
      args: [{
  key: "text",
  label: "teks",
  example: "halo dunia"
}],
      quotedText: true
    },
    gptimage: {
      title: "GPT Image",
      desc: "Buat gambar dari deskripsi teks.",
      tag: "ai",
      cmds: ["gptimage"],
      path: "/api/ai-image/gpt-image",
      args: [{
  key: "prompt",
  label: "pertanyaan",
  example: "apa itu black hole?"
}],
      quotedText: true,
      media: "image"
    },
    nanobanana: {
      title: "Nano Banana",
      desc: "Buat gambar dari deskripsi teks.",
      tag: "ai",
      cmds: ["nanobanana", "nanobananai"],
      path: "/api/ai-image/nano-banana",
      args: [{
  key: "prompt",
  label: "pertanyaan",
  example: "apa itu black hole?"
}],
      quotedText: true,
      media: "image"
    },
    nanobananai: {
      title: "Nano Banana",
      desc: "Buat gambar dari deskripsi teks.",
      tag: "ai",
      cmds: ["nanobanana", "nanobananai"],
      path: "/api/ai-image/nano-banana",
      args: [{
  key: "prompt",
  label: "pertanyaan",
  example: "apa itu black hole?"
}],
      quotedText: true,
      media: "image"
    },
    img2vid: {
      title: "Image to Video",
      desc: "Ubah gambar menjadi video.",
      tag: "ai",
      cmds: ["img2vid", "imagetovideo"],
      path: "/api/ai/image-to-video",
      args: [],
      method: "FORM",
      fileField: "file",
      input: "image",
      media: "video"
    },
    imagetovideo: {
      title: "Image to Video",
      desc: "Ubah gambar menjadi video.",
      tag: "ai",
      cmds: ["img2vid", "imagetovideo"],
      path: "/api/ai/image-to-video",
      args: [],
      method: "FORM",
      fileField: "file",
      input: "image",
      media: "video"
    },
    text2vid: {
      title: "Text to Video",
      desc: "Buat video dari deskripsi teks.",
      tag: "ai",
      cmds: ["text2vid", "t2v"],
      path: "/api/ai/text2vid",
      args: [{
  key: "prompt",
  label: "pertanyaan",
  example: "kucing berlari di taman"
}],
      consts: {
        ratio: "16:9",
        sound: "true"
      },
      media: "video"
    },
    t2v: {
      title: "Text to Video",
      desc: "Buat video dari deskripsi teks.",
      tag: "ai",
      cmds: ["text2vid", "t2v"],
      path: "/api/ai/text2vid",
      args: [{
  key: "prompt",
  label: "pertanyaan",
  example: "kucing berlari di taman"
}],
      consts: {
        ratio: "16:9",
        sound: "true"
      },
      media: "video"
    },
    to3d: {
      title: "To 3D (AI)",
      desc: "Ubah gaya gambar dengan AI.",
      tag: "ai",
      cmds: ["to3d"],
      path: "/api/ai-image/to3d",
      args: [],
      method: "FORM",
      fileField: "media",
      input: "image",
      media: "image"
    },
    tocyberpunk: {
      title: "To Cyberpunk (AI)",
      desc: "Ubah gaya gambar dengan AI.",
      tag: "ai",
      cmds: ["tocyberpunk"],
      path: "/api/ai-image/tocyberpunk",
      args: [],
      method: "FORM",
      fileField: "media",
      input: "image",
      media: "image"
    },
    todisney: {
      title: "To Disney (AI)",
      desc: "Ubah gaya gambar dengan AI.",
      tag: "ai",
      cmds: ["todisney"],
      path: "/api/ai-image/todisney",
      args: [],
      method: "FORM",
      fileField: "media",
      input: "image",
      media: "image"
    },
    tohitam: {
      title: "To Hitam (AI)",
      desc: "Ubah gaya gambar dengan AI.",
      tag: "ai",
      cmds: ["tohitam"],
      path: "/api/ai-image/tohitam",
      args: [],
      method: "FORM",
      fileField: "media",
      input: "image",
      media: "image"
    },
    tojepang: {
      title: "To Jepang (AI)",
      desc: "Ubah gaya gambar dengan AI.",
      tag: "ai",
      cmds: ["tojepang", "jepangstyle"],
      path: "/api/ai-image/tojepang",
      args: [],
      method: "FORM",
      fileField: "media",
      input: "image",
      media: "image"
    },
    jepangstyle: {
      title: "To Jepang (AI)",
      desc: "Ubah gaya gambar dengan AI.",
      tag: "ai",
      cmds: ["tojepang", "jepangstyle"],
      path: "/api/ai-image/tojepang",
      args: [],
      method: "FORM",
      fileField: "media",
      input: "image",
      media: "image"
    },
    tolego: {
      title: "To Lego (AI)",
      desc: "Ubah gaya gambar dengan AI.",
      tag: "ai",
      cmds: ["tolego"],
      path: "/api/ai-image/tolego",
      args: [],
      method: "FORM",
      fileField: "media",
      input: "image",
      media: "image"
    },
    tomanga: {
      title: "To Manga (AI)",
      desc: "Ubah gaya gambar dengan AI.",
      tag: "ai",
      cmds: ["tomanga"],
      path: "/api/ai-image/tomanga",
      args: [],
      method: "FORM",
      fileField: "media",
      input: "image",
      media: "image"
    },
    tooil: {
      title: "To Oil Painting (AI)",
      desc: "Ubah gaya gambar dengan AI.",
      tag: "ai",
      cmds: ["tooil"],
      path: "/api/ai-image/tooil",
      args: [],
      method: "FORM",
      fileField: "media",
      input: "image",
      media: "image"
    },
    topixar: {
      title: "To Pixar (AI)",
      desc: "Ubah gaya gambar dengan AI.",
      tag: "ai",
      cmds: ["topixar"],
      path: "/api/ai-image/topixar",
      args: [],
      method: "FORM",
      fileField: "media",
      input: "image",
      media: "image"
    },
    tosketch: {
      title: "To Sketch (AI)",
      desc: "Ubah gaya gambar dengan AI.",
      tag: "ai",
      cmds: ["tosketch"],
      path: "/api/ai-image/tosketch",
      args: [],
      method: "FORM",
      fileField: "media",
      input: "image",
      media: "image"
    },
    apkmody: {
      title: "APK Mody",
      desc: "Unduh dari link yang diberikan.",
      tag: "downloader",
      cmds: ["apkmody", "apkmodydl"],
      path: "/api/download/apkmody",
      args: [{
  key: "url",
  label: "link",
  example: "https://contoh.com/...",
  type: "url"
}],
      media: true
    },
    apkmodydl: {
      title: "APK Mody",
      desc: "Unduh dari link yang diberikan.",
      tag: "downloader",
      cmds: ["apkmody", "apkmodydl"],
      path: "/api/download/apkmody",
      args: [{
  key: "url",
  label: "link",
  example: "https://contoh.com/...",
  type: "url"
}],
      media: true
    },
    happymod: {
      title: "HappyMod Search",
      desc: "Cari aplikasi mod di HappyMod.",
      tag: "downloader",
      cmds: ["happymod"],
      path: "/api/search/happymod",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}],
      media: false
    },
    likee: {
      title: "Likee Downloader",
      desc: "Unduh dari link yang diberikan.",
      tag: "downloader",
      cmds: ["likee", "likeedl"],
      path: "/api/download/likee",
      args: [{
  key: "url",
  label: "link",
  example: "https://contoh.com/...",
  type: "url"
}],
      media: true
    },
    likeedl: {
      title: "Likee Downloader",
      desc: "Unduh dari link yang diberikan.",
      tag: "downloader",
      cmds: ["likee", "likeedl"],
      path: "/api/download/likee",
      args: [{
  key: "url",
  label: "link",
  example: "https://contoh.com/...",
  type: "url"
}],
      media: true
    },
    mp4upload: {
      title: "Mp4Upload",
      desc: "Unduh dari link yang diberikan.",
      tag: "downloader",
      cmds: ["mp4upload", "mp4u", "mp4uploaddl"],
      path: "/api/download/mp4upload",
      args: [{
  key: "url",
  label: "link",
  example: "https://contoh.com/...",
  type: "url"
}],
      media: true
    },
    mp4u: {
      title: "Mp4Upload",
      desc: "Unduh dari link yang diberikan.",
      tag: "downloader",
      cmds: ["mp4upload", "mp4u", "mp4uploaddl"],
      path: "/api/download/mp4upload",
      args: [{
  key: "url",
  label: "link",
  example: "https://contoh.com/...",
  type: "url"
}],
      media: true
    },
    mp4uploaddl: {
      title: "Mp4Upload",
      desc: "Unduh dari link yang diberikan.",
      tag: "downloader",
      cmds: ["mp4upload", "mp4u", "mp4uploaddl"],
      path: "/api/download/mp4upload",
      args: [{
  key: "url",
  label: "link",
  example: "https://contoh.com/...",
  type: "url"
}],
      media: true
    },
    npmdl: {
      title: "NPM Download",
      desc: "Unduh dari link yang diberikan.",
      tag: "downloader",
      cmds: ["npmdl", "npmdownload"],
      path: "/api/download/npm",
      args: [{
  key: "url",
  label: "nama paket / link npm",
  example: "axios",
  type: null
}],
      media: true
    },
    npmdownload: {
      title: "NPM Download",
      desc: "Unduh dari link yang diberikan.",
      tag: "downloader",
      cmds: ["npmdl", "npmdownload"],
      path: "/api/download/npm",
      args: [{
  key: "url",
  label: "nama paket / link npm",
  example: "axios",
  type: null
}],
      media: true
    },
    drakememe: {
      title: "Drake Meme",
      desc: "Buat meme Drake dengan dua teks.",
      tag: "maker",
      cmds: ["drakememe", "drake"],
      path: "/api/meme/meme-drake",
      args: [{
  key: "teks1",
  label: "teks atas",
  example: "belajar"
}, {
  key: "teks2",
  label: "teks bawah",
  example: "main game"
}],
      sep: "|"
    },
    drake: {
      title: "Drake Meme",
      desc: "Buat meme Drake dengan dua teks.",
      tag: "maker",
      cmds: ["drakememe", "drake"],
      path: "/api/meme/meme-drake",
      args: [{
  key: "teks1",
  label: "teks atas",
  example: "belajar"
}, {
  key: "teks2",
  label: "teks bawah",
  example: "main game"
}],
      sep: "|"
    },
    fakengl: {
      title: "Fake NGL",
      desc: "Buat tampilan pesan NGL.",
      tag: "maker",
      cmds: ["fakengl", "ngl"],
      path: "/api/canvas/fake-ngl",
      args: [{
  key: "text",
  label: "pesan",
  example: "halo dunia"
}]
    },
    ngl: {
      title: "Fake NGL",
      desc: "Buat tampilan pesan NGL.",
      tag: "maker",
      cmds: ["fakengl", "ngl"],
      path: "/api/canvas/fake-ngl",
      args: [{
  key: "text",
  label: "pesan",
  example: "halo dunia"
}]
    },
    ffduo: {
      title: "FF Duo",
      desc: "Buat gambar duo Free Fire.",
      tag: "maker",
      cmds: ["ffduo", "fakeffduo"],
      path: "/api/canvas/ffduo",
      args: [{
  key: "user1",
  label: "user1",
  example: "Budi"
}, {
  key: "user2",
  label: "user2",
  example: "Ani"
}, {
  key: "template",
  label: "template 1-11",
  optional: true,
  type: "number"
}],
      sep: "|"
    },
    fakeffduo: {
      title: "FF Duo",
      desc: "Buat gambar duo Free Fire.",
      tag: "maker",
      cmds: ["ffduo", "fakeffduo"],
      path: "/api/canvas/ffduo",
      args: [{
  key: "user1",
  label: "user1",
  example: "Budi"
}, {
  key: "user2",
  label: "user2",
  example: "Ani"
}, {
  key: "template",
  label: "template 1-11",
  optional: true,
  type: "number"
}],
      sep: "|"
    },
    jarvis: {
      title: "Jarvis Meme",
      desc: "Buat meme Jarvis.",
      tag: "maker",
      cmds: ["jarvis", "jarvismeme"],
      path: "/api/meme/jarvis",
      args: [{
  key: "text",
  label: "teks",
  example: "halo dunia"
}]
    },
    jarvismeme: {
      title: "Jarvis Meme",
      desc: "Buat meme Jarvis.",
      tag: "maker",
      cmds: ["jarvis", "jarvismeme"],
      path: "/api/meme/jarvis",
      args: [{
  key: "text",
  label: "teks",
  example: "halo dunia"
}]
    },
    twobuttons: {
      title: "Two Buttons Meme",
      desc: "Buat meme dua tombol.",
      tag: "maker",
      cmds: ["twobuttons", "duatombol"],
      path: "/api/meme/meme-twobuttons",
      args: [{
  key: "teks1",
  label: "teks1",
  example: "tidur"
}, {
  key: "teks2",
  label: "teks2",
  example: "ngerjain tugas"
}, {
  key: "teks3",
  label: "teks bawah",
  example: "bingung"
}],
      sep: "|"
    },
    duatombol: {
      title: "Two Buttons Meme",
      desc: "Buat meme dua tombol.",
      tag: "maker",
      cmds: ["twobuttons", "duatombol"],
      path: "/api/meme/meme-twobuttons",
      args: [{
  key: "teks1",
  label: "teks1",
  example: "tidur"
}, {
  key: "teks2",
  label: "teks2",
  example: "ngerjain tugas"
}, {
  key: "teks3",
  label: "teks bawah",
  example: "bingung"
}],
      sep: "|"
    },
    ultramilk: {
      title: "Ultra Milk",
      desc: "Pasang fotomu di kemasan Ultra Milk.",
      tag: "maker",
      cmds: ["ultramilk", "milk", "canvasmilk"],
      path: "/api/canvas/ultramilk",
      args: [{
  key: "template",
  label: "rasa",
  optional: true,
  default: "taro",
  example: "taro"
}],
      method: "FORM",
      fileField: "image",
      input: "image"
    },
    milk: {
      title: "Ultra Milk",
      desc: "Pasang fotomu di kemasan Ultra Milk.",
      tag: "maker",
      cmds: ["ultramilk", "milk", "canvasmilk"],
      path: "/api/canvas/ultramilk",
      args: [{
  key: "template",
  label: "rasa",
  optional: true,
  default: "taro",
  example: "taro"
}],
      method: "FORM",
      fileField: "image",
      input: "image"
    },
    canvasmilk: {
      title: "Ultra Milk",
      desc: "Pasang fotomu di kemasan Ultra Milk.",
      tag: "maker",
      cmds: ["ultramilk", "milk", "canvasmilk"],
      path: "/api/canvas/ultramilk",
      args: [{
  key: "template",
  label: "rasa",
  optional: true,
  default: "taro",
  example: "taro"
}],
      method: "FORM",
      fileField: "image",
      input: "image"
    },
    detiknews: {
      title: "Detik News",
      desc: "Berita terbaru dari Detik.",
      tag: "news",
      cmds: ["detiknews", "detik"],
      path: "/api/news/detik",
      args: [],
      consts: {
        limit: "8"
      }
    },
    detik: {
      title: "Detik News",
      desc: "Berita terbaru dari Detik.",
      tag: "news",
      cmds: ["detiknews", "detik"],
      path: "/api/news/detik",
      args: [],
      consts: {
        limit: "8"
      }
    },
    kontan: {
      title: "Kontan",
      desc: "Berita ekonomi dari Kontan.",
      tag: "news",
      cmds: ["kontan", "beritakontan"],
      path: "/api/news/kontan",
      args: []
    },
    beritakontan: {
      title: "Kontan",
      desc: "Berita ekonomi dari Kontan.",
      tag: "news",
      cmds: ["kontan", "beritakontan"],
      path: "/api/news/kontan",
      args: []
    },
    tvone: {
      title: "TVOne",
      desc: "Berita terbaru dari TVOne.",
      tag: "news",
      cmds: ["tvone", "beritatvone"],
      path: "/api/news/tvone",
      args: []
    },
    beritatvone: {
      title: "TVOne",
      desc: "Berita terbaru dari TVOne.",
      tag: "news",
      cmds: ["tvone", "beritatvone"],
      path: "/api/news/tvone",
      args: []
    },
    angkaberuntung: {
      title: "Angka Beruntung",
      desc: "Hitung angka beruntung dari nama dan tanggal lahir.",
      tag: "primbon",
      cmds: ["angkaberuntung", "nomorhoki"],
      path: "/api/primbon/angkaberuntung",
      args: [{
  key: "nama",
  label: "nama",
  example: "Budi"
}, {
  key: "tanggal",
  label: "tanggal",
  example: "17-08-1995"
}],
      sep: "|"
    },
    nomorhoki: {
      title: "Angka Beruntung",
      desc: "Hitung angka beruntung dari nama dan tanggal lahir.",
      tag: "primbon",
      cmds: ["angkaberuntung", "nomorhoki"],
      path: "/api/primbon/angkaberuntung",
      args: [{
  key: "nama",
  label: "nama",
  example: "Budi"
}, {
  key: "tanggal",
  label: "tanggal",
  example: "17-08-1995"
}],
      sep: "|"
    },
    haribaik: {
      title: "Hari Baik",
      desc: "Cari hari baik untuk sebuah keperluan.",
      tag: "primbon",
      cmds: ["haribaik"],
      path: "/api/primbon/haribaik",
      args: [{
  key: "keperluan",
  label: "keperluan",
  example: "pindah rumah"
}, {
  key: "mulai",
  label: "tanggal mulai",
  example: "01-12-2026"
}],
      sep: "|"
    },
    kecocokanweton: {
      title: "Kecocokan Weton",
      desc: "Cek kecocokan weton dua tanggal lahir.",
      tag: "primbon",
      cmds: ["kecocokanweton", "jodohweton"],
      path: "/api/primbon/kecocokan",
      args: [{
  key: "tanggal1",
  label: "tanggal1",
  example: "17-08-1995"
}, {
  key: "tanggal2",
  label: "tanggal2",
  example: "20-05-1997"
}],
      sep: "|"
    },
    jodohweton: {
      title: "Kecocokan Weton",
      desc: "Cek kecocokan weton dua tanggal lahir.",
      tag: "primbon",
      cmds: ["kecocokanweton", "jodohweton"],
      path: "/api/primbon/kecocokan",
      args: [{
  key: "tanggal1",
  label: "tanggal1",
  example: "17-08-1995"
}, {
  key: "tanggal2",
  label: "tanggal2",
  example: "20-05-1997"
}],
      sep: "|"
    },
    ritualprimbon: {
      title: "Ritual",
      desc: "Cari ritual berdasarkan jenisnya.",
      tag: "primbon",
      cmds: ["ritualprimbon", "ritual"],
      path: "/api/primbon/ritual",
      args: [{
  key: "jenis",
  label: "jenis",
  example: "pindah rumah"
}]
    },
    ritual: {
      title: "Ritual",
      desc: "Cari ritual berdasarkan jenisnya.",
      tag: "primbon",
      cmds: ["ritualprimbon", "ritual"],
      path: "/api/primbon/ritual",
      args: [{
  key: "jenis",
  label: "jenis",
  example: "pindah rumah"
}]
    },
    shio: {
      title: "Shio",
      desc: "Cek shio dari tahun lahir.",
      tag: "primbon",
      cmds: ["shio"],
      path: "/api/primbon/shio",
      args: [{
  key: "tahun",
  label: "tahun",
  example: "1998"
}]
    },
    weton: {
      title: "Weton",
      desc: "Cek weton dari tanggal lahir.",
      tag: "primbon",
      cmds: ["weton", "wetonjawa"],
      path: "/api/primbon/weton",
      args: [{
  key: "tanggal",
  label: "tanggal",
  example: "17-08-1995"
}]
    },
    wetonjawa: {
      title: "Weton",
      desc: "Cek weton dari tanggal lahir.",
      tag: "primbon",
      cmds: ["weton", "wetonjawa"],
      path: "/api/primbon/weton",
      args: [{
  key: "tanggal",
  label: "tanggal",
  example: "17-08-1995"
}]
    },
    blackpink: {
      title: "Blackpink",
      desc: "Gambar acak Blackpink.",
      tag: "random",
      cmds: ["blackpink", "bp"],
      path: "/api/random/blackpink",
      args: [],
      media: true
    },
    bp: {
      title: "Blackpink",
      desc: "Gambar acak Blackpink.",
      tag: "random",
      cmds: ["blackpink", "bp"],
      path: "/api/random/blackpink",
      args: [],
      media: true
    },
    lahelu: {
      title: "Lahelu",
      desc: "Meme acak dari Lahelu.",
      tag: "random",
      cmds: ["lahelu", "memelahelu"],
      path: "/api/random/lahelu",
      args: [],
      media: true
    },
    memelahelu: {
      title: "Lahelu",
      desc: "Meme acak dari Lahelu.",
      tag: "random",
      cmds: ["lahelu", "memelahelu"],
      path: "/api/random/lahelu",
      args: [],
      media: true
    },
    rumahmisteri: {
      title: "Rumah Misteri",
      desc: "Cerita misteri acak.",
      tag: "random",
      cmds: ["rumahmisteri", "ceritamisteri", "ceritahoror"],
      path: "/api/random/rumahmisteri",
      args: [],
      media: true
    },
    ceritamisteri: {
      title: "Rumah Misteri",
      desc: "Cerita misteri acak.",
      tag: "random",
      cmds: ["rumahmisteri", "ceritamisteri", "ceritahoror"],
      path: "/api/random/rumahmisteri",
      args: [],
      media: true
    },
    ceritahoror: {
      title: "Rumah Misteri",
      desc: "Cerita misteri acak.",
      tag: "random",
      cmds: ["rumahmisteri", "ceritamisteri", "ceritahoror"],
      path: "/api/random/rumahmisteri",
      args: [],
      media: true
    },
    bioskop: {
      title: "Bioskop",
      desc: "Daftar film yang sedang tayang.",
      tag: "search",
      cmds: ["bioskop", "jadwalbioskop", "cinema21", "xxi"],
      path: "/api/search/bioskop",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}],
      consts: {
        category: "now-playing"
      }
    },
    jadwalbioskop: {
      title: "Bioskop",
      desc: "Daftar film yang sedang tayang.",
      tag: "search",
      cmds: ["bioskop", "jadwalbioskop", "cinema21", "xxi"],
      path: "/api/search/bioskop",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}],
      consts: {
        category: "now-playing"
      }
    },
    cinema21: {
      title: "Bioskop",
      desc: "Daftar film yang sedang tayang.",
      tag: "search",
      cmds: ["bioskop", "jadwalbioskop", "cinema21", "xxi"],
      path: "/api/search/bioskop",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}],
      consts: {
        category: "now-playing"
      }
    },
    xxi: {
      title: "Bioskop",
      desc: "Daftar film yang sedang tayang.",
      tag: "search",
      cmds: ["bioskop", "jadwalbioskop", "cinema21", "xxi"],
      path: "/api/search/bioskop",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}],
      consts: {
        category: "now-playing"
      }
    },
    chord: {
      title: "Chord",
      desc: "Cari chord lagu.",
      tag: "search",
      cmds: ["chord", "kuncigitar", "chordgitar"],
      path: "/api/search/chord",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}]
    },
    kuncigitar: {
      title: "Chord",
      desc: "Cari chord lagu.",
      tag: "search",
      cmds: ["chord", "kuncigitar", "chordgitar"],
      path: "/api/search/chord",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}]
    },
    chordgitar: {
      title: "Chord",
      desc: "Cari chord lagu.",
      tag: "search",
      cmds: ["chord", "kuncigitar", "chordgitar"],
      path: "/api/search/chord",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}]
    },
    fontsearch: {
      title: "Font Search",
      desc: "Cari font.",
      tag: "search",
      cmds: ["fontsearch", "carifont", "dafont"],
      path: "/api/search/font-search",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}]
    },
    carifont: {
      title: "Font Search",
      desc: "Cari font.",
      tag: "search",
      cmds: ["fontsearch", "carifont", "dafont"],
      path: "/api/search/font-search",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}]
    },
    dafont: {
      title: "Font Search",
      desc: "Cari font.",
      tag: "search",
      cmds: ["fontsearch", "carifont", "dafont"],
      path: "/api/search/font-search",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}]
    },
    kbbi: {
      title: "KBBI",
      desc: "Cari arti kata di KBBI.",
      tag: "search",
      cmds: ["kbbi", "artikata"],
      path: "/api/search/kbbi",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}]
    },
    artikata: {
      title: "KBBI",
      desc: "Cari arti kata di KBBI.",
      tag: "search",
      cmds: ["kbbi", "artikata"],
      path: "/api/search/kbbi",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}]
    },
    linkvertise: {
      title: "Linkvertise",
      desc: "Cari link Linkvertise.",
      tag: "search",
      cmds: ["linkvertise"],
      path: "/api/search/linkvertise",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}],
      consts: {
        page: "1"
      }
    },
    reverseimage: {
      title: "Reverse Image",
      desc: "Cari sumber sebuah gambar dari link.",
      tag: "search",
      cmds: ["reverseimage", "carigambar", "imagesearch"],
      path: "/api/search/reverse-image",
      args: [{
  key: "url",
  label: "link gambar",
  example: "https://contoh.com/...",
  type: "url"
}],
      consts: {
        page: "1"
      }
    },
    carigambar: {
      title: "Reverse Image",
      desc: "Cari sumber sebuah gambar dari link.",
      tag: "search",
      cmds: ["reverseimage", "carigambar", "imagesearch"],
      path: "/api/search/reverse-image",
      args: [{
  key: "url",
  label: "link gambar",
  example: "https://contoh.com/...",
  type: "url"
}],
      consts: {
        page: "1"
      }
    },
    imagesearch: {
      title: "Reverse Image",
      desc: "Cari sumber sebuah gambar dari link.",
      tag: "search",
      cmds: ["reverseimage", "carigambar", "imagesearch"],
      path: "/api/search/reverse-image",
      args: [{
  key: "url",
  label: "link gambar",
  example: "https://contoh.com/...",
  type: "url"
}],
      consts: {
        page: "1"
      }
    },
    sekolah: {
      title: "Sekolah",
      desc: "Cari data sekolah.",
      tag: "search",
      cmds: ["sekolah", "datasekolah"],
      path: "/api/search/sekolah",
      args: [{
  key: "q",
  label: "kata kunci",
  example: "naruto"
}],
      consts: {
        limit: "7"
      }
    },
    datasekolah: {
      title: "Sekolah",
      desc: "Cari data sekolah.",
      tag: "search",
      cmds: ["sekolah", "datasekolah"],
      path: "/api/search/sekolah",
      args: [{
  key: "q",
  label: "kata kunci",
  example: "naruto"
}],
      consts: {
        limit: "7"
      }
    },
    wagroup: {
      title: "WA Group",
      desc: "Cari grup WhatsApp.",
      tag: "search",
      cmds: ["wagroup", "carigrup", "carigc"],
      path: "/api/search/wa-group",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}],
      consts: {
        limit: "7"
      }
    },
    carigrup: {
      title: "WA Group",
      desc: "Cari grup WhatsApp.",
      tag: "search",
      cmds: ["wagroup", "carigrup", "carigc"],
      path: "/api/search/wa-group",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}],
      consts: {
        limit: "7"
      }
    },
    carigc: {
      title: "WA Group",
      desc: "Cari grup WhatsApp.",
      tag: "search",
      cmds: ["wagroup", "carigrup", "carigc"],
      path: "/api/search/wa-group",
      args: [{
  key: "query",
  label: "kata kunci",
  example: "naruto"
}],
      consts: {
        limit: "7"
      }
    },
    bloodstrike: {
      title: "Blood Strike Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["bloodstrike", "stalkbloodstrike"],
      path: "/api/stalker/bloodstrike",
      args: [{
  key: "id",
  label: "ID",
  example: "123456789"
}]
    },
    stalkbloodstrike: {
      title: "Blood Strike Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["bloodstrike", "stalkbloodstrike"],
      path: "/api/stalker/bloodstrike",
      args: [{
  key: "id",
  label: "ID",
  example: "123456789"
}]
    },
    chessstalk: {
      title: "Chess.com Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["chessstalk", "stalkchess", "chessprofile"],
      path: "/api/stalker/chess",
      args: [{
  key: "username",
  label: "username",
  example: "username"
}]
    },
    stalkchess: {
      title: "Chess.com Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["chessstalk", "stalkchess", "chessprofile"],
      path: "/api/stalker/chess",
      args: [{
  key: "username",
  label: "username",
  example: "username"
}]
    },
    chessprofile: {
      title: "Chess.com Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["chessstalk", "stalkchess", "chessprofile"],
      path: "/api/stalker/chess",
      args: [{
  key: "username",
  label: "username",
  example: "username"
}]
    },
    ffstalk: {
      title: "Free Fire Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["ffstalk", "stalkff"],
      path: "/api/stalker/freefire",
      args: [{
  key: "id",
  label: "ID",
  example: "123456789"
}]
    },
    stalkff: {
      title: "Free Fire Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["ffstalk", "stalkff"],
      path: "/api/stalker/freefire",
      args: [{
  key: "id",
  label: "ID",
  example: "123456789"
}]
    },
    genshin: {
      title: "Genshin Impact Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["genshin", "genshinstalk", "stalkgenshin"],
      path: "/api/stalker/gensin",
      args: [{
  key: "uid",
  label: "UID",
  example: "800000000"
}]
    },
    genshinstalk: {
      title: "Genshin Impact Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["genshin", "genshinstalk", "stalkgenshin"],
      path: "/api/stalker/gensin",
      args: [{
  key: "uid",
  label: "UID",
  example: "800000000"
}]
    },
    stalkgenshin: {
      title: "Genshin Impact Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["genshin", "genshinstalk", "stalkgenshin"],
      path: "/api/stalker/gensin",
      args: [{
  key: "uid",
  label: "UID",
  example: "800000000"
}]
    },
    hsrstalk: {
      title: "Honkai Star Rail Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["hsrstalk", "stalkhsr", "hsrprofile"],
      path: "/api/stalker/hsr",
      args: [{
  key: "uid",
  label: "UID",
  example: "800000000"
}]
    },
    stalkhsr: {
      title: "Honkai Star Rail Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["hsrstalk", "stalkhsr", "hsrprofile"],
      path: "/api/stalker/hsr",
      args: [{
  key: "uid",
  label: "UID",
  example: "800000000"
}]
    },
    hsrprofile: {
      title: "Honkai Star Rail Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["hsrstalk", "stalkhsr", "hsrprofile"],
      path: "/api/stalker/hsr",
      args: [{
  key: "uid",
  label: "UID",
  example: "800000000"
}]
    },
    pubg: {
      title: "PUBG Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["pubg", "pubgstalk", "stalkpubg"],
      path: "/api/stalker/pubg",
      args: [{
  key: "id",
  label: "ID",
  example: "123456789"
}]
    },
    pubgstalk: {
      title: "PUBG Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["pubg", "pubgstalk", "stalkpubg"],
      path: "/api/stalker/pubg",
      args: [{
  key: "id",
  label: "ID",
  example: "123456789"
}]
    },
    stalkpubg: {
      title: "PUBG Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["pubg", "pubgstalk", "stalkpubg"],
      path: "/api/stalker/pubg",
      args: [{
  key: "id",
  label: "ID",
  example: "123456789"
}]
    },
    ttrepost: {
      title: "TikTok Repost Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["ttrepost", "tiktokrepost"],
      path: "/api/stalker/tiktok-repost",
      args: [{
  key: "username",
  label: "username",
  example: "username"
}],
      consts: {
        semua: "false"
      }
    },
    tiktokrepost: {
      title: "TikTok Repost Stalk",
      desc: "Lihat profil publik.",
      tag: "stalker",
      cmds: ["ttrepost", "tiktokrepost"],
      path: "/api/stalker/tiktok-repost",
      args: [{
  key: "username",
  label: "username",
  example: "username"
}],
      consts: {
        semua: "false"
      }
    },
    amfind: {
      title: "Alight Motion Finder",
      desc: "Cari preset dari link Alight Motion.",
      tag: "tools",
      cmds: ["amfind", "findam"],
      path: "/api/tools/amfind",
      args: [{
  key: "url",
  label: "link Alight Motion",
  example: "http://alight.link/xxxx",
  type: "url"
}]
    },
    findam: {
      title: "Alight Motion Finder",
      desc: "Cari preset dari link Alight Motion.",
      tag: "tools",
      cmds: ["amfind", "findam"],
      path: "/api/tools/amfind",
      args: [{
  key: "url",
  label: "link Alight Motion",
  example: "http://alight.link/xxxx",
  type: "url"
}]
    },
    animetts: {
      title: "Anime TTS",
      desc: "Ubah teks menjadi suara karakter anime.",
      tag: "tools",
      cmds: ["animetts", "ttsanime"],
      path: "/api/audio/anime-tts",
      args: [{
  key: "text",
  label: "teks",
  example: "halo semuanya"
}, {
  key: "character",
  label: "karakter",
  optional: true
}],
      sep: "|",
      media: "audio"
    },
    ttsanime: {
      title: "Anime TTS",
      desc: "Ubah teks menjadi suara karakter anime.",
      tag: "tools",
      cmds: ["animetts", "ttsanime"],
      path: "/api/audio/anime-tts",
      args: [{
  key: "text",
  label: "teks",
  example: "halo semuanya"
}, {
  key: "character",
  label: "karakter",
  optional: true
}],
      sep: "|",
      media: "audio"
    },
    bypassouo: {
      title: "Bypass Ouo",
      desc: "Buka link ouo.io yang disingkat.",
      tag: "tools",
      cmds: ["bypassouo", "ouobypass"],
      path: "/api/bypass/ouo",
      args: [{
  key: "url",
  label: "link",
  example: "https://contoh.com/...",
  type: "url"
}],
      media: false
    },
    ouobypass: {
      title: "Bypass Ouo",
      desc: "Buka link ouo.io yang disingkat.",
      tag: "tools",
      cmds: ["bypassouo", "ouobypass"],
      path: "/api/bypass/ouo",
      args: [{
  key: "url",
  label: "link",
  example: "https://contoh.com/...",
  type: "url"
}],
      media: false
    },
    comparehp: {
      title: "Compare HP",
      desc: "Bandingkan dua perangkat.",
      tag: "tools",
      cmds: ["comparehp", "komparasi"],
      path: "/api/tools/compare-device",
      args: [{
  key: "hp1",
  label: "perangkat 1",
  example: "iphone 15"
}, {
  key: "hp2",
  label: "perangkat 2",
  example: "galaxy s24"
}],
      sep: "|"
    },
    komparasi: {
      title: "Compare HP",
      desc: "Bandingkan dua perangkat.",
      tag: "tools",
      cmds: ["comparehp", "komparasi"],
      path: "/api/tools/compare-device",
      args: [{
  key: "hp1",
  label: "perangkat 1",
  example: "iphone 15"
}, {
  key: "hp2",
  label: "perangkat 2",
  example: "galaxy s24"
}],
      sep: "|"
    },
    crypto: {
      title: "Crypto",
      desc: "Cek harga crypto.",
      tag: "tools",
      cmds: ["crypto"],
      path: "/api/tools/crypto",
      args: [{
  key: "coin",
  label: "coin",
  example: "bitcoin"
}]
    },
    currency: {
      title: "Currency",
      desc: "Konversi mata uang.",
      tag: "tools",
      cmds: ["currency"],
      path: "/api/tools/currency",
      args: [{
  key: "from",
  label: "asal",
  example: "USD"
}, {
  key: "to",
  label: "tujuan",
  optional: true,
  default: "IDR"
}, {
  key: "amount",
  label: "jumlah",
  optional: true,
  default: "1",
  type: "number"
}],
      consts: {
        to: "IDR",
        amount: "1"
      },
      sep: " "
    },
    domainsec: {
      title: "Domain Security",
      desc: "Cek keamanan domain.",
      tag: "tools",
      cmds: ["domainsec", "cekdomain"],
      path: "/api/tools/domain-security",
      args: [{
  key: "domain",
  label: "domain",
  example: "example.com"
}]
    },
    cekdomain: {
      title: "Domain Security",
      desc: "Cek keamanan domain.",
      tag: "tools",
      cmds: ["domainsec", "cekdomain"],
      path: "/api/tools/domain-security",
      args: [{
  key: "domain",
  label: "domain",
  example: "example.com"
}]
    },
    obflua: {
      title: "Obfuscate Lua",
      desc: "Obfuscate kode Lua.",
      tag: "tools",
      cmds: ["obflua", "luaobf"],
      path: "/api/tools/obf-lua",
      args: [{
  key: "code",
  label: "kode Lua",
  example: "print(\"halo\")"
}],
      method: "JSON",
      quotedText: true
    },
    luaobf: {
      title: "Obfuscate Lua",
      desc: "Obfuscate kode Lua.",
      tag: "tools",
      cmds: ["obflua", "luaobf"],
      path: "/api/tools/obf-lua",
      args: [{
  key: "code",
  label: "kode Lua",
  example: "print(\"halo\")"
}],
      method: "JSON",
      quotedText: true
    },
    obfuscate: {
      title: "JS Obfuscator",
      desc: "Obfuscate kode JavaScript.",
      tag: "tools",
      cmds: ["obfuscate"],
      path: "/api/tools/js-obfuscator",
      args: [{
  key: "code",
  label: "kode JS",
  example: "console.log(1)"
}],
      method: "JSON",
      quotedText: true,
      parse: ((input) => {
    const m = input.match(/^(?:--level\s+|--)?(low|medium|high)\s+([\s\S]+)$/i)
    const code = (m ? m[2] : input).trim()
    return code ? { code, level: m ? m[1].toLowerCase() : 'medium' } : null
  }),
      notes: "Tanpa level, dipakai medium.",
      usage: "[low|medium|high] <kode JS>"
    },
    qr2text: {
      title: "QR to Text",
      desc: "Baca isi QR dari link gambar.",
      tag: "tools",
      cmds: ["qr2text", "readqr"],
      path: "/api/tools/qr2text",
      args: [{
  key: "url",
  label: "link gambar QR",
  example: "https://contoh.com/...",
  type: "url"
}]
    },
    readqr: {
      title: "QR to Text",
      desc: "Baca isi QR dari link gambar.",
      tag: "tools",
      cmds: ["qr2text", "readqr"],
      path: "/api/tools/qr2text",
      args: [{
  key: "url",
  label: "link gambar QR",
  example: "https://contoh.com/...",
  type: "url"
}]
    },
    recordweb: {
      title: "Record Web",
      desc: "Rekam tampilan sebuah website.",
      tag: "tools",
      cmds: ["recordweb", "record"],
      path: "/api/tools/record",
      args: [{
  key: "url",
  label: "link website",
  example: "https://onepay.web.id",
  type: "url"
}],
      consts: {
        scroll: "true"
      },
      media: "video"
    },
    record: {
      title: "Record Web",
      desc: "Rekam tampilan sebuah website.",
      tag: "tools",
      cmds: ["recordweb", "record"],
      path: "/api/tools/record",
      args: [{
  key: "url",
  label: "link website",
  example: "https://onepay.web.id",
  type: "url"
}],
      consts: {
        scroll: "true"
      },
      media: "video"
    },
    scanaislop: {
      title: "Scan AI Slop",
      desc: "Deteksi tulisan buatan AI.",
      tag: "tools",
      cmds: ["scanaislop", "aislop", "scanaipslop"],
      path: "/api/tools/scan-ai-slop",
      args: [{
  key: "text",
  label: "teks yang dicek",
  example: "halo dunia"
}],
      quotedText: true,
      parse: ((input) => (input.trim() ? { text: input.trim(), q: input.trim() } : null))
    },
    aislop: {
      title: "Scan AI Slop",
      desc: "Deteksi tulisan buatan AI.",
      tag: "tools",
      cmds: ["scanaislop", "aislop", "scanaipslop"],
      path: "/api/tools/scan-ai-slop",
      args: [{
  key: "text",
  label: "teks yang dicek",
  example: "halo dunia"
}],
      quotedText: true,
      parse: ((input) => (input.trim() ? { text: input.trim(), q: input.trim() } : null))
    },
    scanaipslop: {
      title: "Scan AI Slop",
      desc: "Deteksi tulisan buatan AI.",
      tag: "tools",
      cmds: ["scanaislop", "aislop", "scanaipslop"],
      path: "/api/tools/scan-ai-slop",
      args: [{
  key: "text",
  label: "teks yang dicek",
  example: "halo dunia"
}],
      quotedText: true,
      parse: ((input) => (input.trim() ? { text: input.trim(), q: input.trim() } : null))
    },
    tempmail: {
      title: "Temp Mail",
      desc: "Buat email sementara.",
      tag: "tools",
      cmds: ["tempmail", "tempemail", "cekmail"],
      path: "/api/tools/temp-mail/create",
      args: []
    },
    tempemail: {
      title: "Temp Mail",
      desc: "Buat email sementara.",
      tag: "tools",
      cmds: ["tempmail", "tempemail", "cekmail"],
      path: "/api/tools/temp-mail/create",
      args: []
    },
    cekmail: {
      title: "Temp Mail",
      desc: "Buat email sementara.",
      tag: "tools",
      cmds: ["tempmail", "tempemail", "cekmail"],
      path: "/api/tools/temp-mail/create",
      args: []
    },
    tempmailinbox: {
      title: "Temp Mail Inbox",
      desc: "Lihat kotak masuk email sementara dari !tempmail.",
      tag: "tools",
      cmds: ["tempmailinbox", "inbox"],
      path: "/api/tools/temp-mail/inbox",
      args: [{
  key: "email",
  label: "email",
  example: "abc@mail.com"
}, {
  key: "token",
  label: "token",
  example: "token"
}],
      sep: " "
    },
    inbox: {
      title: "Temp Mail Inbox",
      desc: "Lihat kotak masuk email sementara dari !tempmail.",
      tag: "tools",
      cmds: ["tempmailinbox", "inbox"],
      path: "/api/tools/temp-mail/inbox",
      args: [{
  key: "email",
  label: "email",
  example: "abc@mail.com"
}, {
  key: "token",
  label: "token",
  example: "token"
}],
      sep: " "
    },
    transcribe: {
      title: "Transcribe",
      desc: "Ubah suara menjadi teks.",
      tag: "tools",
      cmds: ["transcribe", "voicetotext", "suaraketeks"],
      path: "/api/tools/transcribe",
      args: [],
      method: "FORM",
      fileField: "audio",
      input: "audio"
    },
    voicetotext: {
      title: "Transcribe",
      desc: "Ubah suara menjadi teks.",
      tag: "tools",
      cmds: ["transcribe", "voicetotext", "suaraketeks"],
      path: "/api/tools/transcribe",
      args: [],
      method: "FORM",
      fileField: "audio",
      input: "audio"
    },
    suaraketeks: {
      title: "Transcribe",
      desc: "Ubah suara menjadi teks.",
      tag: "tools",
      cmds: ["transcribe", "voicetotext", "suaraketeks"],
      path: "/api/tools/transcribe",
      args: [],
      method: "FORM",
      fileField: "audio",
      input: "audio"
    },
    web2apk: {
      title: "Web to APK",
      desc: "Ubah website menjadi APK.",
      tag: "tools",
      cmds: ["web2apk"],
      path: "/api/tools/web2apk",
      args: [{
  key: "url",
  label: "link website",
  example: "https://onepay.web.id",
  type: "url"
}],
      method: "JSON"
    },
    web2zip: {
      title: "Web to ZIP",
      desc: "Unduh website sebagai ZIP.",
      tag: "tools",
      cmds: ["web2zip"],
      path: "/api/tools/web2zip",
      args: [{
  key: "url",
  label: "link website",
  example: "https://onepay.web.id",
  type: "url"
}],
      method: "JSON",
      consts: {
        rename_assets: true,
        save_structure: true
      }
    }
  },
  catalogs: {
    anichin: {
      title: "Anichin",
      tag: "anime",
      cmds: ["anichin", "donghua"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/anime/anichin/search",
          keys: ["query"],
          example: "solo leveling",
          label: "judul"
        },
        detail: {
          path: "/api/anime/anichin/detail",
          keys: ["url"],
          label: "link"
        }
      }
    },
    donghua: {
      title: "Anichin",
      tag: "anime",
      cmds: ["anichin", "donghua"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/anime/anichin/search",
          keys: ["query"],
          example: "solo leveling",
          label: "judul"
        },
        detail: {
          path: "/api/anime/anichin/detail",
          keys: ["url"],
          label: "link"
        }
      }
    },
    aniwaves: {
      title: "AniWaves",
      tag: "anime",
      cmds: ["aniwaves"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/anime/aniwaves/search",
          keys: ["keyword"],
          example: "one piece",
          label: "judul"
        },
        detail: {
          path: "/api/anime/aniwaves/detail",
          keys: ["slug"],
          label: "slug"
        },
        episodes: {
          path: "/api/anime/aniwaves/episodes",
          keys: ["id"],
          label: "id"
        },
        stream: {
          path: "/api/anime/aniwaves/stream",
          media: "video",
          keys: ["id"],
          label: "id episode"
        },
        genres: {
          path: "/api/anime/aniwaves/genres",
          keys: []
        },
        genre: {
          path: "/api/anime/aniwaves/genre",
          keys: ["genre"],
          pageKey: "page",
          label: "genre [halaman]"
        },
        schedule: {
          path: "/api/anime/aniwaves/schedule",
          keys: []
        }
      }
    },
    donghub: {
      title: "DongHub",
      tag: "anime",
      cmds: ["donghub"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/anime/donghub/search",
          keys: ["query"],
          example: "battle through the heavens",
          label: "judul"
        },
        detail: {
          path: "/api/anime/donghub/detail",
          keys: ["url"],
          label: "link"
        },
        episode: {
          path: "/api/anime/donghub/episode",
          keys: ["url"],
          label: "link episode"
        },
        genres: {
          path: "/api/anime/donghub/genres",
          keys: []
        },
        genre: {
          path: "/api/anime/donghub/genre",
          keys: ["slug"],
          pageKey: "page",
          label: "slug [halaman]"
        },
        home: {
          path: "/api/anime/donghub/home",
          keys: []
        },
        schedule: {
          path: "/api/anime/donghub/schedule",
          keys: []
        }
      }
    },
    dongworld: {
      title: "DongWorld",
      tag: "anime",
      cmds: ["dongworld"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/anime/dongworld/search",
          keys: ["query"],
          example: "soul land",
          label: "judul"
        }
      }
    },
    nontonanimeid: {
      title: "NontonAnimeID",
      tag: "anime",
      cmds: ["nontonanimeid", "nontonanime"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/anime/nontonanimeid/search",
          keys: ["query"],
          example: "jujutsu kaisen",
          label: "judul"
        },
        detail: {
          path: "/api/anime/nontonanimeid/detail",
          keys: ["url"],
          label: "link"
        },
        stream: {
          path: "/api/anime/nontonanimeid/stream",
          media: "video",
          keys: ["url"],
          label: "link episode"
        },
        genres: {
          path: "/api/anime/nontonanimeid/genres",
          keys: []
        },
        ongoing: {
          path: "/api/anime/nontonanimeid/ongoing",
          keys: [],
          pageKey: "page"
        },
        popular: {
          path: "/api/anime/nontonanimeid/popular",
          keys: [],
          pageKey: "page"
        },
        schedule: {
          path: "/api/anime/nontonanimeid/schedule",
          keys: []
        }
      }
    },
    nontonanime: {
      title: "NontonAnimeID",
      tag: "anime",
      cmds: ["nontonanimeid", "nontonanime"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/anime/nontonanimeid/search",
          keys: ["query"],
          example: "jujutsu kaisen",
          label: "judul"
        },
        detail: {
          path: "/api/anime/nontonanimeid/detail",
          keys: ["url"],
          label: "link"
        },
        stream: {
          path: "/api/anime/nontonanimeid/stream",
          media: "video",
          keys: ["url"],
          label: "link episode"
        },
        genres: {
          path: "/api/anime/nontonanimeid/genres",
          keys: []
        },
        ongoing: {
          path: "/api/anime/nontonanimeid/ongoing",
          keys: [],
          pageKey: "page"
        },
        popular: {
          path: "/api/anime/nontonanimeid/popular",
          keys: [],
          pageKey: "page"
        },
        schedule: {
          path: "/api/anime/nontonanimeid/schedule",
          keys: []
        }
      }
    },
    otakudesu: {
      title: "Otakudesu",
      tag: "anime",
      cmds: ["otakudesu", "otaku"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/anime/otakudesu/search",
          keys: ["query"],
          example: "bleach",
          label: "judul"
        },
        detail: {
          path: "/api/anime/otakudesu/detail",
          keys: ["slug"],
          label: "slug"
        },
        episode: {
          path: "/api/anime/otakudesu/episode",
          keys: ["slug"],
          label: "slug episode"
        },
        batch: {
          path: "/api/anime/otakudesu/batch",
          keys: ["slug"],
          label: "slug batch"
        },
        genres: {
          path: "/api/anime/otakudesu/genres",
          keys: []
        },
        genre: {
          path: "/api/anime/otakudesu/genre",
          keys: ["genre"],
          pageKey: "page",
          label: "genre [halaman]"
        },
        ongoing: {
          path: "/api/anime/otakudesu/ongoing",
          keys: [],
          pageKey: "page"
        },
        complete: {
          path: "/api/anime/otakudesu/complete",
          keys: [],
          pageKey: "page"
        },
        schedule: {
          path: "/api/anime/otakudesu/schedule",
          keys: ["day"],
          optional: true,
          label: "hari"
        }
      }
    },
    otaku: {
      title: "Otakudesu",
      tag: "anime",
      cmds: ["otakudesu", "otaku"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/anime/otakudesu/search",
          keys: ["query"],
          example: "bleach",
          label: "judul"
        },
        detail: {
          path: "/api/anime/otakudesu/detail",
          keys: ["slug"],
          label: "slug"
        },
        episode: {
          path: "/api/anime/otakudesu/episode",
          keys: ["slug"],
          label: "slug episode"
        },
        batch: {
          path: "/api/anime/otakudesu/batch",
          keys: ["slug"],
          label: "slug batch"
        },
        genres: {
          path: "/api/anime/otakudesu/genres",
          keys: []
        },
        genre: {
          path: "/api/anime/otakudesu/genre",
          keys: ["genre"],
          pageKey: "page",
          label: "genre [halaman]"
        },
        ongoing: {
          path: "/api/anime/otakudesu/ongoing",
          keys: [],
          pageKey: "page"
        },
        complete: {
          path: "/api/anime/otakudesu/complete",
          keys: [],
          pageKey: "page"
        },
        schedule: {
          path: "/api/anime/otakudesu/schedule",
          keys: ["day"],
          optional: true,
          label: "hari"
        }
      }
    },
    samehadaku: {
      title: "Samehadaku",
      tag: "anime",
      cmds: ["samehadaku", "samehada"],
      defaultSub: "home",
      subs: {
        home: {
          path: "/api/anime/samehadaku/home",
          keys: []
        },
        list: {
          path: "/api/anime/samehadaku/list",
          keys: []
        },
        detail: {
          path: "/api/anime/samehadaku/detail",
          keys: ["url"],
          label: "link"
        },
        episode: {
          path: "/api/anime/samehadaku/episode",
          keys: ["url"],
          label: "link episode"
        },
        batch: {
          path: "/api/anime/samehadaku/batch",
          keys: ["url"],
          label: "link batch"
        },
        schedule: {
          path: "/api/anime/samehadaku/schedule",
          keys: ["day"],
          optional: true,
          label: "hari"
        }
      }
    },
    samehada: {
      title: "Samehadaku",
      tag: "anime",
      cmds: ["samehadaku", "samehada"],
      defaultSub: "home",
      subs: {
        home: {
          path: "/api/anime/samehadaku/home",
          keys: []
        },
        list: {
          path: "/api/anime/samehadaku/list",
          keys: []
        },
        detail: {
          path: "/api/anime/samehadaku/detail",
          keys: ["url"],
          label: "link"
        },
        episode: {
          path: "/api/anime/samehadaku/episode",
          keys: ["url"],
          label: "link episode"
        },
        batch: {
          path: "/api/anime/samehadaku/batch",
          keys: ["url"],
          label: "link batch"
        },
        schedule: {
          path: "/api/anime/samehadaku/schedule",
          keys: ["day"],
          optional: true,
          label: "hari"
        }
      }
    },
    keikomik: {
      title: "Keikomik",
      tag: "manga",
      cmds: ["keikomik"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/manga/keikomik/search",
          keys: ["query"],
          example: "one piece",
          label: "judul"
        },
        detail: {
          path: "/api/manga/keikomik/detail",
          keys: ["slug"],
          label: "slug"
        }
      }
    },
    komiku: {
      title: "Komiku",
      tag: "manga",
      cmds: ["komiku", "carikomik"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/manga/komiku/search",
          keys: ["query"],
          example: "solo leveling",
          label: "judul"
        },
        detail: {
          path: "/api/manga/komiku/detail",
          keys: ["slug"],
          label: "slug"
        }
      }
    },
    carikomik: {
      title: "Komiku",
      tag: "manga",
      cmds: ["komiku", "carikomik"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/manga/komiku/search",
          keys: ["query"],
          example: "solo leveling",
          label: "judul"
        },
        detail: {
          path: "/api/manga/komiku/detail",
          keys: ["slug"],
          label: "slug"
        }
      }
    },
    mangadex: {
      title: "MangaDex",
      tag: "manga",
      cmds: ["mangadex"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/manga/mangadex/search",
          keys: ["query"],
          example: "berserk",
          label: "judul"
        },
        detail: {
          path: "/api/manga/mangadex/detail",
          keys: ["id"],
          label: "id"
        }
      }
    },
    softkomik: {
      title: "Softkomik",
      tag: "manga",
      cmds: ["softkomik"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/manga/softkomik/search",
          keys: ["query"],
          example: "naruto",
          label: "judul"
        }
      }
    },
    webtoon: {
      title: "Webtoon",
      tag: "manga",
      cmds: ["webtoon", "linewebtoon"],
      defaultSub: "home",
      subs: {
        home: {
          path: "/api/manga/webtoon/home",
          keys: []
        },
        jadwal: {
          path: "/api/manga/webtoon/jadwal",
          keys: ["hari"],
          consts: {

          },
          optional: true,
          label: "hari",
          defaults: {
            hari: "senin"
          }
        }
      }
    },
    linewebtoon: {
      title: "Webtoon",
      tag: "manga",
      cmds: ["webtoon", "linewebtoon"],
      defaultSub: "home",
      subs: {
        home: {
          path: "/api/manga/webtoon/home",
          keys: []
        },
        jadwal: {
          path: "/api/manga/webtoon/jadwal",
          keys: ["hari"],
          consts: {

          },
          optional: true,
          label: "hari",
          defaults: {
            hari: "senin"
          }
        }
      }
    },
    fictionme: {
      title: "FictionMe",
      tag: "novel",
      cmds: ["fictionme", "carinovel"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/novel/fictionme/search",
          keys: ["query"],
          example: "love",
          label: "judul"
        },
        detail: {
          path: "/api/novel/fictionme/detail",
          keys: ["slug"],
          label: "slug"
        }
      }
    },
    carinovel: {
      title: "FictionMe",
      tag: "novel",
      cmds: ["fictionme", "carinovel"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/novel/fictionme/search",
          keys: ["query"],
          example: "love",
          label: "judul"
        },
        detail: {
          path: "/api/novel/fictionme/detail",
          keys: ["slug"],
          label: "slug"
        }
      }
    },
    freenovel: {
      title: "FreeNovel",
      tag: "novel",
      cmds: ["freenovel"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/novel/freenovel/search",
          keys: ["query"],
          consts: {
            page: 1,
            limit: 10
          },
          example: "romance",
          label: "judul"
        }
      }
    },
    novelbin: {
      title: "NovelBin",
      tag: "novel",
      cmds: ["novelbin"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/novel/novelbin/search",
          keys: ["query"],
          example: "martial",
          label: "judul"
        }
      }
    },
    webnovel: {
      title: "WebNovel",
      tag: "novel",
      cmds: ["webnovel"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/novel/webnovel/search",
          keys: ["query"],
          example: "system",
          label: "judul"
        }
      }
    },
    wtrlab: {
      title: "WTR-LAB",
      tag: "novel",
      cmds: ["wtrlab"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/novel/wtrlab/search",
          keys: ["query"],
          example: "reincarnation",
          label: "judul"
        }
      }
    },
    steam: {
      title: "Steam",
      tag: "game",
      cmds: ["steam"],
      defaultSub: "search",
      subs: {
        search: {
          path: "/api/game/steam/search",
          keys: ["query"],
          example: "elden ring",
          label: "judul game"
        },
        detail: {
          path: "/api/game/steam/detail",
          keys: ["url"],
          label: "link game"
        },
        specials: {
          path: "/api/game/steam/specials",
          keys: []
        },
        "top-sellers": {
          path: "/api/game/steam/top-sellers",
          keys: []
        }
      }
    }
  },
};
