import multer from 'multer';
import {
  documents,
  analyses,
  issues as issuesRepo,
  tokenTransactions,
} from '../repositories/index.js';
import { HttpError, asyncHandler } from '../middleware/errors.js';
import { AiError, analyzeWithProvider } from '../services/aiProvider.js';
import { rankIssues, validateAiIssues } from '../services/aiValidate.js';
import { computeStats, computeScores, countWords, isStructuralLine, CATEGORIES } from '../services/stats.js';
import { splitForAi, mapLimit } from '../services/chunk.js';
import {
  MIN_ANALYSIS_WORDS,
  AI_MAX_CHARS,
  MAX_UPLOAD_BYTES,
  calculateTokenCost,
  estimateTextAnalysis,
} from '../services/tokens.js';
import {
  detectDocumentLanguage,
  detectDocumentType,
  evaluateDocumentLanguagePolicy,
  resolveWritingProfile,
} from '../services/prompts/writingEngine.js';
import { analyzeSimilarity, fetchAccessibleExternalSources } from '../services/similarity.js';
import { validateCitations } from '../services/citations.js';
import { checkKbbiSpelling } from '../services/kbbiChecker.js';
import { inspectDocx } from '../services/docxEditor.js';
import { convertDocBufferToDocx } from '../services/docxToPdf.js';
import { inspectPdf } from '../services/pdfEditor.js';
import { processPdfWithOcr } from '../services/ocr.js';
import { saveOriginalUpload, saveOriginalUploadPersistent } from '../services/fileStore.js';

export { MIN_ANALYSIS_WORDS, AI_MAX_CHARS, MAX_UPLOAD_BYTES };
export const AI_MAX_ISSUES = 20; // per bagian
export const AI_MAX_TOTAL_ISSUES = 200;
export const AI_PARALLEL = 3;

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 6 },
});

export const uploadAnalysisFiles = upload.fields([
  { name: 'file', maxCount: 1 },
  { name: 'reference_files', maxCount: 5 },
]);

const inFlightIdempotency = new Set();

function hasZipMagic(buf) {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
}

function hasOleEncryptedMagic(buf) {
  return buf.length >= 4 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
}

function hasPdfMagic(buf) {
  return buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-';
}

