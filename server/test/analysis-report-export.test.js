import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { buildAnalysisReport, HIGHLIGHT_LEGEND } from '../src/services/reports/analysisReportService.js';
import { generateAnalysisReportPdf } from '../src/services/reports/reportPdfService.js';
import { generateAnalysisReportDocx } from '../src/services/reports/reportDocxService.js';
import { annotateOriginalDocx, annotateOriginalPdf } from '../src/services/reports/annotatedDocumentService.js';
import { verifyCertificateToken } from '../src/services/reports/certificateService.js';
import { computeBackendPostRevision } from '../src/services/postRevision.js';
import { discoverMultiSources } from '../src/services/similarity.js';
import { validateAiIssues } from '../src/services/aiValidate.js';
import { inspectPdf } from '../src/services/pdfEditor.js';
import { verifyDocxPreservation } from '../src/services/docxEditor.js';
import { createApp } from '../src/app.js';

function createSampleAnalyzedBundle() {
  const originalText = [
    'Dalam era perkembangan teknologi saat ini, analisis dokumen akademik menjadi kebutuhan penting bagi peneliti (Santoso, 2024).',
    'Pembelajaran mesin berbasis transformator meningkatkan akurasi klasifikasi dokumen ilmiah berbahasa Indonesia secara konsisten.',
    '"Metode analisis teks berbasis korpus terbuka meningkatkan transparansi verifikasi akademik" (Wijaya, 2023).',
    'Selain itu, hasil penelitian menunjukkan pengulangan kalimat yang perlu diperbaiki (Kusuma, 2022).',
    '',
    'Daftar Pustaka',
    'Santoso, B. (2024). Analisis Dokumen Akademik. Jurnal Teknologi. https://doi.org/10.1000/invalid-doi',
    'Wijaya, A. (2023). Korpus Terbuka. Jurnal Linguistik.',
  ].join('\n\n');

  const document = {
    id: 'doc-report-001',
    title: 'Laporan Penelitian Akademik',
    file_name: 'laporan-penelitian.docx',
    original_text: originalText,
    word_count: 85,
    updated_at: '2026-11-23T12:00:00.000Z',
  };

  const analysis = {
    id: 'ana-report-001',
    ai_status: 'ok',
    created_at: '2026-11-23T12:00:00.000Z',
    stats: {
      word_count: 85,
      paragraph_count: 6,
      document_language: 'id',
      document_type: 'academic_report',
      document_metadata: { format: 'docx', page_count: 2 },
      similarity_report: {
        corpus_compared: 'user_references_and_external_sources',
        corpus_similarity_percent: 33,
        calculation_method: 'Persentase kalimat dengan kecocokan leksikal (2/6 kalimat).',
        scope_note: 'Perbandingan terbatas pada sumber yang dapat diakses, bukan Turnitin/iThenticate.',
        corpus_coverage: {
          sources_checked: 2,
          full_text_accessible_sources: 2,
          metadata_only_sources: 0,
          user_provided_references: 1,
        },
        summary: { repeated_phrases: 1 },
        findings: [
          {
            original_passage: 'Pembelajaran mesin berbasis transformator meningkatkan akurasi klasifikasi dokumen ilmiah berbahasa Indonesia secara konsisten.',
            matching_passage: 'Pembelajaran mesin berbasis transformator meningkatkan akurasi klasifikasi dokumen ilmiah berbahasa Indonesia.',
            source_title: 'Open Access NLP Study',
            source_author: 'Dr. Researcher',
            source_year: 2024,
            source_url: 'https://openjournal.example.org/nlp',
            source_doi: '10.1000/oa.2024',
            source_accessibility_status: 'Open Access',
            similarity_method: 'exact_phrase_matching',
            classification: 'Exact Match',
            category: 'unattributed_overlap',
            citation_status: 'citation_not_detected',
            explanation: 'Kecocokan teks kuat tanpa sitasi.',
            recommended_correction: 'Parafrasakan dengan struktur kalimat sendiri dan tambahkan sitasi.',
          },
          {
            original_passage: '"Metode analisis teks berbasis korpus terbuka meningkatkan transparansi verifikasi akademik" (Wijaya, 2023).',
            matching_passage: 'Metode analisis teks berbasis korpus terbuka meningkatkan transparansi verifikasi akademik.',
            source_title: 'Korpus Terbuka',
            source_url: 'https://repo.example.org/korpus',
            source_accessibility_status: 'User-Provided Source',
            similarity_method: 'normalized_text_comparison',
            classification: 'Properly Cited Quotation',
            category: 'direct_quotation',
            citation_status: 'properly_cited',
            explanation: 'Kutipan langsung bersitasi benar.',
            recommended_correction: 'Pertahankan kutipan langsung.',
          },
          {
            original_passage: 'Selain itu, hasil penelitian menunjukkan pengulangan kalimat yang perlu diperbaiki (Kusuma, 2022).',
            matching_passage: 'Hasil penelitian menunjukkan pengulangan kalimat.',
            source_title: 'Unavailable URL Source',
            source_url: null,
            source_accessibility_status: 'Source Unavailable',
            similarity_method: 'ngram_similarity',
            classification: 'Close Textual Match',
            category: 'close_paraphrase',
            citation_status: 'properly_cited',
            explanation: 'Kemiripan umum pada frasa.',
            recommended_correction: 'Ringkas pengulangan frasa.',
          },
        ],
      },
      citation_report: {
        detected_style: 'APA 7th',
        bibliography_found: true,
        bibliography_start: originalText.indexOf('Daftar Pustaka'),
        in_text_count: 3,
        bibliography_count: 2,
        missing_references: [{ citation: '(Kusuma, 2022)', position: 320, reason: 'Tidak ditemukan di daftar pustaka.' }],
        unused_references: [],
        duplicate_references: [],
        metadata_mismatches: [],
        doi_checks: [{ doi: '10.1000/invalid-doi', status: 'invalid_doi', reason: 'DOI tidak ditemukan.' }],
      },
    },
  };

  const issues = [
    {
      id: 'iss-1',
      category: 'formality',
      start_pos: 0,
      end_pos: 41,
      snippet: 'Dalam era perkembangan teknologi saat ini',
      explanation: 'Ungkapan pembuka generik.',
      suggestion: 'Saat ini',
      needs_manual_review: false,
      decision: 'active',
    },
    {
      id: 'iss-2',
      category: 'transition',
      start_pos: originalText.indexOf('Selain itu'),
      end_pos: originalText.indexOf('Selain itu') + 10,
      snippet: 'Selain itu',
      explanation: 'Transisi berulang.',
      suggestion: 'Di sisi lain',
      needs_manual_review: false,
      decision: 'active',
    },
  ];

  return { document, analysis, issues };
}

