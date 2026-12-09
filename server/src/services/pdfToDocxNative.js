// Zero-dependency-overhead, layout-aware PDF -> DOCX converter built directly on
// pdfjs-dist + docx (already bundled in Vercel serverless).
// Preserves paper size, margins, paragraph grouping, alignment, indentation,
// font family/size, bold/italic runs, and page breaks without requiring external servers.
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as pdfjsWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  AlignmentType,
  PageBreak,
} from 'docx';

if (!globalThis.pdfjsWorker && pdfjsWorker) {
  globalThis.pdfjsWorker = pdfjsWorker;
}

const PT_TO_TWIP = 20;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function detectFontFamily(fontName = '', styleFontFamily = '') {
  const combined = `${fontName} ${styleFontFamily}`.toLowerCase();
  if (/courier|mono|consolas|menlo|dejavusansmono/i.test(combined)) return 'Courier New';
  if (/arial|helvetica|calibri|sans|inter|roboto|segoe|tahoma|verdana/i.test(combined)) return 'Calibri';
  if (/georgia|garamond|cambria|palatino|times|serif/i.test(combined)) return 'Times New Roman';
  return 'Times New Roman';
}

function isBoldFont(fontName = '') {
  return /bold|black|heavy|demi|semibold|extrabold/i.test(String(fontName));
}

function isItalicFont(fontName = '') {
  return /italic|oblique|slant/i.test(String(fontName));
}

function buildPageLines(items, styles, pageHeight) {
  const normalized = [];
  for (const item of items) {
    if (!item || typeof item.str !== 'string') continue;
    if (!item.str.length && !item.hasEOL) continue;
    const t = item.transform || [12, 0, 0, 12, 0, 0];
    const fontSize = clamp(Math.hypot(t[0], t[1]) || Math.abs(t[3]) || 11, 6, 48);
    const x = Number(t[4]) || 0;
    const yFromTop = pageHeight - (Number(t[5]) || 0);
    const width = Math.max(0, Number(item.width) || 0);
    const fontName = String(item.fontName || '');
    const styleFamily = styles?.[fontName]?.fontFamily || '';
    normalized.push({
      str: item.str,
      x,
      y: yFromTop,
      width,
      right: x + width,
      fontSize,
      fontName,
      fontFamily: detectFontFamily(fontName, styleFamily),
      bold: isBoldFont(fontName),
      italic: isItalicFont(fontName),
      hasEOL: Boolean(item.hasEOL),
    });
  }

  // Group into visual lines by vertical proximity
  normalized.sort((a, b) => (Math.abs(a.y - b.y) <= 2 ? a.x - b.x : a.y - b.y));
  const lines = [];
  for (const seg of normalized) {
    const lastLine = lines[lines.length - 1];
    const yTol = Math.max(2.5, seg.fontSize * 0.45);
    if (lastLine && Math.abs(lastLine.y - seg.y) <= yTol) {
      lastLine.segments.push(seg);
      lastLine.x = Math.min(lastLine.x, seg.x);
      lastLine.right = Math.max(lastLine.right, seg.right);
      lastLine.fontSize = Math.max(lastLine.fontSize, seg.fontSize);
    } else {
      lines.push({
        y: seg.y,
        x: seg.x,
        right: seg.right,
        fontSize: seg.fontSize,
        segments: [seg],
      });
    }
  }

  // Sort segments left-to-right within each line and insert space when horizontal gap indicates word break
  return lines
    .map((line) => {
      line.segments.sort((a, b) => a.x - b.x);
      const runs = [];
      let prevRight = null;
      for (const seg of line.segments) {
        if (!seg.str) continue;
        let text = seg.str;
        if (prevRight !== null && seg.x - prevRight > Math.max(1.5, seg.fontSize * 0.18)) {
          const prevText = runs.length ? runs[runs.length - 1].text : '';
          if (prevText && !/\s$/.test(prevText) && !/^\s/.test(text)) {
            text = ' ' + text;
          }
        }
        prevRight = seg.right;
        const prevRun = runs[runs.length - 1];
        if (
          prevRun
          && prevRun.bold === seg.bold
          && prevRun.italic === seg.italic
          && prevRun.fontFamily === seg.fontFamily
          && Math.abs(prevRun.fontSize - seg.fontSize) < 0.5
        ) {
          prevRun.text += text;
        } else {
          runs.push({
            text,
            bold: seg.bold,
            italic: seg.italic,
            fontFamily: seg.fontFamily,
            fontSize: seg.fontSize,
          });
        }
      }
      const fullText = runs.map((r) => r.text).join('').replace(/\s+/g, ' ').trim();
      return {
        y: line.y,
        x: line.x,
        right: line.right,
        width: Math.max(0, line.right - line.x),
        fontSize: line.fontSize,
        runs,
        text: fullText,
      };
    })
    .filter((l) => l.text.length > 0);
}

