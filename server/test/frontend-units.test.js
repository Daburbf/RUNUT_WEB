import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CATEGORIES,
  DECISIONS,
  canon,
  countWords,
  calculateTokenCost,
  TOKEN_PACKAGES as FE_PACKAGES,
  MIN_ANALYSIS_WORDS as FE_MIN_WORDS,
  WORDS_PER_TOKEN as FE_WORDS_PER_TOKEN,
  AI_MAX_CHARS as FE_AI_MAX_CHARS,
} from '../../src/utils/categories.js';

import {
  projectIssuesToRevised,
  projectStatsToRevised,
  computePostRevisionScores,
} from '../../src/utils/revisionHighlight.js';

import {
  PAPER_GROUP_PALETTE,
  buildHighlightMarks,
  buildNormalizedIndex,
  findMatchInNormalizedIndex,
} from '../../src/utils/highlightMarks.js';

import {
  TOKEN_PACKAGES as BE_PACKAGES,
  MIN_ANALYSIS_WORDS as BE_MIN_WORDS,
  WORDS_PER_TOKEN as BE_WORDS_PER_TOKEN,
} from '../src/services/tokens.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

test('FE-01: CATEGORIES, canon(), dan keselarasan variabel warna CSS --hl-* dengan main.css', () => {
  const keys = Object.keys(CATEGORIES);
  assert.deepEqual(keys, [
    'repetition',
    'sentence_pattern',
    'uniform_structure',
    'transition',
    'formality',
    'style_consistency',
  ]);
  assert.deepEqual(DECISIONS, ['active', 'applied', 'rejected']);

  for (const k of keys) {
    assert.equal(canon(k), k);
    assert.ok(CATEGORIES[k].label.length > 0);
    assert.match(CATEGORIES[k].color, /^var\(--hl-[a-z]+-color\)$/);
    assert.match(CATEGORIES[k].bg, /^var\(--hl-[a-z]+-bg\)$/);
  }
  assert.equal(canon('unknown_cat'), 'transition');
  assert.equal(canon(''), 'transition');

  const mainCss = fs.readFileSync(path.join(rootDir, 'src/assets/main.css'), 'utf8');
  for (const k of keys) {
    const colorVar = CATEGORIES[k].color.slice(4, -1);
    const bgVar = CATEGORIES[k].bg.slice(4, -1);
    assert.ok(mainCss.includes(colorVar), `CSS variable ${colorVar} harus ada di main.css`);
    assert.ok(mainCss.includes(bgVar), `CSS variable ${bgVar} harus ada di main.css`);
  }
});

test('FE-02: countWords() dan calculateTokenCost() frontend presisi pada kasus batas', () => {
  assert.equal(countWords(''), 0);
  assert.equal(countWords(null), 0);
  assert.equal(countWords('   \n\t  '), 0);
  assert.equal(countWords('Runut membantu penulisan akademik 2026.'), 5);
  assert.equal(countWords("Don't stop, Jum'at berkah!"), 4);

  assert.equal(calculateTokenCost(0), 0);
  assert.equal(calculateTokenCost(-5), 0);
  assert.equal(calculateTokenCost(NaN), 0);
  assert.equal(calculateTokenCost(1), 1);
  assert.equal(calculateTokenCost(20), 1);
  assert.equal(calculateTokenCost(1000), 1);
  assert.equal(calculateTokenCost(1001), 2);
  assert.equal(calculateTokenCost(2001), 3);
  assert.equal(calculateTokenCost(7200), 8);
});

test('FE-03: Keselarasan konstanta tarif & katalog paket token frontend dengan backend', () => {
  assert.equal(FE_MIN_WORDS, BE_MIN_WORDS);
  assert.equal(FE_WORDS_PER_TOKEN, BE_WORDS_PER_TOKEN);
  assert.equal(FE_AI_MAX_CHARS, 200000);

  assert.equal(FE_PACKAGES.length, BE_PACKAGES.length);
  for (const fePkg of FE_PACKAGES) {
    const bePkg = BE_PACKAGES.find((p) => p.id === fePkg.id);
    assert.ok(bePkg, `paket ${fePkg.id} harus ada di backend`);
    assert.equal(fePkg.tokens, bePkg.tokens);
    assert.equal(fePkg.price_idr, bePkg.price_idr);
  }
});