test('Analysis Report Model: builds all 6 color highlight categories, multiple findings per paragraph, and non-authorship AI disclaimer', () => {
  const bundle = createSampleAnalyzedBundle();
  const report = buildAnalysisReport(bundle);

  assert.equal(HIGHLIGHT_LEGEND.length, 6);
  assert.ok(report.findings.some((f) => f.highlight_color === 'blue' && f.category === 'AI_STYLE_INDICATOR'));
  assert.ok(report.findings.some((f) => f.highlight_color === 'red' && f.category === 'TEXT_SIMILARITY'));
  assert.ok(report.findings.some((f) => f.highlight_color === 'yellow' && f.category === 'TEXT_SIMILARITY'));
  assert.ok(report.findings.some((f) => f.highlight_color === 'orange' && f.category === 'CITATION_ISSUE'));
  assert.ok(report.findings.some((f) => f.highlight_color === 'green' && f.category === 'PROPERLY_CITED_MATCH'));
  assert.ok(report.findings.some((f) => f.highlight_color === 'gray' && f.category === 'EXCLUDED_CONTENT'));

  // Multiple independent findings allowed in one paragraph (paragraph_004 has blue transition + yellow similarity + orange missing citation!)
  const p4Findings = report.findings.filter((f) => f.paragraph_id === 'paragraph_004');
  assert.ok(p4Findings.length >= 2);

  // Uncertain AI-style indicator disclaimer is explicit — never claims proof of AI authorship
  assert.match(report.ai_indicator_overview.disclaimer, /NOT proof of AI authorship/i);
  assert.equal(report.similarity_overview.overall_similarity_percent, 33);
});

