export type ToolId =
  | 'aichat'
  | 'zxdeploy'
  | 'mediadl'
  | 'shortlink'
  | 'scanqr'
  | 'voice'
  | 'stiker'
  | 'speedtest'
  | 'kompas'
  | 'makeqr'
  | 'qris'
  | 'inspect'
  | 'decode'
  | 'encrypt'
  | 'convertfile'
  | 'keuangan'
  | 'kurs'
  | 'ngl'
  | 'suara'
  | 'quran'
  | 'profile'
  | 'settings'
  | 'cekdomain'
  | 'cuaca'
  | 'cekip'
  | 'inspectweb'
  | 'poster'
  | 'stream'
  | 'jsonformatter'
  | 'base64hash'
  | 'kalkulator'
  | 'passgen'
  | 'removebg'
  | 'wadirect'
  | 'wheel'
  | 'sec-headers'
  | 'sslcheck'
  | 'fake-wa';

export type NavTab = 'home' | 'tools';

export type ToolCategory = 'utama' | 'media' | 'jaringan' | 'keamanan' | 'keuangan' | 'developer' | 'harian';

export interface ToolDefinition {
  id: ToolId;
  order: number;
  title: string;
  subtitle: string;
  category: ToolCategory;
  featured?: boolean;
  fullScreen?: boolean;
  keywords: string[];
}

