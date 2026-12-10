import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import request from 'supertest';
import JSZip from 'jszip';

process.env.NODE_ENV = 'test';
process.env.RATE_LIMIT_AUTH_MAX = '1000';
process.env.RATE_LIMIT_ANALYSIS_MAX = '1000';
process.env.JWT_ACCESS_SECRET = 'citations-lang-quotes-test-secret-32-chars';
process.env.MAIL_HOST = '';
process.env.MAIL_USER = '';
process.env.MAIL_PASS = '';
process.env.DATABASE_URL = '';
process.env.ENABLE_EXTERNAL_VERIFICATION = 'false';

// ---------------------------------------------------------------------------
// 1. Indonesian Focus Language Policy Tests (Block full English, allow partial)
// ---------------------------------------------------------------------------

test('Language policy: rejects full-English documents while allowing pure Indonesian and mixed Indonesian with partial English', async () => {
  const { evaluateDocumentLanguagePolicy } = await import('../src/services/prompts/writingEngine.js');

  const fullEnglish = [
    'Introduction. The rapid adoption of machine learning in modern educational technology has transformed how students receive automated writing feedback.',
    'However, previous studies demonstrate that general-purpose models often overlook structural coherence, citation accuracy, and disciplinary conventions across empirical manuscripts.',
    'In this study, we propose a transparent evaluation pipeline that combines deterministic linguistic rules with open bibliographic verification.',
    'The results indicate significant improvements in editorial precision compared with baseline approaches.',
  ].join('\n\n');

  const fullEnglishWithTinyIdTitle = [
    'Analisis Sistem',
    '',
    'This paper presents a comprehensive architecture for distributed document indexing in cloud environments.',
    'Our experimental evaluation across twelve benchmarks demonstrates that latency decreases by forty percent while throughput remains stable under heavy workloads.',
    'Furthermore, the proposed design eliminates single points of failure without requiring additional hardware resources.',
  ].join('\n');

  const mixedWithEnglishAbstract = [
    'ABSTRACT',
    'This study examines the effectiveness of digital literacy interventions among university students in Indonesia using a quasi-experimental research design with 120 participants.',
    '',
    'ABSTRAK',
    'Penelitian ini mengkaji efektivitas intervensi literasi digital pada mahasiswa di Indonesia dengan desain kuasi-eksperimen yang melibatkan 120 responden.',
    '',
    'BAB I PENDAHULUAN',
    'Perkembangan teknologi informasi menuntut mahasiswa memiliki kemampuan evaluasi sumber ilmiah yang baik. Berdasarkan hasil observasi awal, banyak mahasiswa masih kesulitan menyusun sitasi dan daftar pustaka secara konsisten sesuai kaidah penulisan akademik.',
  ].join('\n');

  const idWithEnglishTermsAndBib = [
    'Implementasi machine learning menggunakan algoritma Random Forest dan Support Vector Machine diterapkan untuk klasifikasi sentimen pada dataset ulasan aplikasi.',
    'Pengujian dilakukan dengan metrik precision, recall, dan F1-score untuk memastikan performa model tetap stabil pada data uji yang tidak seimbang.',
    '',
    'Daftar Pustaka',
    'Breiman, L. (2001). Random forests. Machine Learning, 45(1), 5-32.',
    'Cortes, C., & Vapnik, V. (1995). Support-vector networks. Machine Learning, 20(3), 273-297.',
    'Goodfellow, I., Bengio, Y., & Courville, A. (2016). Deep Learning. MIT Press.',
    'Vaswani, A., Shazeer, N., Parmar, N., Uszkoreit, J., Jones, L., Gomez, A. N., Kaiser, L., & Polosukhin, I. (2017). Attention is all you need. Advances in Neural Information Processing Systems.',
  ].join('\n');

  const enCheck = evaluateDocumentLanguagePolicy(fullEnglish);
  assert.equal(enCheck.allowed, false, 'Full English document MUST be rejected');
  assert.equal(enCheck.primary_language, 'en');
  assert.ok(enCheck.english_ratio >= 0.8);
  assert.match(enCheck.reason, /bahasa Indonesia/i);

  const tinyIdTitleCheck = evaluateDocumentLanguagePolicy(fullEnglishWithTinyIdTitle);
  assert.equal(tinyIdTitleCheck.allowed, false, 'Full English body with only a 2-word Indonesian title MUST be rejected');

  const mixedCheck = evaluateDocumentLanguagePolicy(mixedWithEnglishAbstract);
  assert.equal(mixedCheck.allowed, true, 'Indonesian document with an English abstract MUST be allowed');
  assert.equal(mixedCheck.is_partial_english, true);

  const techCheck = evaluateDocumentLanguagePolicy(idWithEnglishTermsAndBib);
  assert.equal(techCheck.allowed, true, 'Indonesian document with English tech terms and English bibliography MUST be allowed');

  // 40% ID / 60%+ EN predominantly English document MUST be rejected
  const fortySixtyPredominantlyEn = [
    'Penelitian ini bertujuan membahas sistem evaluasi tulisan secara singkat.',
    'However, the primary empirical investigation in this paper is conducted entirely in English across several distributed university benchmarks.',
    'Furthermore, the experimental methodology demonstrates that automated pipelines consistently outperform manual baselines when processing large collections of manuscripts.',
    'In addition, the quantitative results indicate that latency decreases significantly while precision remains stable under heavy institutional workloads.',
    'Therefore, our architecture provides a scalable foundation for modern educational technology platforms around the world.',
  ].join('\n\n');
  const fortySixtyCheck = evaluateDocumentLanguagePolicy(fortySixtyPredominantlyEn);
  assert.equal(fortySixtyCheck.allowed, false, 'Predominantly English (40/60 or lower ID share) MUST be rejected');

  // 50:50 bilingual (1 Indonesian Abstrak + 1 English Abstract) MUST be allowed AND detect the English paragraph for protection
  const fiftyFiftyBilingual = [
    'ABSTRACT\nThis study examines the effectiveness of digital literacy training among undergraduate students using a quantitative survey across three public universities in Indonesia.',
    'ABSTRAK\nPenelitian ini mengkaji efektivitas pelatihan literasi digital pada mahasiswa sarjana menggunakan survei kuantitatif di tiga perguruan tinggi negeri di Indonesia.',
  ].join('\n\n');
  const fiftyFiftyCheck = evaluateDocumentLanguagePolicy(fiftyFiftyBilingual);
  assert.equal(fiftyFiftyCheck.allowed, true, 'Balanced 50:50 bilingual Abstrak + Abstract MUST be allowed');
  assert.equal(fiftyFiftyCheck.is_partial_english, true);
  assert.ok(Array.isArray(fiftyFiftyCheck.english_paragraph_ranges) && fiftyFiftyCheck.english_paragraph_ranges.length === 1,
    `Expected exactly 1 protected English paragraph range, got ${JSON.stringify(fiftyFiftyCheck.english_paragraph_ranges)}`);

  // Tight exact 40% ID / 60% EN (2 Indonesian sentences + 3 English sentences) MUST also be rejected
  const exactFortySixty = [
    'Penelitian ini mengkaji penerapan sistem evaluasi dokumen pada lingkungan perguruan tinggi di Indonesia secara bertahap.',
    'Hasil pengujian awal menunjukkan bahwa mahasiswa memerlukan panduan penulisan ilmiah yang jelas dan terstruktur.',
    'However, the main experimental analysis in this manuscript is written in English to evaluate cross-institutional writing benchmarks across several public universities.',
    'Furthermore, the automated evaluation pipeline consistently improves editorial accuracy and reduces manual review latency under realistic workloads.',
    'Therefore, our empirical findings demonstrate strong scalability and reliable citation precision compared with baseline approaches.',
  ].join('\n\n');
  const exactFortySixtyCheck = evaluateDocumentLanguagePolicy(exactFortySixty);
  assert.equal(exactFortySixtyCheck.allowed, false, `Exact 40% ID / 60% EN must be rejected, got ${JSON.stringify(exactFortySixtyCheck)}`);

  // 60% ID / 40% EN (3 Indonesian sentences + 2 English sentences) MUST be allowed
  const sixtyForty = [
    'Penelitian ini mengkaji penerapan sistem evaluasi dokumen pada lingkungan perguruan tinggi di Indonesia secara bertahap.',
    'Hasil pengujian awal menunjukkan bahwa mahasiswa memerlukan panduan penulisan ilmiah yang jelas dan terstruktur.',
    'Selain itu, evaluasi daftar pustaka membantu memastikan setiap sitasi memiliki rujukan yang lengkap dan akurat.',
    'This study also provides an English abstract describing the experimental methodology across public universities.',
    'The empirical findings demonstrate consistent improvements in editorial precision compared with baseline tools.',
  ].join('\n\n');
  const sixtyFortyCheck = evaluateDocumentLanguagePolicy(sixtyForty);
  assert.equal(sixtyFortyCheck.allowed, true, `60% ID / 40% EN must be allowed, got ${JSON.stringify(sixtyFortyCheck)}`);
  assert.equal(sixtyFortyCheck.is_partial_english, true);

  // DOCX single-newline bilingual block: protects English paragraph containing "survey" from KBBI ("survei") while checking Indonesian Abstrak!
  const { checkKbbiSpelling } = await import('../src/services/kbbiChecker.js');
  const docxSingleLineBilingual = [
    'ABSTRACT',
    'This quantitative survey evaluates digital literacy outcomes among undergraduate students across public universities in Indonesia.',
    'ABSTRAK',
    'Penelitian ini menyajikan hasil analisa dan survey literasi digital mahasiswa di perguruan tinggi negeri Indonesia.',
  ].join('\n');
  const docxBilingualCheck = evaluateDocumentLanguagePolicy(docxSingleLineBilingual);
  assert.equal(docxBilingualCheck.allowed, true);
  assert.equal(docxBilingualCheck.english_paragraph_ranges.length, 1, 'Must protect the single-newline English paragraph in DOCX');
  const kbbiWithProtected = checkKbbiSpelling(docxSingleLineBilingual, {
    language: 'id',
    excludedRanges: docxBilingualCheck.english_paragraph_ranges,
  });
  const enRange = docxBilingualCheck.english_paragraph_ranges[0];
  assert.ok(!kbbiWithProtected.some((h) => h.start_pos >= enRange.start && h.end_pos <= enRange.end),
    'KBBI must NOT flag "survey" inside protected English Abstract paragraph');
  assert.ok(kbbiWithProtected.some((h) => h.snippet === 'analisa'), 'KBBI must still flag "analisa" in Indonesian Abstrak');
  assert.ok(kbbiWithProtected.some((h) => h.snippet === 'survey' && h.start_pos > enRange.end), 'KBBI must still flag "survey" in Indonesian Abstrak');

  // Intra-sentence informal code-mixing must NOT be protected as an English paragraph (so it can be flagged!)
  const codeMixedIndonesian = 'Penelitian ini basically dipakai untuk improve hasil belajar mahasiswa secara cepat dan efektif di lingkungan kampus modern.';
  const codeMixCheck = evaluateDocumentLanguagePolicy(codeMixedIndonesian);
  assert.equal(codeMixCheck.allowed, true);
  assert.equal(codeMixCheck.english_paragraph_ranges.length, 0, 'Indonesian sentence with informal code-mixing must NOT be skipped as an English paragraph');
});

