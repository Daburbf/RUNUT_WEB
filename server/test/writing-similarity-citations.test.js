import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectDocumentLanguage,
  detectDocumentType,
  buildWritingSystemPrompt,
  buildWritingUserPrompt,
} from '../src/services/prompts/writingEngine.js';
import { calibrateIssues } from '../src/services/aiProvider.js';
import { detectSlopPatterns } from '../src/services/prompts/antiAiSlop.js';
import { validateStructuredEdits } from '../src/services/aiValidate.js';
import { analyzeSimilarity } from '../src/services/similarity.js';
import { validateCitations } from '../src/services/citations.js';

// ---- Writing Quality & Prompt Engine Tests ----

test('Writing engine: detects Indonesian & English academic documents and builds skill-integrated prompts', () => {
  const idText = 'BAB I PENDAHULUAN. Penelitian ini bertujuan untuk menganalisis pengaruh metode pembelajaran terhadap hasil belajar mahasiswa. Daftar Pustaka.';
  const enText = 'Abstract. This research study investigates the impact of methodology on empirical results and conclusions in higher education. References.';

  assert.equal(detectDocumentLanguage(idText), 'id');
  assert.equal(detectDocumentType(idText), 'academic_report');
  assert.equal(detectDocumentLanguage(enText), 'en');
  assert.equal(detectDocumentType(enText), 'academic_report');

  const idPrompt = buildWritingSystemPrompt({ language: 'id', documentType: 'academic_report' });
  assert.match(idPrompt, /ANTI-AI-SLOP/i);
  assert.match(idPrompt, /HUMANIZE-TEXT/i);
  assert.match(idPrompt, /PRESERVASI SEMANTIK/i);
  assert.match(idPrompt, /Dalam era perkembangan teknologi saat ini/i);

  const enPrompt = buildWritingSystemPrompt({ language: 'en', documentType: 'academic_report' });
  assert.match(enPrompt, /ANTI-AI-SLOP/i);
  assert.match(enPrompt, /ACADEMIC WRITER/i);
  assert.match(enPrompt, /SEMANTIC PRESERVATION/i);
});

test('Anti-AI-Slop detector catches generic Indonesian & English AI-slop expressions', () => {
  const idSlop = 'Dalam era perkembangan teknologi saat ini, tidak dapat dipungkiri bahwa AI sangat penting. Selain itu, pada dasarnya hal ini perlu diketahui bahwa sistem terus berkembang — secara keseluruhan.';
  const idHits = detectSlopPatterns(idSlop, 'id');
  assert.ok(idHits.some((h) => h.phrase.includes('dalam era perkembangan teknologi saat ini')));
  assert.ok(idHits.some((h) => h.phrase.includes('tidak dapat dipungkiri bahwa')));
  assert.ok(idHits.some((h) => h.phrase.includes('em-dash')));

  const enSlop = "In today's rapidly evolving landscape, it is important to note that this framework plays a pivotal role.";
  const enHits = detectSlopPatterns(enSlop, 'en');
  assert.ok(enHits.some((h) => h.phrase.includes("in today's rapidly evolving")));
  assert.ok(enHits.some((h) => h.phrase.includes('plays a pivotal role')));
});

test('Structured edit validator rejects invalid block_ids, protected blocks, and original_text mismatches', () => {
  const blocks = new Map([
    ['paragraph_0001', { block_id: 'paragraph_0001', text: 'Hasil pengujian mencapai 95,4% akurasi.', protected: false }],
    ['paragraph_0002', { block_id: 'paragraph_0002', text: 'Smith, J. (2020). Academic Writing.', protected: true }],
  ]);

  const { valid, errors } = validateStructuredEdits({
    edits: [
      { block_id: 'paragraph_9999', original_text: 'x', revised_text: 'y' },
      { block_id: 'paragraph_0002', original_text: 'Smith, J. (2020). Academic Writing.', revised_text: 'Changed' },
      { block_id: 'paragraph_0001', original_text: 'Wrong original', revised_text: 'y' },
      { block_id: 'paragraph_0001', original_text: 'Hasil pengujian mencapai 95,4% akurasi.', revised_text: 'Pengujian mencapai akurasi tinggi.' },
    ],
  }, blocks);

  assert.equal(errors.length, 3);
  assert.equal(valid.length, 1);
  // Changed number (95,4% dropped) must trigger needs_manual_review
  assert.equal(valid[0].needs_manual_review, true);
});

// ---- Originality & Similarity Engine Tests ----