test('Analysis Report Exports: generates multi-page PDF & DOCX reports with RUNUT logo, verification certificate, and scannable QR code', async () => {
  const report = buildAnalysisReport({
    ...createSampleAnalyzedBundle(),
    publicBaseUrl: 'https://runut-web.vercel.app',
  });

  // Verification metadata & cryptographic signature are valid
  assert.ok(report.verification);
  assert.match(report.verification.certificate_id, /^RNT-\d{4}-[A-F0-9]{10}$/);
  assert.ok(report.verification.verification_url.startsWith('https://runut-web.vercel.app/#/verifikasi?c='));
  const verified = verifyCertificateToken(report.verification.verification_token);
  assert.equal(verified.valid, true);
  assert.equal(verified.certificate.certificate_id, report.verification.certificate_id);

  // Tampered token MUST fail verification
  const tampered = verifyCertificateToken(`${report.verification.verification_token.slice(0, -4)}XXXX`);
  assert.equal(tampered.valid, false);

  // 1. PDF Analysis Report (includes RUNUT logo + QR code PNG images on page 1 + certificate text)
  const pdfBuf = await generateAnalysisReportPdf(report);
  assert.ok(pdfBuf.slice(0, 5).toString('latin1').startsWith('%PDF-'));
  const pdfInfo = await inspectPdf(pdfBuf);
  assert.ok(pdfInfo.page_count >= 2);
  assert.ok(pdfInfo.text.includes('DOCUMENT ANALYSIS REPORT'));
  assert.ok(pdfInfo.text.includes('RUNUT'));
  assert.ok(pdfInfo.text.includes('SERTIFIKAT BUKTI PEMERIKSAAN RUNUT'));
  assert.ok(pdfInfo.text.includes(report.verification.certificate_id));
  assert.ok(pdfInfo.text.includes('F-001'));
  assert.ok(pdfInfo.text.includes('Open Access NLP Study'));
  assert.ok(pdfInfo.pages[0].image_count >= 2, `Cover page must embed RUNUT logo and QR code images, found ${pdfInfo.pages[0].image_count}`);

  // 2. DOCX Analysis Report (includes embedded PNG logo + QR image media + certificate details)
  const docxBuf = await generateAnalysisReportDocx(report);
  const zip = await JSZip.loadAsync(docxBuf);
  const docXml = await zip.file('word/document.xml').async('string');
  const mediaFiles = Object.keys(zip.files).filter((k) => k.startsWith('word/media/') && !zip.files[k].dir);
  assert.ok(docXml.includes('Document Analysis Report'));
  assert.ok(docXml.includes('RUNUT'));
  assert.ok(docXml.includes('SERTIFIKAT BUKTI PEMERIKSAAN RUNUT'));
  assert.ok(docXml.includes(report.verification.certificate_id));
  assert.ok(docXml.includes('DBEAFE')); // Blue shading
  assert.ok(docXml.includes('FEE2E2')); // Red shading
  assert.ok(mediaFiles.length >= 2, `DOCX report must embed RUNUT logo and QR PNG images, found ${mediaFiles.length}`);
});

test('Public Certificate Verification API (/api/verify): accepts signed report QR token and rejects tampered tokens without auth', async () => {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  try {
    const app = createApp();
    const report = buildAnalysisReport({
      ...createSampleAnalyzedBundle(),
      publicBaseUrl: 'https://runut-web.vercel.app',
    });

    const okRes = await request(app)
      .get('/api/verify')
      .query({ c: report.verification.verification_token });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.valid, true);
    assert.equal(okRes.body.certificate.certificate_id, report.verification.certificate_id);
    assert.equal(okRes.body.certificate.title, 'Laporan Penelitian Akademik');

    const badRes = await request(app)
      .get('/api/verify')
      .query({ c: `${report.verification.verification_token}tampered` });
    assert.equal(badRes.status, 400);
    assert.equal(badRes.body.valid, false);

    const missingRes = await request(app).get('/api/verify');
    assert.equal(missingRes.status, 400);
    assert.equal(missingRes.body.valid, false);
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
});

