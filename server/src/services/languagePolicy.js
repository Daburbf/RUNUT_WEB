// Indonesian-Focus Document Language Policy & Analyzer.
// RUNUT focuses on Indonesian writing analysis:
// - Pure Indonesian documents -> ALLOWED
// - Indonesian documents with partial English (e.g., English abstract, technical terms,
//   direct quotations, or English bibliography entries) -> ALLOWED
// - Full or overwhelmingly English (or non-Indonesian) documents -> REJECTED before token deduction.

const WORD_RE = /[\p{L}]+(?:['’-][\p{L}]+)*/gu;
const URL_EMAIL_DOI_RE = /(?:https?:\/\/\S+|www\.\S+|\b10\.\d{4,9}\/\S+|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|`[^`]+`)/gi;

// Unambiguous Indonesian function words and high-frequency academic/formal vocabulary
// (carefully excludes words shared identically with English like "data", "model", "total", "program", "parameter").
const ID_CORE_WORDS = new Set([
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada', 'dengan', 'dalam', 'adalah', 'ini', 'itu',
  'oleh', 'tidak', 'juga', 'sebagai', 'dapat', 'atau', 'karena', 'bahwa', 'telah', 'akan', 'sudah',
  'menjadi', 'lebih', 'sangat', 'tersebut', 'secara', 'antara', 'melalui', 'terhadap', 'berdasarkan',
  'serta', 'namun', 'tetapi', 'jika', 'maka', 'agar', 'sehingga', 'bagi', 'hingga', 'sampai', 'tanpa',
  'atas', 'bawah', 'saat', 'ketika', 'merupakan', 'memiliki', 'menggunakan', 'dilakukan', 'menunjukkan',
  'penelitian', 'metode', 'metodologi', 'hasil', 'kesimpulan', 'pembahasan', 'pendahuluan', 'tinjauan',
  'pustaka', 'sistem', 'penulis', 'bab', 'tabel', 'gambar', 'responden', 'sampel', 'kuesioner',
  'pengaruh', 'hubungan', 'analisis', 'evaluasi', 'penerapan', 'pengembangan', 'perancangan', 'tujuan',
  'rumusan', 'masalah', 'manfaat', 'latar', 'belakang', 'saran', 'penutup', 'laporan', 'dokumen',
  'kegiatan', 'rencana', 'strategi', 'kinerja', 'operasional', 'perusahaan', 'karyawan', 'pelanggan',
  'produk', 'layanan', 'aplikasi', 'pengguna', 'perangkat', 'lunak', 'jaringan', 'keamanan', 'kualitas',
  'efektivitas', 'efisiensi', 'peningkatan', 'perubahan', 'perbedaan', 'perbandingan', 'signifikan',
  'variabel', 'hipotesis', 'instrumen', 'observasi', 'wawancara', 'dokumentasi', 'populasi', 'mahasiswa',
  'siswa', 'guru', 'dosen', 'sekolah', 'universitas', 'perguruan', 'tinggi', 'pendidikan', 'masyarakat',
  'pemerintah', 'kebijakan', 'peraturan', 'undang', 'pasal', 'ayat', 'hukum', 'ekonomi', 'bisnis',
  'keuangan', 'anggaran', 'pendapatan', 'biaya', 'pasar', 'proyek', 'kerja', 'tugas', 'langkah',
  'prosedur', 'panduan', 'standar', 'spesifikasi', 'konfigurasi', 'instalasi', 'pengujian', 'kesalahan',
  'perbaikan', 'revisi', 'teks', 'kalimat', 'paragraf', 'kata', 'bahasa', 'tulisan', 'naskah', 'sumber',
  'kutipan', 'sitasi', 'daftar', 'referensi', 'seluruh', 'semua', 'setiap', 'beberapa', 'banyak',
  'sebagian', 'salah', 'satu', 'dua', 'tiga', 'pertama', 'kedua', 'ketiga', 'utama', 'penting', 'besar',
  'kecil', 'rendah', 'baik', 'buruk', 'baru', 'lama', 'cepat', 'lambat', 'mudah', 'sulit', 'jelas',
  'tepat', 'sesuai', 'benar', 'berbeda', 'sama', 'lain', 'lainnya', 'sendiri', 'bersama', 'kembali',
  'terus', 'selalu', 'sering', 'kadang', 'belum', 'bukan', 'jangan', 'harus', 'wajib', 'perlu', 'boleh',
  'bisa', 'mampu', 'ingin', 'mulai', 'selesai', 'terjadi', 'muncul', 'terdapat', 'berada', 'berkaitan',
  'berhubungan', 'bertujuan', 'berfungsi', 'berperan', 'berdampak', 'berpengaruh', 'menghasilkan',
  'memberikan', 'mendapatkan', 'memperoleh', 'mencapai', 'meningkatkan', 'menurunkan', 'mengurangi',
  'mempercepat', 'mempermudah', 'membantu', 'mendukung', 'mendorong', 'mengatasi', 'menyelesaikan',
  'memahami', 'mengetahui', 'menjelaskan', 'menggambarkan', 'menyajikan', 'menampilkan', 'memuat',
  'berisi', 'terdiri', 'meliputi', 'mencakup', 'termasuk', 'kecuali', 'selain', 'sedangkan', 'sementara',
  'walaupun', 'meskipun', 'apabila', 'bilamana', 'supaya', 'sebab', 'akibat', 'dampak', 'faktor', 'aspek',
  'unsur', 'komponen', 'tahapan', 'proses', 'alur', 'cara', 'teknik', 'pendekatan', 'kerangka', 'konsep',
  'teori', 'prinsip', 'kaidah', 'aturan', 'pedoman', 'kriteria', 'indikator', 'nilai', 'skor', 'tingkat',
  'persentase', 'jumlah', 'akhirnya', 'umumnya', 'khususnya', 'biasanya', 'terutama', 'misalnya',
  'contohnya', 'yaitu', 'yakni', 'ialah', 'menurut', 'abstrak', 'skripsi', 'tesis', 'disertasi', 'jurnal',
  'ilmiah', 'akademik', 'diakses', 'diterapkan', 'digunakan', 'diperoleh', 'dibandingkan', 'dibutuhkan',
  'diharapkan', 'ditemukan', 'diketahui', 'ditentukan', 'diuji', 'dianalisis', 'disimpulkan', 'disusun',
  'ditulis', 'dibuat', 'diberikan', 'diambil', 'dilihat', 'dipahami', 'diperlukan', 'dilaksanakan',
  'kami', 'kita', 'saya', 'anda', 'mereka', 'beliau', 'para', 'hal', 'pihak', 'bagian', 'bidang',
  'lingkungan', 'kondisi', 'situasi', 'keadaan', 'kemampuan', 'keterampilan', 'pengetahuan', 'pengalaman',
  'pembelajaran', 'pengajaran', 'pelatihan', 'penilaian', 'pengukuran', 'pengolahan', 'pemanfaatan',
  'penggunaan', 'pelaksanaan', 'pembangunan', 'pertumbuhan', 'perkembangan', 'keberhasilan', 'kebutuhan',
  'kesulitan', 'kendala', 'tantangan', 'peluang', 'potensi', 'solusi', 'rekomendasi', 'temuan', 'bukti',
  'fakta', 'informasi', 'komunikasi', 'interaksi', 'kolaborasi', 'koordinasi', 'integrasi', 'implementasi',
  'optimalisasi', 'digitalisasi', 'otomatisasi', 'klasifikasi', 'identifikasi', 'verifikasi', 'validasi',
  'akurasi', 'konsistensi', 'keterbacaan', 'orisinalitas', 'plagiarisme', 'parafrase', 'ringkasan',
]);

// Unambiguous Indonesian morphological suffix/prefix pattern (e.g., "-nya", "meng...kan", "di...kan")
const ID_MORPH_RE = /^(?:(?:mem|men|meng|meny|ber|ter|di|ke|pe)[a-z]{3,}(?:kan|nya)|[a-z]{4,}nya)$/;

// Unambiguous English function/grammar words (almost never occur inside Indonesian sentences as loanwords)
const EN_FUNCTION_WORDS = new Set([
  'the', 'and', 'of', 'to', 'in', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'that', 'this', 'these', 'those', 'for', 'with', 'from', 'by', 'on', 'at', 'an',
  'have', 'has', 'had', 'having', 'which', 'who', 'whom', 'whose', 'their', 'there',
  'they', 'them', 'we', 'our', 'ours', 'you', 'your', 'yours', 'it', 'its', 'not',
  'but', 'or', 'if', 'than', 'then', 'when', 'where', 'while', 'although', 'though',
  'however', 'therefore', 'moreover', 'furthermore', 'nevertheless', 'nonetheless',
  'whereas', 'because', 'since', 'between', 'among', 'through', 'during', 'without',
  'within', 'into', 'onto', 'about', 'above', 'below', 'under', 'over', 'such', 'each',
  'every', 'both', 'many', 'most', 'some', 'other', 'another', 'few', 'several', 'all',
  'any', 'nor', 'can', 'could', 'may', 'might', 'must', 'shall', 'should', 'will',
  'would', 'does', 'did', 'done', 'doing', 'using', 'used', 'across', 'against',
  'before', 'after', 'until', 'unless', 'whether', 'also', 'only', 'just', 'even',
  'still', 'already', 'often', 'always', 'never', 'very', 'more', 'less', 'much',
  'doesnt', "doesn't", "don't", "isn't", "aren't", "wasn't", "weren't", "won't",
  "can't", "wouldn't", "couldn't", "shouldn't", "didn't", "hasn't", "haven't",
]);

// High-confidence English academic/prose verbs & adverbs (excludes tech loanwords like "framework", "system", "model", "learning")
const EN_PROSE_WORDS = new Set([
  'demonstrate', 'demonstrates', 'demonstrated', 'indicate', 'indicates', 'indicated',
  'suggest', 'suggests', 'suggested', 'examine', 'examines', 'examined', 'investigate',
  'investigates', 'investigated', 'evaluate', 'evaluates', 'evaluated', 'compare',
  'compares', 'compared', 'improve', 'improves', 'improved', 'improvement', 'improvements',
  'increase', 'increases', 'increased', 'decrease', 'decreases', 'decreased', 'reduce',
  'reduces', 'reduced', 'provide', 'provides', 'provided', 'require', 'requires', 'required',
  'allow', 'allows', 'allowed', 'enable', 'enables', 'enabled', 'ensure', 'ensures', 'ensured',
  'achieve', 'achieves', 'achieved', 'present', 'presents', 'presented', 'describe', 'describes',
  'described', 'explain', 'explains', 'explained', 'discuss', 'discusses', 'discussed',
  'observe', 'observes', 'observed', 'eliminate', 'eliminates', 'eliminated', 'transform',
  'transforms', 'transformed', 'overlook', 'overlooks', 'overlooked', 'combine', 'combines',
  'combined', 'remain', 'remains', 'remained', 'become', 'becomes', 'became', 'include',
  'includes', 'including', 'included', 'contain', 'contains', 'containing', 'involve',
  'involves', 'involving', 'propose', 'proposes', 'proposed', 'finding', 'findings',
  'result', 'results', 'conclusion', 'conclusions', 'research', 'researchers', 'study',
  'studies', 'paper', 'manuscript', 'manuscripts', 'previous', 'existing', 'different',
  'similar', 'various', 'multiple', 'overall', 'significant', 'significantly', 'empirical',
  'longitudinal', 'comprehensive', 'fundamentally', 'consistently', 'substantially',
  'rapidly', 'modern', 'global', 'students', 'education', 'educational', 'writing',
  'language', 'documents', 'sentences', 'paragraphs', 'approach', 'approaches',
  'architecture', 'environments', 'organizations', 'practices', 'workloads', 'resources',
  'benchmarks', 'latency', 'throughput', 'failure', 'failures', 'hardware', 'automated',
  'feedback', 'coherence', 'accuracy', 'conventions', 'pipeline', 'verification', 'precision',
]);

// Lightweight bibliography heading check so English bibliography titles don't skew body language detection.
const LIGHT_BIB_HEADING_RE = /^(?:\s*)(?:(?:#{1,4}\s*)?(?:(?:bab|chapter)\s+[ivxlcdm0-9]+[.\s:-]*)?(?:(?:\d+(?:\.\d+)*|[ivxlcdm]+|[a-z])[.)]\s*)?)(?:daftar\s+(?:pustaka|referensi|kepustakaan|rujukan|bacaan|sumber)|d\s+a\s+f\s+t\s+a\s+r\s+p\s+u\s+s\s+t\s+a\s+k\s+a|sumber\s+(?:pustaka|referensi|rujukan)|pustaka\s+acuan|referensi|refrensi|kepustakaan|bibliografi|references|reference\s+list|bibliography|works\s+cited|literature\s+cited)\s*:?\s*$/i;

function findApproximateBibStart(text) {
  const lines = String(text || '').split('\n');
  let offset = 0;
  let lastCandidate = -1;
  for (const line of lines) {
    const trimmed = line.replace(/[\u00A0\u200B\uFEFF]/g, ' ').trim();
    if (trimmed && !/(?:\.{3,}\s*\d+\s*$|\s{2,}\d{1,4}\s*$)/.test(trimmed)) {
      if (LIGHT_BIB_HEADING_RE.test(trimmed)) {
        lastCandidate = offset;
      }
    }
    offset += line.length + 1;
  }
  return lastCandidate;
}

function isIndonesianToken(lower) {
  if (ID_CORE_WORDS.has(lower)) return true;
  if (lower.length >= 6 && ID_MORPH_RE.test(lower)) return true;
  return false;
}

function scoreTokens(tokens) {
  let idCount = 0;
  let enFuncCount = 0;
  let enProseCount = 0;
  for (const raw of tokens) {
    const lower = raw.toLowerCase();
    if (isIndonesianToken(lower)) {
      idCount += 1;
    } else if (EN_FUNCTION_WORDS.has(lower)) {
      enFuncCount += 1;
    } else if (EN_PROSE_WORDS.has(lower)) {
      enProseCount += 1;
    }
  }
  return { idCount, enFuncCount, enProseCount, enCount: enFuncCount + enProseCount };
}

export function analyzeDocumentLanguage(text, { bibliographyStart = -1 } = {}) {
  const source = String(text || '');
  const bibStart = bibliographyStart > 0 ? bibliographyStart : findApproximateBibStart(source);
  const body = bibStart > 0 ? source.slice(0, bibStart) : source;
  const cleaned = body.replace(URL_EMAIL_DOI_RE, ' ');
  const tokens = cleaned.match(WORD_RE) || [];
  const totalWords = tokens.length;

  const { idCount, enFuncCount, enProseCount, enCount } = scoreTokens(tokens);
  const totalMarkers = idCount + enCount;
  const enRatio = totalMarkers > 0 ? enCount / totalMarkers : 0;
  const idRatio = totalMarkers > 0 ? idCount / totalMarkers : 0;
  const enFuncDensity = totalWords > 0 ? enFuncCount / totalWords : 0;

  // Non-Latin script check (Arabic, CJK, Cyrillic, Hangul, Devanagari, Thai, etc.)
  const letters = cleaned.match(/\p{L}/gu) || [];
  const nonLatinLetters = cleaned.match(/[\p{Script=Arabic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Devanagari}\p{Script=Thai}\p{Script=Greek}]/gu) || [];
  const nonLatinRatio = letters.length > 0 ? nonLatinLetters.length / letters.length : 0;

  // Sentence-level language distribution
  const rawSentences = cleaned
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => (s.match(WORD_RE) || []).length >= 4);

  let idSentences = 0;
  let enSentences = 0;
  let mixedSentences = 0;
  let neutralSentences = 0;

  for (const sent of rawSentences) {
    const sTokens = sent.match(WORD_RE) || [];
    const sc = scoreTokens(sTokens);
    if (sc.idCount === 0 && sc.enCount === 0) {
      neutralSentences += 1;
    } else if (sc.idCount >= 2 && sc.enFuncCount >= 2) {
      mixedSentences += 1;
    } else if (sc.idCount > sc.enCount) {
      idSentences += 1;
    } else if (sc.enCount > sc.idCount && (sc.enFuncCount >= 1 || sc.enCount >= 2)) {
      enSentences += 1;
    } else if (sc.idCount > 0) {
      idSentences += 1;
    } else {
      neutralSentences += 1;
    }
  }

  const classifiedSentences = idSentences + enSentences + mixedSentences;
  const idSentenceShare = classifiedSentences > 0
    ? (idSentences + mixedSentences) / classifiedSentences
    : (idCount > 0 ? 1 : 0);

  let primaryLanguage = 'id';
  if (nonLatinRatio >= 0.7 && letters.length >= 60 && idCount < 4) {
    primaryLanguage = 'other';
  } else if (totalMarkers === 0) {
    primaryLanguage = 'id';
  } else if (enRatio >= 0.80 && (idCount <= 3 || (idRatio <= 0.16 && idSentenceShare < 0.15))) {
    primaryLanguage = 'en';
  } else if (enCount > idCount * 1.4 && idSentenceShare < 0.25) {
    primaryLanguage = 'en';
  } else if (idCount >= 3 && enCount >= 5 && enRatio >= 0.12) {
    primaryLanguage = 'mixed';
  } else {
    primaryLanguage = 'id';
  }

  return {
    primary_language: primaryLanguage,
    body_word_count: totalWords,
    indonesian_markers: idCount,
    english_markers: enCount,
    english_function_words: enFuncCount,
    english_prose_words: enProseCount,
    indonesian_ratio: Math.round(idRatio * 1000) / 1000,
    english_ratio: Math.round(enRatio * 1000) / 1000,
    english_function_density: Math.round(enFuncDensity * 1000) / 1000,
    non_latin_ratio: Math.round(nonLatinRatio * 1000) / 1000,
    indonesian_sentences: idSentences,
    english_sentences: enSentences,
    mixed_sentences: mixedSentences,
    neutral_sentences: neutralSentences,
    total_sentences: rawSentences.length,
    indonesian_sentence_share: Math.round(idSentenceShare * 1000) / 1000,
  };
}

export function evaluateDocumentLanguagePolicy(text, { bibliographyStart = -1 } = {}) {
  const stats = analyzeDocumentLanguage(text, { bibliographyStart });

  // 1. Block overwhelmingly non-Latin foreign documents (e.g., full Arabic/Chinese/Japanese/Russian)
  if (stats.primary_language === 'other' && stats.non_latin_ratio >= 0.7 && stats.indonesian_markers < 4) {
    return {
      ...stats,
      allowed: false,
      is_partial_english: false,
      code: 'UNSUPPORTED_LANGUAGE',
      reason: 'Dokumen ini terdeteksi bukan berbahasa Indonesia. RUNUT difokuskan untuk analisis tulisan berbahasa Indonesia; sebagian kutipan atau istilah asing tetap diperbolehkan selama isi utama naskah berbahasa Indonesia.',
    };
  }

  // 2. Block full or overwhelmingly English documents (while allowing partial English!)
  const isFullEnglish = (
    (stats.english_function_words >= 5 && stats.english_markers >= 8 && stats.english_ratio >= 0.80
      && (stats.indonesian_markers <= 3 || (stats.indonesian_ratio <= 0.16 && stats.indonesian_sentence_share < 0.15)))
    || (stats.english_function_words >= 4 && stats.english_markers >= 6 && stats.indonesian_markers === 0 && stats.english_function_density >= 0.12)
  );

  if (isFullEnglish) {
    const enPct = Math.round(stats.english_ratio * 100);
    return {
      ...stats,
      primary_language: 'en',
      allowed: false,
      is_partial_english: false,
      code: 'UNSUPPORTED_LANGUAGE',
      reason: `Dokumen ini terdeteksi ditulis penuh dalam bahasa Inggris (~${enPct}% bahasa Inggris). RUNUT difokuskan khusus untuk analisis tulisan berbahasa Indonesia. Penggunaan sebagian teks bahasa Inggris (seperti abstrak, istilah teknis, atau kutipan) masih diperbolehkan selama isi utama naskah berbahasa Indonesia.`,
    };
  }

  // 3. Partial English mixed with Indonesian is explicitly ALLOWED!
  const isPartialEnglish = (
    (stats.english_markers >= 5 && stats.english_ratio >= 0.10)
    || (stats.english_sentences >= 1 && (stats.indonesian_sentences >= 1 || stats.indonesian_markers >= 4))
  );

  return {
    ...stats,
    primary_language: isPartialEnglish ? 'mixed' : 'id',
    allowed: true,
    is_partial_english: isPartialEnglish,
    code: null,
    reason: isPartialEnglish
      ? 'Terdeteksi sebagian teks/istilah bahasa Inggris dalam naskah berbahasa Indonesia — tetap diperbolehkan dan difokuskan pada analisis bahasa Indonesia.'
      : null,
  };
}