test('Similarity engine: detects repeated sentences, repeated paragraphs, and honest scope note without external corpus', () => {
  const para = 'Sistem informasi manajemen rumah sakit membantu mempercepat proses pendaftaran pasien rawat jalan setiap hari.';
  const text = `${para}\n\nParagraf pembahasan yang berbeda tentang keamanan data medis di klinik daerah.\n\n${para}`;

  const report = analyzeSimilarity(text);
  assert.equal(report.corpus_compared, 'internal_only');
  assert.equal(report.corpus_similarity_percent, null);
  assert.match(report.scope_note, /Turnitin|iThenticate/i);
  assert.ok(report.findings.some((f) => f.similarity_method === 'repeated_sentence' || f.similarity_method === 'repeated_paragraph'));
});

test('Similarity engine: separates direct quotations, properly cited paraphrases, and unattributed source overlaps', () => {
  const ref = {
    title: 'Santoso (2022)',
    text: 'Pembelajaran mesin berbasis transformator mampu meningkatkan akurasi klasifikasi dokumen ilmiah berbahasa Indonesia hingga sembilan puluh persen pada korpus uji.',
  };

  const docText = [
    '"Pembelajaran mesin berbasis transformator mampu meningkatkan akurasi klasifikasi dokumen ilmiah berbahasa Indonesia hingga sembilan puluh persen pada korpus uji" (Santoso, 2022).',
    'Pembelajaran mesin berbasis transformator mampu meningkatkan akurasi klasifikasi dokumen ilmiah berbahasa Indonesia hingga sembilan puluh persen pada korpus uji.',
    'Dalam studi terbaru, arsitektur transformator mencatat akurasi klasifikasi dokumen ilmiah Indonesia mencapai sembilan puluh persen (Santoso, 2022).',
  ].join('\n\n');

  const report = analyzeSimilarity(docText, { referenceTexts: [ref] });
  assert.equal(report.corpus_compared, 'user_references');
  assert.ok(report.corpus_similarity_percent > 0);
  assert.ok(report.findings.some((f) => f.category === 'direct_quotation' && f.citation_status === 'properly_cited'));
  assert.ok(report.findings.some((f) => f.category === 'unattributed_overlap' && f.citation_status === 'missing_citation'));
});

// ---- Citation & Bibliography Validation Tests ----

test('Citation engine: detects APA 7th style, missing references, unused entries, and duplicate references', async () => {
  const doc = [
    'Pendahuluan ini merujuk pada temuan sebelumnya (Santoso & Wijaya, 2021) serta penelitian lanjutan oleh Rahman (2023).',
    '',
    'Daftar Pustaka',
    'Santoso, B., & Wijaya, A. (2021). Analisis Teks Akademik. Jurnal Linguistik, 10(2), 45-60. https://doi.org/10.1234/jl.2021.102',
    'Santoso, B., & Wijaya, A. (2021). Analisis Teks Akademik. Jurnal Linguistik, 10(2), 45-60. https://doi.org/10.1234/jl.2021.102',
    'Putri, D. (2019). Metode Penelitian Kualitatif. Penerbit Nusantara.',
  ].join('\n');

  const report = await validateCitations(doc, { verifyExternal: false });
  assert.equal(report.detected_style, 'APA 7th');
  assert.equal(report.bibliography_found, true);
  assert.equal(report.bibliography_protected, true);
  assert.equal(report.missing_references.length, 1);
  assert.match(report.missing_references[0].citation, /Rahman/);
  assert.equal(report.unused_references.length, 1);
  assert.match(report.unused_references[0].entry, /Putri/);
  assert.equal(report.duplicate_references.length, 1);
  assert.equal(report.doi_checks[0].status, 'unverified');
});

test('Citation engine: detects IEEE style and verifies DOIs via mocked Crossref', async () => {
  const doc = [
    'Arsitektur ini diusulkan pada penelitian sebelumnya [1] dan diperluas pada [2].',
    '',
    'References',
    '[1] A. Smith, "Neural Parsing," IEEE Access, 2022. doi:10.1109/valid.2022.001',
    '[2] B. Lee, "Broken Reference," IEEE Access, 2023. doi:10.1109/invalid.2023.999',
  ].join('\n');

  const mockFetch = async (url) => {
    if (url.includes('valid.2022.001')) {
      return { ok: true, status: 200, async json() { return { message: { title: ['Neural Parsing'] } }; } };
    }
    return { ok: false, status: 404, async json() { return {}; } };
  };

  const report = await validateCitations(doc, { verifyExternal: true, fetchImpl: mockFetch });
  assert.equal(report.detected_style, 'IEEE');
  assert.equal(report.missing_references.length, 0);
  assert.ok(['verified', 'partially_verified'].includes(report.doi_checks.find((d) => d.doi.includes('valid'))?.status));
  assert.equal(report.doi_checks.find((d) => d.doi.includes('invalid'))?.status, 'invalid_doi');
});