function detectAlignment(line, leftMargin, rightEdge) {
  const contentWidth = Math.max(100, rightEdge - leftMargin);
  const leftGap = line.x - leftMargin;
  const rightGap = rightEdge - line.right;

  if (line.width < contentWidth * 0.82 && leftGap > 18 && rightGap > 18 && Math.abs(leftGap - rightGap) <= 22) {
    return AlignmentType.CENTER;
  }
  if (line.width < contentWidth * 0.55 && leftGap > contentWidth * 0.35 && rightGap <= 18) {
    return AlignmentType.RIGHT;
  }
  if (line.width >= contentWidth * 0.9 && leftGap <= 42) {
    return AlignmentType.JUSTIFIED;
  }
  return AlignmentType.LEFT;
}

function groupLinesIntoParagraphs(lines, leftMargin, rightEdge) {
  const paragraphs = [];
  const contentWidth = Math.max(100, rightEdge - leftMargin);

  for (const line of lines) {
    const alignment = detectAlignment(line, leftMargin, rightEdge);
    const prev = paragraphs[paragraphs.length - 1];

    const isHeadingLike = line.fontSize >= 13.5 || (line.runs.length === 1 && line.runs[0].bold && line.width < contentWidth * 0.75);
    const isListLike = /^(\d+[.)]|[a-z][.)]|[-•▪◦])\s+/i.test(line.text);

    let shouldMerge = false;
    if (prev && !isHeadingLike && !isListLike && !prev.isHeadingLike) {
      const gapY = line.y - prev.lastY;
      const maxLineGap = Math.max(line.fontSize, prev.fontSize) * 1.7;
      const sameFontScale = Math.abs(line.fontSize - prev.fontSize) <= 1.2;
      const prevNotCentered = prev.alignment !== AlignmentType.CENTER && prev.alignment !== AlignmentType.RIGHT;
      const currNotCentered = alignment !== AlignmentType.CENTER && alignment !== AlignmentType.RIGHT;
      const prevFilledEnough = prev.lastWidth >= contentWidth * 0.62;
      const noNewIndent = (line.x - leftMargin) <= 18;
      if (gapY > 0 && gapY <= maxLineGap && sameFontScale && prevNotCentered && currNotCentered && prevFilledEnough && noNewIndent) {
        shouldMerge = true;
      }
    }

    if (shouldMerge) {
      // Append space before joining wrapped line
      const lastRun = prev.runs[prev.runs.length - 1];
      const firstNew = line.runs[0];
      if (lastRun && firstNew && !/\s$/.test(lastRun.text) && !/^\s/.test(firstNew.text)) {
        if (lastRun.text.endsWith('-') && lastRun.text.length > 2) {
          lastRun.text = lastRun.text.slice(0, -1);
        } else {
          lastRun.text += ' ';
        }
      }
      prev.runs.push(...line.runs);
      prev.lastY = line.y;
      prev.lastWidth = line.width;
      if (alignment === AlignmentType.JUSTIFIED) prev.alignment = AlignmentType.JUSTIFIED;
    } else {
      const firstLineIndentPt = alignment === AlignmentType.LEFT && (line.x - leftMargin) > 14 && (line.x - leftMargin) < 60
        ? (line.x - leftMargin)
        : 0;
      const spaceBeforePt = prev ? clamp(line.y - prev.lastY - line.fontSize, 0, 24) : 0;
      paragraphs.push({
        runs: line.runs.map((r) => ({ ...r })),
        alignment,
        fontSize: line.fontSize,
        firstLineIndentPt,
        spaceBeforePt,
        lastY: line.y,
        lastWidth: line.width,
        isHeadingLike,
      });
    }
  }

  return paragraphs;
}

function applyIssueEditsToRuns(runs, issueEdits) {
  if (!Array.isArray(issueEdits) || !issueEdits.length) return { runs, applied: 0 };
  const fullText = runs.map((r) => r.text).join('');
  let updatedText = fullText;
  let applied = 0;

  for (const edit of issueEdits) {
    const snippet = String(edit?.snippet || '');
    const suggestion = String(edit?.suggestion || '');
    if (!snippet || !suggestion || snippet === suggestion) continue;
    if (updatedText.includes(snippet)) {
      updatedText = updatedText.replace(snippet, suggestion);
      applied += 1;
    }
  }

  if (applied === 0) return { runs, applied: 0 };

  // Preserve primary run styling of the paragraph when text was edited
  const baseRun = runs[0] || { bold: false, italic: false, fontFamily: 'Times New Roman', fontSize: 11 };
  return {
    runs: [{ ...baseRun, text: updatedText }],
    applied,
  };
}