export const TOOL_CATALOG: ToolDefinition[] = [
  {
    id: 'aichat',
    order: 1,
    title: 'AI Chat',
    subtitle: 'Asisten layar penuh oleh XZURE, tahan jailbreak & multi-model',
    category: 'utama',
    featured: true,
    fullScreen: true,
    keywords: ['ai', 'chat', 'assistant', 'gemini', 'xzure', 'tanya', 'model'],
  },
  {
    id: 'zxdeploy',
    order: 2,
    title: 'ZXDeploy',
    subtitle: 'Editor & runner ala Acode lite: HTML, CSS, JS, Python (non-APK)',
    category: 'developer',
    featured: true,
    fullScreen: true,
    keywords: ['code', 'editor', 'ide', 'html', 'css', 'js', 'python', 'run', 'acode', 'deploy'],
  },
  {
    id: 'mediadl',
    order: 3,
    title: 'Unduh Media',
    subtitle: 'Multi-aplikasi: MP4 HD tanpa watermark, watermark, & MP3',
    category: 'media',
    featured: true,
    keywords: ['download', 'unduh', 'tiktok', 'instagram', 'youtube', 'mp4', 'mp3', 'watermark'],
  },
  {
    id: 'shortlink',
    order: 4,
    title: 'Pemendek Link',
    subtitle: 'Perpendek URL dan langsung buka aplikasi atau situs tujuan',
    category: 'jaringan',
    featured: true,
    keywords: ['short', 'link', 'url', 'pendek', 'redirect'],
  },
  {
    id: 'scanqr',
    order: 5,
    title: 'Scan QR',
    subtitle: 'Pemindai kamera layar penuh dengan baca galeri & buka link',
    category: 'jaringan',
    featured: true,
    fullScreen: true,
    keywords: ['qr', 'scan', 'kamera', 'camera', 'barcode'],
  },
  {
    id: 'stiker',
    order: 6,
    title: 'Studio Stiker',
    subtitle: 'Gambar + teks + MP3 jadi klip musik; video MP4 pakai audio asli',
    category: 'media',
    featured: true,
    keywords: ['stiker', 'sticker', 'mp3', 'mp4', 'gambar', 'musik', 'video'],
  },
  {
    id: 'voice',
    order: 7,
    title: 'Ambil Audio',
    subtitle: 'Kirim file video MP4 untuk mengekstrak audio murni (WAV)',
    category: 'media',
    featured: true,
    keywords: ['audio', 'extract', 'ambil', 'mp4', 'wav', 'suara', 'video'],
  },
  {
    id: 'speedtest',
    order: 8,
    title: 'Speed Test',
    subtitle: 'Uji kecepatan jaringan & Wi-Fi: Ping, Jitter, Download, Upload',
    category: 'jaringan',
    featured: true,
    keywords: ['speed', 'wifi', 'jaringan', 'ping', 'mbps', 'download', 'upload', 'internet'],
  },
  {
    id: 'kompas',
    order: 9,
    title: 'Kompas',
    subtitle: 'Penunjuk arah mata angin akurat dengan kalibrasi orientasi',
    category: 'harian',
    featured: true,
    keywords: ['kompas', 'arah', 'utara', 'selatan', 'orientasi', 'sensor'],
  },
  {
    id: 'makeqr',
    order: 10,
    title: 'Buat QR',
    subtitle: 'Generate kode QR tajam siap unduh format PNG',
    category: 'jaringan',
    keywords: ['qr', 'buat', 'generate', 'png', 'kode'],
  },
  {
    id: 'qris',
    order: 11,
    title: 'QRIS Parser',
    subtitle: 'Bedah tag EMV TLV, merchant, nominal, & CRC16 dari payload QRIS',
    category: 'keuangan',
    keywords: ['qris', 'emv', 'tlv', 'merchant', 'pembayaran'],
  },
  {
    id: 'inspect',
    order: 12,
    title: 'Inspect APK',
    subtitle: 'Periksa metadata lokal file APK dan hitung hash SHA-256',
    category: 'keamanan',
    keywords: ['apk', 'hash', 'sha256', 'inspect', 'file', 'cek'],
  },
  {
    id: 'decode',
    order: 13,
    title: 'Decode Teks',
    subtitle: 'Terjemahkan Base64, URL, HEX, dan Binary ke teks UTF-8',
    category: 'keamanan',
    keywords: ['decode', 'base64', 'url', 'hex', 'binary'],
  },
  {
    id: 'encrypt',
    order: 14,
    title: 'Encode Teks',
    subtitle: 'Ubah teks UTF-8 menjadi Base64, URL, HEX, atau Binary',
    category: 'keamanan',
    keywords: ['encode', 'encrypt', 'base64', 'url', 'hex', 'binary'],
  },
  {
    id: 'convertfile',
    order: 15,
    title: 'Convert File',
    subtitle: 'Rapikan JSON, konversi Base64, atau ubah huruf kapital teks',
    category: 'developer',
    keywords: ['convert', 'json', 'base64', 'file', 'teks', 'format'],
  },
  {
    id: 'keuangan',
    order: 16,
    title: 'Keuangan',
    subtitle: 'Catat pemasukan dan pengeluaran harian tersimpan lokal',
    category: 'keuangan',
    keywords: ['keuangan', 'uang', 'saldo', 'pemasukan', 'pengeluaran', 'catatan'],
  },
  {
    id: 'kurs',
    order: 17,
    title: 'Kurs Valas',
    subtitle: 'Konversi mata uang live dari ExchangeRate API + override manual',
    category: 'keuangan',
    keywords: ['kurs', 'rupiah', 'usd', 'mata uang', 'valas', 'exchange'],
  },
  {
    id: 'ngl',
    order: 18,
    title: 'Pesan NGL',
    subtitle: 'Draf pesan anonim tunggal rapi & salin tautan cepat',
    category: 'harian',
    keywords: ['ngl', 'pesan', 'anonim', 'draf'],
  },
  {
    id: 'suara',
    order: 19,
    title: 'Pemutar Suara',
    subtitle: 'Putar file audio lokal MP3, WAV, OGG, M4A dengan kontrol penuh',
    category: 'media',
    keywords: ['suara', 'audio', 'mp3', 'player', 'musik'],
  },
  {
    id: 'quran',
    order: 20,
    title: 'Al-Quran',
    subtitle: 'Baca 114 surah lengkap dengan teks Arab, Latin, & terjemahan',
    category: 'harian',
    keywords: ['quran', 'alquran', 'surah', 'ayat', 'islam', 'baca'],
  },
  {
    id: 'profile',
    order: 21,
    title: 'Profil Lokal',
    subtitle: 'Atur nama tampilan, info perangkat, & preferensi workspace',
    category: 'harian',
    keywords: ['profil', 'akun', 'nama', 'device'],
  },
  {
    id: 'settings',
    order: 22,
    title: 'Pengaturan',
    subtitle: 'Kelola penyimpanan lokal, riwayat, & reset data aplikasi',
    category: 'harian',
    keywords: ['pengaturan', 'settings', 'reset', 'cache', 'data'],
  },
  {
    id: 'cekdomain',
    order: 23,
    title: 'Cek Domain',
    subtitle: 'Cek WHOIS/RDAP, registrar, masa aktif, nameserver & DNS gratis',
    category: 'jaringan',
    featured: true,
    keywords: ['domain', 'whois', 'rdap', 'dns', 'nameserver', 'registrar', 'mx', 'txt'],
  },
  {
    id: 'cuaca',
    order: 24,
    title: 'Cuaca',
    subtitle: 'Prakiraan cuaca live per jam & 7 hari (Open-Meteo gratis)',
    category: 'harian',
    featured: true,
    keywords: ['cuaca', 'weather', 'suhu', 'hujan', 'angin', 'kota', 'gps'],
  },
  {
    id: 'cekip',
    order: 25,
    title: 'Cek IP',
    subtitle: 'Lihat IP publik sendiri, lokasi, ISP, ASN, atau cek IP lain',
    category: 'jaringan',
    keywords: ['ip', 'ipv4', 'ipv6', 'isp', 'asn', 'lokasi', 'alamat ip'],
  },
  {
    id: 'inspectweb',
    order: 26,
    title: 'Inspect Code Web',
    subtitle: 'Lihat kode HTML, header HTTP, meta tag, & cek keamanan web',
    category: 'developer',
    keywords: ['inspect', 'html', 'source', 'web', 'header', 'seo', 'meta', 'keamanan'],
  },
  {
    id: 'poster',
    order: 27,
    title: 'Buat Poster',
    subtitle: 'Studio desain poster HD, template siap pakai, foto latar, QR, & ekspor PNG',
    category: 'media',
    keywords: ['poster', 'desain', 'banner', 'flyer', 'promo', 'event', 'story', 'thumbnail', 'png'],
  },
  {
    id: 'stream',
    order: 28,
    title: 'Stream',
    subtitle: 'Nonton & cari video YouTube langsung tanpa iklan pop-up tambahan',
    category: 'media',
    fullScreen: true,
    keywords: ['stream', 'youtube', 'video', 'nonton', 'musik', 'live', 'cari', 'play'],
  },
  {
    id: 'jsonformatter',
    order: 29,
    title: 'JSON Formatter',
    subtitle: 'Rapikan kode JSON berantakan, urutkan key, & cek syntax error',
    category: 'developer',
    keywords: ['json', 'formatter', 'validator', 'beautify', 'minify', 'syntax'],
  },
  {
    id: 'base64hash',
    order: 30,
    title: 'Base64 & Hash',
    subtitle: 'Konversi teks/gambar ke Base64 & buat hash MD5, SHA-256, SHA-512',
    category: 'developer',
    keywords: ['base64', 'hash', 'md5', 'sha256', 'sha512', 'gambar', 'encode'],
  },
  {
    id: 'kalkulator',
    order: 31,
    title: 'Kalkulator',
    subtitle: 'Kalkulator standar & ilmiah lengkap dengan memori & riwayat',
    category: 'harian',
    keywords: ['kalkulator', 'hitung', 'math', 'ilmiah', 'scientific', 'sin', 'cos'],
  },
  {
    id: 'passgen',
    order: 32,
    title: 'Password Kuat',
    subtitle: 'Generator kata sandi acak kriptografis + indikator kekuatan',
    category: 'keamanan',
    keywords: ['password', 'sandi', 'generator', 'kuat', 'aman', 'passphrase'],
  },
  {
    id: 'removebg',
    order: 33,
    title: 'Hapus Latar',
    subtitle: 'Hapus background foto langsung di browser & ekspor PNG transparan',
    category: 'media',
    keywords: ['remove', 'background', 'bg', 'hapus', 'latar', 'transparan', 'png'],
  },
  {
    id: 'wadirect',
    order: 34,
    title: 'WA Direct Chat',
    subtitle: 'Kirim pesan WhatsApp (wa.me) tanpa simpan nomor ke kontak',
    category: 'harian',
    keywords: ['wa', 'whatsapp', 'direct', 'chat', 'kirim', 'tanpa simpan', 'nomor'],
  },
  {
    id: 'wheel',
    order: 35,
    title: 'Wheel of Names',
    subtitle: 'Roda undian acak untuk arisan, giveaway, & bagi kelompok',
    category: 'harian',
    keywords: ['wheel', 'roda', 'undian', 'acak', 'arisan', 'giveaway', 'kelompok'],
  },
  {
    id: 'sec-headers',
    order: 36,
    title: 'Security Headers',
    subtitle: 'Cek CSP, HSTS, X-Frame-Options, & nilai skor keamanan website',
    category: 'keamanan',
    keywords: ['http', 'security', 'header', 'csp', 'hsts', 'xss', 'clickjacking'],
  },
  {
    id: 'sslcheck',
    order: 37,
    title: 'Cek SSL / TLS',
    subtitle: 'Periksa masa aktif sertifikat HTTPS, penerbit, & protokol TLS',
    category: 'keamanan',
    keywords: ['ssl', 'tls', 'https', 'sertifikat', 'certificate', 'expiry', 'domain'],
  },
  {
    id: 'fake-wa',
    order: 38,
    title: 'Fake Chat WA',
    subtitle: 'Buat mockup chat WhatsApp, reaksi emoji, menu konteks, & PNG HD',
    category: 'media',
    keywords: ['fake', 'wa', 'whatsapp', 'chat', 'mockup', 'prank', 'stiker', 'png'],
  },
];