function hasImageMagic(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return false;
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // GIF: GIF8
  if (buf.subarray(0, 4).toString('latin1') === 'GIF8') return true;
  // BMP: BM
  if (buf[0] === 0x42 && buf[1] === 0x4d) return true;
  // WebP: RIFF....WEBP
  if (buf.length >= 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return true;
  return false;
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|heic|heif|tiff?|svg)$/i;

export async function extractDocument(file) {
  const buf = file?.buffer;
  if (!Buffer.isBuffer(buf) || buf.length === 0) {
    throw new HttpError(400, 'File kosong atau tidak dapat dibaca.', { code: 'EMPTY_FILE' });
  }
  const name = (file.originalname || '').toLowerCase();
  const isImage = IMAGE_EXT_RE.test(name) || /^image\//i.test(file.mimetype || '') || hasImageMagic(buf);
  if (isImage) {
    throw new HttpError(
      415,
      'File berupa foto atau gambar teks tidak dapat dianalisis. Unggah dokumen berisi teks asli (.DOCX, .PDF teks, atau .TXT) atau salin teksnya ke editor.',
      { code: 'BAD_FILE_TYPE' },
    );
  }
  const isDocx = name.endsWith('.docx') || file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const isLegacyDoc = (name.endsWith('.doc') && !name.endsWith('.docx')) || file.mimetype === 'application/msword';
  const isPdf = name.endsWith('.pdf') || file.mimetype === 'application/pdf';
  const isTxt = name.endsWith('.txt') || file.mimetype === 'text/plain';
  if (isTxt) {
    // Tolak file biner yang menyamar sebagai .txt
    if (buf.includes(0x00)) {
      throw new HttpError(415, 'Isi file tidak valid untuk format TXT (terdeteksi data biner).', { code: 'INVALID_FILE_SIGNATURE' });
    }
    return { text: buf.toString('utf8'), ext: 'txt', metadata: { format: 'txt' } };
  }
  if (isLegacyDoc) {
    const converted = await convertDocBufferToDocx(buf);
    if (!converted.ok) {
      throw new HttpError(converted.code === 'DOC_CONVERTER_UNAVAILABLE' ? 503 : 400, converted.reason, { code: converted.code });
    }
    const inspected = await inspectDocx(converted.buffer);
    return {
      text: inspected.text || '',
      ext: 'docx',
      legacyDoc: true,
      convertedBuffer: converted.buffer,
      metadata: {
        ...inspected.metadata,
        original_format: 'doc',
        converted_from_legacy_doc: true,
        conversion_note: converted.conversion_note,
      },
    };
  }
  if (isDocx) {
    if (hasOleEncryptedMagic(buf)) {
      throw new HttpError(400, 'Dokumen DOCX terenkripsi / dilindungi kata sandi tidak dapat diproses. Hapus proteksi kata sandi terlebih dahulu.', { code: 'ENCRYPTED_DOCUMENT' });
    }
    if (!hasZipMagic(buf)) {
      throw new HttpError(415, 'File bukan dokumen DOCX yang valid (tanda tangan berkas tidak cocok).', { code: 'INVALID_FILE_SIGNATURE' });
    }
    try {
      const inspected = await inspectDocx(buf);
      return { text: inspected.text || '', ext: 'docx', metadata: inspected.metadata };
    } catch (err) {
      if (/path traversal|ZIP bomb|rasio kompresi|DOCTYPE|ENTITY|batas jumlah entri|bermakro VBA|relasi eksternal berbahaya/i.test(err?.message || '')) {
        throw new HttpError(400, err.message, { code: 'UNSAFE_DOCX_ARCHIVE' });
      }
      try {
        const { default: mammoth } = await import('mammoth');
        const { value } = await mammoth.extractRawText({ buffer: buf });
        return { text: value || '', ext: 'docx', metadata: { format: 'docx', fallback_extractor: 'mammoth' } };
      } catch {
        return { text: '', ext: 'docx', metadata: { format: 'docx' } };
      }
    }
  }
  if (isPdf) {
    if (!hasPdfMagic(buf)) {
      throw new HttpError(415, 'File bukan dokumen PDF yang valid (header %PDF- tidak ditemukan).', { code: 'INVALID_FILE_SIGNATURE' });
    }
    try {
      const inspected = await inspectPdf(buf);
      let finalText = inspected.text || '';
      let ocrReport = null;

      // Run OCR automatically only when the PDF does NOT already have sufficient native text
      // (avoids slow 30-60s Tesseract downloads when page 1 is just a cover image on a normal text PDF).
      const hasScannedImagePages = (inspected.pages || []).some((p) => p.is_scanned && p.image_count > 0);
      const nativeWordCount = countWords(finalText);
      const shouldRunAutoOcr = hasScannedImagePages
        && process.env.OCR_ENABLED !== 'false'
        && (nativeWordCount < MIN_ANALYSIS_WORDS || !process.env.VERCEL);
      if (shouldRunAutoOcr) {
        try {
          ocrReport = await processPdfWithOcr(file.buffer, inspected, {
            language: process.env.OCR_LANGUAGES || 'ind+eng',
          });
          if (ocrReport?.combined_text && countWords(ocrReport.combined_text) > nativeWordCount) {
            finalText = ocrReport.combined_text;
          }
        } catch (ocrErr) {
          console.warn('[extractDocument:pdf] OCR skipped/failed, keeping native text:', ocrErr?.message || ocrErr);
        }
      }

      return {
        text: finalText,
        ext: 'pdf',
        ocrReport,
        metadata: {
          format: 'pdf',
          page_count: inspected.page_count,
          page_dimensions: inspected.page_dimensions,
          has_text_layer: inspected.has_text_layer,
          is_scanned: inspected.is_scanned,
          is_mixed: inspected.is_mixed,
          scanned_pages: inspected.scanned_pages,
          has_subset_fonts: inspected.has_subset_fonts,
          has_embedded_fonts: inspected.has_embedded_fonts,
          editable_status: inspected.editable_status,
          recommendation: inspected.recommendation,
          ocr_applied: Boolean(ocrReport?.ocr_applied),
        },
      };
    } catch (err) {
      if (/skrip aktif|aksi berbahaya|melebihi batas aman maksimum/i.test(err?.message || '')) {
        throw new HttpError(400, err.message, { code: 'UNSAFE_PDF_DOCUMENT' });
      }
      console.error('[extractDocument:pdf] failed:', err?.message || err);
      return { text: '', ext: 'pdf', metadata: { format: 'pdf' } };
    }
  }
  throw new HttpError(415, 'Format file tidak didukung. Gunakan TXT, DOCX, atau PDF (maksimal 5 MB).', { code: 'BAD_FILE_TYPE' });
}

export async function extractText(file) {
  const out = await extractDocument(file);
  return out.text;
}

function parseReferenceTexts(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return [{ title: 'Referensi Pengguna', text: trimmed }];
    }
  }
  return [];
}

