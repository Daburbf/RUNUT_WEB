// Deterministic Indonesian formal spelling, EYD V, preposition/prefix, and pleonasme checker
// aligned with KBBI & EYD V (Badan Bahasa Kemendikbudristek).
// Catches high-frequency non-standard words, fused prepositions, split passive prefixes ("di lakukan"),
// and pleonastic phrases in Indonesian writing at ZERO AI cost, while strictly protecting
// direct quotations ("...", “...”, «...»), URLs, emails, structural headings/captions, and bibliography.
import { isStructuralLine } from './stats.js';

export const KBBI_NONSTANDARD_MAP = Object.freeze({
  // Kata tidak baku & serapan ilmiah/akademik (KBBI)
  analisa: 'analisis',
  praktek: 'praktik',
  mempraktekkan: 'mempraktikkan',
  dipraktekkan: 'dipraktikkan',
  aktifitas: 'aktivitas',
  efektifitas: 'efektivitas',
  produktifitas: 'produktivitas',
  kreatifitas: 'kreativitas',
  objektifitas: 'objektivitas',
  subjektifitas: 'subjektivitas',
  kwalitas: 'kualitas',
  kwantitas: 'kuantitas',
  sistim: 'sistem',
  sistimatis: 'sistematis',
  resiko: 'risiko',
  tehnologi: 'teknologi',
  tehnik: 'teknik',
  metoda: 'metode',
  hipotesa: 'hipotesis',
  sintesa: 'sintesis',
  diagnosa: 'diagnosis',
  merubah: 'mengubah',
  dirubah: 'diubah',
  sekedar: 'sekadar',
  ijin: 'izin',
  ijasah: 'ijazah',
  apotik: 'apotek',
  atlit: 'atlet',
  nafas: 'napas',
  nasehat: 'nasihat',
  antri: 'antre',
  jadual: 'jadwal',
  jendral: 'jenderal',
  karir: 'karier',
  konkrit: 'konkret',
  kreatip: 'kreatif',
  kwitansi: 'kuitansi',
  lembab: 'lembap',
  managemen: 'manajemen',
  menejemen: 'manajemen',
  milyar: 'miliar',
  moderen: 'modern',
  obyek: 'objek',
  obyektif: 'objektif',
  subyek: 'subjek',
  subyektif: 'subjektif',
  faham: 'paham',
  fikir: 'pikir',
  prosentase: 'persentase',
  persentasi: 'persentase',
  prosen: 'persen',
  propinsi: 'provinsi',
  respon: 'respons',
  sekertaris: 'sekretaris',
  silahkan: 'silakan',
  standart: 'standar',
  standarisasi: 'standardisasi',
  survey: 'survei',
  tauladan: 'teladan',
  terlanjur: 'telanjur',
  terlentang: 'telentang',
  terpercaya: 'tepercaya',
  trampil: 'terampil',
  ekstrim: 'ekstrem',
  hirarki: 'hierarki',
  himbau: 'imbau',
  menghimbau: 'mengimbau',
  dihimbau: 'diimbau',
  indera: 'indra',
  intruksi: 'instruksi',
  komplit: 'komplet',
  kordinasi: 'koordinasi',
  mengkordinasikan: 'mengoordinasikan',
  mengkoordinir: 'mengoordinasikan',
  mempengaruhi: 'memengaruhi',
  mempesona: 'memesona',
  mempopulerkan: 'memopulerkan',
  mengkonsumsi: 'mengonsumsi',
  mengkomunikasikan: 'mengomunikasikan',
  mengkonfirmasi: 'mengonfirmasi',
  menterjemahkan: 'menerjemahkan',
  mentertawakan: 'menertawakan',
  mensukseskan: 'menyukseskan',
  mensosialisasikan: 'menyosialisasikan',
  mensurvei: 'menyurvei',
  nampak: 'tampak',
  nomer: 'nomor',
  otodidak: 'autodidak',
  perduli: 'peduli',
  seksama: 'saksama',
  subtitusi: 'substitusi',
  syah: 'sah',
  teoritis: 'teoretis',
  tradisionil: 'tradisional',
  rasionil: 'rasional',
  formil: 'formal',
  komersil: 'komersial',
  materil: 'material',
  moril: 'moral',
  spirituil: 'spiritual',
  jaman: 'zaman',
  azas: 'asas',
  azasi: 'asasi',
  kuisioner: 'kuesioner',
  efesien: 'efisien',
  eksprimen: 'eksperimen',
  frekwensi: 'frekuensi',
  konsekwen: 'konsekuen',
  konsekwensi: 'konsekuensi',
  komoditi: 'komoditas',
  realibilitas: 'reliabilitas',
  reabilitas: 'reliabilitas',
  detil: 'detail',
  hakekat: 'hakikat',
  handal: 'andal',
  hutang: 'utang',
  kaedah: 'kaidah',
  katagori: 'kategori',
  kawatir: 'khawatir',
  konggres: 'kongres',
  legalisir: 'legalisasi',
  lokalisir: 'lokalisasi',
  netralisir: 'netralisasi',
  materai: 'meterai',
  mutahir: 'mutakhir',
  negri: 'negeri',
  omset: 'omzet',
  pengrajin: 'perajin',
  pondasi: 'fondasi',
  rapih: 'rapi',
  raport: 'rapor',
  relijius: 'religius',
  rejeki: 'rezeki',
  syaraf: 'saraf',
  selebritis: 'selebritas',
  cidera: 'cedera',
  cinderamata: 'cenderamata',
  frustasi: 'frustrasi',
  fotocopy: 'fotokopi',
  pebruari: 'Februari',
  nopember: 'November',
  intelejen: 'intelijen',
  justeru: 'justru',
  kenderaan: 'kendaraan',
  kendor: 'kendur',
  lobang: 'lubang',
  mahzab: 'mazhab',
  mantera: 'mantra',
  mesjid: 'masjid',
  samudera: 'samudra',
  sentausa: 'sentosa',
  sopir: 'sopir',
  supir: 'sopir',
  syurga: 'surga',
  sutera: 'sutra',
  tahayul: 'takhayul',
  tahta: 'takhta',
  taubat: 'tobat',
  ustad: 'ustaz',
  ustadz: 'ustaz',
  hembus: 'embus',
  menghembuskan: 'mengembuskan',
  hisap: 'isap',
  menghisap: 'mengisap',
  insyaf: 'insaf',
  ikhlas: 'ikhlas',
  ihlas: 'ikhlas',
  kusus: 'khusus',
  sodara: 'saudara',
  setasiun: 'stasiun',
  varitas: 'varietas',
  valditas: 'validitas',
  perancis: 'Prancis',
  sumatera: 'Sumatra',
  rangking: 'peringkat',

  // Preposisi "di/ke/dari" yang digabung salah & kata majemuk (EYD V)
  dimana: 'di mana',
  kemana: 'ke mana',
  darimana: 'dari mana',
  diatas: 'di atas',
  diatasnya: 'di atasnya',
  dibawah: 'di bawah',
  dibawahnya: 'di bawahnya',
  didalam: 'di dalam',
  didalamnya: 'di dalamnya',
  diluar: 'di luar',
  diluarnya: 'di luarnya',
  disini: 'di sini',
  disitu: 'di situ',
  disana: 'di sana',
  diantara: 'di antara',
  diantaranya: 'di antaranya',
  didepan: 'di depan',
  dibelakang: 'di belakang',
  disekitar: 'di sekitar',
  diseluruh: 'di seluruh',
  ditengah: 'di tengah',
  ditempat: 'di tempat',
  dilapangan: 'di lapangan',
  dilingkungan: 'di lingkungan',
  dimasyarakat: 'di masyarakat',
  didaerah: 'di daerah',
  diwilayah: 'di wilayah',
  disekolah: 'di sekolah',
  dikampus: 'di kampus',
  dikantor: 'di kantor',
  dirumah: 'di rumah',
  diberbagai: 'di berbagai',
  dibagian: 'di bagian',
  terimakasih: 'terima kasih',
  kerjasama: 'kerja sama',
  tanggungjawab: 'tanggung jawab',
  beritahu: 'beri tahu',
  tandatangan: 'tanda tangan',
  seringkali: 'sering kali',
  salahsatu: 'salah satu',
  orangtua: 'orang tua',

  // Kata tidak formal / singkatan informal dalam naskah baku
  nggak: 'tidak',
  enggak: 'tidak',
  gak: 'tidak',
  gimana: 'bagaimana',
  kenapa: 'mengapa',
  karna: 'karena',
  kalo: 'apabila',
  udah: 'sudah',
  cuma: 'hanya',
  cuman: 'hanya',
  banget: 'sangat',
  emang: 'memang',
  doang: 'saja',
  sampe: 'sampai',
  dgn: 'dengan',
  yg: 'yang',
  utk: 'untuk',
  tsb: 'tersebut',
  sdh: 'sudah',
  tdk: 'tidak',
  dlm: 'dalam',
  krn: 'karena',
  shg: 'sehingga',
  sbg: 'sebagai',
  bbrp: 'beberapa',
  spt: 'seperti',
  bgt: 'sangat',
});