// ---- Turnitin-Style Per-Paragraph Audit & Calibration Tests ----

test('calibrateIssues recovers full-sentence and full-paragraph issues even when LLM start index drifts far past 60 chars', () => {
  const p1 = 'Paragraf pertama menjelaskan latar belakang penelitian sistem informasi akademik di perguruan tinggi secara ringkas dan jelas untuk pembaca umum.';
  const p2 = 'Paragraf kedua membahas metodologi penelitian yang digunakan dalam studi kasus ini secara rinci dengan melibatkan seratus responden mahasiswa aktif.';
  const p3 = 'Paragraf ketiga mengulang kembali pembahasan sistem informasi akademik yang sangat penting untuk meningkatkan kualitas layanan pendidikan tinggi.';
  const text = `${p1}\n\n${p2}\n\n${p3}`;

  const parsed = {
    issues: [
      {
        type: 'repetition',
        start: 10, // drifted by >250 chars from actual p3 offset!
        end: 150,
        text: p3,
        explanation: 'Paragraf 3 mengulang gagasan utama dari Paragraf 1.',
        suggestion: 'Hasil evaluasi menunjukkan peningkatan efisiensi layanan setelah penerapan sistem akademik.',
      },
      {
        type: 'uniform_structure',
        start: 5,
        end: 50,
        text: p2.replace(' ', '  '), // whitespace drift
        explanation: 'Struktur paragraf terlalu kaku.',
        suggestion: 'Studi kasus ini melibatkan seratus mahasiswa aktif untuk menguji metodologi yang diterapkan.',
      },
    ],
  };

  const calibrated = calibrateIssues(parsed, text);
  assert.equal(calibrated.issues[0].start, text.indexOf(p3));
  assert.equal(calibrated.issues[0].end, text.indexOf(p3) + p3.length);
  assert.equal(text.slice(calibrated.issues[0].start, calibrated.issues[0].end), p3);

  assert.equal(calibrated.issues[1].start, text.indexOf(p2));
  assert.equal(calibrated.issues[1].end, text.indexOf(p2) + p2.length);
  assert.equal(calibrated.issues[1].text, p2);
});

test('Writing prompts instruct thorough per-paragraph audit and sentence/paragraph-level coverage', () => {
  const sample = 'Paragraf pertama tentang penelitian sistem evaluasi pembelajaran daring.\n\nParagraf kedua tentang metode survei dan pengumpulan data kuantitatif.\n\nParagraf ketiga tentang hasil analisis statistik dan simpulan utama.';
  const sysId = buildWritingSystemPrompt({ language: 'id', documentType: 'academic_report' });
  const usrId = buildWritingUserPrompt(sample, { language: 'id', maxIssues: 20 });

  assert.match(sysId, /AUDIT MENDALAM PER PARAGRAF/i);
  assert.match(sysId, /paragraf penuh/i);
  assert.match(usrId, /3 paragraf terdeteksi/i);
  assert.match(usrId, /SETIAP paragraf/i);
});

test('Similarity engine detects near-duplicate internal paragraphs and merges consecutive matched sentences into Turnitin-style paragraph blocks', () => {
  const ref = {
    title: 'Wijaya (2023)',
    text: 'Penerapan kecerdasan buatan pada analisis dokumen akademik membantu dosen memeriksa konsistensi argumen secara cepat. Selain itu, pendekatan berbasis korpus terbuka mampu mengidentifikasi kemiripan teks pada tingkat kalimat maupun paragraf penuh secara transparan.',
  };

  const p1 = 'Penerapan kecerdasan buatan pada analisis dokumen akademik membantu dosen memeriksa konsistensi argumen secara cepat. Selain itu, pendekatan berbasis korpus terbuka mampu mengidentifikasi kemiripan teks pada tingkat kalimat maupun paragraf penuh secara transparan.';
  const p2 = 'Penggunaan metode evaluasi berbasis rubrik sangat membantu mahasiswa memahami kekurangan struktur tulisan mereka sebelum dikumpulkan kepada dosen pembimbing di akhir semester.';
  const p3 = 'Penggunaan metode evaluasi berbasis rubrik sangat membantu mahasiswa memahami kekurangan struktur tulisan mereka sebelum dikumpulkan kepada dosen penguji di akhir tahun ajaran.';
  const docText = `${p1}\n\n${p2}\n\n${p3}`;

  const report = analyzeSimilarity(docText, { referenceTexts: [ref] });
  assert.equal(report.paragraphs_checked, 3);
  assert.ok(report.flagged_paragraphs >= 2);

  // Consecutive matched sentences in Paragraph 1 merged into a single multi-sentence block with exact offsets
  const blockFinding = report.findings.find((f) => f.similarity_method === 'paragraph_block_similarity');
  assert.ok(blockFinding, 'Expected merged paragraph_block_similarity finding');
  assert.equal(blockFinding.matched_sentence_count, 2);
  assert.equal(blockFinding.paragraph_index, 1);
  assert.equal(docText.slice(blockFinding.start_pos, blockFinding.end_pos), p1);

  // Near-duplicate Paragraph 3 caught as paragraph_overlap with exact offsets
  const nearDup = report.findings.find((f) => f.similarity_method === 'paragraph_overlap');
  assert.ok(nearDup, 'Expected near-duplicate paragraph_overlap finding');
  assert.equal(nearDup.paragraph_index, 3);
  assert.equal(docText.slice(nearDup.start_pos, nearDup.end_pos), p3);
});