test('API /api/analysis & /api/analysis/estimate: blocks full-English submission BEFORE deducting tokens and allows partial English', async () => {
  let aiHits = 0;
  const stub = http.createServer((req, res) => {
    aiHits += 1;
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const parsed = JSON.parse(body || '{}');
      const userMsg = parsed?.messages?.find((m) => m.role === 'user')?.content || '';
      const chunk = userMsg.includes('<<<\n') ? userMsg.split('<<<\n')[1].split('\n>>>')[0] : '';
      const issues = [];
      const enTarget = 'This study evaluates information system usability in higher education.';
      if (chunk.includes(enTarget)) {
        issues.push({
          type: 'formality',
          text: enTarget,
          explanation: 'Test issue inside English abstract that should be auto-protected.',
          suggestion: 'Studi ini mengevaluasi kegunaan sistem informasi.',
        });
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ issues }) } }] }));
    });
  });
  await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve));
  process.env.AI_PROVIDER = '9router';
  process.env.AI_BASE_URL = `http://127.0.0.1:${stub.address().port}/v1`;
  process.env.AI_API_KEY = 'test-key';
  process.env.AI_MODEL = 'vendor/mock-model';

  const { createApp } = await import('../src/app.js');
  const { tokenTransactions } = await import('../src/repositories/index.js');
  const app = createApp();

  try {
    const email = `lang-guard-${Date.now()}@runut.test`;
    const reg = await request(app).post('/api/auth/register').send({ name: 'Lang Tester', email, password: 'Password123!' });
    assert.equal(reg.status, 201);
    await tokenTransactions.credit({ user_id: reg.body.user.id, amount: 5, type: 'purchase', description: 'Topup lang test' });
    const auth = { Authorization: `Bearer ${reg.body.accessToken}` };

    const fullEnglishText = 'The rapid evolution of artificial intelligence systems has fundamentally altered modern software engineering practices across global organizations. Empirical results from multiple longitudinal investigations demonstrate that automated code review tools improve defect detection rates while reducing turnaround times for distributed engineering teams.';

    // Estimate endpoint should flag language_check.allowed === false and can_analyze === false
    const estRes = await request(app).post('/api/analysis/estimate').set(auth).send({ text: fullEnglishText });
    assert.equal(estRes.status, 200);
    assert.equal(estRes.body.language_check?.allowed, false);
    assert.equal(estRes.body.can_analyze, false);

    // Analysis endpoint must reject with 422 UNSUPPORTED_LANGUAGE without touching tokens or AI
    const beforeHits = aiHits;
    const enRes = await request(app)
      .post('/api/analysis')
      .set(auth)
      .send({ text: fullEnglishText, title: 'English Paper', ai_consent: true });
    assert.equal(enRes.status, 422);
    assert.equal(enRes.body.code, 'UNSUPPORTED_LANGUAGE');
    assert.equal(aiHits, beforeHits, 'AI must not be invoked for rejected full-English document');

    const balRes = await request(app).get('/api/tokens').set(auth);
    assert.equal(balRes.body.balance, 5, 'Token balance must NOT be deducted when full-English document is rejected');

    // Mixed Indonesian + partial English abstract MUST succeed (201) AND protect the full-English paragraph from AI edits
    const mixedText = [
      'Abstract\nThis study evaluates information system usability in higher education across public universities.',
      'Abstrak\nPenelitian ini mengevaluasi analisa kegunaan sistem informasi akademik pada perguruan tinggi di Indonesia dengan melibatkan mahasiswa aktif sebagai responden utama dalam pengujian lapangan.',
    ].join('\n\n');
    const mixRes = await request(app)
      .post('/api/analysis')
      .set(auth)
      .send({ text: mixedText, title: 'Naskah Campuran ID-EN', ai_consent: true });
    assert.equal(mixRes.status, 201, JSON.stringify(mixRes.body));
    assert.equal(mixRes.body.analysis.stats.document_language, 'id');
    assert.equal(mixRes.body.analysis.stats.language_policy?.skipped_english_paragraphs, 1, 'Must report 1 protected English paragraph');
    assert.ok(!mixRes.body.issues.some((i) => i.snippet.includes('This study evaluates')), 'AI edit inside full-English paragraph must be skipped/protected');
    assert.ok(mixRes.body.issues.some((i) => i.snippet.toLowerCase() === 'analisa'), 'Indonesian KBBI issue in Abstrak must still be flagged');
  } finally {
    stub.closeAllConnections?.();
    await new Promise((resolve) => stub.close(resolve));
  }
});