test('Maximal similarity reduction, parallel multi-source timeout resilience, and multi-sentence paraphrase validation', async () => {
  // 1. Multi-sentence paraphrase with sentence-start capitalization is NOT falsely flagged as dropped proper noun
  const text = 'Sistem informasi ini memproses data secara manual. Sistem informasi ini juga memerlukan waktu lama untuk verifikasi.';
  const { valid } = validateAiIssues({
    issues: [{
      type: 'repetition',
      start: 0,
      end: text.length,
      text,
      explanation: 'Dua kalimat berurutan mengulang pembuka dan struktur yang sama.',
      suggestion: 'Pengolahan data secara manual membuat proses verifikasi pada aplikasi tersebut memakan waktu cukup lama.',
    }],
  }, text);
  assert.equal(valid.length, 1);
  assert.equal(valid[0].needs_manual_review, false, 'Parafrase multi-kalimat tanpa nama proper hilang harus bisa diterapkan otomatis');

  // 2. Backend post-revision drops high similarity maximally into Safe (<20%) when all issues are applied with genuine paraphrasing
  const bundle = createSampleAnalyzedBundle();
  bundle.analysis.stats.scores = {
    similarity: { percent: 68, label: 'Similarity', signals: [] },
    ai_usage: { percent: 62, label: 'Penggunaan AI', signals: [] },
  };
  const appliedIssues = bundle.issues.map((i) => ({ ...i, decision: 'applied' }));
  const post = computeBackendPostRevision({
    originalText: bundle.document.original_text,
    originalStats: bundle.analysis.stats,
    issues: appliedIssues,
  });
  assert.ok(post.after_scores.similarity.percent < 20, `Similarity setelah semua saran diterapkan harus turun ke zona Aman (<20%), dapat ${post.after_scores.similarity.percent}%`);
  assert.ok(post.after_scores.similarity.delta <= -45, `Penurunan similarity harus signifikan, dapat ${post.after_scores.similarity.delta}%`);

  // 3. discoverMultiSources runs in parallel and keeps fast Crossref/OpenAlex hits even when another provider stalls
  const mockFetch = async (url, { signal } = {}) => {
    if (url.includes('api.semanticscholar.org')) {
      return new Promise((_, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }
    if (url.includes('api.crossref.org')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            message: {
              items: [{
                DOI: '10.1000/crossref-test',
                title: ['Evaluasi Usability Aplikasi Web Akademik'],
                abstract: '<p>Evaluasi usability pada aplikasi web akademik berbasis user-centered design meningkatkan efektivitas navigasi mahasiswa.</p>',
                URL: 'https://doi.org/10.1000/crossref-test',
              }],
            },
          };
        },
      };
    }
    return { ok: true, status: 200, async json() { return { results: [] }; } };
  };

  const discovered = await discoverMultiSources(
    'Evaluasi usability website akademik berbasis user-centered design meningkatkan efektivitas navigasi mahasiswa pada antarmuka analisis dokumen ilmiah.',
    { fetchImpl: mockFetch, timeoutMs: 400, maxBudgetMs: 600 },
  );
  assert.ok(discovered.sources.some((s) => s.doi === '10.1000/crossref-test'), 'Crossref source must be retained even when Semantic Scholar stalls');
});

test('Document Preview API (/api/documents/:id/preview): streams original PDF inline for owner at 0 tokens and blocks other users (403)', async () => {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  try {
    const app = createApp();
    const { documents, users } = await import('../src/repositories/index.js');
    const { saveOriginalUploadPersistent } = await import('../src/services/fileStore.js');

    const emailA = `prevA_${Date.now()}@runut.test`;
    const emailB = `prevB_${Date.now()}@runut.test`;
    const regA = await request(app).post('/api/auth/register').send({ name: 'User A', email: emailA, password: 'Password123!' });
    const regB = await request(app).post('/api/auth/register').send({ name: 'User B', email: emailB, password: 'Password123!' });
    assert.equal(regA.status, 201);
    assert.equal(regB.status, 201);
    const userA = await users.findByEmail(emailA);

    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    pdfDoc.addPage([595, 842]).drawText('Halaman sampul laporan asli untuk pratinjau visual.', { x: 56, y: 740, size: 12, font });
    const origPdfBuf = Buffer.from(await pdfDoc.save({ useObjectStreams: false }));

    const doc = await documents.create({
      user_id: userA.id,
      title: 'Uji Pratinjau PDF',
      original_text: 'Halaman sampul laporan asli untuk pratinjau visual.',
      word_count: 8,
      token_cost: 1,
      file_name: 'uji-pratinjau.pdf',
    });
    await saveOriginalUploadPersistent(doc.id, {
      userId: userA.id,
      buffer: origPdfBuf,
      ext: 'pdf',
      originalName: 'uji-pratinjau.pdf',
    });

    const binaryParser = (res, cb) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    };

    const okPreview = await request(app)
      .get(`/api/documents/${doc.id}/preview?variant=original`)
      .set('Authorization', `Bearer ${regA.body.accessToken}`)
      .buffer(true)
      .parse(binaryParser);
    assert.equal(okPreview.status, 200);
    assert.equal(okPreview.headers['content-type'], 'application/pdf');
    assert.equal(okPreview.headers['x-document-format'], 'pdf');
    assert.equal(Buffer.compare(okPreview.body, origPdfBuf), 0);

    const forbiddenPreview = await request(app)
      .get(`/api/documents/${doc.id}/preview?variant=original`)
      .set('Authorization', `Bearer ${regB.body.accessToken}`);
    assert.equal(forbiddenPreview.status, 403);
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
});

