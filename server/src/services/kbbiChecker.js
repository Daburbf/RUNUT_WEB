// Deterministic Indonesian formal spelling checker aligned with KBBI & EYD V.
// Catches high-frequency non-standard words in academic writing at zero AI cost,
// while skipping direct quotations, URLs, structural titles/captions, and bibliography.
import { isStructuralLine } from './stats.js';

export const KBBI_NONSTANDARD_MAP = Object.freeze({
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
  mempopulerkan: 'memopulerkan',
  mengkonsumsi: 'mengonsumsi',
  mengkomunikasikan: 'mengomunikasikan',
  menterjemahkan: 'menerjemahkan',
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
  materil: 'material',
  moril: 'moral',
  jaman: 'zaman',
  azas: 'asas',
  azasi: 'asasi',
  kuisioner: 'kuesioner',
  efesien: 'efisien',
  eksprimen: 'eksperimen',
  frekwensi: 'frekuensi',
  konsekwensi: 'konsekuensi',
  komoditi: 'komoditas',
  realibilitas: 'reliabilitas',
  reabilitas: 'reliabilitas',
  dimana: 'di mana',
  kemana: 'ke mana',
  darimana: 'dari mana',
  diatas: 'di atas',
  dibawah: 'di bawah',
  didalam: 'di dalam',
  diluar: 'di luar',
  disini: 'di sini',
  disitu: 'di situ',
  disana: 'di sana',
  terimakasih: 'terima kasih',
  kerjasama: 'kerja sama',
  tanggungjawab: 'tanggung jawab',
  beritahu: 'beri tahu',
  tandatangan: 'tanda tangan',
  seringkali: 'sering kali',
  salahsatu: 'salah satu',
  nggak: 'tidak',
  enggak: 'tidak',
  gimana: 'bagaimana',
  kenapa: 'mengapa',
});

const WORD_SCAN_RE = /\b[A-Za-z]+\b/g;

function matchCase(source, replacement) {
  if (source === source.toUpperCase() && source.length > 1) return replacement.toUpperCase();
  if (source[0] === source[0].toUpperCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function isInsideQuotedSpan(text, pos) {
  const before = text.slice(0, pos);
  const dbl = (before.match(/["“”]/g) || []).length;
  return dbl % 2 === 1;
}

function isInsideUrlOrEmail(line, offsetInLine) {
  const left = line.slice(0, offsetInLine);
  const tokenStart = Math.max(left.lastIndexOf(' '), left.lastIndexOf('\t')) + 1;
  const rightSpace = line.indexOf(' ', offsetInLine);
  const token = line.slice(tokenStart, rightSpace === -1 ? line.length : rightSpace);
  return /https?:\/\/|www\.|@/i.test(token);
}

export function checkKbbiSpelling(text, {
  language = 'id',
  bibliographyStart = -1,
  maxIssues = 40,
} = {}) {
  if (language !== 'id') return [];
  const source = String(text || '');
  const limit = bibliographyStart > 0 ? bibliographyStart : source.length;
  const body = source.slice(0, limit);
  const findings = [];

  let lineOffset = 0;
  for (const line of body.split('\n')) {
    if (!isStructuralLine(line) && line.trim()) {
      WORD_SCAN_RE.lastIndex = 0;
      let m;
      while ((m = WORD_SCAN_RE.exec(line)) !== null) {
        const raw = m[0];
        const lower = raw.toLowerCase();
        const standard = KBBI_NONSTANDARD_MAP[lower];
        if (!standard) continue;

        const absStart = lineOffset + m.index;
        const absEnd = absStart + raw.length;
        if (isInsideUrlOrEmail(line, m.index)) continue;
        if (isInsideQuotedSpan(body, absStart)) continue;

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

        if (findings.length >= maxIssues) return findings;
      }
    }
    lineOffset += line.length + 1;
  }

  return findings;
}