// ---------------------------------------------------------------------------
// 2. Robust Bibliography Section & Entry Parsing Tests
// ---------------------------------------------------------------------------

test('Bibliography detection: handles numbered/chapter headings, Indonesian variants, letter-spaced headings, TOC skipping, Lampiran cutoff, and headingless fallback', async () => {
  const { findBibliographySection, validateCitations } = await import('../src/services/citations.js');

  // 2a. Numbered chapter heading + TOC false match + Lampiran trailing section
  const thesisWithTocAndLampiran = [
    'DAFTAR ISI',
    'BAB I PENDAHULUAN .......................................... 1',
    'BAB II TINJAUAN PUSTAKA ..................................... 10',
    'DAFTAR PUSTAKA .............................................. 45',
    'LAMPIRAN .................................................... 50',
    '',
    'BAB I PENDAHULUAN',
    'Penelitian ini merujuk pada teori penelitian (Sugiyono, 2019: 45) dan kebijakan pendidikan (Kemendikbud, 2022).',
    '',
    'BAB VI DAFTAR PUSTAKA',
    'Sugiyono. (2019). Metode Penelitian Kuantitatif, Kualitatif, dan R&D. Bandung: Alfabeta.',
    '',
    'Kementerian Pendidikan, Kebudayaan, Riset, dan Teknologi. (2022). Kurikulum Merdeka. Jakarta: Kemendikbud.',
    '',
    'LAMPIRAN 1',
    'Kuesioner Penelitian Mahasiswa Semester Akhir Tahun 2026.',
  ].join('\n');

  const sec = findBibliographySection(thesisWithTocAndLampiran);
  assert.equal(sec.found, true);
  assert.ok(sec.start > thesisWithTocAndLampiran.indexOf('BAB I PENDAHULUAN\n'), 'Must skip Daftar Pustaka inside Daftar Isi (TOC) and locate actual BAB VI DAFTAR PUSTAKA');
  assert.doesNotMatch(sec.body, /Kuesioner Penelitian/, 'Must stop bibliography before LAMPIRAN section');

  const rep = await validateCitations(thesisWithTocAndLampiran, { verifyExternal: false });
  assert.equal(rep.bibliography_found, true);
  assert.equal(rep.bibliography_count, 2);
  assert.equal(rep.in_text_count, 2);
  assert.equal(rep.missing_references.length, 0);
  assert.equal(rep.unused_references.length, 0);

  // 2b. Letter-spaced PDF heading ("D A F T A R   P U S T A K A") & Indonesian variants
  const letterSpacedDoc = [
    'Pembahasan mengikuti metode evaluasi (Arikunto, 2013) dan pedoman survei (BPS, 2023).',
    '',
    'D A F T A R   P U S T A K A',
    'Arikunto, Suharsimi. 2013. Prosedur Penelitian: Suatu Pendekatan Praktik. Jakarta: Rineka Cipta.',
    '45',
    'Badan Pusat Statistik. 2023. Statistik Pendidikan Indonesia 2023. Jakarta: BPS.',
  ].join('\n');
  const repSpaced = await validateCitations(letterSpacedDoc, { verifyExternal: false });
  assert.equal(repSpaced.bibliography_found, true, 'Must detect letter-spaced D A F T A R   P U S T A K A');
  assert.equal(repSpaced.bibliography_count, 2, 'Must parse non-initial Indonesian author & skip standalone PDF page number "45"');
  assert.equal(repSpaced.unused_references.length, 0, 'Must match Arikunto and BPS <-> Badan Pusat Statistik');

  // 2c. Numbered variants: "6. Daftar Referensi", "DAFTAR RUJUKAN", "REFRENSI" (typo), "SUMBER PUSTAKA"
  for (const heading of ['6. Daftar Referensi', 'V. DAFTAR RUJUKAN', 'SUMBER PUSTAKA', '## Daftar Kepustakaan', 'REFRENSI']) {
    const d = `Analisis mengacu pada Santoso (2021).\n\n${heading}\nSantoso, B. (2021). Sistem Cerdas Indonesia. Jurnal Informatika, 12(1), 1-10.`;
    const r = await validateCitations(d, { verifyExternal: false });
    assert.equal(r.bibliography_found, true, `Heading "${heading}" must be detected`);
    assert.equal(r.bibliography_count, 1, `Heading "${heading}" must yield 1 bibliography entry`);
  }

  // 2d. Headingless trailing bibliography fallback (no heading at all, cluster of real references at end)
  const headinglessDoc = [
    'Penelitian ini menerapkan pembelajaran mendalam untuk pemrosesan teks akademik (Santoso, 2021; Wijaya & Pratama, 2022).',
    'Hasil eksperimen menunjukkan peningkatan akurasi yang konsisten pada seluruh skenario pengujian.',
    '',
    'Santoso, B. (2021). Pemrosesan Bahasa Alami untuk Dokumen Akademik. Jurnal Ilmu Komputer, 14(2), 101-115. https://doi.org/10.1234/jik.2021.142',
    'Wijaya, A., & Pratama, R. (2022). Evaluasi Otomatis Struktur Teks Ilmiah. Prosiding Seminar Nasional Informatika, 45-52.',
    'Moleong, L. J. (2018). Metodologi Penelitian Kualitatif. Bandung: PT Remaja Rosdakarya.',
  ].join('\n');
  const repNoHeading = await validateCitations(headinglessDoc, { verifyExternal: false });
  assert.equal(repNoHeading.bibliography_found, true, 'Must detect headingless trailing bibliography block');
  assert.equal(repNoHeading.bibliography_count, 3);
  assert.equal(repNoHeading.missing_references.length, 0);
});

