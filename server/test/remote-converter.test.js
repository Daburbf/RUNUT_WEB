import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { callRemoteConverter, isRemoteConverterConfigured } from '../src/services/remoteConverter.js';
import { convertPdfBufferToDocx } from '../src/services/pdfToDocxWorkflow.js';
import { convertDocxBufferToPdf } from '../src/services/docxToPdf.js';
import { getDocumentProcessingCapabilities } from '../src/services/documentProcessor.js';
import { convertPdfToDocxNative } from '../src/services/pdfToDocxNative.js';
import { inspectDocx } from '../src/services/docxEditor.js';

async function makeMinimalDocxBuffer(text = 'Halo dunia') {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
  );
  return zip.generateAsync({ type: 'nodebuffer' });
}

async function makeMinimalPdfBuffer() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  page.drawText('Halo dunia', { x: 50, y: 780, size: 12 });
  return Buffer.from(await doc.save());
}

test('callRemoteConverter sends secret header and returns binary buffer', async () => {
  const fakeOut = Buffer.from('PK\x03\x04fake');
  let capturedUrl = '';
  let capturedSecret = '';

  const mockFetch = async (url, init) => {
    capturedUrl = url;
    capturedSecret = init.headers['X-Converter-Secret'];
    assert.equal(init.method, 'POST');
    return new Response(fakeOut, {
      status: 200,
      headers: { 'x-converter-engine': 'pdf2docx' },
    });
  };

  const env = {
    CONVERTER_SERVICE_URL: 'https://demo-runut.hf.space/',
    CONVERTER_SERVICE_SECRET: 'super-secret-123',
  };
  assert.equal(isRemoteConverterConfigured(env), true);

  const res = await callRemoteConverter('/convert/pdf-to-docx', Buffer.from('%PDF-1.4'), {
    filename: 'sample.pdf',
    mimeType: 'application/pdf',
    env,
    fetchImpl: mockFetch,
  });

  assert.equal(res.ok, true);
  assert.equal(capturedUrl, 'https://demo-runut.hf.space/convert/pdf-to-docx');
  assert.equal(capturedSecret, 'super-secret-123');
  assert.equal(res.engine, 'remote-pdf2docx');
  assert.deepEqual(res.buffer, fakeOut);
});

test('callRemoteConverter maps 401 to CONVERTER_AUTH_FAILED', async () => {
  const mockFetch = async () => new Response(JSON.stringify({ detail: 'Unauthorized' }), { status: 401 });
  const res = await callRemoteConverter('/convert/pdf-to-docx', Buffer.from('%PDF-1.4'), {
    env: { CONVERTER_SERVICE_URL: 'https://demo-runut.hf.space', CONVERTER_SERVICE_SECRET: 'wrong' },
    fetchImpl: mockFetch,
  });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'CONVERTER_AUTH_FAILED');
});

test('convertPdfBufferToDocx uses remote pdf2docx service and validates DOCX output', async () => {
  const pdfBuf = await makeMinimalPdfBuffer();
  const docxBuf = await makeMinimalDocxBuffer('Hasil konversi');

  const mockFetch = async (url) => {
    assert.ok(url.endsWith('/convert/pdf-to-docx'));
    return new Response(docxBuf, {
      status: 200,
      headers: { 'x-converter-engine': 'pdf2docx' },
    });
  };

  const out = await convertPdfBufferToDocx(pdfBuf, {
    env: { CONVERTER_SERVICE_URL: 'https://demo-runut.hf.space', CONVERTER_SERVICE_SECRET: 'sec' },
    fetchImpl: mockFetch,
  });

  assert.equal(out.ok, true);
  assert.equal(out.engine, 'remote-pdf2docx');
  assert.ok(Buffer.isBuffer(out.buffer));
});

test('convertDocxBufferToPdf uses remote LibreOffice service and validates PDF output', async () => {
  const docxBuf = await makeMinimalDocxBuffer('Halo PDF');
  const pdfBuf = await makeMinimalPdfBuffer();

  const mockFetch = async (url) => {
    assert.ok(url.endsWith('/convert/docx-to-pdf'));
    return new Response(pdfBuf, {
      status: 200,
      headers: { 'x-converter-engine': 'libreoffice' },
    });
  };

  const out = await convertDocxBufferToPdf(docxBuf, {
    env: { CONVERTER_SERVICE_URL: 'https://demo-runut.hf.space', CONVERTER_SERVICE_SECRET: 'sec' },
    fetchImpl: mockFetch,
  });

  assert.equal(out.ok, true);
  assert.equal(out.engine, 'remote-libreoffice');
  assert.equal(out.page_count, 1);
});

test('getDocumentProcessingCapabilities enables conversions when CONVERTER_SERVICE_URL is set', async () => {
  const cap = await getDocumentProcessingCapabilities({
    forceRefresh: true,
    env: { CONVERTER_SERVICE_URL: 'https://demo-runut.hf.space' },
    fileExists: () => false,
    execRunner: () => {
      throw new Error('no local libreoffice');
    },
  });

  assert.equal(cap.remote_converter.configured, true);
  assert.equal(cap.capabilities.optional_pdf_to_docx, true);
  assert.equal(cap.capabilities.docx_to_pdf_conversion, true);
  assert.equal(cap.capabilities.doc_to_docx_conversion, true);
});

test('convertPdfToDocxNative converts PDF to layout-aware DOCX and applies revisions in Node.js', async () => {
  const pdfBuf = await makeMinimalPdfBuffer();
  const res = await convertPdfToDocxNative(pdfBuf, {
    title: 'Dokumen Uji',
    issueEdits: [{ snippet: 'Halo dunia', suggestion: 'Halo Indonesia' }],
  });

  assert.equal(res.ok, true);
  assert.equal(res.engine, 'native-pdfjs-docx');
  assert.equal(res.page_count, 1);
  assert.equal(res.applied_count, 1);
  assert.ok(Buffer.isBuffer(res.buffer));

  const inspected = await inspectDocx(res.buffer);
  assert.ok(inspected.text.includes('Halo Indonesia'));
});