test('FE-04: Integritas router SPA (seluruh target komponen view ada & tidak memakai localStorage untuk JWT)', () => {
  const routerSrc = fs.readFileSync(path.join(rootDir, 'src/router/index.js'), 'utf8');
  const viewImports = [...routerSrc.matchAll(/import\(['"]\.\.\/views\/([^'"]+\.vue)['"]\)/g)].map((m) => m[1]);
  assert.ok(viewImports.length >= 13, `diharapkan >= 13 view, ditemukan ${viewImports.length}`);

  for (const viewFile of viewImports) {
    const fullPath = path.join(rootDir, 'src/views', viewFile);
    assert.ok(fs.existsSync(fullPath), `view ${viewFile} yang direferensikan router harus ada`);
  }

  // Pastikan api.js tidak menyimpan access/refresh token di localStorage/sessionStorage
  const apiSrc = fs.readFileSync(path.join(rootDir, 'src/utils/api.js'), 'utf8');
  assert.equal(/localStorage|sessionStorage/.test(apiSrc), false, 'api.js tidak boleh menyimpan token di Web Storage');
  assert.ok(apiSrc.includes('credentials: \'include\''), 'api.js harus mengirim cookie HttpOnly');
  assert.ok(apiSrc.includes('refreshing ??='), 'api.js harus menggunakan mutex refresh tunggal');
});

test('FE-05: projectIssuesToRevised() memetakan koordinat temuan aktif, diterapkan, dan ditolak secara presisi', () => {
  const original = 'Sistem ini sangat sangat penting. Selain itu, sistem ini bekerja dengan cepat (Budi, 2024).';
  const s1 = original.indexOf('sangat sangat');
  const e1 = s1 + 'sangat sangat'.length;
  const s2 = original.indexOf('Selain itu');
  const e2 = s2 + 'Selain itu'.length;
  const s3 = original.indexOf('bekerja dengan cepat');
  const e3 = s3 + 'bekerja dengan cepat'.length;

  const issues = [
    { id: 'i1', category: 'repetition', start_pos: s1, end_pos: e1, snippet: 'sangat sangat', suggestion: 'amat krusial bagi analisis', decision: 'applied' },
    { id: 'i2', category: 'transition', start_pos: s2, end_pos: e2, snippet: 'Selain itu', suggestion: 'Di samping itu', decision: 'active' },
    { id: 'i3', category: 'formality', start_pos: s3, end_pos: e3, snippet: 'bekerja dengan cepat', suggestion: 'beroperasi secara efisien', decision: 'rejected' },
  ];

  const proj = projectIssuesToRevised(original, issues);
  assert.equal(
    proj.revisedText,
    'Sistem ini amat krusial bagi analisis penting. Selain itu, sistem ini bekerja dengan cepat (Budi, 2024).',
  );

  const m1 = proj.mappedIssues.find((i) => i.id === 'i1');
  const m2 = proj.mappedIssues.find((i) => i.id === 'i2');
  const m3 = proj.mappedIssues.find((i) => i.id === 'i3');

  assert.equal(proj.revisedText.slice(m1.start_pos, m1.end_pos), 'amat krusial bagi analisis');
  assert.equal(proj.revisedText.slice(m2.start_pos, m2.end_pos), 'Selain itu');
  assert.equal(proj.revisedText.slice(m3.start_pos, m3.end_pos), 'bekerja dengan cepat');
});

