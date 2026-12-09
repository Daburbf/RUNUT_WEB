// HTTP client for the optional remote Docker converter microservice (pdf2docx + LibreOffice).
// Enables PDF->DOCX, DOCX->PDF, and DOC->DOCX on serverless deployments like Vercel.

export function getRemoteConverterConfig(env = process.env) {
  const baseUrl = String(env.CONVERTER_SERVICE_URL || '').trim().replace(/\/+$/, '');
  const secret = String(env.CONVERTER_SERVICE_SECRET || '').trim();
  const timeoutMs = Math.max(5000, Number(env.CONVERTER_SERVICE_TIMEOUT_MS || env.DOCX_PDF_TIMEOUT_MS || 120000));
  return {
    configured: Boolean(baseUrl),
    baseUrl,
    secret,
    timeoutMs,
  };
}

export function isRemoteConverterConfigured(env = process.env) {
  return getRemoteConverterConfig(env).configured;
}

export async function callRemoteConverter(endpoint, buffer, {
  filename = 'document.bin',
  mimeType = 'application/octet-stream',
  env = process.env,
  fetchImpl = fetch,
  timeoutMs = null,
} = {}) {
  const cfg = getRemoteConverterConfig(env);
  if (!cfg.configured) {
    return {
      ok: false,
      code: 'CONVERTER_UNAVAILABLE',
      reason: 'CONVERTER_SERVICE_URL belum dikonfigurasi.',
    };
  }

  const effectiveTimeout = timeoutMs || cfg.timeoutMs;
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType }), filename);

  const headers = {};
  if (cfg.secret) {
    headers['X-Converter-Secret'] = cfg.secret;
  }

  const url = `${cfg.baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: form,
      signal: AbortSignal.timeout(effectiveTimeout),
    });
  } catch (err) {
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError' || err?.code === 'ETIMEDOUT';
    return {
      ok: false,
      code: isTimeout ? 'CONVERSION_TIMEOUT' : 'CONVERTER_UNREACHABLE',
      reason: isTimeout
        ? `Layanan konverter melewati batas waktu ${effectiveTimeout} ms.`
        : `Tidak dapat menghubungi layanan konverter: ${err?.message || 'network error'}`,
    };
  }

  if (!res.ok) {
    let detail = '';
    try {
      const json = await res.json();
      detail = json?.detail || json?.error || '';
    } catch {
      detail = await res.text().catch(() => '');
    }
    const cleanDetail = String(detail || '').trim().slice(0, 250);
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        code: 'CONVERTER_AUTH_FAILED',
        reason: 'Autentikasi ke layanan konverter gagal. Periksa CONVERTER_SERVICE_SECRET.',
      };
    }
    if (res.status === 504) {
      return {
        ok: false,
        code: 'CONVERSION_TIMEOUT',
        reason: cleanDetail || 'Konversi dokumen melewati batas waktu di server konverter.',
      };
    }
    return {
      ok: false,
      code: 'CONVERSION_FAILED',
      reason: cleanDetail || `Layanan konverter gagal (HTTP ${res.status}).`,
    };
  }

  const arr = await res.arrayBuffer();
  const outBuffer = Buffer.from(arr);
  if (!outBuffer.length) {
    return {
      ok: false,
      code: 'EMPTY_OUTPUT_FILE',
      reason: 'Layanan konverter mengembalikan berkas kosong.',
    };
  }

  const engineHeader = res.headers?.get?.('x-converter-engine') || 'remote';
  return {
    ok: true,
    buffer: outBuffer,
    engine: `remote-${engineHeader}`,
  };
}