test('Bibliography entry parsing: preserves IEEE multi-line wraps, numbered "1." matched by [1], bulleted entries, and (t.t.)/(n.d.) web entries', async () => {
  const { validateCitations } = await import('../src/services/citations.js');

  // IEEE wrapped lines where line 2 starts with uppercase journal + year (previously split into 2 entries!)
  const ieeeWrapped = [
    'Metode neural parsing telah dikaji sebelumnya [1] dan diperluas pada [2, p. 14] serta [3].',
    '',
    'References',
    '[1] A. Smith and B. Jones, "Deep learning for Indonesian academic text,"',
    'IEEE Transactions on Knowledge and Data Engineering, vol. 34, no. 2, pp. 100-112, 2022.',
    '[2] R. Pratama, "Analisis Sitasi Otomatis,"',
    'Jurnal Sistem Informasi, 2023.',
    '[3] Kemdikbud, "KBBI Daring," (t.t.).',
    'https://kbbi.kemdikbud.go.id',
  ].join('\n');

  const repIeee = await validateCitations(ieeeWrapped, { verifyExternal: false });
  assert.equal(repIeee.bibliography_count, 3, 'Must NOT split wrapped IEEE lines containing journal name + year');
  assert.equal(repIeee.missing_references.length, 0, 'Must parse [2, p. 14] and match all 3 entries');
  assert.equal(repIeee.unused_references.length, 0);

  // Numbered list "1. Author..." matched by [1] and [2] in-text citations (previously skipped by !hasIeeeBib!)
  const numberedBibWithBrackets = [
    'Pendekatan berbasis korpus digunakan pada studi ini [1] dan dibandingkan dengan metode klasik [2].',
    '',
    'Daftar Pustaka',
    '1. Santoso, B. (2021). Analisis Korpus Bahasa Indonesia. Jurnal Linguistik, 8(1), 12-25.',
    '2. Wijaya, A. (2022). Evaluasi Teks Akademik Berbasis Aturan. Jurnal Informatika, 9(2), 30-42.',
  ].join('\n');
  const repNum = await validateCitations(numberedBibWithBrackets, { verifyExternal: false });
  assert.equal(repNum.bibliography_count, 2);
  assert.equal(repNum.missing_references.length, 0);
  assert.equal(repNum.unused_references.length, 0, 'Numbered 1./2. bibliography must match [1]/[2] in-text citations');
});