export function buildEvidenceBrief(stats, similarityReport = null) {
  const parts = [];
  for (const p of (stats.top_phrases || []).slice(0, 10)) parts.push(`frasa "${p.phrase}" muncul ${p.count}x`);
  for (const o of (stats.repeated_openings || []).slice(0, 6)) parts.push(`pembuka "${o.opening}" muncul ${o.count}x`);
  for (const w of (stats.top_words || []).filter((x) => !x.common && x.count > 2).slice(0, 8)) parts.push(`kata "${w.word}" muncul ${w.count}x`);
  const simFindings = (similarityReport?.findings || [])
    .filter((f) => f && f.category !== 'direct_quotation' && f.category !== 'properly_cited')
    .slice(0, 14);
  for (const f of simFindings) {
    const sample = String(f.original_passage || f.matching_phrase || '').replace(/\s+/g, ' ').trim().slice(0, 220);
    if (sample) {
      parts.push(`WAJIB-PARAFRASE-SIMILARITY [${f.similarity_method}] "${sample}" (${f.source_title || 'internal'})`);
    }
  }
  return parts.join('; ');
}

// POST /api/analysis/estimate - hitung jumlah kata dan biaya token di backend
// (termasuk ekstraksi teks dari DOCX/PDF) tanpa memotong saldo token.
export const estimateAnalysis = asyncHandler(async (req, res) => {
  let text = typeof req.body?.text === 'string' ? req.body.text : '';
  if (req.file) text = await extractText(req.file);
  text = (text || '').replace(/\r\n/g, '\n');

  if (req.file && !text.trim()) {
    const ext = String(req.file.originalname || '').toLowerCase();
    const msg = ext.endsWith('.docx') || ext.endsWith('.doc')
      ? 'Dokumen Word ini tidak mengandung teks yang bisa dibaca (kemungkinan hanya berisi foto/gambar teks). Unggah dokumen berisi teks asli atau salin teksnya ke editor.'
      : 'File tidak menghasilkan teks yang bisa dibaca (kemungkinan berisi foto/gambar teks atau hasil pindai). Unggah PDF berbasis teks asli, .DOCX, atau salin teksnya ke editor.';
    throw new HttpError(400, msg, { code: 'NO_TEXT' });
  }

  const summary = await tokenTransactions.summaryByUser(req.user.id);
  const estimate = estimateTextAnalysis(text, summary.balance);
  const languageCheck = text.trim() ? evaluateDocumentLanguagePolicy(text) : null;
  const canAnalyze = Boolean(estimate.can_analyze && (!languageCheck || languageCheck.allowed));
  const fileTitle = req.file ? String(req.file.originalname || '').replace(/\.[^.]+$/, '').trim().slice(0, 255) : '';

  res.json({
    ...estimate,
    can_analyze: canAnalyze,
    language_check: languageCheck,
    title: fileTitle || undefined,
    file_name: req.file ? req.file.originalname : null,
    extracted_text: req.file ? text : undefined,
  });
});

