// Professional Multi-Page PDF Analysis Report & RUNUT Verification Certificate Generator.
// Generates a structured academic analysis report with official RUNUT branding, scannable
// verification QR certificate, color-coded highlights, clickable source URLs, and pagination.
// Note: Revised user documents (/download) remain 100% watermark-free; only this separate
// Analysis Report carries the RUNUT verification certificate and QR code.
import { PDFDocument, StandardFonts, rgb, PDFName, PDFString } from 'pdf-lib';
import {
  buildReportCertificate,
  renderRunutLogoPng,
  renderCertificateQrPng,
} from './certificateService.js';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 48;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM = 54;

const COLOR_MAP = {
  blue: { accent: rgb(0.145, 0.388, 0.922), bg: rgb(0.859, 0.918, 0.996) },
  red: { accent: rgb(0.863, 0.149, 0.149), bg: rgb(0.996, 0.886, 0.886) },
  orange: { accent: rgb(0.918, 0.345, 0.047), bg: rgb(1.0, 0.929, 0.835) },
  yellow: { accent: rgb(0.792, 0.541, 0.016), bg: rgb(0.996, 0.976, 0.765) },
  green: { accent: rgb(0.086, 0.639, 0.290), bg: rgb(0.863, 0.988, 0.906) },
  gray: { accent: rgb(0.420, 0.447, 0.502), bg: rgb(0.953, 0.957, 0.965) },
};

const clean = (s) => String(s ?? '')
  .replace(/[\u2018\u2019]/g, "'")
  .replace(/[\u201c\u201d]/g, '"')
  .replace(/[\u2013\u2014]/g, '-')
  .replace(/\u2026/g, '...')
  .replace(/[^\x09\x0A\x20-\xFF]/g, '?');

function wrapLines(text, font, size, maxWidth) {
  const out = [];
  for (const raw of clean(text).split('\n')) {
    const words = raw.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let line = '';
    for (let w of words) {
      while (font.widthOfTextAtSize(w, size) > maxWidth) {
        if (line) { out.push(line); line = ''; }
        let cut = w.length;
        while (cut > 1 && font.widthOfTextAtSize(w.slice(0, cut), size) > maxWidth) cut -= 1;
        out.push(w.slice(0, cut));
        w = w.slice(cut);
      }
      if (!line) line = w;
      else if (font.widthOfTextAtSize(`${line} ${w}`, size) <= maxWidth) line += ` ${w}`;
      else { out.push(line); line = w; }
    }
    if (line) out.push(line);
  }
  return out;
}

function addLinkAnnotation(pdfDoc, page, rect, url) {
  try {
    const linkAnnot = pdfDoc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: rect,
      Border: [0, 0, 0],
      A: {
        Type: 'Action',
        S: 'URI',
        URI: PDFString.of(url),
      },
    });
    const ref = pdfDoc.context.register(linkAnnot);
    const existing = page.node.lookup(PDFName.of('Annots'));
    if (existing && typeof existing.push === 'function') {
      existing.push(ref);
    } else {
      page.node.set(PDFName.of('Annots'), pdfDoc.context.obj([ref]));
    }
  } catch {
    // Ignore annotation errors on unusual URLs
  }
}