// Multi-word EYD V rules: pleonasme, split passive prefixes ("di lakukan"), and non-standard conjunctions.
export const EYD_PHRASE_RULES = Object.freeze([
  // Pleonasme & kalimat tidak efektif
  { re: /\bagar\s+supaya\b/gi, replacement: 'agar', reason: 'Ungkapan pleonastis (EYD V): pilih salah satu saja ("agar" atau "supaya").' },
  { re: /\bdemi\s+untuk\b/gi, replacement: 'demi', reason: 'Ungkapan pleonastis (EYD V): gunakan "demi" atau "untuk", bukan keduanya.' },
  { re: /\badalah\s+merupakan\b/gi, replacement: 'merupakan', reason: 'Ungkapan pleonastis (EYD V): pilih salah satu antara "adalah" atau "merupakan".' },
  { re: /\bdisebabkan\s+karena\b/gi, replacement: 'disebabkan oleh', reason: 'Bentuk rancu (EYD V): gunakan "disebabkan oleh" atau cukup "karena".' },
  { re: /\boleh\s+karna\b/gi, replacement: 'oleh karena', reason: 'Bentuk tidak baku menurut KBBI/EYD V: gunakan "oleh karena".' },
  { re: /\bdari\s+pada\b/gi, replacement: 'daripada', reason: 'Kata penghubung perbandingan ditulis serangkai menurut EYD V: "daripada".' },
  { re: /\bapa\s+bila\b/gi, replacement: 'apabila', reason: 'Kata penghubung ditulis serangkai menurut EYD V: "apabila".' },
  { re: /\bmana\s+kala\b/gi, replacement: 'manakala', reason: 'Kata penghubung ditulis serangkai menurut EYD V: "manakala".' },
  { re: /\bbagai\s+mana\b/gi, replacement: 'bagaimana', reason: 'Kata tanya/hubung ditulis serangkai menurut EYD V: "bagaimana".' },
  { re: /\bseperti\s+misalnya\b/gi, replacement: 'misalnya', reason: 'Ungkapan pleonastis (EYD V): pilih salah satu antara "seperti" atau "misalnya".' },
  { re: /\bnaik\s+ke\s+atas\b/gi, replacement: 'naik', reason: 'Ungkapan pleonastis (EYD V): kata "naik" sudah bermakna ke atas.' },
  { re: /\bturun\s+ke\s+bawah\b/gi, replacement: 'turun', reason: 'Ungkapan pleonastis (EYD V): kata "turun" sudah bermakna ke bawah.' },
  { re: /\bmaju\s+ke\s+depan\b/gi, replacement: 'maju', reason: 'Ungkapan pleonastis (EYD V): kata "maju" sudah bermakna ke depan.' },
  { re: /\bmundur\s+ke\s+belakang\b/gi, replacement: 'mundur', reason: 'Ungkapan pleonastis (EYD V): kata "mundur" sudah bermakna ke belakang.' },
  { re: /\bsangat\s+amat\b/gi, replacement: 'sangat', reason: 'Ungkapan pleonastis (EYD V): gunakan "sangat" saja.' },
  { re: /\bbanyak\s+para\b/gi, replacement: 'para', reason: 'Ungkapan pleonastis (EYD V): kata "para" sudah bermakna jamak.' },
  { re: /\bsejak\s+dari\b/gi, replacement: 'sejak', reason: 'Ungkapan pleonastis (EYD V): gunakan "sejak" atau "dari" saja.' },
  { re: /\bdaftar\s+list\b/gi, replacement: 'daftar', reason: 'Pengulangan makna (pleonasme): gunakan "daftar" saja.' },
  { re: /\bpanca\s+indera\b/gi, replacement: 'pancaindra', reason: 'Bentuk baku KBBI/EYD V ditulis serangkai: "pancaindra".' },
  { re: /\bpasca\s+sarjana\b/gi, replacement: 'pascasarjana', reason: 'Bentuk terikat "pasca-" ditulis serangkai menurut EYD V: "pascasarjana".' },

  // Awalan pasif "di-" yang dipisah secara keliru (EYD V)
  { re: /\bdi\s+(lakukan|gunakan|temukan|jelaskan|simpulkan|peroleh|ketahui|harapkan|sebutkan|sebut|butuhkan|perlukan|terapkan|bandingkan|nyatakan|tuliskan|sampaikan|hasilkan|berikan|lihat|ambil|buat|tulis|kaji|uji|ukur|hitung|analisis|evaluasi|karenakan|sebabkan)\b/gi, replacement: 'di$1', reason: 'Awalan pasif "di-" pada kata kerja wajib ditulis serangkai menurut EYD V (mis. "dilakukan", bukan "di lakukan").' },
]);