// ---------------------------------------------------------------------------
// 3. Comprehensive In-Text Citation & Direct Quotation Detection Tests
// ---------------------------------------------------------------------------

test('In-text citation extraction: reads colon pages, space-separated Harvard, 3+ authors, comma-before-&/dkk, secondary "dalam", prefixes, multi-year, no-date, and statutory citations', async () => {
  const { validateCitations } = await import('../src/services/citations.js');

  const doc = [
    'Menurut Sugiyono (2019: 45), desain penelitian harus selaras dengan rumusan masalah.',
    'Konsep serupa dijabarkan dalam literatur klasik (Moleong, 2017, hal. 12) dan (Arikunto 2013: 22).',
    'Kolaborasi peneliti juga membuktikan hal ini (Santoso, Wijaya, & Rahman, 2021; lihat juga Putri, dkk., 2022).',
    'Pendapat ahli lain menegaskan kerangka pemasaran (Kotler dalam Sugiyono, 2019) serta studi lanjutan (Müller, 2020, 2021).',
    'Rujukan daring resmi (Kemdikbud, t.t.) dan regulasi nasional (UU No. 20 Tahun 2003) menjadi landasan hukum.',
    '',
    'Daftar Pustaka',
    'Sugiyono. (2019). Metode Penelitian Kuantitatif. Bandung: Alfabeta.',
    'Moleong, L. J. (2017). Metodologi Penelitian Kualitatif. Bandung: Rosdakarya.',
    'Arikunto, S. (2013). Prosedur Penelitian. Jakarta: Rineka Cipta.',
    'Santoso, B., Wijaya, A., & Rahman, F. (2021). Analisis Kolaboratif. Jurnal Ilmu Komputer.',
    'Putri, D., Sari, R., & Dewi, K. (2022). Pengujian Sistem Akademik. Jurnal Teknologi.',
    'Muller, H. (2020). Corpus Linguistics Essentials. Berlin: Springer.',
    'Muller, H. (2021). Advanced Corpus Methods. Berlin: Springer.',
    'Kementerian Pendidikan dan Kebudayaan. (t.t.). Pedoman EYD V. Jakarta: Badan Bahasa.',
    'Undang-Undang Republik Indonesia Nomor 20 Tahun 2003 tentang Sistem Pendidikan Nasional.',
  ].join('\n');

  const report = await validateCitations(doc, { verifyExternal: false });
  assert.equal(report.bibliography_count, 9);
  assert.ok(report.in_text_count >= 9, `Expected >= 9 in-text citations detected, got ${report.in_text_count}`);
  assert.equal(report.missing_references.length, 0, `Unexpected missing refs: ${JSON.stringify(report.missing_references)}`);
  assert.equal(report.unused_references.length, 0, `Unexpected unused refs: ${JSON.stringify(report.unused_references)}`);
  assert.ok(Array.isArray(report.in_text_citations) && report.in_text_citations.length >= 9, 'Must expose in_text_citations with exact positions');
});