test('FE-06: projectStatsToRevised() menggeser posisi sitasi & menghapus temuan similarity yang sudah diperbaiki', () => {
  const original = 'Kalimat plagiat persis di sini. Sitasi benar (Sari, 2023).\n\nDaftar Pustaka\nSari (2023).';
  const simStart = original.indexOf('Kalimat plagiat persis di sini.');
  const simEnd = simStart + 'Kalimat plagiat persis di sini.'.length;
  const citeStart = original.indexOf('(Sari, 2023)');
  const citeEnd = citeStart + '(Sari, 2023)'.length;
  const bibStart = original.indexOf('Daftar Pustaka');

  const issues = [
    {
      id: 'fix-1',
      category: 'sentence_pattern',
      start_pos: simStart,
      end_pos: simEnd,
      snippet: 'Kalimat plagiat persis di sini.',
      suggestion: 'Uraian orisinal yang telah disusun ulang.',
      decision: 'applied',
    },
  ];
  const stats = {
    citation_report: {
      bibliography_start: bibStart,
      in_text_citations: [{ raw: '(Sari, 2023)', position: citeStart, end_position: citeEnd, matched: true }],
      direct_quotations: [],
    },
    similarity_report: {
      findings: [
        { category: 'unattributed_overlap', start_pos: simStart, end_pos: simEnd, original_passage: 'Kalimat plagiat persis di sini.' },
      ],
    },
  };

  const proj = projectIssuesToRevised(original, issues);
  const nextStats = projectStatsToRevised(stats, proj);

  assert.equal(nextStats.similarity_report.findings.length, 0, 'Temuan similarity yang sudah diperbaiki harus hilang dari sorotan revisi');
  const mappedCite = nextStats.citation_report.in_text_citations[0];
  assert.equal(proj.revisedText.slice(mappedCite.position, mappedCite.end_position), '(Sari, 2023)');
  assert.equal(proj.revisedText.slice(nextStats.citation_report.bibliography_start, nextStats.citation_report.bibliography_start + 14), 'Daftar Pustaka');
});

test('FE-07: computePostRevisionScores() menurunkan skor similarity & AI secara nyata saat perbaikan diterapkan', () => {
  const original = 'Sistem analisis ini digunakan untuk analisis data. Sistem analisis ini digunakan untuk analisis laporan. Sistem analisis ini digunakan untuk analisis dokumen.';
  const s1 = original.indexOf('Sistem analisis ini digunakan untuk analisis laporan.');
  const e1 = s1 + 'Sistem analisis ini digunakan untuk analisis laporan.'.length;
  const s2 = original.indexOf('Sistem analisis ini digunakan untuk analisis dokumen.');
  const e2 = s2 + 'Sistem analisis ini digunakan untuk analisis dokumen.'.length;

  const baseStats = {
    scores: {
      similarity: {
        percent: 48,
        label: 'Similarity',
        signals: [
          { key: 'repeat_content', label: 'Kata isi yang berulang', percent: 52 },
          { key: 'repeat_phrase', label: 'Frasa yang berulang', percent: 45 },
          { key: 'repeat_opening', label: 'Pembuka kalimat yang berulang', percent: 40 },
        ],
      },
      ai_usage: {
        percent: 55,
        label: 'Penggunaan AI',
        signals: [
          { key: 'sentence_uniformity', label: 'Panjang kalimat seragam', percent: 60 },
          { key: 'repeat_opening', label: 'Pembuka berulang', percent: 50 },
          { key: 'repeat_phrase', label: 'Frasa berulang', percent: 45 },
          { key: 'no_short_sentence', label: 'Tanpa kalimat pendek', percent: 50 },
        ],
      },
    },
  };

  // 0 diterapkan -> skor tidak berubah
  const zeroIssues = [
    { id: '1', category: 'repetition', start_pos: s1, end_pos: e1, snippet: original.slice(s1, e1), suggestion: 'Perangkat tersebut mengolah laporan.', decision: 'active' },
    { id: '2', category: 'sentence_pattern', start_pos: s2, end_pos: e2, snippet: original.slice(s2, e2), suggestion: 'Selain itu, berkas arsip dievaluasi otomatis.', decision: 'active' },
  ];
  const res0 = computePostRevisionScores({ originalText: original, revisedText: original, originalStats: baseStats, issues: zeroIssues });
  assert.equal(res0.scores.similarity.percent, 48);

  // 1 dari 2 diterapkan -> similarity & AI berkurang
  const oneApplied = [{ ...zeroIssues[0], decision: 'applied' }, zeroIssues[1]];
  const proj1 = projectIssuesToRevised(original, oneApplied);
  const res1 = computePostRevisionScores({ originalText: original, revisedText: proj1.revisedText, originalStats: baseStats, issues: oneApplied });
  assert.ok(res1.scores.similarity.percent < 48, `diharapkan < 48, dapat ${res1.scores.similarity.percent}`);
  assert.ok(res1.scores.similarity.delta < 0);
  assert.ok(res1.scores.ai_usage.percent < 55);

  // 2 dari 2 diterapkan -> turun lebih jauh lagi
  const allApplied = zeroIssues.map((i) => ({ ...i, decision: 'applied' }));
  const proj2 = projectIssuesToRevised(original, allApplied);
  const res2 = computePostRevisionScores({ originalText: original, revisedText: proj2.revisedText, originalStats: baseStats, issues: allApplied });
  assert.ok(res2.scores.similarity.percent <= res1.scores.similarity.percent);
  assert.ok(res2.scores.ai_usage.percent <= res1.scores.ai_usage.percent);
});