export async function convertPdfToDocxNative(pdfBuffer, { issueEdits = [], title = '' } = {}) {
  if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.length < 5 || pdfBuffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
    return { ok: false, code: 'INVALID_PDF_INPUT', reason: 'Berkas PDF tidak valid.' };
  }

  let pdfDoc;
  try {
    pdfDoc = await pdfjsLib.getDocument({
      data: new Uint8Array(pdfBuffer),
      useSystemFonts: true,
      disableFontFace: true,
      isEvalSupported: false,
    }).promise;
  } catch (err) {
    return { ok: false, code: 'PDF_PARSE_FAILED', reason: `Gagal membaca PDF: ${err?.message || 'error'}` };
  }

  const pageCount = pdfDoc.numPages;
  if (!pageCount) {
    return { ok: false, code: 'EMPTY_PDF', reason: 'PDF tidak memiliki halaman.' };
  }

  let firstPageWidth = 595.28; // A4 default
  let firstPageHeight = 841.89;
  const pageLeftMargins = [];
  const pageRightMargins = [];
  const pageTopMargins = [];
  const pageBottomMargins = [];
  const children = [];
  let totalParagraphs = 0;
  let totalApplied = 0;

  for (let p = 1; p <= pageCount; p += 1) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: 1.0 });
    if (p === 1) {
      firstPageWidth = viewport.width || firstPageWidth;
      firstPageHeight = viewport.height || firstPageHeight;
    }

    const tc = await page.getTextContent();
    const lines = buildPageLines(tc.items || [], tc.styles || {}, viewport.height);

    const minX = lines.length ? Math.min(...lines.map((l) => l.x)) : 72;
    const maxRight = lines.length ? Math.max(...lines.map((l) => l.right)) : (viewport.width - 72);
    const minY = lines.length ? Math.min(...lines.map((l) => l.y - l.fontSize)) : 72;
    const maxY = lines.length ? Math.max(...lines.map((l) => l.y)) : (viewport.height - 72);

    const leftMargin = clamp(minX, 36, 120);
    const rightMargin = clamp(viewport.width - maxRight, 36, 120);
    const topMargin = clamp(minY, 36, 120);
    const bottomMargin = clamp(viewport.height - maxY, 36, 120);

    pageLeftMargins.push(leftMargin);
    pageRightMargins.push(rightMargin);
    pageTopMargins.push(topMargin);
    pageBottomMargins.push(bottomMargin);

    const paragraphs = groupLinesIntoParagraphs(lines, leftMargin, viewport.width - rightMargin);
    for (const para of paragraphs) {
      const edited = applyIssueEditsToRuns(para.runs, issueEdits);
      totalApplied += edited.applied;
      totalParagraphs += 1;

      children.push(
        new Paragraph({
          alignment: para.alignment,
          indent: para.firstLineIndentPt > 0 ? { firstLine: Math.round(para.firstLineIndentPt * PT_TO_TWIP) } : undefined,
          spacing: {
            before: Math.round(para.spaceBeforePt * PT_TO_TWIP),
            after: 100,
            line: 276, // 1.15 line spacing
          },
          children: edited.runs.map(
            (r) => new TextRun({
              text: r.text,
              bold: r.bold,
              italics: r.italic,
              font: r.fontFamily,
              size: Math.round(clamp(r.fontSize, 8, 48) * 2), // OOXML half-points
            }),
          ),
        }),
      );
    }

    if (p < pageCount) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }
  }

  if (children.length === 0) {
    return {
      ok: false,
      code: 'SCANNED_OR_EMPTY_PDF',
      reason: 'PDF tidak memiliki lapisan teks yang dapat dikonversi ke DOCX (kemungkinan hasil scan gambar).',
    };
  }

  const avg = (arr, fallback) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : fallback);

  const doc = new Document({
    title: title || undefined,
    sections: [
      {
        properties: {
          page: {
            size: {
              width: Math.round(firstPageWidth * PT_TO_TWIP),
              height: Math.round(firstPageHeight * PT_TO_TWIP),
            },
            margin: {
              top: Math.round(avg(pageTopMargins, 72) * PT_TO_TWIP),
              bottom: Math.round(avg(pageBottomMargins, 72) * PT_TO_TWIP),
              left: Math.round(avg(pageLeftMargins, 72) * PT_TO_TWIP),
              right: Math.round(avg(pageRightMargins, 72) * PT_TO_TWIP),
            },
          },
        },
        children,
      },
    ],
  });

  const outBuffer = await Packer.toBuffer(doc);
  return {
    ok: true,
    buffer: Buffer.from(outBuffer),
    page_count: pageCount,
    paragraph_count: totalParagraphs,
    applied_count: totalApplied,
    engine: 'native-pdfjs-docx',
  };
}