test('Direct quotation extraction: detects Indonesian & English direct quotations (straight/curly/guillemets), citation-before-quote, uncited quotes, and exposes count even without external corpus', async () => {
  const { validateCitations } = await import('../src/services/citations.js');
  const { analyzeSimilarity } = await import('../src/services/similarity.js');

  const doc = [
    'Menurut Sugiyono (2019: 15), "metode penelitian kuantitatif dapat diartikan sebagai metode penelitian yang berlandaskan pada filsafat positivisme".',
    'Selain itu, peneliti lain menulis “evaluasi sistem informasi akademik memerlukan tolok ukur keterbacaan yang konsisten” (Santoso, 2021, hlm. 40).',
    'Sementara itu, terdapat kutipan tanpa sumber yang jelas yaitu "kualitas data pelatihan sangat menentukan ketepatan klasifikasi dokumen secara menyeluruh".',
    'Istilah singkat seperti "klik" tidak boleh dihitung sebagai kutipan akademik.',
    '',
    'Daftar Pustaka',
    'Sugiyono. (2019). Metode Penelitian Kuantitatif. Bandung: Alfabeta.',
    'Santoso, B. (2021). Evaluasi Sistem Informasi Akademik. Jurnal Informatika, 10(2), 35-48.',
  ].join('\n\n');

  const citeReport = await validateCitations(doc, { verifyExternal: false });
  assert.equal(citeReport.direct_quotations_count, 3, 'Must detect 3 direct quotations and ignore short scare-quote "klik"');
  assert.equal(citeReport.cited_quotations_count, 2, 'Must detect citation both BEFORE and AFTER direct quotations');
  assert.equal(citeReport.uncited_quotations_count, 1, 'Must flag 1 uncited direct quotation');
  assert.equal(citeReport.direct_quotations[0].has_page_number, true, 'Must detect page number in Sugiyono (2019: 15)');
  assert.equal(citeReport.direct_quotations[1].has_page_number, true, 'Must detect page number in (Santoso, 2021, hlm. 40)');

  // Similarity report MUST reflect direct_quotations > 0 even without external corpus!
  const simReport = analyzeSimilarity(doc, { bibliographyStart: citeReport.bibliography_start });
  assert.equal(simReport.summary.direct_quotations, 3, 'Similarity summary.direct_quotations must count detected direct quotations even without external corpus');

  // Multi-line PDF-wrapped direct quotation + lowercase (juan et.al)
  const pdfWrappedQuoteDoc = [
    'Menurut Sugiyono (2019: 15), "metode penelitian kuantitatif dapat',
    'diartikan sebagai metode penelitian yang berlandaskan pada filsafat',
    'positivisme secara menyeluruh".',
    '',
    'Pendekatan antarmuka ini juga dibahas oleh (juan et.al).',
    '',
    'Daftar Pustaka',
    'Sugiyono. (2019). Metode Penelitian Kuantitatif. Bandung: Alfabeta.',
    'Juan, R., & Pratama, D. (2024). User-Centered Design. Jurnal IMK.',
  ].join('\n');
  const wrappedReport = await validateCitations(pdfWrappedQuoteDoc, { verifyExternal: false });
  assert.equal(wrappedReport.direct_quotations_count, 1, 'Multi-line PDF-wrapped direct quotation must be detected');
  assert.equal(wrappedReport.cited_quotations_count, 1);
  assert.equal(wrappedReport.in_text_count, 2, 'Lowercase (juan et.al) must also be read');
  assert.equal(wrappedReport.unused_references.length, 0);

  // DOCX single-newline paragraph separation: citation at end of previous line must NOT bleed into uncited quote on next line!
  const docxSingleNewlineDoc = [
    'Data sensus menunjukkan pertumbuhan literasi digital di perguruan tinggi (BPS, 2023).',
    'Terdapat kutipan tanpa sumber yaitu "konsistensi daftar pustaka sangat menentukan kualitas artikel ilmiah".',
    'Daftar Pustaka',
    'Badan Pusat Statistik. (2023). Statistik Pendidikan Indonesia. Jakarta: BPS.',
  ].join('\n');
  const bleedCheck = await validateCitations(docxSingleNewlineDoc, { verifyExternal: false });
  assert.equal(bleedCheck.direct_quotations_count, 1);
  assert.equal(bleedCheck.cited_quotations_count, 0, 'Citation on previous DOCX line must NOT bleed into uncited quote on next line');
  assert.equal(bleedCheck.uncited_quotations_count, 1);
});