test('FE-08: ResultView merender HighlightedText berwarna pada tab Perbaikan & tetap di tab Perbaikan saat klik temuan', () => {
  const resultViewSrc = fs.readFileSync(path.join(rootDir, 'src/views/ResultView.vue'), 'utf8');
  assert.ok(resultViewSrc.includes('mode="revised"'), 'Tab Perbaikan harus merender HighlightedText dengan mode="revised"');
  assert.ok(resultViewSrc.includes(':issues="revisedIssues"'), 'Tab Perbaikan harus memakai revisedIssues');
  assert.ok(resultViewSrc.includes(':stats="revisedStats"'), 'Tab Perbaikan harus memakai revisedStats');
  assert.ok(!/function pickFromCard\([^)]*\)\s*\{[^}]*tab\.value\s*=\s*'asli'/s.test(resultViewSrc), 'pickFromCard tidak boleh memindahkan user keluar dari tab Perbaikan ke tab Asli');
  assert.ok(!/function locate\([^)]*\)\s*\{[^}]*tab\.value\s*=\s*'asli'/s.test(resultViewSrc), 'locate tidak boleh memindahkan user keluar dari tab Perbaikan ke tab Asli');
});

test('FE-09: computePostRevisionScores menurunkan similarity secara maksimal ke zona Aman saat seluruh saran diterapkan', () => {
  const original = 'Pembelajaran mesin berbasis transformator meningkatkan akurasi klasifikasi dokumen ilmiah. Pembelajaran mesin berbasis transformator meningkatkan akurasi klasifikasi dokumen ilmiah.';
  const s1 = 0;
  const e1 = 'Pembelajaran mesin berbasis transformator meningkatkan akurasi klasifikasi dokumen ilmiah.'.length;
  const s2 = original.indexOf('Pembelajaran mesin', e1);
  const e2 = original.length;

  const baseStats = {
    scores: {
      similarity: {
        percent: 72,
        label: 'Similarity',
        signals: [
          { key: 'external_corpus_match', label: 'Kecocokan sumber pembanding', percent: 70 },
          { key: 'repeat_content', label: 'Kata isi yang berulang', percent: 75 },
          { key: 'repeat_phrase', label: 'Frasa yang berulang', percent: 68 },
          { key: 'repeat_opening', label: 'Pembuka kalimat yang berulang', percent: 60 },
        ],
      },
      ai_usage: {
        percent: 64,
        label: 'Penggunaan AI',
        signals: [
          { key: 'sentence_uniformity', label: 'Panjang kalimat seragam', percent: 65 },
          { key: 'repeat_opening', label: 'Pembuka berulang', percent: 60 },
        ],
      },
    },
    similarity_report: {
      corpus_similarity_percent: 70,
      findings: [
        { category: 'unattributed_overlap', start_pos: s1, end_pos: e1, original_passage: original.slice(s1, e1) },
        { category: 'repeated_phrase', start_pos: s2, end_pos: e2, original_passage: original.slice(s2, e2) },
      ],
    },
  };

  const issues = [
    {
      id: 'sim-1',
      category: 'repetition',
      start_pos: s1,
      end_pos: e1,
      snippet: original.slice(s1, e1),
      suggestion: 'Arsitektur transformator terbukti memperbaiki ketepatan pengelompokan naskah riset secara konsisten.',
      decision: 'applied',
    },
    {
      id: 'sim-2',
      category: 'sentence_pattern',
      start_pos: s2,
      end_pos: e2,
      snippet: original.slice(s2, e2),
      suggestion: 'Pendekatan pemodelan bahasa modern tersebut turut mempercepat evaluasi artikel ilmiah di berbagai bidang.',
      decision: 'applied',
    },
  ];

  const proj = projectIssuesToRevised(original, issues);
  const nextStats = projectStatsToRevised(baseStats, proj);
  const res = computePostRevisionScores({
    originalText: original,
    revisedText: proj.revisedText,
    originalStats: baseStats,
    issues,
  });

  assert.equal(nextStats.similarity_report.corpus_similarity_percent, 0);
  assert.ok(res.scores.similarity.percent < 20, `Similarity seharusnya turun ke zona Aman (<20%), dapat ${res.scores.similarity.percent}%`);
  assert.ok(res.scores.similarity.delta <= -50, `Penurunan similarity seharusnya maksimal, dapat ${res.scores.similarity.delta}%`);
  assert.ok(res.scores.ai_usage.percent < 20, `Indikator AI seharusnya turun signifikan, dapat ${res.scores.ai_usage.percent}%`);
});