test('Similarity and stats exclude structural headings, cover titles, and table/figure captions while keeping body prose', async () => {
  const { isStructuralLine, computeStats } = await import('../src/services/stats.js');
  assert.equal(isStructuralLine('Tabel 1.1 Perbandingan Metode Evaluasi Usability'), true);
  assert.equal(isStructuralLine('Gambar 2.1 Alur Pengujian Pengguna Sistem'), true);
  assert.equal(isStructuralLine('LAPORAN PROYEK AKHIR'), true);
  assert.equal(isStructuralLine('BAB II TINJAUAN PUSTAKA'), true);
  assert.equal(isStructuralLine('1.2 Rumusan Masalah'), true);
  assert.equal(isStructuralLine('Tabel 1.1 menunjukkan bahwa skor pengujian meningkat signifikan pada iterasi kedua.'), false);

  const docWithTitles = [
    'LAPORAN PROYEK AKHIR',
    'PERANCANGAN DAN EVALUASI USABILITY',
    'Tabel 1.1 Perbandingan Metode Evaluasi Usability',
    'Gambar 2.1 Alur Pengujian Pengguna Sistem',
    '',
    'Tabel 1.1 menunjukkan bahwa skor pengujian meningkat signifikan pada iterasi kedua dengan dua puluh responden.',
    '',
    'Tabel 1.1 Perbandingan Metode Evaluasi Usability',
    'Gambar 2.1 Alur Pengujian Pengguna Sistem',
    'PERANCANGAN DAN EVALUASI USABILITY',
  ].join('\n');

  const sim = analyzeSimilarity(docWithTitles);
  assert.equal(sim.findings.length, 0, 'Repeated headings and table/figure captions must not be flagged as similarity');

  const st = computeStats(docWithTitles);
  const topWords = st.top_words.map((w) => w.word);
  assert.ok(!topWords.includes('laporan'), 'Cover title words should not pollute prose top_words');
});

test('KBBI/EYD V spelling checker catches non-standard Indonesian words while protecting quotes, captions, URLs, and bibliography', async () => {
  const { checkKbbiSpelling } = await import('../src/services/kbbiChecker.js');

  const sample = [
    'Tabel 1.1 Analisa Praktek Sistem',
    'Analisa data dilakukan untuk meningkatkan efektifitas dan kwalitas sistim informasi di https://analisa.example.com/praktek.',
    'Responden berkata "kami melakukan analisa praktek secara langsung" saat wawancara.',
    '',
    'Daftar Pustaka',
    'Sari, R. (2024). Analisa Praktek Lapangan.',
  ].join('\n');

  const bibStart = sample.indexOf('Daftar Pustaka');
  const hits = checkKbbiSpelling(sample, { language: 'id', bibliographyStart: bibStart });

  const pairs = hits.map((h) => `${h.snippet}->${h.suggestion}`);
  assert.deepEqual(pairs, [
    'Analisa->Analisis',
    'efektifitas->efektivitas',
    'kwalitas->kualitas',
    'sistim->sistem',
  ]);
  for (const h of hits) {
    assert.equal(sample.slice(h.start_pos, h.end_pos), h.snippet);
  }

  // English documents must not trigger Indonesian KBBI rules.
  assert.equal(checkKbbiSpelling('The survey results show clear trends.', { language: 'en' }).length, 0);
});