// POST /api/analysis - validasi teks, verifikasi & potong saldo token secara atomik,
// jalankan AI, dan kembalikan token otomatis jika analisis gagal sepenuhnya.
export const createAnalysis = asyncHandler(async (req, res) => {
  const mainFile = req.file || req.files?.file?.[0] || null;
  const referenceFiles = Array.isArray(req.files?.reference_files) ? req.files.reference_files : [];

  let text = typeof req.body?.text === 'string' ? req.body.text : '';
  let uploadedDoc = null;
  if (mainFile) {
    uploadedDoc = await extractDocument(mainFile);
    text = uploadedDoc.text;
  }
  text = (text || '').replace(/\r\n/g, '\n');

  if (!text.trim()) {
    const ext = String(mainFile?.originalname || '').toLowerCase();
    const emptyMsg = !mainFile
      ? 'Teks masih kosong.'
      : (ext.endsWith('.docx') || ext.endsWith('.doc')
        ? 'Dokumen Word ini tidak mengandung teks yang bisa dibaca (kemungkinan hanya berisi foto/gambar teks). Unggah dokumen berisi teks asli atau salin teksnya ke editor.'
        : 'File tidak menghasilkan teks yang bisa dibaca (kemungkinan berisi foto/gambar teks atau hasil pindai). Unggah PDF berbasis teks asli, .DOCX, atau salin teksnya ke editor.');
    throw new HttpError(400, emptyMsg, { code: 'NO_TEXT' });
  }
  const words = countWords(text);
  if (words < MIN_ANALYSIS_WORDS) {
    throw new HttpError(400, `Teks minimal ${MIN_ANALYSIS_WORDS} kata agar bisa dianalisis (saat ini ${words} kata).`, {
      code: 'TOO_SHORT',
      words,
      min_words: MIN_ANALYSIS_WORDS,
    });
  }
  if (text.length > AI_MAX_CHARS) {
    throw new HttpError(413, `Teks ${text.length.toLocaleString('id-ID')} karakter melebihi batas satu dokumen (${AI_MAX_CHARS.toLocaleString('id-ID')} karakter). Pecah menjadi beberapa dokumen.`, {
      code: 'TEXT_TOO_LARGE',
      limit: AI_MAX_CHARS,
      chars: text.length,
    });
  }
  if (req.body?.ai_consent !== true && req.body?.ai_consent !== 'true') {
    throw new HttpError(400, 'Persetujuan diperlukan: teks akan dikirim ke layanan AI yang dikonfigurasi server untuk dianalisis.', { code: 'AI_CONSENT_REQUIRED' });
  }

  // Enforce Indonesian-focus language policy BEFORE deducting tokens:
  // block full/overwhelmingly English (or non-Indonesian) documents while allowing
  // Indonesian documents with partial English (abstracts, technical terms, quotes, bibliography).
  const languageCheck = evaluateDocumentLanguagePolicy(text);
  if (!languageCheck.allowed) {
    throw new HttpError(422, languageCheck.reason, {
      code: 'UNSUPPORTED_LANGUAGE',
      primary_language: languageCheck.primary_language,
      english_ratio: languageCheck.english_ratio,
      indonesian_ratio: languageCheck.indonesian_ratio,
      english_sentences: languageCheck.english_sentences,
      indonesian_sentences: languageCheck.indonesian_sentences,
    });
  }

  const rawIdemKey = req.headers['idempotency-key'] || req.body?.idempotency_key || '';
  const idempotencyKey = String(rawIdemKey).trim().slice(0, 128) || null;
  const inFlightLockKey = idempotencyKey ? `${req.user.id}:${idempotencyKey}` : null;

  if (inFlightLockKey) {
    if (inFlightIdempotency.has(inFlightLockKey)) {
      throw new HttpError(409, 'Permintaan analisis dengan kunci idempotensi ini sedang diproses.', { code: 'DUPLICATE_IN_FLIGHT' });
    }
    const existingTx = await tokenTransactions.findByIdempotencyKey(req.user.id, idempotencyKey);
    if (existingTx && existingTx.reference_id) {
      const existingDoc = await documents.findById(existingTx.reference_id);
      if (existingDoc && existingDoc.user_id === req.user.id) {
        const existingAnalysis = await analyses.findLatestByDocument(existingDoc.id);
        const existingIssues = existingAnalysis ? await issuesRepo.listByAnalysis(existingAnalysis.id) : [];
        const summary = await tokenTransactions.summaryByUser(req.user.id);
        return res.status(200).json({
          idempotent_replay: true,
          document: {
            id: existingDoc.id,
            title: existingDoc.title,
            original_text: existingDoc.original_text,
            revised_text: existingDoc.revised_text,
            word_count: existingDoc.word_count,
            token_cost: existingDoc.token_cost || Math.abs(existingTx.amount),
            status: existingDoc.status,
            created_at: existingDoc.created_at,
            updated_at: existingDoc.updated_at,
            expires_at: existingDoc.expires_at,
          },
          analysis: existingAnalysis ? {
            id: existingAnalysis.id,
            stats: existingAnalysis.stats,
            locked: false,
            token_cost: existingAnalysis.token_cost || Math.abs(existingTx.amount),
            ai: {
              latencyMs: existingAnalysis.ai_latency_ms,
              status: existingAnalysis.ai_status,
            },
            categories: CATEGORIES,
            warnings: existingAnalysis.stats?.ai_warnings || [],
          } : null,
          issues: existingIssues,
          meta: {
            token_cost: existingDoc.token_cost || Math.abs(existingTx.amount),
            token_balance: summary.balance,
            shown: existingIssues.length,
            total_found: existingIssues.length,
          },
        });
      }
    }
    inFlightIdempotency.add(inFlightLockKey);
  }

  const fileTitle = mainFile ? String(mainFile.originalname || '').replace(/\.[^.]+$/, '').trim().slice(0, 255) : '';
  const title = String(req.body?.title || '').trim().slice(0, 255) || fileTitle || 'Dokumen tanpa judul';
  const tokenCost = calculateTokenCost(words);

  try {
    // Potong saldo secara atomik sebelum menjalankan AI.
    const deduction = await tokenTransactions.deduct({
      user_id: req.user.id,
      amount: tokenCost,
      description: `Analisis "${title}" (${words} kata)`,
      reference_type: 'analysis',
      reference_id: null,
      idempotency_key: idempotencyKey,
      meta: { title, word_count: words, token_cost: tokenCost },
    });

    if (!deduction.ok) {
      throw new HttpError(
        402,
        `Saldo token tidak mencukupi. Analisis ${words} kata membutuhkan ${tokenCost} token, sedangkan saldo Anda ${deduction.balance} token. Silakan isi token terlebih dahulu.`,
        {
          code: 'INSUFFICIENT_TOKENS',
          required: tokenCost,
          balance: deduction.balance,
          shortfall: Math.max(0, tokenCost - deduction.balance),
          word_count: words,
        },
      );
    }

    const txId = deduction.transaction?.id;
    let doc = null;
    try {
      const stats = computeStats(text);
      stats.scores = computeScores(text, stats);

      // Stage 2 & 3 & 5: Indonesian-focused language, writing-context detection (profile, tone, audience, purpose), citation validation, and similarity analysis
      const docLanguage = 'id';
      const profileInfo = resolveWritingProfile('auto', text);
      const docType = profileInfo.profile === 'academic' ? 'academic_report' : detectDocumentType(text);
      const inferredTone = profileInfo.tone || '';
      const inferredAudience = profileInfo.audience || '';
      const inferredPurpose = profileInfo.purpose || '';

      const explicitlyDisabled = process.env.ENABLE_EXTERNAL_VERIFICATION === 'false'
        || req.body?.verify_citations === false
        || req.body?.verify_citations === 'false';
      const explicitlyEnabled = req.body?.verify_citations === true
        || req.body?.verify_citations === 'true'
        || process.env.ENABLE_EXTERNAL_VERIFICATION === 'true';
      const verifyExternalCitations = explicitlyDisabled
        ? false
        : (explicitlyEnabled || process.env.NODE_ENV !== 'test');
      const citationReport = await validateCitations(text, {
        verifyExternal: verifyExternalCitations,
        footnotesText: uploadedDoc?.metadata?.footnotes_text || '',
        timeoutMs: 2500,
        maxBudgetMs: process.env.VERCEL ? 8500 : 12000,
      });
      const referenceTexts = parseReferenceTexts(req.body?.reference_texts);
      // Extract text from any user-uploaded reference source documents without modifying them
      for (const refFile of referenceFiles) {
        try {
          const extractedRef = await extractDocument(refFile);
          if (extractedRef?.text?.trim()) {
            referenceTexts.push({
              title: String(refFile.originalname || 'Dokumen Referensi').slice(0, 200),
              source_type: 'user_reference',
              accessibility_status: 'User-Provided Source',
              text: extractedRef.text,
            });
          }
        } catch {
          // Skip unreadable optional reference file without failing main analysis
        }
      }
      const externalSources = verifyExternalCitations
        ? await fetchAccessibleExternalSources(text, {
            citationSources: citationReport.accessible_sources || [],
            timeoutMs: 3200,
            maxBudgetMs: process.env.VERCEL ? 5500 : 7000,
            maxDocumentUrls: 4,
            maxOpenAlexWorks: 3,
          }).catch(() => [])
        : [];
      const similarityReport = analyzeSimilarity(text, {
        referenceTexts,
        externalSources,
        bibliographyStart: citationReport.bibliography_start,
      });

      // Integrasikan temuan korpus eksternal (bila ada) ke sinyal skor similarity agar angka
      // mencerminkan baik pengulangan internal maupun kecocokan terhadap sumber pembanding.
      if (stats.scores?.similarity && Number.isFinite(similarityReport.corpus_similarity_percent) && similarityReport.corpus_similarity_percent > 0) {
        const internalPct = Math.max(0, Math.min(100, Number(stats.scores.similarity.percent) || 0));
        const extPct = Math.max(0, Math.min(100, Number(similarityReport.corpus_similarity_percent) || 0));
        const combinedPct = Math.max(internalPct, Math.round(extPct * 0.65 + internalPct * 0.35));
        stats.scores.similarity = {
          ...stats.scores.similarity,
          percent: Math.min(100, combinedPct),
          signals: [
            {
              key: 'external_corpus_match',
              label: `Kecocokan sumber pembanding (${similarityReport.total_sources_compared} sumber)`,
              percent: extPct,
            },
            ...(stats.scores.similarity.signals || []),
          ],
        };
      }

      const evidence = buildEvidenceBrief(stats, similarityReport);
      const chunkChars = Number(process.env.AI_CHUNK_CHARS) || (process.env.VERCEL ? 2800 : undefined);
      const parallelLimit = Number(process.env.AI_PARALLEL) || (process.env.VERCEL ? 3 : AI_PARALLEL);
      const perChunkMaxIssues = Number(process.env.AI_CHUNK_MAX_ISSUES) || (process.env.VERCEL ? 10 : AI_MAX_ISSUES);
      const chunks = splitForAi(text, chunkChars);
      const startedAt = Date.now();
      // Pengaman batas waktu keras: pada Vercel (maxDuration 300 dtk), hentikan analisis di 265 dtk
      // agar blok catch sempat menjalankan auto-refund token ke database sebelum proses dimatikan paksa.
      const hardDeadlineMs = Number(process.env.ANALYSIS_DEADLINE_MS) || (process.env.VERCEL ? 265000 : 180000);

      let deadlineTimer = null;
      const runChunks = mapLimit(chunks, parallelLimit, async (chunk) => {
        try {
          const out = await analyzeWithProvider(chunk.text, {
            maxIssues: perChunkMaxIssues,
            evidence,
            language: docLanguage,
            documentType: docType,
            writingProfile: profileInfo.profile,
            tone: inferredTone,
            audience: inferredAudience,
            purpose: inferredPurpose,
          });
          return { chunk, ...out };
        } catch (err) {
          return { chunk, error: err };
        }
      });

      const results = await Promise.race([
        runChunks,
        new Promise((_, reject) => {
          deadlineTimer = setTimeout(() => {
            reject(new HttpError(
              504,
              'Analisis melewati batas waktu server. Token Anda telah dikembalikan penuh, silakan coba lagi.',
              { code: 'AI_TIMEOUT', retryable: true },
            ));
          }, hardDeadlineMs);
          deadlineTimer.unref?.();
        }),
      ]).finally(() => {
        if (deadlineTimer) clearTimeout(deadlineTimer);
      });

      const failures = results.filter((r) => r.error);
      if (failures.length === results.length) {
        const first = failures[0].error;
        if (first instanceof AiError) {
          throw new HttpError(first.status, first.message, { code: first.code, retryable: first.retryable });
        }
        throw first;
      }

      const warnings = [];
      const seen = new Set();
      const all = [];
      let providerMeta = null;
      let fallbackUsed = false;
      let primaryError = null;
      let preservationChecks = {
        meaning_preserved: true,
        citations_preserved: true,
        numbers_preserved: true,
        technical_terms_preserved: true,
      };

      for (const result of results) {
        if (result.error) {
          warnings.push(`${result.error.message || 'Satu bagian teks gagal dianalisis.'} Bagian lain tetap diperiksa.`);
          continue;
        }
        if (result.fallbackUsed) {
          fallbackUsed = true;
          primaryError ||= result.primaryError || null;
        }
        providerMeta ||= { provider: result.provider, model: result.model };
        const { valid, errors, preservation_checks } = validateAiIssues(result.parsed, result.chunk.text, { maxIssues: AI_MAX_ISSUES });
        if (preservation_checks) {
          preservationChecks = { ...preservationChecks, ...preservation_checks };
        }
        warnings.push(...errors.slice(0, 2));
        for (const issue of valid) {
          const start = issue.start_pos + result.chunk.offset;
          const end = issue.end_pos + result.chunk.offset;
          // Protect bibliography section from automated text edits
          const bibEnd = Number.isInteger(citationReport.bibliography_end) && citationReport.bibliography_end > citationReport.bibliography_start
            ? citationReport.bibliography_end
            : text.length;
          if (citationReport.bibliography_found && citationReport.bibliography_start >= 0 && start >= citationReport.bibliography_start && start < bibEnd) {
            continue;
          }
          // Protect direct quotations from automated text rewrites
          const insideDirectQuote = (citationReport.direct_quotations || []).some(
            (q) => start >= q.start_pos && end <= q.end_pos,
          );
          if (insideDirectQuote) {
            continue;
          }
          // Protect standalone full-English paragraphs (e.g., Abstract / foreign blocks) from Indonesian rewrites
          const insideProtectedEnglishParagraph = (languageCheck.english_paragraph_ranges || []).some(
            (r) => start < r.end && end > r.start,
          );
          if (insideProtectedEnglishParagraph) {
            continue;
          }
          // Skip structural lines (TOC, headings, subheadings, table/figure captions) unless the issue is a genuine typo/spelling fix
          const lineStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
          const lineEndIdx = text.indexOf('\n', end);
          const containingLine = text.slice(lineStart, lineEndIdx === -1 ? text.length : lineEndIdx);
          const isSpellingOrTypo = issue.source === 'kbbi_eyd'
            || (issue.category === 'formality' && /typo|salah ketik|ejaan|tidak baku|kbbi|eyd|penulisan kata/i.test(issue.explanation || ''));
          if ((isStructuralLine(issue.snippet) || isStructuralLine(containingLine)) && !isSpellingOrTypo) {
            continue;
          }
          const key = `${issue.category}:${start}:${end}`;
          if (seen.has(key)) continue;
          seen.add(key);
          if (text.slice(start, end) !== issue.snippet) {
            warnings.push('Satu saran dilewati karena posisinya tidak cocok dengan teks asli.');
            continue;
          }
          all.push({ ...issue, start_pos: start, end_pos: end });
        }
      }

      // Merge deterministic KBBI/EYD V spelling issues (zero AI cost) without duplicating overlapping AI spans.
      const kbbiIssues = checkKbbiSpelling(text, {
        language: docLanguage,
        bibliographyStart: citationReport.bibliography_found ? citationReport.bibliography_start : -1,
        excludedRanges: languageCheck.english_paragraph_ranges || [],
      });
      for (const ki of kbbiIssues) {
        const overlapsExisting = all.some((existing) => ki.start_pos < existing.end_pos && ki.end_pos > existing.start_pos);
        if (overlapsExisting) continue;
        if (text.slice(ki.start_pos, ki.end_pos) !== ki.snippet) continue;
        all.push(ki);
      }

      const ranked = rankIssues(all, text).slice(0, AI_MAX_TOTAL_ISSUES);
      const aiStatus = ranked.length === 0 ? 'empty' : (failures.length ? 'partial' : 'ok');
      const providerMetaSafe = {
        ...(providerMeta || { provider: 'tidak diketahui', model: 'tidak diketahui' }),
        fallback_used: fallbackUsed,
        primary_error: primaryError,
      };

      console.log(JSON.stringify({
        event: 'ai_analysis',
        user: req.user.id,
        provider: providerMetaSafe.provider,
        model: providerMetaSafe.model,
        fallback_used: fallbackUsed,
        latency_ms: Date.now() - startedAt,
        status: aiStatus,
        sections: chunks.length,
        failed_sections: failures.length,
        issues: ranked.length,
        token_cost: tokenCost,
      }));

      doc = await documents.create({
        user_id: req.user.id,
        title,
        original_text: text,
        word_count: stats.word_count,
        token_cost: tokenCost,
        file_name: mainFile ? String(mainFile.originalname || '').slice(0, 255) : null,
      });

      // Keep original uploaded file immutable for strict template preservation on download
      let originalFileStored = false;
      if (mainFile && uploadedDoc && (uploadedDoc.ext === 'docx' || uploadedDoc.ext === 'pdf')) {
        if (uploadedDoc.legacyDoc && uploadedDoc.convertedBuffer) {
          saveOriginalUpload(`${doc.id}-legacy`, {
            buffer: mainFile.buffer,
            ext: 'doc',
            originalName: mainFile.originalname,
          });
        }
        await saveOriginalUploadPersistent(doc.id, {
          userId: req.user.id,
          buffer: uploadedDoc.convertedBuffer || mainFile.buffer,
          ext: uploadedDoc.ext,
          originalName: mainFile.originalname,
        });
        originalFileStored = true;
      }

      const enrichedStats = {
        ...stats,
        document_language: docLanguage,
        language_policy: {
          primary_language: languageCheck.primary_language,
          indonesian_ratio: languageCheck.indonesian_ratio,
          english_ratio: languageCheck.english_ratio,
          indonesian_word_share: languageCheck.indonesian_word_share,
          english_word_share: languageCheck.english_word_share,
          is_partial_english: Boolean(languageCheck.is_partial_english),
          skipped_english_paragraphs: (languageCheck.english_paragraph_ranges || []).length,
          english_paragraph_ranges: (languageCheck.english_paragraph_ranges || []).slice(0, 30),
        },
        document_type: docType,
        writing_profile: profileInfo.profile,
        writing_profile_label: profileInfo.label,
        writing_mode_requested: 'auto',
        writing_profile_auto_detected: true,
        detected_purpose: inferredPurpose,
        inferred_audience: inferredAudience,
        inferred_tone: inferredTone,
        writing_profile_report_focus: profileInfo.report_focus,
        writing_profile_detection: {
          confidence: profileInfo.detection?.confidence || 'low',
          conservative_mode: Boolean(profileInfo.conservative_mode),
          uncertain: Boolean(profileInfo.detection?.uncertain),
          signals: profileInfo.detection?.signals || [],
        },
        document_metadata: uploadedDoc?.metadata || { format: 'text' },
        ocr_report: uploadedDoc?.ocrReport || null,
        original_file_preserved: originalFileStored,
        similarity_report: similarityReport,
        citation_report: citationReport,
        preservation_checks: preservationChecks,
        ai_fallback_used: fallbackUsed,
        ai_primary_error: primaryError,
        ai_sections: chunks.length,
        ai_warnings: [...(uploadedDoc?.ocrReport?.warnings || []), ...warnings].slice(0, 8),
      };

      const analysis = await analyses.create({
        document_id: doc.id,
        stats: enrichedStats,
        token_cost: tokenCost,
        idempotency_key: idempotencyKey,
        ai_provider: providerMetaSafe.provider,
        ai_model: providerMetaSafe.model,
        ai_latency_ms: Date.now() - startedAt,
        ai_status: aiStatus,
      });

      const stored = await issuesRepo.createMany(ranked.map((it) => ({
        analysis_id: analysis.id,
        category: it.category,
        start_pos: it.start_pos,
        end_pos: it.end_pos,
        snippet: it.snippet,
        explanation: it.explanation,
        suggestion: it.suggestion,
        needs_manual_review: it.needs_manual_review,
        review_reasons: it.review_reasons || [],
        evidence: it.evidence || null,
        decision: 'active',
      })));

      if (txId) {
        await tokenTransactions.updateReference(txId, {
          reference_id: doc.id,
          meta: { document_id: doc.id, analysis_id: analysis.id, word_count: stats.word_count, token_cost: tokenCost },
        });
      }

      res.status(201).json({
        document: {
          id: doc.id,
          title: doc.title,
          original_text: doc.original_text,
          revised_text: null,
          word_count: doc.word_count,
          token_cost: tokenCost,
          file_name: doc.file_name,
          status: doc.status,
          created_at: doc.created_at,
          updated_at: doc.updated_at,
          expires_at: doc.expires_at,
        },
        analysis: {
          id: analysis.id,
          stats: enrichedStats,
          locked: false,
          token_cost: tokenCost,
          ai: { latencyMs: Date.now() - startedAt, status: aiStatus, sections: chunks.length },
          categories: CATEGORIES,
          warnings: warnings.slice(0, 5),
        },
        issues: stored,
        meta: {
          token_cost: tokenCost,
          token_balance: deduction.balance,
          shown: stored.length,
          total_found: stored.length,
          sections: chunks.length,
          locked_note: null,
        },
      });
    } catch (err) {
      // Jika analisis gagal sepenuhnya sebelum dokumen disimpan, kembalikan token.
      if (!doc && !deduction.duplicate) {
        await tokenTransactions.refund({
          user_id: req.user.id,
          amount: tokenCost,
          description: `Pengembalian token: analisis "${title}" gagal diproses`,
          reference_type: 'analysis_refund',
          reference_id: txId || null,
          idempotency_key: txId ? `refund:${txId}` : null,
          meta: { reason: err.message, code: err.code || 'ANALYSIS_FAILED', word_count: words },
        }).catch((refundErr) => {
          console.error('[tokens] gagal mengembalikan token:', refundErr);
        });
      }
      throw err;
    }
  } finally {
    if (inFlightLockKey) inFlightIdempotency.delete(inFlightLockKey);
  }
});