export type AiProvider = 'gemini' | 'openrouter' | 'groq' | 'openai';

export interface AiModelOption {
  id: string;
  label: string;
  provider: AiProvider;
  providerLabel: string;
  requiresUserKey: boolean;
  description: string;
}

export const AI_MODELS: AiModelOption[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    provider: 'gemini',
    providerLabel: 'Gemini API',
    requiresUserKey: true,
    description: 'Model terbaru cepat & hemat pengganti resmi Gemini 2.5 Flash (via API key sesi Anda).',
  },
  {
    id: 'gemini-3.5-flash',
    label: 'Gemini 3.5 Flash',
    provider: 'gemini',
    providerLabel: 'Gemini API',
    requiresUserKey: true,
    description: 'Model serba guna terbaru Google AI via API key sesi Anda.',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    provider: 'gemini',
    providerLabel: 'Gemini API',
    requiresUserKey: true,
    description: 'Model Gemini 4 generasi terbaru untuk penalaran cepat via API key sesi Anda.',
  },
  {
    id: 'llama-3.3-70b-versatile',
    label: 'Llama 3.3 70B Versatile',
    provider: 'groq',
    providerLabel: 'Groq',
    requiresUserKey: true,
    description: 'Inferensi cepat & ada kuota gratis lewat API key Groq.',
  },
  {
    id: 'meta-llama/llama-3.3-70b-instruct:free',
    label: 'Llama 3.3 70B (Free)',
    provider: 'openrouter',
    providerLabel: 'OpenRouter',
    requiresUserKey: true,
    description: 'Model gratis lewat API key OpenRouter sesi Anda.',
  },
  {
    id: 'openai/gpt-4o-mini',
    label: 'GPT-4o Mini (OR)',
    provider: 'openrouter',
    providerLabel: 'OpenRouter',
    requiresUserKey: true,
    description: 'Via OpenRouter dengan API key sesi Anda.',
  },
  {
    id: 'gpt-4o-mini',
    label: 'GPT-4o Mini',
    provider: 'openai',
    providerLabel: 'OpenAI',
    requiresUserKey: true,
    description: 'Langsung ke endpoint OpenAI dengan API key sesi Anda.',
  },
];

export interface AiConfigState {
  modelId: string;
  externalKeys: Partial<Record<AiProvider, string>>;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  modelLabel?: string;
  isError?: boolean;
}

export const WHATSAPP_CHANNEL_URL = 'https://whatsapp.com/channel/0029Vb9G6D71yT2AUCr8ey2c';
