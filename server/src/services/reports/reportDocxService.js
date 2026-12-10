// Professional DOCX Analysis Report & RUNUT Verification Certificate Generator.
// Generates a structured, color-coded Word (.docx) analysis report with official RUNUT logo
// and scannable verification QR code certificate.
// Note: Revised user documents (/download) remain 100% watermark-free; only this separate
// Analysis Report carries the RUNUT verification certificate and QR code.
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  ImageRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  AlignmentType,
  VerticalAlign,
  HeadingLevel,
  ShadingType,
} from 'docx';
import {
  buildReportCertificate,
  renderRunutLogoPng,
  renderCertificateQrPng,
} from './certificateService.js';

const DOCX_HIGHLIGHT_MAP = {
  blue: { shading: 'DBEAFE', color: '1D4ED8' },
  red: { shading: 'FEE2E2', color: 'B91C1C' },
  orange: { shading: 'FFEDD5', color: 'C2410C' },
  yellow: { shading: 'FEF9C3', color: 'A16207' },
  green: { shading: 'DCFCE7', color: '15803D' },
  gray: { shading: 'F3F4F6', color: '4B5563' },
};

export async function generateAnalysisReportDocx(report) {
  const children = [];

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

  const logoPng = renderRunutLogoPng(192);
  const qrPng = await renderCertificateQrPng(verification.verification_url, 240);

  const h1 = (text) => new Paragraph({ text, heading: HeadingLevel.HEADING_1, spacing: { before: 220, after: 110 } });
  const h2 = (text) => new Paragraph({ text, heading: HeadingLevel.HEADING_2, spacing: { before: 200, after: 80 } });
  const kv = (label, value) => new Paragraph({
    spacing: { after: 60 },
    children: [
      new TextRun({ text: `${label}: `, bold: true, size: 20 }),
      new TextRun({ text: String(value ?? '-'), size: 20 }),
    ],
  });

  // 0. Official RUNUT Brand Header Table
  children.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 18, color: 'FF3000' },
      bottom: { style: BorderStyle.SINGLE, size: 12, color: '111111' },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 12, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 120, bottom: 120, left: 40, right: 80 },
            children: [
              new Paragraph({
                children: [
                  new ImageRun({
                    data: logoPng,
                    transformation: { width: 46, height: 46 },
                    type: 'png',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 58, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 120, bottom: 120, left: 40, right: 80 },
            children: [
              new Paragraph({
                spacing: { after: 20 },
                children: [new TextRun({ text: 'RUNUT', bold: true, size: 36, color: '111111' })],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: 'OFFICIAL ANALYSIS REPORT & VERIFICATION CERTIFICATE',
                    bold: true,
                    size: 15,
                    color: '555555',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 30, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            shading: { type: ShadingType.CLEAR, fill: '111111' },
            margins: { top: 100, bottom: 100, left: 120, right: 120 },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { after: 20 },
                children: [new TextRun({ text: 'VERIFIED BY RUNUT', bold: true, size: 16, color: 'FF5533' })],
              }),
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [new TextRun({ text: verification.certificate_id, bold: true, size: 18, color: 'FFFFFF' })],
              }),
            ],
          }),
        ],
      }),
    ],
  }));

  // 1. Cover & Document Info
  children.push(h1('Document Analysis Report'));
  children.push(new Paragraph({ children: [new TextRun({ text: report.document_info.title, bold: true, size: 28 })], spacing: { after: 140 } }));
  children.push(kv('Filename', report.document_info.filename));
  children.push(kv('Document Type', report.document_info.document_type));
  children.push(kv('Language', report.document_info.document_language));
  children.push(kv('Pages Analyzed', report.document_info.page_count));
  children.push(kv('Words Analyzed', report.document_info.word_count));
  children.push(kv('Paragraphs Analyzed', report.document_info.paragraph_count));
  children.push(kv('Analysis Date', report.document_info.analysis_date));

  // 1B. Verification Certificate Box with Scannable QR Code
  children.push(new Paragraph({ spacing: { before: 120, after: 40 }, children: [] }));
  children.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 12, color: '111111' },
      bottom: { style: BorderStyle.SINGLE, size: 12, color: '111111' },
      left: { style: BorderStyle.SINGLE, size: 24, color: 'FF3000' },
      right: { style: BorderStyle.SINGLE, size: 12, color: '111111' },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideVertical: { style: BorderStyle.SINGLE, size: 6, color: 'E5E7EB' },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 74, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            shading: { type: ShadingType.CLEAR, fill: 'FAFAFA' },
            margins: { top: 140, bottom: 140, left: 160, right: 140 },
            children: [
              new Paragraph({
                spacing: { after: 60 },
                children: [new TextRun({ text: 'SERTIFIKAT BUKTI PEMERIKSAAN RUNUT', bold: true, size: 20, color: 'FF3000' })],
              }),
              new Paragraph({
                spacing: { after: 40 },
                children: [
                  new TextRun({ text: 'Certificate ID: ', bold: true, size: 18 }),
                  new TextRun({ text: `${verification.certificate_id}   |   Status: ${verification.status}`, bold: true, size: 18, color: '111111' }),
                ],
              }),
              new Paragraph({
                spacing: { after: 40 },
                children: [
                  new TextRun({ text: 'Document Fingerprint (SHA-256): ', bold: true, size: 17 }),
                  new TextRun({ text: `${verification.document_sha256_short}...`, size: 17, color: '374151' }),
                ],
              }),
              new Paragraph({
                spacing: { after: 40 },
                children: [
                  new TextRun({
                    text: `Similarity: ${verification.similarity_percent}%   |   AI Indicators: ${verification.ai_indicator_percent}%   |   Revisions Applied: ${verification.revisions_applied}`,
                    bold: true,
                    size: 17,
                    color: '111111',
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 50 },
                children: [
                  new TextRun({
                    text: `Checked At: ${String(verification.checked_at).replace('T', ' ').replace('Z', ' UTC')}`,
                    size: 17,
                    color: '4B5563',
                  }),
                ],
              }),
              new Paragraph({
                spacing: { after: 40 },
                children: [new TextRun({ text: verification.statement, italics: true, size: 16, color: '4B5563' })],
              }),
              new Paragraph({
                children: [new TextRun({ text: `Verifikasi: ${verification.verification_url}`, size: 15, color: '1D4ED8' })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 26, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            shading: { type: ShadingType.CLEAR, fill: 'FFFFFF' },
            margins: { top: 120, bottom: 120, left: 100, right: 100 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 40 },
                children: [
                  new ImageRun({
                    data: qrPng,
                    transformation: { width: 106, height: 106 },
                    type: 'png',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: 'PINDAI VERIFIKASI', bold: true, size: 15, color: '111111' })],
              }),
            ],
          }),
        ],
      }),
    ],
  }));

  // 2. Color Legend
  children.push(h2('Highlight Color Legend'));
  for (const item of report.highlight_legend) {
    const style = DOCX_HIGHLIGHT_MAP[item.color] || DOCX_HIGHLIGHT_MAP.gray;
    children.push(new Paragraph({
      spacing: { after: 60 },
      shading: { type: ShadingType.CLEAR, fill: style.shading },
      children: [
        new TextRun({ text: `[${item.color.toUpperCase()}] ${item.label}: `, bold: true, color: style.color, size: 19 }),
        new TextRun({ text: item.description, size: 19 }),
      ],
    }));
  }

  // 3. Analysis Overview & Similarity Summary
  children.push(h2('Analysis Overview'));
  children.push(kv('AI-Style Writing Indicators', report.analysis_overview.ai_style_indicators_count));
  children.push(kv('Text Similarity Findings', report.analysis_overview.text_similarity_findings_count));
  children.push(kv('Citation Integrity Findings', report.analysis_overview.citation_integrity_findings_count));
  children.push(kv('Bibliography Entries', report.analysis_overview.bibliography_entries_count));
  children.push(kv('Writing Quality Issues', report.analysis_overview.writing_quality_issues_count));

  children.push(h2('Similarity Summary'));
  children.push(kv('Textual Similarity', report.similarity_overview.measurable ? `${report.similarity_overview.overall_similarity_percent}%` : 'Not calculated (no external corpus)'));
  if (report.similarity_overview.similarity_reduction_percent > 0) {
    children.push(kv(
      'Post-Revision Similarity',
      `${report.similarity_overview.after_revision_similarity_percent}% (reduced by ${report.similarity_overview.similarity_reduction_percent}% from ${report.similarity_overview.before_revision_similarity_percent}%)`,
    ));
  }
  children.push(kv('Matching Passages', report.similarity_overview.matching_passages));
  children.push(kv('Sources Compared', report.similarity_overview.sources_compared));
  children.push(kv('Method', report.similarity_overview.calculation_method));
  children.push(kv('Scope', report.similarity_overview.scope_note));

  // 4. AI-Style Writing Indicators
  children.push(h2('AI-Style Writing Indicators'));
  children.push(kv('Flagged Passages', report.ai_indicator_overview.flagged_passages));
  children.push(kv('Flagged Words', report.ai_indicator_overview.flagged_words));
  children.push(kv('Share of Analyzed Text', `${report.ai_indicator_overview.flagged_text_percent}%`));
  children.push(new Paragraph({
    spacing: { after: 100 },
    children: [new TextRun({ text: `Notice: ${report.ai_indicator_overview.disclaimer}`, italics: true, color: '1D4ED8', size: 19 })],
  }));

  // 5. Detailed Highlighted Passages
  children.push(h2(`Detailed Highlighted Passages (${report.findings.length})`));
  for (const f of report.findings) {
    const style = DOCX_HIGHLIGHT_MAP[f.highlight_color] || DOCX_HIGHLIGHT_MAP.gray;
    children.push(new Paragraph({
      spacing: { before: 120, after: 40 },
      children: [
        new TextRun({
          text: `${f.finding_id} | ${f.category} | ${f.highlight_color.toUpperCase()} | Page ${f.page} (${f.paragraph_id})`,
          bold: true,
          color: style.color,
          size: 19,
        }),
      ],
    }));
    children.push(new Paragraph({
      spacing: { after: 60 },
      shading: { type: ShadingType.CLEAR, fill: style.shading },
      children: [new TextRun({ text: f.original_text || '-', size: 20 })],
    }));
    children.push(kv('Reason', f.reason));
    if (f.matched_text) children.push(kv('Matched Source Text', f.matched_text));
    if (f.source?.title) children.push(kv('Source', `${f.source.title}${f.source.url ? ` (${f.source.url})` : ''}`));
    if (f.recommendation) children.push(kv('Recommendation', f.recommendation));
  }

  // 6. Citation & Bibliography Review
  children.push(h2('Citation Validation & Bibliography Review'));
  children.push(kv('Detected Style', report.citation_and_bibliography.detected_style));
  children.push(kv('Missing References', report.citation_and_bibliography.missing_references.length));
  children.push(kv('Unused References', report.citation_and_bibliography.unused_references.length));
  children.push(kv('Duplicate References', report.citation_and_bibliography.duplicate_references.length));
  children.push(kv('Metadata Mismatches', report.citation_and_bibliography.metadata_mismatches.length));

  // 7. Methodology & Limitations
  children.push(h2('Methodology & Verification Limitations'));
  for (const m of report.methodology) {
    children.push(new Paragraph({ children: [new TextRun({ text: `- ${m}`, size: 19 })], spacing: { after: 40 } }));
  }
  for (const l of report.limitations) {
    children.push(new Paragraph({ children: [new TextRun({ text: `- ${l}`, size: 19, italics: true })], spacing: { after: 40 } }));
  }

  const doc = new Document({
    title: `RUNUT Document Analysis Report - ${report.document_info.title}`,
    creator: 'RUNUT Verification Certificate Engine',
    sections: [{ children }],
  });

  return Packer.toBuffer(doc);
}