test('Citation engine verifies non-DOI bibliography entries online and reports formal unused-reference notes', async () => {
  const { validateCitations } = await import('../src/services/citations.js');
  const { isStructuralLine } = await import('../src/services/stats.js');

  assert.equal(isStructuralLine('Perancangan Sistem Informasi Akademik'), true);
  assert.equal(isStructuralLine('A. Latar Belakang Masalah'), true);
  assert.equal(isStructuralLine('II. Tinjauan Pustaka'), true);

  const docText = [
    'Evaluasi usability sangat penting bagi sistem informasi (Wijaya, 2023).',
    '',
    'Daftar Pustaka',
    'Wijaya, A. (2023). Evaluasi Usability Sistem Informasi Akademik. Jurnal Informatika.',
    'Santoso, B. (2021). Buku Referensi Tidak Dikutip dalam Naskah Ini. Penerbit Nusantara.',
  ].join('\n');

  const mockFetch = async (url) => {
    if (String(url).includes('api.crossref.org/works?query.bibliographic=')) {
      if (decodeURIComponent(String(url)).includes('Wijaya')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            message: {
              items: [{
                DOI: '10.1234/usability.2023',
                title: ['Evaluasi Usability Sistem Informasi Akademik'],
                author: [{ family: 'Wijaya' }],
                published: { 'date-parts': [[2023]] },
                URL: 'https://doi.org/10.1234/usability.2023',
              }],
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ message: { items: [] } }) };
    }
    if (String(url).includes('api.openalex.org/works?search=')) {
      return { ok: true, status: 200, json: async () => ({ results: [] }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const report = await validateCitations(docText, { verifyExternal: true, fetchImpl: mockFetch });
  assert.equal(report.bibliography_count, 2);
  assert.equal(report.verified_count, 1);
  assert.equal(report.verified_references.length, 1);
  assert.equal(report.verified_references[0].cited_in_text, true);
  assert.equal(report.verified_references[0].matched_doi, '10.1234/usability.2023');

  const unusedEntry = report.bibliography_verification.find((b) => !b.cited_in_text);
  assert.ok(unusedEntry, 'Unused bibliography entry must be listed');
  assert.equal(unusedEntry.verification_status, 'not_found');
  assert.match(unusedEntry.usage_note, /tidak ditemukan dikutip/i);
});

test('Citation engine merges wrapped PDF bibliography lines, matches (Juan et.al) / dkk. / multi-citations, and verifies entry URLs', async () => {
  const { validateCitations } = await import('../src/services/citations.js');

  const docText = [
    'Pendekatan user-centered design meningkatkan efektivitas antarmuka (Juan et.al).',
    'Temuan ini sejalan dengan penelitian sebelumnya (Sari dkk., 2022; Wijaya, 2023).',
    '',
    'Daftar Pustaka',
    'Juan, R., & Pratama, D. (2024). User-Centered Design pada Aplikasi Akademik.',
    'Jurnal Interaksi Manusia Komputer, Vol. 8, No. 2.',
    'https://journal.example.org/articles/ucd-akademik',
    'Sari, L., dkk. (2022). Evaluasi Antarmuka Web Mahasiswa. Jurnal Teknologi.',
    'Wijaya, A. (2023). Sistem Informasi Berbasis Usability. Penerbit Nusantara.',
  ].join('\n');

  const mockFetch = async (url) => {
    const u = String(url);
    if (u.includes('journal.example.org/articles/ucd-akademik')) {
      const html = '<html><head><title>User-Centered Design pada Aplikasi Akademik</title></head><body><p>Artikel oleh Juan dan Pratama membahas User-Centered Design pada Aplikasi Akademik secara komprehensif.</p></body></html>';
      return {
        ok: true,
        status: 200,
        url: u,
        headers: new Headers({ 'content-type': 'text/html' }),
        text: async () => html,
        arrayBuffer: async () => Buffer.from(html, 'utf8'),
      };
    }
    return { ok: true, status: 200, json: async () => ({ message: { items: [] }, results: [] }) };
  };

  const report = await validateCitations(docText, { verifyExternal: true, fetchImpl: mockFetch });
  assert.equal(report.bibliography_count, 3, 'Wrapped 3-line entry must be merged into 1 bibliography entry');
  assert.equal(report.unused_references.length, 0, 'All 3 cited entries including (Juan et.al) and (Sari dkk., 2022; Wijaya, 2023) must match');
  assert.equal(report.missing_references.length, 0);

  const juanEntry = report.bibliography_verification.find((b) => b.entry.startsWith('Juan'));
  assert.ok(juanEntry);
  assert.equal(juanEntry.cited_in_text, true);
  assert.equal(juanEntry.verification_status, 'verified');
  assert.equal(juanEntry.source_provider, 'url_check');
});