export async function generateAnalysisReportPdf(report, { annotatedOriginalPdfBuffer = null } = {}) {
  const doc = await PDFDocument.create();
  doc.setTitle(clean(`RUNUT Document Analysis Report - ${report.document_info.title}`));
  doc.setCreator('RUNUT Verification Certificate Engine');

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const verification = report.verification || buildReportCertificate({
    documentId: report.document_info?.document_id || '',
    title: report.document_info?.title || 'Document',
    wordCount: report.document_info?.word_count || 0,
    similarityPercent: report.similarity_overview?.overall_similarity_percent ?? 0,
    aiPercent: report.ai_indicator_overview?.flagged_text_percent ?? 0,
    appliedCount: report.writing_quality_summary?.applied_count || 0,
    totalIssues: report.writing_quality_summary?.total_issues || 0,
    checkedAt: report.document_info?.analysis_date,
  });

  const [logoImg, qrImg] = await Promise.all([
    doc.embedPng(renderRunutLogoPng(192)),
    renderCertificateQrPng(verification.verification_url, 240).then((buf) => doc.embedPng(buf)),
  ]);

  const reportPages = [];
  let page = doc.addPage([PAGE_W, PAGE_H]);
  reportPages.push(page);
  let y = PAGE_H - MARGIN;

  const ensureSpace = (needed) => {
    if (y - needed < BOTTOM) {
      page = doc.addPage([PAGE_W, PAGE_H]);
      reportPages.push(page);
      y = PAGE_H - MARGIN;
    }
  };

  const drawHeading = (title) => {
    ensureSpace(34);
    y -= 10;
    page.drawRectangle({ x: MARGIN, y: y - 4, width: CONTENT_W, height: 1.5, color: rgb(0.1, 0.1, 0.1) });
    page.drawText(clean(title), { x: MARGIN, y: y + 4, size: 12, font: bold, color: rgb(0.08, 0.08, 0.08) });
    y -= 18;
  };

  const drawParagraph = (text, { size = 9.5, font = regular, color = rgb(0.15, 0.15, 0.15), indent = 0, lead = 14 } = {}) => {
    const lines = wrapLines(text, font, size, CONTENT_W - indent);
    for (const line of lines) {
      ensureSpace(lead + 4);
      if (line) {
        page.drawText(line, { x: MARGIN + indent, y, size, font, color });
      }
      y -= lead;
    }
  };

  const drawKeyValueRows = (rows) => {
    for (const [k, v] of rows) {
      ensureSpace(16);
      page.drawText(clean(`${k}:`), { x: MARGIN, y, size: 9.5, font: bold, color: rgb(0.15, 0.15, 0.15) });
      const valLines = wrapLines(String(v ?? '-'), regular, 9.5, CONTENT_W - 155);
      for (let i = 0; i < valLines.length; i++) {
        if (i > 0) ensureSpace(14);
        page.drawText(valLines[i], { x: MARGIN + 155, y, size: 9.5, font: regular, color: rgb(0.2, 0.2, 0.2) });
        if (i < valLines.length - 1) y -= 13;
      }
      y -= 15;
    }
  };

  // ---- Official RUNUT Header Bar (Swiss Editorial Style) ----
  page.drawRectangle({ x: MARGIN, y: PAGE_H - 36, width: CONTENT_W, height: 4, color: rgb(1, 0.188, 0) });
  page.drawImage(logoImg, { x: MARGIN, y: PAGE_H - 86, width: 38, height: 38 });
  page.drawText('RUNUT', { x: MARGIN + 48, y: PAGE_H - 64, size: 20, font: bold, color: rgb(0.05, 0.05, 0.05) });
  page.drawText('OFFICIAL ANALYSIS REPORT & VERIFICATION CERTIFICATE', {
    x: MARGIN + 48,
    y: PAGE_H - 79,
    size: 7.5,
    font: bold,
    color: rgb(0.35, 0.35, 0.35),
  });

  // Right-aligned verification badge
  const badgeW = 152;
  const badgeX = PAGE_W - MARGIN - badgeW;
  page.drawRectangle({ x: badgeX, y: PAGE_H - 84, width: badgeW, height: 34, color: rgb(0.07, 0.07, 0.07) });
  page.drawRectangle({ x: badgeX, y: PAGE_H - 84, width: 4, height: 34, color: rgb(1, 0.188, 0) });
  page.drawText('VERIFIED BY RUNUT', { x: badgeX + 11, y: PAGE_H - 64, size: 7.5, font: bold, color: rgb(1, 0.35, 0.2) });
  page.drawText(clean(verification.certificate_id), { x: badgeX + 11, y: PAGE_H - 76, size: 8.5, font: bold, color: rgb(1, 1, 1) });

  page.drawRectangle({ x: MARGIN, y: PAGE_H - 96, width: CONTENT_W, height: 1.5, color: rgb(0.08, 0.08, 0.08) });

  y = PAGE_H - 122;
  page.drawText('DOCUMENT ANALYSIS REPORT', { x: MARGIN, y, size: 17, font: bold, color: rgb(0.07, 0.07, 0.07) });
  y -= 22;
  drawParagraph(report.document_info.title, { size: 12.5, font: bold, color: rgb(0.2, 0.2, 0.2), lead: 17 });
  y -= 8;
  drawKeyValueRows([
    ['Filename', report.document_info.filename],
    ['Document Type', report.document_info.document_type],
    ['Language', report.document_info.document_language],
    ['Pages Analyzed', report.document_info.page_count],
    ['Words Analyzed', report.document_info.word_count],
    ['Paragraphs Analyzed', report.document_info.paragraph_count],
    ['Analysis Date', String(report.document_info.analysis_date).slice(0, 19).replace('T', ' ')],
    ['Analysis Status', report.document_info.analysis_status],
  ]);

  // ---- Official Verification Certificate Box with Scannable QR Code ----
  const certH = 118;
  ensureSpace(certH + 14);
  y -= 4;
  const certBottomY = y - certH;
  page.drawRectangle({
    x: MARGIN,
    y: certBottomY,
    width: CONTENT_W,
    height: certH,
    color: rgb(0.975, 0.975, 0.975),
    borderColor: rgb(0.08, 0.08, 0.08),
    borderWidth: 1.5,
  });
  page.drawRectangle({ x: MARGIN, y: certBottomY, width: 4, height: certH, color: rgb(1, 0.188, 0) });

  // QR Code panel on the right
  const qrSize = 84;
  const qrBoxX = MARGIN + CONTENT_W - qrSize - 16;
  const qrBoxY = certBottomY + 22;
  page.drawRectangle({
    x: qrBoxX - 3,
    y: qrBoxY - 3,
    width: qrSize + 6,
    height: qrSize + 6,
    color: rgb(1, 1, 1),
    borderColor: rgb(0.82, 0.82, 0.82),
    borderWidth: 0.75,
  });
  page.drawImage(qrImg, { x: qrBoxX, y: qrBoxY, width: qrSize, height: qrSize });
  addLinkAnnotation(doc, page, [qrBoxX, qrBoxY, qrBoxX + qrSize, qrBoxY + qrSize], verification.verification_url);
  page.drawText('PINDAI VERIFIKASI', {
    x: qrBoxX + 4,
    y: certBottomY + 9,
    size: 7,
    font: bold,
    color: rgb(0.15, 0.15, 0.15),
  });

  // Certificate details on the left
  const certTextX = MARGIN + 14;
  const certTextMaxW = CONTENT_W - qrSize - 44;
  let cy = certBottomY + certH - 18;
  page.drawText('SERTIFIKAT BUKTI PEMERIKSAAN RUNUT', {
    x: certTextX,
    y: cy,
    size: 9.5,
    font: bold,
    color: rgb(1, 0.188, 0),
  });
  cy -= 14;
  page.drawText(clean(`Certificate ID: ${verification.certificate_id}   |   Status: ${verification.status}`), {
    x: certTextX,
    y: cy,
    size: 8.5,
    font: bold,
    color: rgb(0.08, 0.08, 0.08),
  });
  cy -= 13;
  page.drawText(clean(`Document Fingerprint (SHA-256): ${verification.document_sha256_short}...`), {
    x: certTextX,
    y: cy,
    size: 8,
    font: regular,
    color: rgb(0.22, 0.22, 0.22),
  });
  cy -= 13;
  page.drawText(clean(
    `Similarity: ${verification.similarity_percent}%   |   AI Indicators: ${verification.ai_indicator_percent}%   |   Revisions Applied: ${verification.revisions_applied}`,
  ), {
    x: certTextX,
    y: cy,
    size: 8,
    font: bold,
    color: rgb(0.12, 0.12, 0.12),
  });
  cy -= 13;
  page.drawText(clean(`Checked At: ${String(verification.checked_at).replace('T', ' ').replace('Z', ' UTC')}`), {
    x: certTextX,
    y: cy,
    size: 8,
    font: regular,
    color: rgb(0.25, 0.25, 0.25),
  });
  cy -= 13;
  const stmtLines = wrapLines(verification.statement, regular, 7.5, certTextMaxW).slice(0, 2);
  for (const sl of stmtLines) {
    page.drawText(sl, { x: certTextX, y: cy, size: 7.5, font: regular, color: rgb(0.32, 0.32, 0.32) });
    cy -= 10;
  }
  const rawUrlDisplay = clean(`Verifikasi: ${verification.verification_url}`);
  const urlDisplay = rawUrlDisplay.length > 72 ? `${rawUrlDisplay.slice(0, 69)}...` : rawUrlDisplay;
  page.drawText(urlDisplay, { x: certTextX, y: certBottomY + 9, size: 7.2, font: regular, color: rgb(0.145, 0.388, 0.922) });
  addLinkAnnotation(doc, page, [certTextX, certBottomY + 6, certTextX + certTextMaxW, certBottomY + 18], verification.verification_url);

  y = certBottomY - 12;

  // Color Legend on Cover Page
  drawHeading('Highlight Color Legend');
  for (const item of report.highlight_legend) {
    const palette = COLOR_MAP[item.color] || COLOR_MAP.gray;
    ensureSpace(26);
    page.drawRectangle({ x: MARGIN, y: y - 4, width: 12, height: 12, color: palette.accent });
    page.drawText(clean(item.label), { x: MARGIN + 18, y: y - 1, size: 9.5, font: bold, color: rgb(0.1, 0.1, 0.1) });
    y -= 13;
    drawParagraph(item.description, { size: 8.5, indent: 18, color: rgb(0.3, 0.3, 0.3), lead: 12 });
    y -= 4;
  }

  page = doc.addPage([PAGE_W, PAGE_H]);
  reportPages.push(page);
  y = PAGE_H - MARGIN;

  drawHeading('1. Analysis Overview');
  drawKeyValueRows([
    ['AI-Style Writing Indicators', report.analysis_overview.ai_style_indicators_count],
    ['Text Similarity Findings', report.analysis_overview.text_similarity_findings_count],
    ['Citation Integrity Findings', report.analysis_overview.citation_integrity_findings_count],
    ['Bibliography Entries', report.analysis_overview.bibliography_entries_count],
    ['Repeated Passages', report.analysis_overview.repeated_passages_count],
    ['Writing Quality Issues', report.analysis_overview.writing_quality_issues_count],
  ]);

  drawHeading('2. Similarity Summary');
  const simRows = [
    ['Textual Similarity (%)', report.similarity_overview.measurable ? `${report.similarity_overview.overall_similarity_percent}%` : 'Not calculated (no external corpus)'],
    ...(report.similarity_overview.similarity_reduction_percent > 0
      ? [[
          'Post-Revision Similarity',
          `${report.similarity_overview.after_revision_similarity_percent}% (reduced by ${report.similarity_overview.similarity_reduction_percent}% from ${report.similarity_overview.before_revision_similarity_percent}%)`,
        ]]
      : []),
    ['Matching Passages', report.similarity_overview.matching_passages],
    ['Exact Matches', report.similarity_overview.exact_matches],
    ['Close Textual Matches', report.similarity_overview.close_textual_matches],
    ['Potential Patchwriting', report.similarity_overview.potential_patchwriting],
    ['Properly Cited Matches', report.similarity_overview.properly_cited_matches],
    ['Sources Compared', report.similarity_overview.sources_compared],
    ['Full-Text Accessible Sources', report.similarity_overview.full_text_accessible_sources],
    ['Metadata-Only Sources', report.similarity_overview.metadata_only_sources],
    ['User-Provided References', report.similarity_overview.user_provided_references],
  ];
  drawKeyValueRows(simRows);
  drawParagraph(`Method: ${report.similarity_overview.calculation_method}`, { size: 8.5, color: rgb(0.3, 0.3, 0.3), lead: 12 });
  drawParagraph(`Scope: ${report.similarity_overview.scope_note}`, { size: 8.5, color: rgb(0.3, 0.3, 0.3), lead: 12 });

  drawHeading('3. AI-Style Writing Indicator Overview');
  drawKeyValueRows([
    ['Flagged Passages', report.ai_indicator_overview.flagged_passages],
    ['Flagged Words', report.ai_indicator_overview.flagged_words],
    ['Share of Analyzed Text', `${report.ai_indicator_overview.flagged_text_percent}%`],
    ['Indicator Categories', report.ai_indicator_overview.categories.join(', ') || 'None'],
    ['Observed Severity', report.ai_indicator_overview.severity],
  ]);
  drawParagraph(`Important Notice: ${report.ai_indicator_overview.disclaimer}`, { size: 8.5, font: bold, color: rgb(0.145, 0.388, 0.922), lead: 12 });

  // Embed the full annotated original PDF template pages right after the opening summary
  // so reviewers can inspect highlights directly in the original layout before the breakdown.
  if (Buffer.isBuffer(annotatedOriginalPdfBuffer) && annotatedOriginalPdfBuffer.length > 0) {
    try {
      const origPdf = await PDFDocument.load(new Uint8Array(annotatedOriginalPdfBuffer), { ignoreEncryption: true });
      const copied = await doc.copyPages(origPdf, origPdf.getPageIndices());
      for (const p of copied) {
        doc.addPage(p);
      }
      page = doc.addPage([PAGE_W, PAGE_H]);
      reportPages.push(page);
      y = PAGE_H - MARGIN;
    } catch {
      // Fall back to summary-only report if the source PDF cannot be merged.
    }
  }

  drawHeading(`4. Detailed Highlighted Passages (${report.findings.length})`);
  if (!report.findings.length) {
    drawParagraph('No flagged passages were identified in this analysis.', { size: 9.5 });
  }
  for (const f of report.findings) {
    const palette = COLOR_MAP[f.highlight_color] || COLOR_MAP.gray;
    const rawSnippet = String(f.original_text || '');
    const boundedSnippet = rawSnippet.length > 1200 ? `${rawSnippet.slice(0, 1197)}...` : rawSnippet;
    const origLines = wrapLines(boundedSnippet, regular, 9, CONTENT_W - 20).slice(0, 32);
    const boxH = Math.max(20, origLines.length * 12 + 10);
    ensureSpace(boxH + 62);

    // Header line with Finding ID, Category, Page, Paragraph
    page.drawRectangle({ x: MARGIN, y: y - 3, width: 8, height: 10, color: palette.accent });
    page.drawText(
      clean(`${f.finding_id} | ${f.category} | Color: ${f.highlight_color.toUpperCase()} | Page ${f.page} (${f.paragraph_id}) | Severity: ${f.severity}`),
      { x: MARGIN + 12, y: y - 1, size: 8.5, font: bold, color: palette.accent },
    );
    y -= 15;

    // Color-shaded passage box
    page.drawRectangle({ x: MARGIN + 4, y: y - boxH + 10, width: CONTENT_W - 4, height: boxH, color: palette.bg });
    page.drawRectangle({ x: MARGIN + 4, y: y - boxH + 10, width: 3, height: boxH, color: palette.accent });
    let ty = y;
    for (const line of origLines) {
      page.drawText(line, { x: MARGIN + 12, y: ty, size: 9, font: regular, color: rgb(0.08, 0.08, 0.08) });
      ty -= 12;
    }
    y = y - boxH + 2;

    drawParagraph(`Reason: ${f.reason}`, { size: 8.5, indent: 8, lead: 12 });
    if (f.matched_text) {
      drawParagraph(`Matched Source Text: ${String(f.matched_text).slice(0, 280)}`, { size: 8.5, indent: 8, color: rgb(0.3, 0.3, 0.3), lead: 12 });
    }
    if (f.source?.title) {
      drawParagraph(`Source: ${f.source.title} (${f.source.access_status || 'unknown'})`, { size: 8.5, indent: 8, font: bold, lead: 12 });
    }
    if (f.source?.url) {
      ensureSpace(14);
      const urlText = clean(`URL: ${f.source.url}`);
      page.drawText(urlText.slice(0, 95), { x: MARGIN + 8, y, size: 8.5, font: regular, color: rgb(0.145, 0.388, 0.922) });
      addLinkAnnotation(doc, page, [MARGIN + 8, y - 2, MARGIN + CONTENT_W - 8, y + 10], f.source.url);
      y -= 13;
    }
    if (f.recommendation) {
      drawParagraph(`Recommendation: ${f.recommendation}`, { size: 8.5, indent: 8, color: rgb(0.2, 0.2, 0.2), lead: 12 });
    }
    y -= 6;
  }

  drawHeading(`5. Comparison Sources (${report.sources_compared.length})`);
  if (!report.sources_compared.length) {
    drawParagraph('No external sources matched document passages.', { size: 9 });
  } else {
    for (const s of report.sources_compared) {
      drawParagraph(`- ${s.title}${s.author ? ` | ${s.author}` : ''}${s.year ? ` (${s.year})` : ''} | Status: ${s.access_status || 'unknown'} | Matches: ${s.match_count}`, { size: 8.5, font: bold, lead: 13 });
      if (s.url) {
        ensureSpace(14);
        page.drawText(clean(`  ${s.url}`).slice(0, 95), { x: MARGIN + 8, y, size: 8, font: regular, color: rgb(0.145, 0.388, 0.922) });
        addLinkAnnotation(doc, page, [MARGIN + 8, y - 2, MARGIN + CONTENT_W - 8, y + 10], s.url);
        y -= 12;
      }
    }
  }

  drawHeading('6. Citation Validation & Bibliography Review');
  drawKeyValueRows([
    ['Detected Citation Style', report.citation_and_bibliography.detected_style],
    ['In-Text Citations', report.citation_and_bibliography.in_text_count],
    ['Bibliography Entries', report.citation_and_bibliography.bibliography_count],
    ['Verified Online References', report.citation_and_bibliography.verified_count ?? 0],
    ['Missing References', report.citation_and_bibliography.missing_references.length],
    ['Unused Bibliography Entries', report.citation_and_bibliography.unused_references.length],
    ['Duplicate References', report.citation_and_bibliography.duplicate_references.length],
    ['Metadata Mismatches', report.citation_and_bibliography.metadata_mismatches.length],
  ]);

  const bibList = report.citation_and_bibliography.bibliography_verification || [];
  if (bibList.length > 0) {
    y -= 4;
    for (const item of bibList.slice(0, 40)) {
      const statusTag = item.verification_status === 'verified'
        ? 'VERIFIED'
        : (item.verification_status === 'partially_verified'
          ? 'PARTIALLY VERIFIED'
          : (item.verification_status === 'not_found' ? 'NOT FOUND' : String(item.verification_status || 'UNVERIFIED').toUpperCase()));
      const usageTag = item.cited_in_text ? 'Cited in text' : 'Not cited in text';
      drawParagraph(`[#${item.index}] ${statusTag} | ${usageTag}: ${String(item.entry || '').slice(0, 220)}`, { size: 8.5, font: bold, lead: 12 });
      if (!item.cited_in_text && item.usage_note) {
        drawParagraph(`Note: ${item.usage_note}`, { size: 8, indent: 10, color: rgb(0.55, 0.3, 0.05), lead: 11 });
      }
      if (item.verification_note) {
        drawParagraph(item.verification_note, { size: 8, indent: 10, color: rgb(0.3, 0.3, 0.3), lead: 11 });
      }
      if (item.matched_url) {
        ensureSpace(13);
        page.drawText(clean(`  ${item.matched_url}`).slice(0, 95), { x: MARGIN + 10, y, size: 8, font: regular, color: rgb(0.145, 0.388, 0.922) });
        addLinkAnnotation(doc, page, [MARGIN + 10, y - 2, MARGIN + CONTENT_W - 10, y + 10], item.matched_url);
        y -= 12;
      }
    }
  }

  drawHeading('7. Writing Quality Recommendations');
  drawKeyValueRows([
    ['Total Writing Findings', report.writing_quality_summary.total_issues],
    ['Applied / Rejected / Pending', `${report.writing_quality_summary.applied_count} / ${report.writing_quality_summary.rejected_count} / ${report.writing_quality_summary.pending_count}`],
  ]);

  drawHeading('8. Analysis Methodology & Verification Limitations');
  for (const m of report.methodology) drawParagraph(`- ${m}`, { size: 8.5, lead: 12 });
  y -= 4;
  for (const l of report.limitations) drawParagraph(`- ${l}`, { size: 8.5, color: rgb(0.3, 0.3, 0.3), lead: 12 });

  // Number & stamp only generated report pages so embedded original template pages keep their own footers.
  const totalPages = doc.getPageCount();
  const allPages = doc.getPages();
  for (let i = 0; i < allPages.length; i++) {
    if (!reportPages.includes(allPages[i])) continue;
    allPages[i].drawText(clean(`RUNUT Verification Certificate  |  ID: ${verification.certificate_id}`), {
      x: MARGIN,
      y: 26,
      size: 7.5,
      font: regular,
      color: rgb(0.45, 0.45, 0.45),
    });
    allPages[i].drawText(`${i + 1} / ${totalPages}`, {
      x: PAGE_W - MARGIN - 34,
      y: 26,
      size: 8,
      font: regular,
      color: rgb(0.45, 0.45, 0.45),
    });
  }

  return Buffer.from(await doc.save({ useObjectStreams: false }));
}
