// RUNUT Report Verification Certificate, Brand Logo Renderer, and Offline QR Generator.
// 100% zero-cost & offline: uses Node crypto HMAC-SHA256, qrcode (MIT), and @napi-rs/canvas.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';
import { createCanvas } from '@napi-rs/canvas';
import { config } from '../../config.js';

const DEFAULT_PUBLIC_BASE_URL = 'https://runut-web.vercel.app';

let cachedLogoPng = null;

function getSigningSecret() {
  return (
    String(process.env.REPORT_SIGNING_SECRET || '').trim()
    || String(process.env.JWT_ACCESS_SECRET || '').trim()
    || String(config?.jwt?.accessSecret || '').trim()
    || 'runut-certificate-signing-fallback-secret'
  );
}

function toBase64Url(input) {
  return Buffer.from(input).toString('base64url');
}

function fromBase64Url(str) {
  return Buffer.from(String(str || ''), 'base64url').toString('utf8');
}

export function resolvePublicBaseUrl(req = null) {
  const envUrl = String(process.env.PUBLIC_APP_URL || process.env.FRONTEND_URL || '').trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && !/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(envUrl)) {
    return envUrl.replace(/\/$/, '');
  }
  const reqOrigin = String(req?.headers?.origin || '').trim();
  if (reqOrigin && /^https?:\/\//i.test(reqOrigin)) {
    return reqOrigin.replace(/\/$/, '');
  }
  const host = req?.get?.('x-forwarded-host') || req?.get?.('host');
  if (host) {
    const proto = String(req?.get?.('x-forwarded-proto') || req?.protocol || 'https').split(',')[0].trim();
    return `${proto}://${String(host).split(',')[0].trim()}`.replace(/\/$/, '');
  }
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/$/, '');
  }
  return DEFAULT_PUBLIC_BASE_URL;
}

export function buildReportCertificate({
  documentId = '',
  title = 'Untitled Document',
  textForHash = '',
  wordCount = 0,
  similarityPercent = 0,
  aiPercent = 0,
  appliedCount = 0,
  totalIssues = 0,
  checkedAt = new Date().toISOString(),
  publicBaseUrl = DEFAULT_PUBLIC_BASE_URL,
} = {}) {
  const checkedIso = String(checkedAt || new Date().toISOString()).slice(0, 19).replace(/Z?$/, 'Z');
  const year = checkedIso.slice(0, 4) || String(new Date().getFullYear());
  const docSha256 = createHash('sha256')
    .update(String(textForHash || title || documentId))
    .digest('hex');
  const certSeed = `${documentId || 'doc'}:${docSha256}:${checkedIso}`;
  const shortCode = createHash('sha256').update(certSeed).digest('hex').slice(0, 10).toUpperCase();
  const certificateId = `RNT-${year}-${shortCode}`;

  const payload = {
    v: 1,
    cid: certificateId,
    t: String(title || 'Dokumen').trim().slice(0, 64),
    w: Math.max(0, Math.round(Number(wordCount) || 0)),
    s: Math.max(0, Math.min(100, Math.round(Number(similarityPercent) || 0))),
    a: Math.max(0, Math.min(100, Math.round(Number(aiPercent) || 0))),
    ap: Math.max(0, Math.round(Number(appliedCount) || 0)),
    ti: Math.max(0, Math.round(Number(totalIssues) || 0)),
    d: checkedIso,
    h: docSha256.slice(0, 16),
  };

  const bodyB64 = toBase64Url(JSON.stringify(payload));
  const sig = createHmac('sha256', getSigningSecret())
    .update(bodyB64)
    .digest()
    .subarray(0, 16)
    .toString('base64url');
  const token = `${bodyB64}.${sig}`;
  const cleanBase = String(publicBaseUrl || DEFAULT_PUBLIC_BASE_URL).replace(/\/$/, '');
  const verificationUrl = `${cleanBase}/#/verifikasi?c=${encodeURIComponent(token)}`;

  return {
    certificate_id: certificateId,
    issuer: 'RUNUT — Sistem Pemeriksaan & Analisis Dokumen',
    status: 'VERIFIED',
    document_sha256: docSha256,
    document_sha256_short: docSha256.slice(0, 16).toUpperCase(),
    checked_at: checkedIso,
    word_count: payload.w,
    similarity_percent: payload.s,
    ai_indicator_percent: payload.a,
    revisions_applied: payload.ap,
    total_findings: payload.ti,
    verification_token: token,
    verification_url: verificationUrl,
    statement: 'Dokumen ini telah diperiksa melalui sistem RUNUT. Pindai kode QR untuk memverifikasi keaslian laporan ini secara daring.',
  };
}

