// Optional Annotated Copy Generator for Original DOCX and PDF Documents.
// Creates a separate annotated working copy with color-coded highlights while
// preserving original formatting, layout, tables, images, headers, and footers,
// and NEVER modifying the original uploaded file.
import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { inspectPdf } from '../pdfEditor.js';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

const DOCX_HIGHLIGHT_VAL = {
  blue: 'cyan',
  red: 'red',
  orange: 'darkYellow',
  yellow: 'yellow',
  green: 'green',
  gray: 'lightGray',
};

const PDF_HIGHLIGHT_RGB = {
  blue: rgb(0.145, 0.388, 0.922),
  red: rgb(0.863, 0.149, 0.149),
  orange: rgb(0.918, 0.345, 0.047),
  yellow: rgb(0.95, 0.78, 0.05),
  green: rgb(0.086, 0.639, 0.290),
  gray: rgb(0.55, 0.58, 0.62),
};

export async function annotateOriginalDocx(originalBuffer, findings = []) {
  const zip = await JSZip.loadAsync(originalBuffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    return { ok: false, reason: 'Invalid DOCX archive: word/document.xml not found.' };
  }

  const xmlStr = await docFile.async('string');
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlStr, 'application/xml');
  const paragraphs = doc.getElementsByTagNameNS(W_NS, 'p');

  let annotatedCount = 0;

  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i];
    const tNodes = p.getElementsByTagNameNS(W_NS, 't');
    let pText = '';
    for (let j = 0; j < tNodes.length; j++) pText += tNodes[j].textContent || '';
    const lowerP = pText.toLowerCase();
    if (!lowerP.trim()) continue;

    const match = findings.find((f) => {
      const needle = String(f.original_text || '').trim().toLowerCase().slice(0, 60);
      return needle.length >= 6 && lowerP.includes(needle);
    });
    if (!match) continue;

    const hlVal = DOCX_HIGHLIGHT_VAL[match.highlight_color] || 'yellow';
    const runs = p.getElementsByTagNameNS(W_NS, 'r');
    for (let rIdx = 0; rIdx < runs.length; rIdx++) {
      const r = runs[rIdx];
      let rPr = r.getElementsByTagNameNS(W_NS, 'rPr')[0];
      if (!rPr) {
        rPr = doc.createElementNS(W_NS, 'w:rPr');
        r.insertBefore(rPr, r.firstChild);
      }
      if (!rPr.getElementsByTagNameNS(W_NS, 'highlight').length) {
        const hl = doc.createElementNS(W_NS, 'w:highlight');
        hl.setAttribute('w:val', hlVal);
        rPr.appendChild(hl);
      }
    }
    annotatedCount += 1;
  }

  const serializer = new XMLSerializer();
  zip.file('word/document.xml', serializer.serializeToString(doc));
  const outBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });

  return {
    ok: true,
    format: 'docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    annotated_count: annotatedCount,
    buffer: outBuf,
  };
}

export async function annotateOriginalPdf(originalBuffer, findings = []) {
  if (!Buffer.isBuffer(originalBuffer) || originalBuffer.length === 0) {
    return { ok: false, reason: 'Berkas PDF kosong atau tidak valid.' };
  }

  let inspection;
  try {
    inspection = await inspectPdf(originalBuffer);
  } catch (err) {
    return {
      ok: false,
      reason: err?.message || 'Gagal membaca struktur PDF asli untuk anotasi.',
    };
  }

  if (inspection.is_scanned && !inspection.regions.length) {
    return {
      ok: false,
      reason: 'PDF hasil pindai tidak memiliki koordinat teks native untuk anotasi highlight; gunakan Laporan Analisis PDF terpisah.',
    };
  }

  let pdfDoc;
  try {
    pdfDoc = await PDFDocument.load(new Uint8Array(originalBuffer), { ignoreEncryption: true });
  } catch (err) {
    return {
      ok: false,
      reason: err?.message || 'PDF asli tidak dapat dibuka untuk penandaan highlight.',
    };
  }

  const badgeFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pages = pdfDoc.getPages();
  let annotatedCount = 0;

  const normalizeWs = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

  for (const f of findings) {
    const rawNeedle = normalizeWs(f.original_text);
    const needle = rawNeedle.slice(0, 60);
    if (needle.length < 5) continue;

    // Match multi-line passages across regions when possible, falling back to paragraph bbox.
    const matchedRegions = inspection.regions.filter((r) => {
      const rText = normalizeWs(r.text);
      return rText.includes(needle) || (rawNeedle.length >= 24 && rText.length >= 16 && rawNeedle.includes(rText));
    });
    const targets = matchedRegions.length
      ? matchedRegions
      : [inspection.paragraphs.find((p) => normalizeWs(p.text).includes(needle))].filter(Boolean);

    if (!targets.length) continue;

    const color = PDF_HIGHLIGHT_RGB[f.highlight_color] || PDF_HIGHLIGHT_RGB.yellow;
    for (let tIdx = 0; tIdx < targets.length; tIdx++) {
      const region = targets[tIdx];
      const pdfPage = pages[region.page - 1];
      if (!pdfPage || !region.bbox) continue;

      const { width: pageW, height: pageH } = pdfPage.getSize();
      const bx = Number.isFinite(region.bbox.x) ? region.bbox.x : 0;
      const by = Number.isFinite(region.bbox.y) ? region.bbox.y : 0;
      const bw = Number.isFinite(region.bbox.width) ? Math.max(4, region.bbox.width) : 20;
      const bh = Number.isFinite(region.bbox.height) ? Math.max(8, region.bbox.height) : 12;

      pdfPage.drawRectangle({
        x: Math.max(0, bx - 1),
        y: Math.max(0, by - 2),
        width: Math.min(pageW, bw + 2),
        height: Math.min(pageH, bh + 4),
        color,
        opacity: 0.24,
      });

      // Place a compact finding ID tag on the first highlighted line for cross-referencing with the report.
      if (tIdx === 0 && f.finding_id) {
        const label = String(f.finding_id).replace(/[^\x20-\x7E]/g, '');
        if (label) {
          const tagW = badgeFont.widthOfTextAtSize(label, 6.5) + 6;
          const tagX = Math.max(4, Math.min(pageW - tagW - 6, bx + bw + 4));
          const tagY = Math.max(4, Math.min(pageH - 12, by + bh - 8));
          pdfPage.drawRectangle({ x: tagX, y: tagY - 1.5, width: tagW, height: 9.5, color });
          pdfPage.drawText(label, { x: tagX + 3, y: tagY + 1, size: 6.5, font: badgeFont, color: rgb(1, 1, 1) });
        }
      }
    }
    annotatedCount += 1;
  }

  const outBuf = Buffer.from(await pdfDoc.save({ useObjectStreams: false }));
  return {
    ok: true,
    format: 'pdf',
    mime: 'application/pdf',
    annotated_count: annotatedCount,
    buffer: outBuf,
  };
}