test('FE-10: Pratinjau dokumen asli PDF/DOCX, proteksi kertas putih dark mode, dan rute verifikasi QR tersedia', () => {
  assert.ok(fs.existsSync(path.join(rootDir, 'src/components/DocumentPreview.vue')), 'DocumentPreview.vue harus ada');
  assert.ok(fs.existsSync(path.join(rootDir, 'src/views/VerifyCertificateView.vue')), 'VerifyCertificateView.vue harus ada');

  const analyzeSrc = fs.readFileSync(path.join(rootDir, 'src/views/AnalyzeView.vue'), 'utf8');
  assert.ok(analyzeSrc.includes('DocumentPreview'), 'AnalyzeView harus memakai DocumentPreview');
  assert.ok(analyzeSrc.includes('Pratinjau Dokumen'), 'AnalyzeView harus menyediakan mode Pratinjau Dokumen');

  const resultSrc = fs.readFileSync(path.join(rootDir, 'src/views/ResultView.vue'), 'utf8');
  assert.ok(resultSrc.includes('DocumentPreview'), 'ResultView harus mendukung pratinjau template');
  assert.ok(resultSrc.includes('Logo &amp; QR'), 'ResultView harus menandai Laporan Analisis memiliki Logo & QR');

  const routerSrc = fs.readFileSync(path.join(rootDir, 'src/router/index.js'), 'utf8');
  assert.ok(routerSrc.includes("'/verifikasi'"), 'Router harus memiliki rute publik /verifikasi untuk QR sertifikat');

  const mainCss = fs.readFileSync(path.join(rootDir, 'src/assets/main.css'), 'utf8');
  assert.ok(mainCss.includes('.runut-paper-sheet'), 'main.css harus melindungi kertas pratinjau agar tetap putih di dark mode');
});