const WORD_SCAN_RE = /\b[A-Za-z]+\b/g;

function matchCase(source, replacement) {
  if (!source || !replacement) return replacement;
  if (source === source.toUpperCase() && source.length > 1) return replacement.toUpperCase();
  if (source[0] === source[0].toUpperCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

// Build accurate, paragraph-scoped direct quotation spans so curly (“...”), straight ("..."),
// and guillemet («...») quotations (including multi-line PDF-wrapped quotes up to 6 lines)
// are ALWAYS protected without parity bleed across paragraphs.
function buildQuotedRanges(bodyText) {
  const ranges = [];
  let cursor = 0;
  for (const para of String(bodyText || '').split(/\n\s*\n/)) {
    const at = bodyText.indexOf(para, cursor);
    if (at < 0) continue;
    cursor = at + para.length;
    for (const re of [/“[^“”]{1,1500}”/g, /«[^«»]{1,1500}»/g, /"[^"]{1,1500}"/g, /‘[^‘’]{15,1000}’/g]) {
      for (const m of para.matchAll(re)) {
        const breaks = (m[0].match(/\n/g) || []).length;
        if (breaks <= 6) {
          ranges.push([at + m.index, at + m.index + m[0].length]);
        }
      }
    }
  }
  return ranges;
}

function isInsideQuotedRanges(ranges, start, end) {
  return ranges.some(([qs, qe]) => start >= qs && end <= qe);
}

function isInsideUrlOrEmail(line, offsetInLine) {
  const left = line.slice(0, offsetInLine);
  const tokenStart = Math.max(left.lastIndexOf(' '), left.lastIndexOf('\t')) + 1;
  const rightSpace = line.indexOf(' ', offsetInLine);
  const token = line.slice(tokenStart, rightSpace === -1 ? line.length : rightSpace);
  return /https?:\/\/|www\.|@/i.test(token);
}

function isOverlappingExcludedRanges(ranges, start, end) {
  if (!Array.isArray(ranges) || ranges.length === 0) return false;
  return ranges.some((r) => {
    const rs = Array.isArray(r) ? r[0] : r?.start;
    const re = Array.isArray(r) ? r[1] : r?.end;
    return Number.isInteger(rs) && Number.isInteger(re) && start < re && end > rs;
  });
}

export function checkKbbiSpelling(text, {
  language = 'id',
  bibliographyStart = -1,
  excludedRanges = [],
  maxIssues = 60,
} = {}) {
  if (language !== 'id') return [];
  const source = String(text || '');
  const limit = bibliographyStart > 0 ? bibliographyStart : source.length;
  const body = source.slice(0, limit);
  const quotedRanges = buildQuotedRanges(body);
  const findings = [];

  const overlapsExisting = (start, end) => findings.some((f) => start < f.end_pos && end > f.start_pos);

  let lineOffset = 0;
  for (const line of body.split('\n')) {
    if (!isStructuralLine(line) && line.trim()) {
      // 1. Multi-word EYD V rules (pleonasme, split passive prefixes, conjunctions) first
      for (const rule of EYD_PHRASE_RULES) {
        rule.re.lastIndex = 0;
        let pm;
        while ((pm = rule.re.exec(line)) !== null) {
          const raw = pm[0];
          const absStart = lineOffset + pm.index;
          const absEnd = absStart + raw.length;
          if (isInsideUrlOrEmail(line, pm.index)) continue;
          if (isInsideQuotedRanges(quotedRanges, absStart, absEnd)) continue;
          if (isOverlappingExcludedRanges(excludedRanges, absStart, absEnd)) continue;
          if (overlapsExisting(absStart, absEnd)) continue;

          const replaced = rule.replacement.includes('$1') && pm[1]
            ? rule.replacement.replace('$1', pm[1].toLowerCase())
            : rule.replacement;
          const suggestion = matchCase(raw, replaced);
          if (suggestion === raw) continue;

          findings.push({
            category: 'formality',
            start_pos: absStart,
            end_pos: absEnd,
            snippet: raw,
            explanation: `${rule.reason} Bentuk yang dianjurkan: "${suggestion}".`,
            suggestion,
            needs_manual_review: false,
            source: 'kbbi_eyd',
          });
          if (findings.length >= maxIssues) break;
        }
        if (findings.length >= maxIssues) break;
      }

      // 2. Single-word KBBI non-standard spelling scan
      if (findings.length < maxIssues) {
        WORD_SCAN_RE.lastIndex = 0;
        let m;
        while ((m = WORD_SCAN_RE.exec(line)) !== null) {
          const raw = m[0];
          const lower = raw.toLowerCase();
          const standard = KBBI_NONSTANDARD_MAP[lower];
          if (!standard || standard === lower) continue;

          const absStart = lineOffset + m.index;
          const absEnd = absStart + raw.length;
          if (isInsideUrlOrEmail(line, m.index)) continue;
          if (isInsideQuotedRanges(quotedRanges, absStart, absEnd)) continue;
          if (isOverlappingExcludedRanges(excludedRanges, absStart, absEnd)) continue;
          if (overlapsExisting(absStart, absEnd)) continue;

          const suggestion = matchCase(raw, standard);
          findings.push({
            category: 'formality',
            start_pos: absStart,
            end_pos: absEnd,
            snippet: raw,
            explanation: `Kata "${raw}" tidak baku menurut KBBI/EYD V. Bentuk bakunya adalah "${suggestion}".`,
            suggestion,
            needs_manual_review: false,
            source: 'kbbi_eyd',
          });

          if (findings.length >= maxIssues) break;
        }
      }
    }
    if (findings.length >= maxIssues) break;
    lineOffset += line.length + 1;
  }

  findings.sort((a, b) => a.start_pos - b.start_pos);
  return findings;
}
