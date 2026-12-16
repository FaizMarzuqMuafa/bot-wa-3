//Please don't change script credit creator
//🔰 Creator : Xnalz
//🔰 Telegram : https://t.me/XnalzNotDev
//🔰 Nomor Whatsapp : 6283116282076
//🔰 ©xnalznotdev
// JANGAN MENGUBAH CREDIT DARI SCRIPT INI, JIKA KETAHUAN MAKA AKAN DIKENAKAN SANKSI DAN KONSEKUENSI ©xnalz
import * as fsModule from "fs";
import * as chalkModule from "chalk";
import * as packageJsonModule from "./package.json" with { type: 'json' };
const fs = (fsModule.default ?? fsModule);
const chalk = (chalkModule.default ?? chalkModule);
const { version } = packageJsonModule.default

//=====================================================================//
//  🔑 API KEY & TOKEN  —  ISI SEMUANYA DI BLOK INI SAJA
//=====================================================================//
//  • Ganti isi di dalam tanda kutip "..." pada baris yang kamu pakai.
//  • Tidak dipakai? Biarkan "" (kosong). Fitur terkait otomatis nonaktif.
//  • Tidak perlu mengedit bagian lain di file ini untuk urusan key/token.
//  • Alternatif: isi lewat Environment Variable (panel/VPS). Nama ENV tertulis
//    di komentar tiap baris; kalau ENV terisi, nilainya dipakai menggantikan
//    isian di sini.
//  • File ini TIDAK ikut update GitHub. Jangan dibagikan ke orang lain.
//=====================================================================//
const xeryuuSettingsApiKeys = {
    //──────── TELEGRAM ────────
    "telegramBotToken": "8849301048:AAFrlnrqIdiZ2G2XR0BgVrWvDb8Fpe5D8nE",   // Token bot Telegram (dari @BotFather)  | ENV: TELEGRAM_BOT_TOKEN
    "telegramOwnerIds": "6784940552",   // ID Telegram numerik owner (cek @userinfobot), pisah koma  | ENV: TELEGRAM_OWNER_IDS
    "telegramAdminIds": "",   // ID Telegram numerik admin, pisah koma  | ENV: TELEGRAM_ADMIN_IDS
    "telegramBridgeApiId": "",   // Telegram Bridge: api_id dari my.telegram.org  | ENV: TELEGRAM_BRIDGE_API_ID
    "telegramBridgeApiHash": "",   // Telegram Bridge: api_hash  | ENV: TELEGRAM_BRIDGE_API_HASH
    "telegramBridgeSessionKey": "",   // Telegram Bridge: kunci enkripsi sesi  | ENV: TELEGRAM_BRIDGE_SESSION_KEY
    //──────── AI & PENCARIAN ────────
    "aiProxyBearer": "sk-proj-6WaGz0cNPN5ILBClacpFhlW-7UOnknRtuEoPoV0rgMM7y50hvnZsMjrApOFN8r9vnIa-IOwTwvT3BlbkFJA93BY4mqTbjUGMQC_rkb5YJNcIsYnfjvFMxjVKU0bsEDNCciyzCCI4GuhNAwp",   // Xeryuu AI Proxy (bearer)  | ENV: XERYUU_AI_PROXY_TOKEN
    "groqApiKey": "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",   // Groq (AI chat)  | ENV: GROQ_API_KEY
    "geminiApiKey": "",   // Gemini (vision/chat)  | ENV: GEMINI_API_KEY
    "googleCustomSearchApiKey": "AIzaSyAajE2Y-Kgl8bjPyFvHQ-PgRUSMWgBEsSk",   // Google Custom Search: API key  | ENV: GOOGLE_CUSTOM_SEARCH_API_KEY
    "googleCustomSearchCx": "e5c2be9c3f94c4bbb",   // Google Custom Search: Engine ID (CX)  | ENV: GOOGLE_CUSTOM_SEARCH_CX
    "tenorApiKey": "AIzaSyAyimkuYQYF_FXVALexPuGQctUWRURdCYQ",   // Tenor (GIF/stiker animasi)  | ENV: TENOR_API_KEY
    "youtubeApiKey": "AIzaSyBI6P58kEwxWywxh_UeCUpQC7_T5xwieTg",   // YouTube Data API  | ENV: YOUTUBE_API_KEY
    "neoxrApiKey": "Milik-Bot-OurinMD",   // Neoxr (Ytlive + fitur tambahan)  | ENV: NEOXR_API_KEY
    "kyzzApiKey": "kyzz87061175",   // Kyzz API (Twitter/X stalk & tools lama)  | ENV: KYZZ_API_KEY
    "lurkApiKey": "lk_live_ofvYr512xib5SfmpCXe_1Q2BhIxmyjy1",   // LurkAPI (TikTok Scroll)  | ENV: -
    "simpleBotApiKey": "simplebotz85",   // SimpleBot API  | ENV: SIMPLEBOT_API_KEY
    "mlbbStalkApiKey": "",   // Stalk Mobile Legends (zapi.ink)  | ENV: MLBB_STALK_API_KEY
    "spotifyClientId": "",   // Spotify Web API: Client ID  | ENV: SPOTIFY_CLIENT_ID
    "spotifyClientSecret": "",   // Spotify Web API: Client Secret  | ENV: SPOTIFY_CLIENT_SECRET
    "instagramFallbackApiKey": "",   // InScrape (cadangan stalk IG, pakai credit)  | ENV: INSTASCRAPE_API_KEY
    "instagramCookie": "",   // Cookie sessionid IG akun CADANGAN (opsional)  | ENV: INSTAGRAM_COOKIE
    "saveNowApiKey": "",   // SaveNow (upload/penyimpanan file)  | ENV: SAVENOW_API_KEY
    "catboxUserHash": "",   // Catbox userhash (opsional)  | ENV: CATBOX_USER_HASH
    "channelReactTokens": "6ff2b5120dd7bb71f8859eb58495c91911daf16243ce7b6172d1f3b767846ef3",   // Token reaction saluran WhatsApp (pisah koma jika lebih dari satu)  | ENV: XERYUU_CHANNEL_REACT_TOKENS
    //──────── PEMBAYARAN, TOP UP & NOKOS ────────
    "shopeePayClientId": "",   // ShopeePay: Client ID (X-Airpay-ClientId) merchant  | ENV: SHOPEEPAY_CLIENT_ID
    "shopeePayClientSecret": "",   // ShopeePay: Secret key untuk tanda tangan HMAC request  | ENV: SHOPEEPAY_CLIENT_SECRET
    "shopeePayMerchantExtId": "",   // ShopeePay: merchant_ext_id  | ENV: SHOPEEPAY_MERCHANT_EXT_ID
    "shopeePayStoreExtId": "",   // ShopeePay: store_ext_id  | ENV: SHOPEEPAY_STORE_EXT_ID
    "kaseraPayApiKey": "",   // KaseraPay (QRIS dinamis, pay.kasera.id): API key dari Dashboard → Developer, kp_live_... (atau kp_test_... untuk uji coba)  | ENV: KASERAPAY_API_KEY
    "vipaymentApiId": "",   // VIPayment: API ID top up  | ENV: VIPAYMENT_API_ID
    "vipaymentApiKey": "",   // VIPayment: API key top up  | ENV: VIPAYMENT_API_KEY
    "telekosApiKey": "",   // Telekos: API key nokos/OTP (menu Profile di telekos.id)  | ENV: TELEKOS_API_KEY
    "pesanJasaConvertApiKey": "",   // PesanJasa: API key convert pulsa  | ENV: PESANJASA_CONVERT_API_KEY
    //──────── PANEL, VPS & HOSTING ────────
    "pterodactylPanelUrl": "https://zenith.pterocloud.my.id",   // URL panel Pterodactyl, tanpa "/" di akhir  | ENV: PTERODACTYL_PANEL_URL
    "pterodactylApplicationApiKey": "ptla_S7Gwt3kxHgKpGnilxk2BcwF5Gg14GVQNubeLG9BkVfa",   // Pterodactyl Application API (PTLA)  | ENV: PTERODACTYL_APPLICATION_API_KEY
    "pterodactylClientApiKey": "ptlc_ekHxjN3W6trYEwDGzUh6Xt4OxmEDQGVMNqi3Kx937bb",   // Pterodactyl Client API (PTLC)  | ENV: PTERODACTYL_CLIENT_API_KEY
    "pterodactylApplicationApiKeyV2": "",   // Panel server 2: PTLA cadangan  | ENV: PTERODACTYL_APPLICATION_API_KEY_V2
    "pterodactylClientApiKeyV2": "",   // Panel server 2: PTLC cadangan  | ENV: PTERODACTYL_CLIENT_API_KEY_V2
    "digitalOceanApiToken": "",   // DigitalOcean token VPS (droplet:create + droplet:read)  | ENV: DIGITALOCEAN_API_TOKEN
    "cloudflareApiToken": "",   // Cloudflare token DNS-edit untuk semua subdomain di bawah  | ENV: CLOUDFLARE_API_TOKEN
    "vercelToken": "",   // Vercel (deploy web)  | ENV: VERCEL_TOKEN
    //──────── ALIGHT MOTION PREMIUM ────────
    "ampremFirebaseApiKey": "AIzaSyDtG1AU22ErnQD60AzBAcaknySiz9_CEq0",   // Firebase Web API key  | ENV: AMPREM_FIREBASE_API_KEY
    "ampremPurchaseToken": "mmgaobamlahbbeccfplmbkbb.AO-J1OzqG0or_GJJIx-ms8GrTm-jaglCRfhQSRPUZKpl2YspYS-oN7_94uv8RC5vQbvd_Ios2pPDStZ2n7F0hLE3FiOU7HS3R6Fquulv5xLXFECSv4ctElw",   // Token pembelian/verifikasi entitlement  | ENV: AMPREM_PURCHASE_TOKEN
    "ampremFirebaseInstanceIdToken": "cSDnCyp3T-uwp07z3tL86T:APA91bFkmvvsHw5nnqa1SBFci-99DRsKClLiETdRrVcJjS5yBx1v_FbCb1d8WhBuea_zmwnYBktyTIzcRhN4b6uNOUur9wPc0gKXmJDoZic0LhNq5V2s0xI",   // Firebase Instance ID token  | ENV: AMPREM_FIREBASE_INSTANCE_ID_TOKEN
    //──────── FITUR TAMBAHAN (API pihak ketiga) ────────
    "lolhumanApiKey": "APIKey-Milik-Bot-OurinMD(Zann,HyuuSATANN,Keisya,Danzz)",   // LolHuman  | ENV: LOLHUMAN_API_KEY
    "fgsiApiKey": "fgsiapi-20c1605c-6d",   // FGSI API  | ENV: FGSI_API_KEY
    "googleApiKey": "AIzaSyAS-KiW0SrwiYKwexeBcGPijBVHFg2R_vo",   // Google API key tambahan  | ENV: GOOGLE_API_KEY
    "betabotzApiKey": "Btz-67YfP",   // Betabotz  | ENV: BETABOTZ_API_KEY
    "covenantApiKey": "cov_live_bb660c9e5f735e46d808b7ae362914cfe35c2936739ee2b2",   // Covenant (covenant.sbs)  | ENV: COVENANT_API_KEY
    "onlymApiKey": "ONLym-783d29",   // ONLym  | ENV: ONLYM_API_KEY
    "obscuraApiKey": "obs-byOn9RVGMzvPXZQTsP9W",   // Obscura  | ENV: OBSCURA_API_KEY
    "fireflyApiKey": "OurinNextGen",   // Firefly (text2img)  | ENV: FIREFLY_API_KEY
    "cukiApiKey": "cuki-x",   // Cuki (AI chat)  | ENV: CUKI_API_KEY
    "linodeApiToken": "",   // Linode token (opsional)  | ENV: LINODE_API_TOKEN
}
// Normalisasi: sebagian file lama menyimpan token saluran dengan tanda kutip ganda ekstra.
xeryuuSettingsApiKeys.channelReactTokens = String(xeryuuSettingsApiKeys.channelReactTokens || '').replace(/^(["'])(.*)\1$/, '$2').trim()
//=====================================================================//
//  ⚙️ BAGIAN DI BAWAH INI OTOMATIS — tidak perlu diubah untuk key/token
//=====================================================================//
const XERYUU_API_ENV_NAMES = Object.freeze({
    "telegramBotToken": "TELEGRAM_BOT_TOKEN",
    "aiProxyBearer": "XERYUU_AI_PROXY_TOKEN",
    "googleCustomSearchApiKey": "GOOGLE_CUSTOM_SEARCH_API_KEY",
    "geminiApiKey": "GEMINI_API_KEY",
    "googleCustomSearchCx": "GOOGLE_CUSTOM_SEARCH_CX",
    "tenorApiKey": "TENOR_API_KEY",
    "youtubeApiKey": "YOUTUBE_API_KEY",
    "groqApiKey": "GROQ_API_KEY",
    "channelReactTokens": "XERYUU_CHANNEL_REACT_TOKENS",
    "vipaymentApiId": "VIPAYMENT_API_ID",
    "vipaymentApiKey": "VIPAYMENT_API_KEY",
    "telekosApiKey": "TELEKOS_API_KEY",
    "pesanJasaConvertApiKey": "PESANJASA_CONVERT_API_KEY",
    "shopeePayClientId": "SHOPEEPAY_CLIENT_ID",
    "shopeePayClientSecret": "SHOPEEPAY_CLIENT_SECRET",
    "shopeePayMerchantExtId": "SHOPEEPAY_MERCHANT_EXT_ID",
    "shopeePayStoreExtId": "SHOPEEPAY_STORE_EXT_ID",
    "kaseraPayApiKey": "KASERAPAY_API_KEY",
    "pterodactylPanelUrl": "PTERODACTYL_PANEL_URL",
    "pterodactylApplicationApiKey": "PTERODACTYL_APPLICATION_API_KEY",
    "pterodactylClientApiKey": "PTERODACTYL_CLIENT_API_KEY",
    "pterodactylApplicationApiKeyV2": "PTERODACTYL_APPLICATION_API_KEY_V2",
    "pterodactylClientApiKeyV2": "PTERODACTYL_CLIENT_API_KEY_V2",
    "vercelToken": "VERCEL_TOKEN",
    "ampremFirebaseApiKey": "AMPREM_FIREBASE_API_KEY",
    "ampremPurchaseToken": "AMPREM_PURCHASE_TOKEN",
    "ampremFirebaseInstanceIdToken": "AMPREM_FIREBASE_INSTANCE_ID_TOKEN",
    "saveNowApiKey": "SAVENOW_API_KEY",
    "instagramFallbackApiKey": "INSTASCRAPE_API_KEY",
    "kyzzApiKey": "KYZZ_API_KEY",
    "neoxrApiKey": "NEOXR_API_KEY",
    "lolhumanApiKey": "LOLHUMAN_API_KEY",
    "fgsiApiKey": "FGSI_API_KEY",
    "googleApiKey": "GOOGLE_API_KEY",
    "betabotzApiKey": "BETABOTZ_API_KEY",
    "covenantApiKey": "COVENANT_API_KEY",
    "onlymApiKey": "ONLYM_API_KEY",
    "obscuraApiKey": "OBSCURA_API_KEY",
    "fireflyApiKey": "FIREFLY_API_KEY",
    "cukiApiKey": "CUKI_API_KEY",
    "linodeApiToken": "LINODE_API_TOKEN",
    "telegramOwnerIds": "TELEGRAM_OWNER_IDS",
    "telegramAdminIds": "TELEGRAM_ADMIN_IDS",
    "telegramBridgeApiId": "TELEGRAM_BRIDGE_API_ID",
    "telegramBridgeApiHash": "TELEGRAM_BRIDGE_API_HASH",
    "telegramBridgeSessionKey": "TELEGRAM_BRIDGE_SESSION_KEY",
    "simpleBotApiKey": "SIMPLEBOT_API_KEY",
    "mlbbStalkApiKey": "MLBB_STALK_API_KEY",
    "spotifyClientId": "SPOTIFY_CLIENT_ID",
    "spotifyClientSecret": "SPOTIFY_CLIENT_SECRET",
    "instagramCookie": "INSTAGRAM_COOKIE",
    "catboxUserHash": "CATBOX_USER_HASH",
    "digitalOceanApiToken": "DIGITALOCEAN_API_TOKEN",
    "cloudflareApiToken": "CLOUDFLARE_API_TOKEN",
})
global.xeryuuApiKeys = Object.fromEntries(Object.keys(xeryuuSettingsApiKeys).map(name => {
    const envName = XERYUU_API_ENV_NAMES[name]
    const value = (envName && process.env[envName]) || xeryuuSettingsApiKeys[name] || ''
    return [name, String(value).trim()]
}))
// TikTok Scroll uses a local key in settings.js; no .env file is required.
global.lurkApiKey = String(global.xeryuuApiKeys.lurkApiKey || '').trim()

function xeryuuPrivateSetting(envName, keyName, fallback = '') {
    const candidates = [process.env[envName], global.xeryuuApiKeys[keyName], xeryuuSettingsApiKeys[keyName], fallback]
    const value = candidates.find(item => typeof item === 'string' && item.trim())
    return value ? String(value).trim() : ''
}

global.catboxUserHash = xeryuuPrivateSetting('CATBOX_USER_HASH', 'catboxUserHash')

// API key provider legacy (dipakai oleh command tools seperti Twitter/X stalk).
const xeryuuKyzzApiKey = xeryuuPrivateSetting('KYZZ_API_KEY', 'kyzzApiKey')
global.apiKeys = Object.assign({ kyzz: '' }, global.apiKeys || {}, { kyzz: xeryuuKyzzApiKey || global.apiKeys?.kyzz || '' })

//api groq bot
global.groqApiKey = xeryuuPrivateSetting('GROQ_API_KEY', 'groqApiKey')
// Dipisahkan dari global.apikey yang dipakai sebagai string API key Pterodactyl.
global.neoxrApiKey = xeryuuPrivateSetting('NEOXR_API_KEY', 'neoxrApiKey')

global.tokens = xeryuuPrivateSetting('XERYUU_CHANNEL_REACT_TOKENS', 'channelReactTokens').split(',').map(x => x.trim()).filter(Boolean)

//~~~~~ Settings Bot (bisa diubah) ~~~~~~~//
global.owner = '6288212949095'
global.botnumber = '62887435190192'
global.versi = version
global.namaOwner = "pais"
global.packname = 'pais'
global.author = '©pais'
global.botname = 'Xeryuu-Md V18 × Sendrich'
global.namebot = 'Xeryuu-Md V18 × Sendrich'
global.botname2 = 'Xeryuu-Md V18 × Sendrich'

//~~~~~~~~~ Settings Donasi Saweria ~~~~~~~~~//
// Isi URL akun Saweria milik developer, atau set environment SAWERIA_URL.
// Contoh format: https://saweria.co/username-kamu
global.saweriaConfig = {
    enabled: true,
    url: String(process.env.SAWERIA_URL || 'https://saweria.co/Inimemekucuy').trim(),
    creator: global.namaOwner
}

//~~~~~~~~~ Settings Auto Adzan / Auto Sholat ~~~~~~~~~//
// Jadwal diambil harian dari API MyQuran yang bersumber dari data Kemenag RI.
// Ganti citySearch dengan nama kota/kabupaten yang tersedia di API.
global.autoSholatConfig = {
    citySearch: 'JAKARTA PUSAT',
    timezone: 'Asia/Jakarta',
    apiBaseUrl: 'https://api.myquran.com/v3/sholat',
    // Direct MP3 URLs. Scheduler otomatis mencoba fallback jika salah satu host/DNS gagal.
    adzanAudioUrl: 'https://www.islamcan.com/audio/adhan/azan1.mp3',
    adzanAudioFallbackUrls: ['https://www.islamcan.com/audio/adhan/azan2.mp3'],
    // Opsional: path MP3 lokal (relatif ke root project), diprioritaskan jika valid.
    adzanAudioPath: '',
    adzanAudioMaxBytes: 15 * 1024 * 1024,
    closeDurationMs: 5 * 60 * 1000,
    autoEnableAllGroups: true,
    apiTimeoutMs: 10000,
    retryApiMs: 5 * 60 * 1000
}

const xeryuuTelegramBotToken = xeryuuPrivateSetting('TELEGRAM_BOT_TOKEN', 'telegramBotToken')
global.telegramConfig = {
    enabled: Boolean(xeryuuTelegramBotToken),
    botToken: xeryuuTelegramBotToken,
    startImageUrl: "https://files.catbox.moe/1fe13g.jpg",

    forceJoinEnabled: true,
    forceJoinChannel: "@Xnalzz",
    forceJoinUrl: "https://t.me/XnalzNotDev",
    forceJoinTitle: "Channel Xeryuu",
    // ID Telegram NUMERIK owner (cek lewat @userinfobot). Boleh lebih dari satu, pisahkan dengan koma.
    // Bisa juga lewat env TELEGRAM_OWNER_IDS. Owner mendapat Admin Panel, /nokosdiag, /nokosbalance, /addsaldo.
    ownerIds: xeryuuPrivateSetting('TELEGRAM_OWNER_IDS', 'telegramOwnerIds').split(',').map(x => x.trim()).filter(Boolean),
    adminIds: xeryuuPrivateSetting('TELEGRAM_ADMIN_IDS', 'telegramAdminIds').split(',').map(x => x.trim()).filter(Boolean),
    maintenance: false,
    ownerNotifyChannel: 'https://whatsapp.com/channel/0029VbCk3rBGpLHUU4DYtT1e'
}

//~~~~~~~~~ Settings Telegram Bridge (akun pribadi / MTProto) ~~~~~~~~~//
global.telegramBridgeConfig = {
    enabled: true, // selalu aktif
    apiId: xeryuuPrivateSetting('TELEGRAM_BRIDGE_API_ID', 'telegramBridgeApiId'),
    apiHash: xeryuuPrivateSetting('TELEGRAM_BRIDGE_API_HASH', 'telegramBridgeApiHash'),
    sessionKey: xeryuuPrivateSetting('TELEGRAM_BRIDGE_SESSION_KEY', 'telegramBridgeSessionKey'),
    sessionFile: './database/telegram-bridge.session.enc',
    connectionRetries: 5
}

global.antiDeletePrivateUsers = [
    global.owner,
    ''
].filter(Boolean)

//~~~~~ Settings Link ~~~~~~~~~//
global.vercelToken = xeryuuPrivateSetting('VERCEL_TOKEN', 'vercelToken')
global.linkOwner = "https://wa.me/6283116282076"
global.linkGrup = "https://chat.whatsapp.com/D2mzOHrU87r7f0YcaSKoDl"

//~~~~ Settings Jeda Jpm ~~~~~~~~~~//
global.delayJpm = 3500
global.delayPushkontak = 6000

//~~~~~~ Settings Transaksi (Done/proses) ~~~~~~~~~//
global.linkSaluran = "https://whatsapp.com/channel/0029VbCk3rBGpLHUU4DYtT1e"
global.linkGroup = "https://chat.whatsapp.com/IhiKwUBemyk9lPPEn2mhOa?s=cl&p=a&ilr=0" //grub kalo gpunya hpus aja
global.idSaluran = "https://whatsapp.com/channel/0029VbCk3rBGpLHUU4DYtT1e"
global.namaSaluran = "¡xnalz"

//~~~~~~~~~ Settings ShopeePay ~~~~~~~~//
// Merchant Presented Mode (QRIS dinamis) lewat ShopeePay. Isi 4 kredensial di atas
// (atau lewat environment SHOPEEPAY_*). baseUrl production: https://api.wallet.airpay.co.id
// baseUrl sandbox/UAT: https://api.uat.wallet.airpay.co.id
const xeryuuShopeePayClientId = xeryuuPrivateSetting('SHOPEEPAY_CLIENT_ID', 'shopeePayClientId')
const xeryuuShopeePayClientSecret = xeryuuPrivateSetting('SHOPEEPAY_CLIENT_SECRET', 'shopeePayClientSecret')
const xeryuuShopeePayMerchantExtId = xeryuuPrivateSetting('SHOPEEPAY_MERCHANT_EXT_ID', 'shopeePayMerchantExtId')
const xeryuuShopeePayStoreExtId = xeryuuPrivateSetting('SHOPEEPAY_STORE_EXT_ID', 'shopeePayStoreExtId')
global.shopeePayConfig = {
    enabled: Boolean(xeryuuShopeePayClientId && xeryuuShopeePayClientSecret && xeryuuShopeePayMerchantExtId && xeryuuShopeePayStoreExtId),
    baseUrl: String(process.env.SHOPEEPAY_BASE_URL || "https://api.wallet.airpay.co.id").trim(),
    clientId: xeryuuShopeePayClientId,
    clientSecret: xeryuuShopeePayClientSecret,
    merchantExtId: xeryuuShopeePayMerchantExtId,
    storeExtId: xeryuuShopeePayStoreExtId,
    terminalId: String(process.env.SHOPEEPAY_TERMINAL_ID || "").trim(),
    minAmount: 1000,
    maxAmount: 10000000,
    expiresInMinutes: 10,
    pollIntervalMs: 5000,
    timeoutMs: 20000,
    // ShopeePay memakai satuan terkecil: Rp1 = 100. Ubah ke 1 bila akun kamu memakai rupiah penuh.
    amountMultiplier: 100,
    // Kode status numerik transaksi dianggap lunas. Cocokkan dengan dokumentasi merchant kamu.
    paidStatusCodes: [3],
    routes: {
        create: "/v3/merchant-host/qr/create",
        status: "/v3/merchant-host/transaction/check",
        cancel: "/v3/merchant-host/qr/cancel"
    }
}

//~~~~~~~~~ Settings KaseraPay ~~~~~~~~//
// QRIS dinamis lewat KaseraPay (https://pay.kasera.id). Cukup isi "kaseraPayApiKey" di blok API key
// di atas (atau ENV KASERAPAY_API_KEY). Pastikan metode QRIS sudah aktif di dashboard KaseraPay.
// API key kp_test_... = mode uji coba (tidak ada uang sungguhan), kp_live_... = transaksi asli.
const xeryuuKaseraPayApiKey = xeryuuPrivateSetting('KASERAPAY_API_KEY', 'kaseraPayApiKey')
global.kaseraPayConfig = {
    enabled: Boolean(xeryuuKaseraPayApiKey),
    baseUrl: String(process.env.KASERAPAY_BASE_URL || "https://pay.kasera.id").trim(),
    apiKey: xeryuuKaseraPayApiKey,
    // Kode metode pembayaran di KaseraPay (GET /v1/payment_methods). QRIS = "qris".
    paymentMethod: "qris",
    minAmount: 1000,
    // Di atas Rp1.000.000 KaseraPay mewajibkan nama + nomor HP pembeli dan tanggal pengiriman.
    // Jika dinaikkan, bot otomatis mengirim nama & nomor WhatsApp pembeli serta tanggal pengiriman
    // = hari ini (produk bot dikirim otomatis); pembeli Telegram tanpa nomor HP tidak bisa bayar > Rp1.000.000.
    maxAmount: 1000000,
    expiresInMinutes: 10,
    pollIntervalMs: 6000,
    timeoutMs: 20000,
    // Lama bot menunggu KaseraPay menerbitkan QR setelah invoice dibuat (ms).
    qrWaitMs: 8000
}

//~~~~~~~~~ Pilihan Gateway QRIS (ShopeePay / KaseraPay) ~~~~~~~~//
// "auto"      = pakai ShopeePay jika konfigurasinya lengkap; jika tidak, pakai KaseraPay (begitu pun sebaliknya).
// "shopeepay" = utamakan ShopeePay bila keduanya terisi.
// "kaserapay" = utamakan KaseraPay bila keduanya terisi.
// Gateway yang diutamakan tetapi kosong konfigurasinya otomatis diganti gateway yang terisi.
global.qrisGatewayPreference = String(process.env.XERYUU_QRIS_GATEWAY || "auto").trim().toLowerCase()

//~~~~~~~~~ Settings Top Up VIPayment ~~~~~~~~~//
const xeryuuVipaymentApiId = xeryuuPrivateSetting('VIPAYMENT_API_ID', 'vipaymentApiId')
const xeryuuVipaymentApiKey = xeryuuPrivateSetting('VIPAYMENT_API_KEY', 'vipaymentApiKey')
global.topupConfig = {
    enabled: Boolean(xeryuuVipaymentApiId && xeryuuVipaymentApiKey),
    apiId: xeryuuVipaymentApiId,
    apiKey: xeryuuVipaymentApiKey,
    baseUrl: "https://vip-reseller.co.id/api",
    priceLevel: "basic", // basic / premium / special
    markup: 1000,
    markupPercent: 0,
    priceCacheMs: 5 * 60 * 1000,
    timeout: 20000
}


//~~~~~~~~~ Settings Nokos Telekos ~~~~~~~~~//
// Dokumentasi: https://telekos.id/docs  (auth: header Authorization: Bearer <API key>)
const xeryuuTelekosApiKey = xeryuuPrivateSetting('TELEKOS_API_KEY', 'telekosApiKey')
global.nokosConfig = {
    enabled: Boolean(xeryuuTelekosApiKey),
    providerName: "Telekos",
    baseUrl: "https://telekos.id/v1",
    apiKey: xeryuuTelekosApiKey,
    apiVersion: "v1",
    markup: 1000,
    markupPercent: 0,
    defaultCountry: 6,
    defaultService: "wa",
    defaultProviderId: "",
    // Batasi server yang dipakai, contoh ["server1", "server3"]. Kosong = semua server yang aktif.
    servers: [],
    // true = tandai order "selesai" di Telekos setelah OTP diteruskan ke pembeli.
    finishAfterOtp: false,
    timeoutMs: 20000,
    otpTimeoutMs: 20 * 60 * 1000,
    pollIntervalMs: 5000,
    // Tombol waktu live di Telegram diperbarui tiap N ms (minimal 5000).
    liveTimerMs: 10000,
    // Perkiraan jeda batal bila provider tidak mengirim cancel_available_at (dokumentasi provider: 3 menit).
    cancelDelayMs: 3 * 60 * 1000,
    cacheMs: 60 * 1000,
    minRequestIntervalMs: 750
}

//~~~~~~~~~ Settings Deposit QRIS API ~~~~~~~~~//
//~~~~~~~~~ Settings Convert Pulsa PesanJasa ~~~~~~~~~//
const xeryuuPesanJasaApiKey = xeryuuPrivateSetting('PESANJASA_CONVERT_API_KEY', 'pesanJasaConvertApiKey')
global.convertPulsaConfig = {
    enabled: Boolean(xeryuuPesanJasaApiKey),
    providerName: 'PesanJasa',
    baseUrl: 'https://pesanjasa.com/api/v1/convert-pulsa',
    apiKey: xeryuuPesanJasaApiKey,
    timeoutMs: 20000,
    pollIntervalMs: 30000,
    sessionTtlMs: 15 * 60 * 1000,
}

// Gateway QRIS aktif dipilih otomatis dari konfigurasi yang terisi (lihat qrisGatewayPreference).
const xeryuuQrisGateway = (() => {
    const ready = { shopeepay: Boolean(global.shopeePayConfig?.enabled), kaserapay: Boolean(global.kaseraPayConfig?.enabled) }
    const preferred = global.qrisGatewayPreference
    if ((preferred === 'shopeepay' || preferred === 'kaserapay') && ready[preferred]) return preferred
    if (ready.shopeepay) return 'shopeepay'
    if (ready.kaserapay) return 'kaserapay'
    return preferred === 'kaserapay' ? 'kaserapay' : 'shopeepay'
})()
const xeryuuQrisGatewayConfig = xeryuuQrisGateway === 'kaserapay' ? global.kaseraPayConfig : global.shopeePayConfig

global.depositConfig = {
    enabled: Boolean(global.shopeePayConfig?.enabled || global.kaseraPayConfig?.enabled),
    defaultProvider: xeryuuQrisGateway,
    preferredProvider: global.qrisGatewayPreference,
    minAmount: Number(xeryuuQrisGatewayConfig?.minAmount || 1000),
    maxAmount: Number(xeryuuQrisGatewayConfig?.maxAmount || 10000000),
    expiresInMinutes: Number(xeryuuQrisGatewayConfig?.expiresInMinutes || 10),
    timeoutMs: Number(xeryuuQrisGatewayConfig?.timeoutMs || 20000),
    pollIntervalMs: Number(xeryuuQrisGatewayConfig?.pollIntervalMs || 5000),
    providers: {
        shopeepay: {
            name: "ShopeePay",
            driver: "shopeepay",
            enabled: Boolean(global.shopeePayConfig?.enabled)
        },
        kaserapay: {
            name: "KaseraPay",
            driver: "kaserapay",
            enabled: Boolean(global.kaseraPayConfig?.enabled)
        }
    }
}

//~~~~~~~~~ Settings Store Panel & Sewa Bot ~~~~~~~~~//
global.storeConfig = {
    enabled: true,
    notifyOwner: true,
    monitorIntervalMs: 5 * 60 * 1000
}
global.storeProducts = {
    panel1gb: {
        type: 'panel',
        category: 'Pterodactyl Panel',
        name: 'Panel Pterodactyl 1GB',
        price: 2000,
        stock: 20, // Stok awal; ubah angka ini jika ingin menambah persediaan.
        description: 'Akses panel/server Pterodactyl RAM 1GB'
    },
    panel2gb: {
        type: 'panel',
        category: 'Pterodactyl Panel',
        name: 'Panel Pterodactyl 2GB',
        price: 4000,
        stock: 20,
        description: 'Akses panel/server Pterodactyl RAM 2GB'
    },
    panel4gb: {
        type: 'panel',
        category: 'Pterodactyl Panel',
        name: 'Panel Pterodactyl 4GB',
        price: 6000,
        stock: 20,
        description: 'Akses panel/server Pterodactyl RAM 4GB'
    },
    panel8gb: {
        type: 'panel',
        category: 'Pterodactyl Panel',
        name: 'Panel Pterodactyl Unlimited',
        price: 4000,
        stock: 20,
        description: 'Akses panel/server Pterodactyl RAM Unlimited'
    },
    sewabot: {
        type: 'rental',
        category: 'Sewa Bot',
        name: 'Sewa Bot Otomatis 7D',
        price: 4000,
        stock: 20,
        durationDays: 7,
        description: 'Bot sewa grup untuk memenuhi kebutuhan kamu'
    },
    sewabot15d: {
        type: 'rental',
        category: 'Sewa Bot',
        name: 'Sewa Bot Otomatis 15D',
        price: 7000,
        stock: 20,
        durationDays: 15,
        description: 'Bot sewa grup untuk memenuhi kebutuhan kamu'
    },
    sewabot30d: {
        type: 'rental',
        category: 'Sewa Bot',
        name: 'Sewa Bot Otomatis 30D',
        price: 10000,
        stock: 20,
        durationDays: 30,
        description: 'Bot sewa grup untuk memenuhi kebutuhan kamu'
    },
    jadibot: {
        type: 'jadibot',
        category: 'Jadi Bot',
        name: 'Jadibot 7D',
        price: 3000,
        stock: 20,
        durationDays: 7,
        description: 'Jadi bot berfungi agar kamu bisa memakai bot ini secara pribadi'
    }, 
    jadibot30d: {
        type: 'jadibot',
        category: 'Jadi Bot',
        name: 'Jadibot 30D',
        price: 10000,
        stock: 20,
        durationDays: 30,
        description: 'Jadi bot berfungi agar kamu bisa memakai bot ini secara pribadi'
    }
}

// CEO Jasher: isi JID/nomor CEO di sini bila berbeda dari owner.
global.ceoJids = []

//~~~~~~~~~~ Settings VPS Auto-Order (DigitalOcean) ~~~~~~~~~~//
// Token VPS dipisah dari API Panel Pterodactyl. Jangan isi token panel di sini.
// apiToken: DigitalOcean Personal Access Token untuk membuat/membaca droplet VPS.
global.vpsConfig = {
    enabled: true,
    provider: "digitalocean",
    apiBaseUrl: "https://api.digitalocean.com/v2",
    apiToken: xeryuuPrivateSetting('DIGITALOCEAN_API_TOKEN', 'digitalOceanApiToken'), // diisi di blok API KEY di atas (bukan PTLA/PTLC)
    region: "sgp1", // Singapore; ganti jika region ini tidak tersedia di akun
    image: "ubuntu-24-04-x64",
    backups: false,
    ipv6: true,
    tags: ["xeryuu-auto-order"],
    readyTimeoutMs: 180000,
    pollIntervalMs: 5000,
    sizeOptions: {
        r1c1: "s-1vcpu-1gb",
        r2c1: "s-1vcpu-2gb",
        r2c2: "s-2vcpu-2gb",
        r4c2: "s-2vcpu-4gb",
        r8c4: "s-4vcpu-8gb",
        r16c4: "s-4vcpu-16gb-amd"
    }
}
// Alias untuk kompatibilitas dengan fitur lama yang masih membaca apiDigitalOcean.
global.apiDigitalOcean = String(global.vpsConfig.apiToken || "").trim()
global.apiSimpleBot = xeryuuPrivateSetting('SIMPLEBOT_API_KEY', 'simpleBotApiKey')

//~~~~~~~~~ Settings Payment ~~~~~~~~~//
global.dana = "083116282076"
global.ovo = "083116282076"
global.gopay = "083824085338"

//~~~~~~~ Settings Store (Bisa Diubah) ~~~~~~~~~~//
global.image = {
ReplyStore: ""
}
global.listProduk = [
  `New Rilis Script Xeryuu-Md V9*
Fitur : MD X BUGS
Total Fitur : 1022+

berbagai fitur tools seperti downloadder sticker dan fitur langka lainnya. ada juga fitur jaga grub 
fitur antikudeta yang cocok buat grupmu tidak diambil alih admin sembarangan
fitur Rpg yang bisa kamu mainkan
fitur bug anti kenon target auto c1
seperti delay invisible+sedot kuota.
ada juga fitur bug grub/attack grup
Pas Masih Lebaran gass order script nya pumpung ada duit dan keburu harga naik.
HARGA P,O : 30K
HARGA RILIS : 35K
OPEN ALL TITLE JUGA
(free update)
*Contact me :*
t.me/XnalzNotDev (telegram)

•BENEFIT PARTNER SPECIAL KELPIN:•
DM TELE AJA KALO PENASARAN BENEFIT`
]
global.vercelToken = xeryuuPrivateSetting('VERCEL_TOKEN', 'vercelToken')
//~~~~~~~~~ Settings AUTO ORDER PANEL Pterodactyl ~~~~~~~~~//
// Konfigurasi Panel terpisah dari VPS DigitalOcean di atas.
// domain: URL panel, contoh https://panel.domainkamu.com (tanpa garis miring di akhir)
// apikey: Application API Key / PTLA, dipakai membuat user dan server panel.
// capikey: Client API Key / PTLC, dipakai fitur panel lama yang membaca status/resource client.
const xeryuuPterodactylPanelUrl = xeryuuPrivateSetting('PTERODACTYL_PANEL_URL', 'pterodactylPanelUrl')
const xeryuuPterodactylApplicationKey = xeryuuPrivateSetting('PTERODACTYL_APPLICATION_API_KEY', 'pterodactylApplicationApiKey')
const xeryuuPterodactylClientKey = xeryuuPrivateSetting('PTERODACTYL_CLIENT_API_KEY', 'pterodactylClientApiKey')
global.panelConfig = {
    enabled: Boolean(xeryuuPterodactylPanelUrl && xeryuuPterodactylApplicationKey),
    domain: xeryuuPterodactylPanelUrl,
    apikey: xeryuuPterodactylApplicationKey,
    capikey: xeryuuPterodactylClientKey,
    nestId: 5,
    eggId: 15,
    locationId: 1
}
global.mlbbStalkConfig = {
    endpoint: "https://api.zapi.ink/v1/games:mlbb/profile",
    apiKey: xeryuuPrivateSetting('MLBB_STALK_API_KEY', 'mlbbStalkApiKey') // diisi di blok API KEY di atas
}
// Opsional: Instagram sering memblokir IP server/VPS. Bila .stalkig sering gagal,
// isi dengan sessionid akun Instagram CADANGAN (jangan akun utama). Kosongkan bila tidak perlu.
global.stalkConfig = {
    // Session cookie opsional untuk sumber Instagram utama; gunakan akun cadangan.
    instagramCookie: xeryuuPrivateSetting('INSTAGRAM_COOKIE', 'instagramCookie'),
    // Sumber API independen untuk fallback saat Instagram membatasi IP VPS.
    // Isi API key InScrape; provider ini memakai credit per request.
    instagramFallbackApiKey: xeryuuPrivateSetting('INSTASCRAPE_API_KEY', 'instagramFallbackApiKey')
}
global.richApiConfig = {
    host: "0.0.0.0",
    port: 3001,
    publicUrl: ""
}
global.runtimeConfig = {
    // "error" supaya kegagalan dekripsi/kirim pesan dari Baileys terlihat di console. Ganti ke "silent" bila terlalu ramai.
    logLevel: "error",
    // Versi cadangan jika versi terbaru gagal diambil. Bukan lagi patokan tunggal.
    waVersion: "2,3000,1044539926",
    // "auto"   = pakai versi WhatsApp Web terbaru, jatuh ke waVersion bila gagal (disarankan)
    // "pinned" = pakai waVersion dulu, versi terbaru hanya sebagai cadangan
    waVersionMode: "auto",
    botPassword: "",
    // Nomor pairing (WhatsApp biasa atau WhatsApp Business), contoh: "628xxxxxxxxxx".
    // Wajib diisi bila bot dijalankan dari panel yang tidak punya terminal interaktif.
    pairingNumber: "62887435190192",
    // Kosongkan agar WhatsApp membuat kode acak. Jika diisi: tepat 8 karakter, tanpa 0 I O U.
    pairingCustomCode: ""
}

//~~~~~~~~~ Alias kompatibilitas command panel lama ~~~~~~~~~//
// Ubah kredensial hanya di global.panelConfig agar konfigurasi tidak dobel.
global.egg = String(global.panelConfig.eggId) // Egg ID
global.nestid = String(global.panelConfig.nestId) // Nest ID
global.loc = String(global.panelConfig.locationId) // Location ID
global.domain = String(global.panelConfig.domain || "").trim()
global.richApiUrl = "" // URL publik API Rich dapat diisi langsung di settings.js

//~~~~~~~~~ Settings Spotify Rich ~~~~~~~~~//
// clientId/clientSecret: kredensial Spotify Web API untuk metadata/preview.
global.spotifyConfig = {
    enabled: true,
    clientId: xeryuuPrivateSetting('SPOTIFY_CLIENT_ID', 'spotifyClientId'),
    clientSecret: xeryuuPrivateSetting('SPOTIFY_CLIENT_SECRET', 'spotifyClientSecret'),
    market: 'ID'
}

global.apikey = String(global.panelConfig.apikey || "").trim() // PTLA: Application API Key
global.capikey = String(global.panelConfig.capikey || "").trim() // PTLC: Client API Key

//~~~~~~~~ Settings Api Panel 2 ~~~~~~~~//
global.eggV2 = "15" // Egg ID
global.nestidV2 = "5" // nest ID
global.locV2 = "1" // Location ID
global.domainV2 = "id"
global.apikeyV2 = xeryuuPrivateSetting('PTERODACTYL_APPLICATION_API_KEY_V2', 'pterodactylApplicationApiKeyV2') //ptla
global.capikeyV2 = xeryuuPrivateSetting('PTERODACTYL_CLIENT_API_KEY_V2', 'pterodactylClientApiKeyV2') //ptlc

//~~~~~~~ Settings Api Subdomain ~~~~~~~//
// Setiap zone memakai Cloudflare Zone ID + API token dengan izin DNS edit untuk domain tersebut.
const cloudflareToken = xeryuuPrivateSetting('CLOUDFLARE_API_TOKEN', 'cloudflareApiToken') // satu token untuk semua domain; isi di blok API KEY di atas
global.subdomain = {
"serverku.biz.id": {
"zone": "4e4feaba70b41ed78295d2dcc090dd3a", 
"apitoken": cloudflareToken
}, 
"privatserver.my.id": {
"zone": "699bb9eb65046a886399c91daacb1968", 
"apitoken": cloudflareToken
}, 
"panelwebsite.biz.id": {
"zone": "2d6aab40136299392d66eed44a7b1122", 
"apitoken": cloudflareToken
}, 
"mypanelstore.web.id": {
"zone": "c61c442d70392500611499c5af816532", 
"apitoken": cloudflareToken
}, 
"pteroserver.us.kg": {
"zone": "f693559a94aebc553a68c27a3ffe3b55", 
"apitoken": cloudflareToken
}, 
"digitalserver.us.kg": {
"zone": "df13e6e4faa4de9edaeb8e1f05cf1a36", 
"apitoken": cloudflareToken
}, 
"shopserver.us.kg": {
"zone": "54ca38e266bfdf2dcdb7f51fd79c2db5", 
"apitoken": cloudflareToken
}
}

//~~~~~~~~~~ Settings Message ~~~~~~~~//
global.mess = {
	owner: "```kamu bukan owner untuk menjalankan command ini```",
	admin: "```kamu bukan admin, sebaiknya sadar diri, rendahan```",
	botAdmin: "```bot bukan admin, harap adminkan bot terlebih dahulu```",
	group: "```bot hanya bisa dijalankan di grup saja, tidak bisa dipakai pribadi karena owner mengkhususkan hanya grup```",
	private: "```bot hanya bisa dipakai di chat pribadi```",
	prem: "```fitur ini khusus premium, jika kamu ingin menjadi user premium, silahkan ketik .developer```",
	wait: 'Loading...',
	error: 'Error!',
	done: 'Done'
}
global.vircsetz = ['☼', '✘', '✦', '✧', '❀', '○', '⏣', '♧', '々', '〆', '✎'] // Emoticon
global.rpg = {
    emoticon(string) {
        string = string.toLowerCase()
        let emot = {
            level: '📊',
            limit: '🎫',
            health: '❤️',
            exp: '✨',
            atm: '💳',
            money: '💰',
            bank: '🏦',
            potion: '🥤',
            diamond: '💎',
            common: '📦',
            uncommon: '🛍️',
            mythic: '🎁',
            legendary: '🗃️',
            superior: '💼',
            pet: '🔖',
            trash: '🗑',
            armor: '🥼',
            sword: '⚔️',
            makanancentaur: "🥗",
            makanangriffin: "🥙",
            makanankyubi: "🍗",
            makanannaga: "🍖",
            makananpet: "🥩",
            makananphonix: "🧀",
            pickaxe: '⛏️',
            fishingrod: '🎣',
            wood: '🪵',
            rock: '🪨',
            string: '🕸️',
            horse: '🐴',
            cat: '🐱',
            dog: '🐶',
            fox: '🦊',
            robo: '🤖',
            petfood: '🍖',
            iron: '⛓️',
            gold: '🪙',
            emerald: '❇️',
            upgrader: '🧰',
            bibitanggur: '🌱',
            bibitjeruk: '🌿',
            bibitapel: '☘️',
            bibitmangga: '🍀',
            bibitpisang: '🌴',
            anggur: '🍇',
            jeruk: '🍊',
            apel: '🍎',
            mangga: '🥭',
            pisang: '🍌',
            botol: '🍾',
            kardus: '📦',
            kaleng: '🏮',
            plastik: '📜',
            gelas: '🧋',
            chip: '♋',
            umpan: '🪱',
            naga: "🐉",
            phonix: "🦅",
            kyubi: "🦊",
            griffin: "🦒",
            centaur: "🎠",
            skata: '🧩'
        }
        let results = Object.keys(emot).map(v => [v, new RegExp(v, 'gi')]).filter(v => v[1].test(string))
        if (!results.length) return ''
        else return emot[results[0][0]]
    }
}
//UPPPPPP