test('FE-11: buildHighlightMarks menghasilkan semua 7 grup Warna Laporan Analisis pada mode asli & revisi', () => {
  assert.deepEqual(
    Object.keys(PAPER_GROUP_PALETTE).sort(),
    ['ai', 'citation', 'formality', 'neutral', 'safe', 'sim', 'strong'],
  );

  const text = [
    'Dalam era modern ini, sistem berjalan dengan sangat cepat sekali.',
    'Analisis tersebut dilakukan secara sistimatis dan menyeluruh.',
    'Kalimat yang meniru sumber luar tanpa mencantumkan rujukan sama sekali.',
    'Hal ini diperkuat oleh temuan sebelumnya (Hilang, 2024) dan "kutipan langsung resmi" (Resmi, 2023).',
    'Daftar Pustaka',
    'Resmi, A. (2023). Pengujian Sistem. Jurnal Informatika.',
  ].join('\n\n');

  const sAi = text.indexOf('Dalam era modern ini');
  const sForm = text.indexOf('sistimatis');
  const sSim = text.indexOf('sangat cepat sekali');
  const sStrong = text.indexOf('Kalimat yang meniru sumber luar tanpa mencantumkan rujukan sama sekali.');
  const sQuote = text.indexOf('"kutipan langsung resmi"');
  const bibStart = text.indexOf('Daftar Pustaka');

  const issues = [
    { id: 'i-ai', category: 'transition', start_pos: sAi, end_pos: sAi + 20, snippet: 'Dalam era modern ini', suggestion: 'Saat ini', decision: 'active' },
    { id: 'i-form', category: 'formality', start_pos: sForm, end_pos: sForm + 10, snippet: 'sistimatis', suggestion: 'sistematis', decision: 'active' },
    { id: 'i-sim', category: 'repetition', start_pos: sSim, end_pos: sSim + 19, snippet: 'sangat cepat sekali', suggestion: 'sangat cepat', decision: 'active' },
  ];

  const stats = {
    citation_report: {
      bibliography_found: true,
      bibliography_start: bibStart,
      missing_references: [{ citation: '(Hilang, 2024)' }],
      direct_quotations: [{ start_pos: sQuote, end_pos: sQuote + '"kutipan langsung resmi"'.length, has_citation: true, citation: '(Resmi, 2023)' }],
      in_text_citations: [],
    },
    similarity_report: {
      findings: [
        { category: 'unattributed_overlap', start_pos: sStrong, end_pos: sStrong + 71, original_passage: 'Kalimat yang meniru sumber luar tanpa mencantumkan rujukan sama sekali.' },
      ],
    },
  };

  const origMarks = buildHighlightMarks({ text, issues, stats, mode: 'original' });
  const groups = new Set(origMarks.map((m) => m.group));
  for (const g of ['ai', 'formality', 'sim', 'strong', 'citation', 'safe', 'neutral']) {
    assert.ok(groups.has(g), `Grup warna "${g}" harus dihasilkan pada Teks Asli`);
  }

  // Pada mode revisi, saran yang sudah diterapkan berubah ke grup 'safe' & menyimpan altText (snippet asli)
  const appliedIssues = issues.map((i) => ({ ...i, decision: 'applied' }));
  const proj = projectIssuesToRevised(text, appliedIssues);
  const revMarks = buildHighlightMarks({
    text: proj.revisedText,
    issues: proj.mappedIssues,
    stats: projectStatsToRevised(stats, proj),
    mode: 'revised',
  });
  const appliedAi = revMarks.find((m) => m.id === 'i-ai');
  assert.ok(appliedAi);
  assert.equal(appliedAi.group, 'safe');
  assert.equal(appliedAi.text, 'Saat ini');
  assert.equal(appliedAi.altText, 'Dalam era modern ini');
});

test('FE-12: buildNormalizedIndex & findMatchInNormalizedIndex mencocokkan teks PDF terpotong baris, smart-quote, ligature, & fallback revisi', () => {
  // Simulasikan teks diekstrak dari PDF/DOCX dengan pemotongan baris, non-breaking space, smart quote, & ligature ﬁ
  const renderedDocText = [
    'LAPORAN PROYEK AKHIR',
    'Dalam  era\nmodern\u00A0ini, evaluasi “klasi\uFB01kasi”\u00AD dokumen dilakukan—secara berkala.',
    'Dalam era modern ini, hasil pengujian dicatat kembali.',
    'Paragraf panjang yang menjelaskan perancangan antarmuka pengguna [1] berbasis user-centered design untuk meningkatkan efisiensi kerja mahasiswa.',
  ].join('\n');

  const idx = buildNormalizedIndex(renderedDocText);
  const claimed = [];

  // 1. Cocokkan frasa dengan newline, spasi ganda, smart quote, ligature fi, soft hyphen, dan em-dash
  const m1 = findMatchInNormalizedIndex(
    idx,
    'Dalam era modern ini, evaluasi "klasifikasi" dokumen dilakukan-secara berkala.',
    { approxRatio: 0.1, claimed },
  );
  assert.ok(m1, 'Harus cocok meski ada newline, NBSP, smart quotes, ligature fi, dan em-dash');
  assert.match(renderedDocText.slice(m1.rawStart, m1.rawEnd), /Dalam\s+era\nmodern/);
  claimed.push({ start: m1.rawStart, end: m1.rawEnd });

  // 2. Kemunculan kedua dari frasa sama tidak tumpang tindih dengan kemunculan pertama
  const m2 = findMatchInNormalizedIndex(idx, 'Dalam era modern ini', { approxRatio: 0.5, claimed });
  assert.ok(m2, 'Harus menemukan kemunculan kedua yang belum diklaim');
  assert.ok(m2.rawStart >= m1.rawEnd, 'Kemunculan kedua harus berada sesudah kemunculan pertama');
  claimed.push({ start: m2.rawStart, end: m2.rawEnd });

  // 3. Mode revisi fallback: suggestion tidak ada di PDF asli, tapi altNeedle (snippet asli) tetap ditemukan!
  const mFallback = findMatchInNormalizedIndex(
    idx,
    'Teks hasil revisi yang belum diterapkan in-place pada PDF',
    { altNeedle: 'hasil pengujian dicatat kembali.', approxRatio: 0.55, claimed },
  );
  assert.ok(mFallback, 'Harus jatuh ke altNeedle agar tetap tersorot pada PDF fixed-layout');
  assert.equal(renderedDocText.slice(mFallback.rawStart, mFallback.rawEnd), 'hasil pengujian dicatat kembali.');
  claimed.push({ start: mFallback.rawStart, end: mFallback.rawEnd });

  // 4. Paragraf panjang dengan selipan catatan kaki [1] tetap cocok via anchor prefix + suffix
  const mLong = findMatchInNormalizedIndex(
    idx,
    'Paragraf panjang yang menjelaskan perancangan antarmuka pengguna berbasis user-centered design untuk meningkatkan efisiensi kerja mahasiswa.',
    { approxRatio: 0.75, claimed },
  );
  assert.ok(mLong, 'Paragraf panjang dengan selipan catatan kaki harus tetap ditemukan');
  assert.match(renderedDocText.slice(mLong.rawStart, mLong.rawEnd), /^Paragraf panjang.*mahasiswa\.$/);
});