export function verifyCertificateToken(rawToken) {
  const token = String(rawToken || '').trim();
  const dotIdx = token.indexOf('.');
  if (!token || dotIdx <= 0 || dotIdx >= token.length - 1) {
    return { valid: false, error: 'Format kode verifikasi sertifikat tidak valid.' };
  }
  const bodyB64 = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (bodyB64.length > 2048 || providedSig.length < 10 || providedSig.length > 64) {
    return { valid: false, error: 'Kode verifikasi sertifikat tidak valid.' };
  }

  const expectedSig = createHmac('sha256', getSigningSecret())
    .update(bodyB64)
    .digest()
    .subarray(0, 16)
    .toString('base64url');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !timingSafeEqual(bufA, bufB)) {
    return { valid: false, error: 'Tanda tangan digital sertifikat tidak cocok atau telah dimodifikasi.' };
  }

  try {
    const parsed = JSON.parse(fromBase64Url(bodyB64));
    if (!parsed || parsed.v !== 1 || !parsed.cid) {
      return { valid: false, error: 'Isi sertifikat tidak dikenali.' };
    }
    return {
      valid: true,
      certificate: {
        certificate_id: String(parsed.cid),
        issuer: 'RUNUT — Sistem Pemeriksaan & Analisis Dokumen',
        status: 'VERIFIED',
        title: String(parsed.t || 'Dokumen'),
        word_count: Number(parsed.w) || 0,
        similarity_percent: Number(parsed.s) || 0,
        ai_indicator_percent: Number(parsed.a) || 0,
        revisions_applied: Number(parsed.ap) || 0,
        total_findings: Number(parsed.ti) || 0,
        checked_at: String(parsed.d || ''),
        document_sha256_short: String(parsed.h || '').toUpperCase(),
      },
    };
  } catch {
    return { valid: false, error: 'Data sertifikat rusak atau tidak dapat dibaca.' };
  }
}

// Renders the official RUNUT geometric Swiss brand mark (matching public/images/logo.svg) as crisp PNG.
export function renderRunutLogoPng(size = 192) {
  if (size === 192 && cachedLogoPng) return cachedLogoPng;
  const s = Math.max(32, Math.min(512, Math.round(size)));
  const scale = s / 32;
  const canvas = createCanvas(s, s);
  const ctx = canvas.getContext('2d');

  // Outer black square
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, s, s);

  // Inner white square (6, 6, 12, 12)
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(6 * scale, 6 * scale, 12 * scale, 12 * scale);

  // Inner black geometric "r" path: M9 16 V9 h5 (strokeWidth 2)
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 2 * scale;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(9 * scale, 16 * scale);
  ctx.lineTo(9 * scale, 9 * scale);
  ctx.lineTo(14 * scale, 9 * scale);
  ctx.stroke();

  // Swiss red-orange accent circle (cx=22, cy=22, r=6)
  ctx.fillStyle = '#FF3000';
  ctx.beginPath();
  ctx.arc(22 * scale, 22 * scale, 6 * scale, 0, Math.PI * 2);
  ctx.fill();

  const png = canvas.toBuffer('image/png');
  if (size === 192) cachedLogoPng = png;
  return png;
}

export async function renderCertificateQrPng(verificationUrl, size = 240) {
  const payload = String(verificationUrl || DEFAULT_PUBLIC_BASE_URL).trim();
  return QRCode.toBuffer(payload, {
    type: 'png',
    width: Math.max(120, Math.min(512, Math.round(size))),
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}