test('DOCX footnotes/endnotes: inspectDocx extracts footnote text so footnote-style citations are read', async () => {
  const { inspectDocx } = await import('../src/services/docxEditor.js');
  const { validateCitations } = await import('../src/services/citations.js');

  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>
</Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>Hukum acara perdata mengatur tata cara penyelesaian sengketa di pengadilan negeri secara tertib.</w:t></w:r></w:p>
    <w:p><w:r><w:t>BAB V DAFTAR PUSTAKA</w:t></w:r></w:p>
    <w:p><w:r><w:t>Subekti. (2015). Hukum Acara Perdata. Bandung: Bina Cipta.</w:t></w:r></w:p>
  </w:body>
</w:document>`);
  zip.file('word/footnotes.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:footnote w:id="1"><w:p><w:r><w:t>Subekti (2015: 24), Hukum Acara Perdata, hlm. 24.</w:t></w:r></w:p></w:footnote>
</w:footnotes>`);

  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  const inspected = await inspectDocx(buf);
  assert.equal(inspected.metadata.bibliography_detected, true, 'inspectDocx must detect BAB V DAFTAR PUSTAKA');
  assert.match(inspected.metadata.footnotes_text || '', /Subekti \(2015: 24\)/);

  const report = await validateCitations(inspected.text, {
    verifyExternal: false,
    footnotesText: inspected.metadata.footnotes_text,
  });
  assert.equal(report.bibliography_found, true);
  assert.equal(report.bibliography_count, 1);
  assert.equal(report.in_text_count, 1, 'Footnote citation must be counted');
  assert.equal(report.unused_references.length, 0, 'Bibliography entry cited in DOCX footnote must be marked as cited');
});

// ---------------------------------------------------------------------------
// 4. Free Expanded Academic Verification Providers (DataCite, Europe PMC, arXiv, Open Library)
// ---------------------------------------------------------------------------

test('Free Academic Sources: resolves DataCite DOIs, arXiv IDs, and Open Library books/ISBNs at zero cost', async () => {
  const {
    resolveAcademicSourceByDoi,
    queryDataCiteDoi,
    queryArxivById,
    queryOpenLibraryBook,
  } = await import('../src/services/academicSources.js');

  const mockFetch = async (url) => {
    const u = String(url);
    if (u.includes('api.datacite.org/dois/')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            attributes: {
              doi: '10.5281/zenodo.999999',
              titles: [{ title: 'Indonesian Academic Corpus Dataset' }],
              creators: [{ familyName: 'Pratama', name: 'R. Pratama' }],
              publicationYear: 2024,
              publisher: 'Zenodo',
              url: 'https://zenodo.org/records/999999',
              descriptions: [{ description: 'Open dataset of Indonesian academic manuscripts for citation parsing.' }],
            },
          },
        }),
      };
    }
    if (u.includes('export.arxiv.org/api/query')) {
      const xml = `<feed><entry><title>Attention Is All You Need</title><published>2017-06-12T00:00:00Z</published><summary>The dominant sequence transduction models are based on complex recurrent neural networks.</summary><author><name>Ashish Vaswani</name></author><id>http://arxiv.org/abs/1706.03762v7</id></entry></feed>`;
      return { ok: true, status: 200, text: async () => xml };
    }
    if (u.includes('openlibrary.org/search.json')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          docs: [{
            title: 'Metode Penelitian Kuantitatif, Kualitatif, dan R&D',
            author_name: ['Sugiyono'],
            first_publish_year: 2019,
            publisher: ['Alfabeta'],
            key: '/works/OL12345W',
          }],
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  // DataCite fallback when Crossref/OpenAlex return 404 (e.g. Zenodo/OSF/thesis DOI)
  const dcDirect = await queryDataCiteDoi('10.5281/zenodo.999999', { fetchImpl: mockFetch });
  assert.equal(dcDirect.found, true);
  assert.equal(dcDirect.title, 'Indonesian Academic Corpus Dataset');

  const resolvedDc = await resolveAcademicSourceByDoi('10.5281/zenodo.999999', { fetchImpl: mockFetch });
  assert.equal(resolvedDc.found, true);
  assert.match(resolvedDc.source, /datacite/);

  // arXiv resolution
  const ax = await queryArxivById('1706.03762', { fetchImpl: mockFetch });
  assert.equal(ax.found, true);
  assert.equal(ax.title, 'Attention Is All You Need');
  assert.equal(ax.year, 2017);

  // Open Library book verification
  const book = await queryOpenLibraryBook({ title: 'Metode Penelitian Kuantitatif', author: 'Sugiyono' }, { fetchImpl: mockFetch });
  assert.equal(book.found, true);
  assert.equal(book.year, 2019);
  assert.match(book.url, /openlibrary\.org/);
});

// ---------------------------------------------------------------------------
// 5. Free Indonesian EYD V / KBBI / Kalimat Efektif Skills Tests
// ---------------------------------------------------------------------------