test('FE-13: DocumentPreview & ResultView menghubungkan sorotan 7 warna dan klik temuan untuk Template PDF dan DOCX', () => {
  const previewSrc = fs.readFileSync(path.join(rootDir, 'src/components/DocumentPreview.vue'), 'utf8');
  assert.ok(previewSrc.includes('applyPdfHighlights'), 'DocumentPreview harus menyorot Template PDF');
  assert.ok(previewSrc.includes('applyDocxHighlights'), 'DocumentPreview harus menyorot Template DOCX');
  assert.ok(previewSrc.includes('unwrapDocxMarks'), 'DocumentPreview harus membersihkan mark DOCX sebelum re-apply');
  assert.ok(previewSrc.includes('data-hl-group') || previewSrc.includes('dataset.hlGroup'), 'Mark template harus memasang data-hl-group agar Warna Laporan Analisis bisa melompat');
  assert.ok(previewSrc.includes('mark.id = `m-${'), 'Mark template harus memasang id="m-<id>" agar klik kartu Temuan bisa melompat ke posisi teks');
  assert.ok(previewSrc.includes("emit('pick'"), 'Klik sorotan di template PDF/DOCX harus memancarkan event pick');

  const resultSrc = fs.readFileSync(path.join(rootDir, 'src/views/ResultView.vue'), 'utf8');
  assert.ok(resultSrc.includes(':text="tab === \'perbaikan\' ? revised'), 'ResultView harus meneruskan teks asli/revisi ke DocumentPreview');
  assert.ok(resultSrc.includes(':issues="tab === \'perbaikan\' ? revisedIssues : issues"'), 'ResultView harus meneruskan daftar temuan ke DocumentPreview');
  assert.ok(resultSrc.includes(':stats="tab === \'perbaikan\' ? revisedStats : stats"'), 'ResultView harus meneruskan stats ke DocumentPreview');
  assert.ok(resultSrc.includes(':selected="selected"'), 'ResultView harus meneruskan selected ke DocumentPreview');
  assert.ok(resultSrc.includes(':active-group="activeColorGroup"'), 'ResultView harus meneruskan activeColorGroup ke DocumentPreview');
  assert.ok(resultSrc.includes('@pick="pickFromDoc"'), 'ResultView harus menangani klik sorotan template via pickFromDoc');
  assert.ok(resultSrc.includes('@rendered="onTemplateRendered"'), 'ResultView harus mengarahkan scroll otomatis setelah template selesai dirender');

  const mainCss = fs.readFileSync(path.join(rootDir, 'src/assets/main.css'), 'utf8');
  assert.ok(mainCss.includes('.runut-pdf-hl-layer'), 'main.css harus memiliki layer sorotan PDF');
  assert.ok(mainCss.includes('mark.runut-docx-mark'), 'main.css harus memiliki styling sorotan DOCX');
  assert.ok(mainCss.includes('mark.runut-tpl-mark-active'), 'main.css harus memiliki styling sorotan aktif');
});