test('Annotated Original Exports: adds color highlights to DOCX & PDF copies while preserving original structure and keeping originals immutable', async () => {
  const report = buildAnalysisReport(createSampleAnalyzedBundle());

  // 1. Annotated DOCX copy
  const origZip = new JSZip();
  origZip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>');
  origZip.file('word/styles.xml', '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>');
  origZip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Dalam era perkembangan teknologi saat ini, analisis dokumen akademik menjadi kebutuhan penting.</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`);
  const origDocxBuf = await origZip.generateAsync({ type: 'nodebuffer' });

  const annDocx = await annotateOriginalDocx(origDocxBuf, report.findings);
  assert.equal(annDocx.ok, true);
  assert.equal(annDocx.annotated_count, 1);
  const annZip = await JSZip.loadAsync(annDocx.buffer);
  const annXml = await annZip.file('word/document.xml').async('string');
  assert.ok(annXml.includes('w:highlight'));
  const verification = await verifyDocxPreservation(origDocxBuf, annDocx.buffer);
  assert.equal(verification.checks.page_configuration_preserved, true);

  // 2. Annotated PDF copy
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const p = pdfDoc.addPage([595, 842]);
  p.drawText('Dalam era perkembangan teknologi saat ini, analisis dokumen akademik.', { x: 56, y: 740, size: 11, font });
  const origPdfBuf = Buffer.from(await pdfDoc.save({ useObjectStreams: false }));

  const annPdf = await annotateOriginalPdf(origPdfBuf, report.findings);
  assert.equal(annPdf.ok, true);
  assert.ok(annPdf.annotated_count >= 1);
  const annPdfInfo = await inspectPdf(annPdf.buffer);
  assert.equal(annPdfInfo.page_dimensions[0].width, 595);
  assert.equal(annPdfInfo.page_dimensions[0].height, 842);
  assert.ok(annPdfInfo.text.includes('Dalam era perkembangan teknologi'));
});

test('Analysis Report PDF embeds full annotated original PDF template and handles invalid PDF inputs gracefully', async () => {
  const report = buildAnalysisReport(createSampleAnalyzedBundle());

  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const p = pdfDoc.addPage([595, 842]);
  p.drawText('Dalam era perkembangan teknologi saat ini, analisis dokumen akademik.', { x: 56, y: 740, size: 11, font });
  const origPdfBuf = Buffer.from(await pdfDoc.save({ useObjectStreams: false }));

  const annPdf = await annotateOriginalPdf(origPdfBuf, report.findings);
  assert.equal(annPdf.ok, true);

  const baseBuf = await generateAnalysisReportPdf(report);
  const mergedBuf = await generateAnalysisReportPdf(report, { annotatedOriginalPdfBuffer: annPdf.buffer });
  const baseDoc = await PDFDocument.load(baseBuf);
  const mergedDoc = await PDFDocument.load(mergedBuf);
  assert.ok(mergedDoc.getPageCount() > baseDoc.getPageCount(), 'Merged report must embed original template pages');

  // Corrupt or empty buffers must return clean errors / fallback without throwing.
  const emptyRes = await annotateOriginalPdf(Buffer.alloc(0), report.findings);
  assert.equal(emptyRes.ok, false);
  const corruptRes = await annotateOriginalPdf(Buffer.from('not-a-pdf'), report.findings);
  assert.equal(corruptRes.ok, false);
  const fallbackBuf = await generateAnalysisReportPdf(report, { annotatedOriginalPdfBuffer: Buffer.from('corrupt-pdf') });
  assert.ok(fallbackBuf.slice(0, 5).toString('latin1').startsWith('%PDF-'));
});