test('Free Indonesian Skills: EYD V prompt skill & deterministic KBBI/pleonasme/preposition checker with curly-quote safety', async () => {
  const { checkKbbiSpelling } = await import('../src/services/kbbiChecker.js');
  const { buildWritingSystemPrompt } = await import('../src/services/prompts/writingEngine.js');

  const sysPrompt = buildWritingSystemPrompt({ language: 'id', documentType: 'academic_report' });
  assert.match(sysPrompt, /EYD V/i, 'Indonesian system prompt must include EYD V skill rules');
  assert.match(sysPrompt, /KUTIPAN|SITASI/i, 'Indonesian system prompt must include citation & quotation protection rules');

  const sample = [
    'Penelitian ini bertujuan agar supaya hasil analisa diantara responden menjadi lebih handal.',
    'Menurut ahli, “hasil analisa dan praktek di lapangan” tetap harus dikutip apa adanya.',
    'Data tersebut disebabkan karena kurangnya kordinasi didalam tim.',
  ].join('\n');

  const hits = checkKbbiSpelling(sample, { language: 'id' });
  const snippets = hits.map((h) => `${h.snippet}->${h.suggestion}`);

  assert.ok(snippets.includes('agar supaya->agar'), `Expected pleonasme "agar supaya->agar", got ${JSON.stringify(snippets)}`);
  assert.ok(snippets.includes('analisa->analisis'));
  assert.ok(snippets.includes('diantara->di antara'));
  assert.ok(snippets.includes('handal->andal'));
  assert.ok(snippets.includes('disebabkan karena->disebabkan oleh'));
  assert.ok(snippets.includes('kordinasi->koordinasi'));
  assert.ok(snippets.includes('didalam->di dalam'));

  // Must NOT touch words inside curly quotes “hasil analisa dan praktek di lapangan”
  const quoteStart = sample.indexOf('“');
  const quoteEnd = sample.indexOf('”');
  const insideQuoteHit = hits.find((h) => h.start_pos >= quoteStart && h.end_pos <= quoteEnd);
  assert.equal(insideQuoteHit, undefined, 'Curly-quoted direct quotation must NEVER be modified by KBBI/EYD checker');

  // Every hit must have exact character alignment
  for (const h of hits) {
    assert.equal(sample.slice(h.start_pos, h.end_pos), h.snippet);
  }
});

test('2-Column Academic PDF: inspectPdf extracts left-then-right reading order so DAFTAR PUSTAKA and citations are detected cleanly', async () => {
  const { PDFDocument, StandardFonts } = await import('pdf-lib');
  const { inspectPdf } = await import('../src/services/pdfEditor.js');
  const { validateCitations } = await import('../src/services/citations.js');

  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const page = pdfDoc.addPage([595.28, 841.89]);

  // Full-width title header
  page.drawText('JURNAL ILMIAH SISTEM INFORMASI INDONESIA', { x: 140, y: 790, size: 12, font: bold });

  // Left column (x=48..275)
  const leftRows = [
    'Penelitian ini mengkaji efektivitas deteksi',
    'sitasi otomatis pada dokumen akademik',
    'berbahasa Indonesia (Sugiyono, 2019: 45).',
    'Menurut Santoso (2021), "akurasi ekstraksi',
    'daftar pustaka sangat menentukan kualitas',
    'evaluasi naskah ilmiah secara menyeluruh".',
    'Pengujian ini juga mengacu pada pedoman',
    'statistik nasional (BPS, 2023) yang berlaku.',
  ];
  leftRows.forEach((txt, idx) => {
    page.drawText(txt, { x: 48, y: 740 - idx * 18, size: 9.5, font });
  });

  // Right column (x=315..545) — DAFTAR PUSTAKA sits at the same y coordinates as left column!
  const rightRows = [
    'Hasil pengujian menunjukkan peningkatan',
    'presisi yang konsisten pada seluruh berkas.',
    'DAFTAR PUSTAKA',
    'Sugiyono. (2019). Metode Penelitian Kuantitatif',
    'dan Kualitatif. Bandung: Alfabeta.',
    'Santoso, B. (2021). Evaluasi Naskah Ilmiah',
    'Berbasis Teks. Jurnal Informatika, 10(2), 1-12.',
    'Badan Pusat Statistik. (2023). Statistik',
    'Pendidikan Indonesia. Jakarta: BPS.',
  ];
  rightRows.forEach((txt, idx) => {
    page.drawText(txt, { x: 315, y: 740 - idx * 18, size: 9.5, font: txt === 'DAFTAR PUSTAKA' ? bold : font });
  });

  const pdfBytes = Buffer.from(await pdfDoc.save({ useObjectStreams: false }));
  const inspected = await inspectPdf(pdfBytes);

  // Reading order must NOT glue left-column prose onto "DAFTAR PUSTAKA"
  assert.match(inspected.text, /\nDAFTAR PUSTAKA\n/);

  const citeReport = await validateCitations(inspected.text, { verifyExternal: false });
  assert.equal(citeReport.bibliography_found, true, 'Must detect DAFTAR PUSTAKA in right column of 2-column PDF');
  assert.equal(citeReport.bibliography_count, 3, 'Must parse all 3 wrapped bibliography entries cleanly');
  assert.equal(citeReport.in_text_count, 3, 'Must read all 3 in-text citations across left column');
  assert.equal(citeReport.direct_quotations_count, 1, 'Must read multi-line wrapped direct quotation in left column');
  assert.equal(citeReport.cited_quotations_count, 1);
  assert.equal(citeReport.missing_references.length, 0);
  assert.equal(citeReport.unused_references.length, 0);
});
