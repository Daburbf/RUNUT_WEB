// Citation, Direct Quotation, and Bibliography Validation Engine
// Supports APA 7th, Harvard, IEEE, Vancouver, Chicago/Turabian, and Indonesian academic
// formats, robust bibliography section detection (handling numbered/chaptered headings,
// letter-spaced PDF headings, TOC filtering, Lampiran cutoffs, and headingless fallback),
// direct quotation detection & citation linkage, DOCX footnotes/endnotes, institutional
// alias matching, and free multi-provider verification (Crossref, OpenAlex, DataCite,
// Unpaywall, Semantic Scholar, DOAJ, PubMed Central, Europe PMC, arXiv, Open Library).
import {
  resolveAcademicSourceByDoi,
  queryArxivById,
  queryOpenLibraryBook,
  SOURCE_STATUS,
} from './academicSources.js';
import { fetchAndExtractSource } from './sourceFetcher.js';

const DOI_RE = /\b(10\.\d{4,9}\/[-._;()/:A-Z0-9]+)\b/gi;
const URL_RE = /(?:https?:\/\/|www\.)[^\s)>\]]+/gi;
const ISBN_RE = /\bISBN(?:-1[03])?\s*:?\s*([0-9][0-9\- ]{8,16}[0-9Xx])\b/gi;
const ARXIV_RE = /\barXiv\s*:\s*(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})\b/gi;
const YEAR_RE = /\b((?:18|19)\d{2}|20[0-3]\d)[a-z]?\b/;
const NO_DATE_RE = /\b(?:n\.?\s*d\.?|t\.?\s*t\.?|tanpa\s+tahun)\b/i;

const PAREN_GROUP_RE = /\(([^()]{3,500})\)/g;
const IEEE_CITE_RE = /\[(\d+(?:\s*[-–,;]\s*\d+)*(?:\s*(?:,\s*(?:p\.?|pp\.?|hlm\.?|hal\.?|h\.)\s*\d+(?:\s*[-–]\s*\d+)?|:\s*\d+(?:\s*[-–]\s*\d+)?))?)\]/gi;
const SUPERSCRIPT_CITE_RE = /([\p{L}.,;:])([¹²³⁴⁵⁶⁷⁸⁹⁰]+(?:[⁻–,][¹²³⁴⁵⁶⁷⁸⁹⁰]+)*)/gu;

const SUPERSCRIPT_MAP = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁻': '-',
};

const NON_AUTHOR_CITE_WORDS = new Set([
  'januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember',
  'january', 'february', 'march', 'may', 'june', 'july', 'august', 'october', 'december',
  'tahun', 'semester', 'versi', 'version', 'edisi', 'edition', 'bab', 'chapter', 'section', 'bagian',
  'tabel', 'table', 'gambar', 'figure', 'lampiran', 'appendix', 'halaman', 'page', 'hal', 'hlm',
  'pasal', 'ayat', 'nomor', 'no', 'vol', 'volume', 'diakses', 'accessed', 'updated', 'rilis', 'release',
  'jakarta', 'bandung', 'surabaya', 'yogyakarta', 'semarang', 'medan', 'makassar', 'denpasar', 'indonesia',
  'kota', 'provinsi', 'kabupaten', 'periode', 'triwulan', 'kuartal', 'studi', 'kasus', 'proyek', 'laporan',
  'sekitar', 'kira', 'hingga', 'sampai', 'mulai', 'sejak', 'antara', 'sebelum', 'sesudah', 'setelah',
  'pada', 'dalam', 'untuk', 'dengan', 'dari', 'atau', 'dan', 'yang', 'serta', 'karena', 'sehingga',
  'total', 'jumlah', 'nilai', 'skor', 'rata', 'maksimal', 'minimal', 'target', 'anggaran', 'biaya',
  'rupiah', 'dolar', 'persen', 'tingkat', 'tahap', 'fase', 'siklus', 'iterasi', 'gelombang', 'angkatan',
]);

const ACADEMIC_TITLES_RE = /^(?:(?:prof|dr|drs|dra|ir|h|hj|kh|ust|sh|mh|se|mm|st|mt|s\.?\w+|m\.?\w+)\.?\s+)+/i;

const LEADIN_PREFIX_RE = /^(?:sebagaimana\s+dikutip\s+(?:dalam|oleh|dari)|dikutip\s+(?:dalam|dari|oleh)|lihat\s+juga|bandingkan\s+dengan|lihat|bandingkan|misalnya|mis\.|contohnya|contoh|seperti|dalam|sumber\s*:|source\s*:|as\s+cited\s+in|cited\s+in|quoted\s+in|adapted\s+from|see\s+also|see|cf\.|e\.g\.|i\.e\.|in)\s*,?\s*/i;

const SECONDARY_SPLIT_RE = /^(.+?)\s*,?\s+(?:sebagaimana\s+dikutip\s+(?:dalam|oleh)|dikutip\s+(?:dalam|dari|oleh)|as\s+cited\s+in|cited\s+in|quoted\s+in|dalam)\s+(.+)$/i;

const STATUTE_RE = /^(?:(uu|undang-undang|pp|peraturan\s+pemerintah|perpres|peraturan\s+presiden|permendikbudristek|permendikbud|permenkes|permenkeu|permenkominfo|permen\w*|peraturan\s+menteri(?:\s+[\p{L}\s]{2,45})?))\s+(?:republik\s+indonesia\s+|ri\s+)?(?:no\.?|nomor)\s*(\d+[a-z]?)\s+tahun\s*((?:19|20)\d{2})\b/iu;

const TOC_LINE_RE = /(?:\.{2,}|…|_{3,}|\t|\s{3,})\s*(?:[ivxlcdm]{1,6}|\d{1,4})\s*$/i;

const POST_BIB_SECTION_RE = /^(?:(?:#{1,4}\s*)?(?:(?:bab|chapter)\s+[ivxlcdm0-9]+[.\s:-]*)?(?:(?:\d+(?:\.\d+)*|[ivxlcdm]+|[a-z])[.)]\s*)?)(?:lampiran(?:\s+[0-9ivxlcdma-z]+)?|appendi(?:x|ces)(?:\s+[0-9ivxlcdma-z]+)?|biodata(?:\s+penulis)?|riwayat\s+hidup(?:\s+penulis)?|curriculum\s+vitae|profil\s+penulis|tentang\s+penulis|glosarium|glossary|indeks|index)\s*:?\s*$/i;

const STANDALONE_PAGE_NO_RE = /^(?:[-–—]\s*)?(?:(?:halaman|hal\.?|page|p\.)\s*)?(?:\d{1,4}|[ivxlcdm]{1,6})(?:\s*[-–—])?$/i;

const BIB_HEADING_CORE_RE = /^(daftar\s+(?:pustaka(?:\s+acuan)?|referensi|refrensi|kepustakaan|rujukan|bacaan|sumber(?:\s+(?:pustaka|referensi|rujukan))?|pustaka\s*(?:\/|dan|&)\s*referensi)|daftar\s+pustka|daftara?\s+pustaka|sumber\s+(?:pustaka|referensi|refrensi|rujukan|bacaan|acuan)|pustaka\s+acuan|pustaka|kepustakaan|referensi|refrensi|refenrensi|rujukan|bibliografi|references|reference\s+list|reference|bibliography|works\s+cited|literature\s+cited|cited\s+references|cited\s+works|sources\s+cited)(?:\s*[:\-–—]\s*(.*))?$/i;

// Indonesian & international institutional acronym aliases for accurate citation <-> bibliography matching.
const INSTITUTION_ALIAS_GROUPS = [
  ['bps', 'badan pusat statistik'],
  ['kemdikbud', 'kemendikbud', 'kemendikbudristek', 'depdiknas', 'kementerian pendidikan', 'departemen pendidikan'],
  ['kemenkes', 'depkes', 'kementerian kesehatan', 'departemen kesehatan'],
  ['kemenkeu', 'kementerian keuangan'],
  ['kemenag', 'depag', 'kementerian agama'],
  ['kominfo', 'komdigi', 'kementerian komunikasi'],
  ['ojk', 'otoritas jasa keuangan'],
  ['bi', 'bank indonesia'],
  ['brin', 'badan riset dan inovasi'],
  ['lipi', 'lembaga ilmu pengetahuan'],
  ['bappenas', 'badan perencanaan pembangunan'],
  ['who', 'world health organization'],
  ['w3c', 'world wide web consortium'],
  ['iso', 'international organization for standardization'],
  ['unesco', 'united nations educational'],
  ['unicef', 'united nations children'],
  ['oecd', 'organisation for economic'],
  ['uu', 'undang-undang'],
  ['pp', 'peraturan pemerintah'],
  ['perpres', 'peraturan presiden'],
  ['permendikbud', 'permendikbudristek', 'peraturan menteri pendidikan'],
  ['permenkes', 'peraturan menteri kesehatan'],
];

const NARRATIVE_PROSE_STARTERS = new Set([
  'menurut', 'berdasarkan', 'selain', 'namun', 'tetapi', 'dalam', 'pada', 'penelitian', 'hasil',
  'metode', 'kesimpulan', 'karena', 'dengan', 'untuk', 'oleh', 'sehingga', 'akan', 'dapat',
  'jika', 'apabila', 'bahwa', 'sementara', 'sedangkan', 'walaupun', 'meskipun', 'seiring',
  'hal', 'ini', 'itu', 'mereka', 'kami', 'kita', 'saya', 'adapun', 'dengan', 'secara', 'melalui',
]);

function stripDiacritics(str) {
  return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normalizeKey(str) {
  return stripDiacritics(str)
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .trim();
}

function cleanInvisible(str) {
  return String(str || '')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u200B\u200C\u200D\uFEFF\u00AD]/g, '');
}

function collapseLetterSpacedText(str) {
  const trimmed = cleanInvisible(str).trim();
  // Detect letter-spaced headings like "D A F T A R   P U S T A K A" or "R E F E R E N C E S"
  if (/^(?:[\p{L}]\s+){4,}[\p{L}]$/u.test(trimmed)) {
    return trimmed
      .split(/\s{2,}/)
      .map((word) => word.replace(/\s+/g, ''))
      .join(' ');
  }
  return trimmed;
}

function normalizeStatuteType(rawType) {
  const low = normalizeKey(rawType).replace(/\s+/g, ' ');
  if (low === 'uu' || low.startsWith('undang')) return 'uu';
  if (low === 'pp' || low.startsWith('peraturan pemerintah')) return 'pp';
  if (low === 'perpres' || low.startsWith('peraturan presiden')) return 'perpres';
  if (low.startsWith('permendikbud') || low.includes('menteri pendidikan')) return 'permendikbud';
  if (low.startsWith('permenkes') || low.includes('menteri kesehatan')) return 'permenkes';
  if (low.startsWith('permen') || low.startsWith('peraturan menteri')) return 'permen';
  return low.split(' ')[0] || 'regulasi';
}

function extractStatuteKey(str) {
  const cleaned = cleanInvisible(str).trim();
  const m = cleaned.match(STATUTE_RE);
  if (!m) return null;
  const kind = normalizeStatuteType(m[1]);
  const num = m[2].toLowerCase();
  const year = m[3];
  return `${kind}:${num}:${year}`;
}

function matchBibHeadingLine(rawLine) {
  const cleaned = cleanInvisible(rawLine).trim();
  if (!cleaned || cleaned.length > 180) return null;
  if (TOC_LINE_RE.test(cleaned)) return null;

  // Strip surrounding markdown / decorative ornaments
  let stripped = cleaned
    .replace(/^#{1,6}\s*/, '')
    .replace(/^[*_~=\-–—•▪]+\s*/, '')
    .replace(/\s*[*_~=\-–—]+$/, '')
    .trim();

  // Strip optional leading chapter / section number prefix ("BAB VI ", "6. ", "V. ", "5.1 ")
  stripped = stripped
    .replace(/^(?:bab|chapter|bagian|section)\s+[ivxlcdm0-9]+(?:[.\-]\d+)?\s*[:.\-–—]?\s*/i, '')
    .replace(/^(?:\d+(?:\.\d+){0,3}|[ivxlcdm]{1,5}|[a-z])[.)]\s+/i, '')
    .trim();

  const collapsed = collapseLetterSpacedText(stripped).replace(/\s+/g, ' ').trim();
  const m = collapsed.match(BIB_HEADING_CORE_RE);
  if (!m) return null;

  const heading = m[1].trim();
  const inlineTail = (m[2] || '').trim();

  // If there is trailing text after ":", ensure it looks like a reference entry, not normal prose.
  if (inlineTail) {
    const looksLikeInlineRef = /^\[?\d+[\].)]/.test(inlineTail)
      || YEAR_RE.test(inlineTail)
      || NO_DATE_RE.test(inlineTail)
      || /https?:\/\/|doi\s*:|10\.\d{4,9}\//i.test(inlineTail);
    if (!looksLikeInlineRef) return null;
  }

  return { heading, inlineTail };
}

function scoreLineAsBibEntry(line) {
  const trimmed = cleanInvisible(line).trim();
  if (!trimmed || trimmed.length < 18) return 0;
  if (TOC_LINE_RE.test(trimmed)) return -2;

  let score = 0;
  if (/^\[\d+\]\s+\S/.test(trimmed)) score += 3;
  if (/^(?:\d+[.)]|\(\d+\))\s+[A-ZÀ-Þ"“]/u.test(trimmed)) score += 2;
  if (/^[A-ZÀ-Þ][\p{L}'’-]+,\s*[A-ZÀ-Þ]\./u.test(trimmed)) score += 3;
  if (/^[A-ZÀ-Þ][\p{L}'’-]+,\s*[A-ZÀ-Þ][\p{L}'’-]+\.?\s+\(?(?:18|19|20)\d{2}/u.test(trimmed)) score += 3;
  if (/^[A-ZÀ-Þ][\p{L}'’-]+\.\s+\(?(?:18|19|20)\d{2}[a-z]?\)?\./u.test(trimmed)) score += 3;
  if (YEAR_RE.test(trimmed) || NO_DATE_RE.test(trimmed)) score += 1;
  if (/\(\s*(?:(?:18|19)\d{2}|20[0-3]\d)[a-z]?\s*\)/.test(trimmed)) score += 1;
  if (/10\.\d{4,9}\/|https?:\/\/|doi\s*:|isbn|issn|arxiv\s*:/i.test(trimmed)) score += 2;
  if (/\b(?:vol\.?|no\.?|pp\.?|hlm\.?|hal\.?|jurnal|journal|prosiding|proceedings|penerbit|press|springer|elsevier|ieee|acm|alfabeta|rosdakarya|rineka|gramedia|kencana|rajawali|erl\w+)\b/i.test(trimmed)) score += 1;
  if (extractStatuteKey(trimmed)) score += 2;

  // Penalize normal Indonesian prose sentences
  const firstWord = normalizeKey(trimmed.split(/[\s,.:]+/)[0] || '');
  if (NARRATIVE_PROSE_STARTERS.has(firstWord) && !/^\[\d+\]/.test(trimmed)) score -= 3;

  return score;
}

export function findBibliographySection(text) {
  const source = String(text || '');
  if (!source.trim()) {
    return { found: false, start: -1, end: -1, heading: null, body: '', auto_detected: false };
  }

  // Build line index with exact character offsets in `source`
  const lines = [];
  let cursor = 0;
  for (const raw of source.split('\n')) {
    const start = cursor;
    const end = start + raw.length;
    lines.push({ raw, trimmed: cleanInvisible(raw).trim(), start, end });
    cursor = end + 1;
  }

  // 1. Find all candidate bibliography headings
  const candidates = [];
  for (let i = 0; i < lines.length; i++) {
    const match = matchBibHeadingLine(lines[i].raw);
    if (!match) continue;

    // Evaluate surrounding context to reject Table of Contents ("Daftar Isi") false matches
    let score = 0;
    const relPos = lines[i].start / Math.max(1, source.length);
    score += relPos * 15;

    // Check preceding lines for DAFTAR ISI / TABLE OF CONTENTS without substantial body prose in between
    let nearTocHeading = false;
    let sawLongProse = false;
    for (let k = i - 1; k >= Math.max(0, i - 25); k--) {
      const prevTrim = lines[k].trimmed;
      if (!prevTrim) continue;
      if (/^(?:daftar\s+isi|table\s+of\s+contents)\s*$/i.test(collapseLetterSpacedText(prevTrim))) {
        if (!sawLongProse) nearTocHeading = true;
        break;
      }
      if (prevTrim.length > 130 && !TOC_LINE_RE.test(prevTrim)) {
        sawLongProse = true;
      }
    }
    if (nearTocHeading) score -= 45;

    // Inspect next 8 non-empty lines for real bibliographic entries vs TOC items
    let bibLikeCount = 0;
    let tocLikeCount = 0;
    let checked = 0;
    if (match.inlineTail && scoreLineAsBibEntry(match.inlineTail) >= 2) {
      bibLikeCount += 1;
    }
    for (let j = i + 1; j < lines.length && checked < 8; j++) {
      const nextTrim = lines[j].trimmed;
      if (!nextTrim) continue;
      if (STANDALONE_PAGE_NO_RE.test(nextTrim)) continue;
      checked += 1;
      if (TOC_LINE_RE.test(nextTrim)) {
        tocLikeCount += 1;
      } else if (scoreLineAsBibEntry(nextTrim) >= 2) {
        bibLikeCount += 1;
      } else if (/^(?:bab\s+[ivxlcdm0-9]+|lampiran|appendix)/i.test(nextTrim) && nextTrim.length < 50) {
        tocLikeCount += 1;
      }
    }

    score += bibLikeCount * 20;
    score -= tocLikeCount * 25;

    candidates.push({
      lineIdx: i,
      start: lines[i].start,
      lineEnd: lines[i].end,
      heading: match.heading,
      inlineTail: match.inlineTail,
      bibLikeCount,
      score,
    });
  }

  let chosen = null;
  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score || b.start - a.start);
    const best = candidates[0];
    // Reject only if the best match is blatantly inside a TOC with zero bibliography entries after it
    if (!(best.score < -15 && best.bibLikeCount === 0)) {
      chosen = best;
    }
  }

  if (chosen) {
    // Locate post-bibliography cutoff (e.g., LAMPIRAN / APPENDIX / BIODATA PENULIS)
    let endOffset = source.length;
    let seenBibContent = Boolean(chosen.inlineTail);
    for (let j = chosen.lineIdx + 1; j < lines.length; j++) {
      const t = lines[j].trimmed;
      if (!t) continue;
      if (seenBibContent && t.split(/\s+/).length <= 8 && !/[.!?]$/.test(t) && POST_BIB_SECTION_RE.test(collapseLetterSpacedText(t))) {
        endOffset = lines[j].start;
        break;
      }
      if (!STANDALONE_PAGE_NO_RE.test(t) && t.length >= 15) {
        seenBibContent = true;
      }
    }

    const tailBody = source.slice(Math.min(source.length, chosen.lineEnd + 1), endOffset);
    const body = chosen.inlineTail
      ? `${chosen.inlineTail}\n${tailBody}`.trimStart()
      : tailBody.trimStart();

    return {
      found: true,
      start: chosen.start,
      end: endOffset,
      heading: chosen.heading,
      body,
      auto_detected: false,
    };
  }

  // 2. Headingless Fallback: detect a contiguous cluster of strong bibliographic entries at the end of the document.
  const scanStartIdx = Math.max(1, Math.floor(lines.length * 0.35));
  let endLineIdx = lines.length - 1;
  // Trim trailing Lampiran / empty / page numbers
  for (let j = scanStartIdx; j < lines.length; j++) {
    const t = lines[j].trimmed;
    if (t && t.split(/\s+/).length <= 8 && !/[.!?]$/.test(t) && POST_BIB_SECTION_RE.test(collapseLetterSpacedText(t))) {
      endLineIdx = j - 1;
      break;
    }
  }

  let strongCount = 0;
  let totalNonEmpty = 0;
  let clusterStartLine = -1;
  let consecutiveWeak = 0;

  for (let j = endLineIdx; j >= scanStartIdx; j--) {
    const t = lines[j].trimmed;
    if (!t || STANDALONE_PAGE_NO_RE.test(t)) continue;
    const sc = scoreLineAsBibEntry(t);
    const isStrong = sc >= 3;
    const isContinuation = sc >= 1 || /^(?:https?:\/\/|www\.|doi\s*:|vol\.|no\.|pp\.|hlm\.|hal\.|diakses|retrieved|tersedia)/i.test(t);
    if (isStrong) {
      strongCount += 1;
      totalNonEmpty += 1;
      clusterStartLine = j;
      consecutiveWeak = 0;
    } else if (strongCount > 0 && isContinuation && consecutiveWeak < 1) {
      totalNonEmpty += 1;
      clusterStartLine = j;
      consecutiveWeak += 1;
    } else if (strongCount >= 2) {
      break;
    } else {
      // Reset if non-bib text appears at very end before we've found 2 strong entries
      strongCount = 0;
      totalNonEmpty = 0;
      clusterStartLine = -1;
      consecutiveWeak = 0;
    }
  }

  if (strongCount >= 2 && clusterStartLine >= 0 && strongCount / Math.max(1, totalNonEmpty) >= 0.5) {
    const start = lines[clusterStartLine].start;
    const end = lines[endLineIdx].end;
    return {
      found: true,
      start,
      end,
      heading: 'Daftar Pustaka (Terdeteksi Otomatis)',
      body: source.slice(start, end).trimStart(),
      auto_detected: true,
    };
  }

  return { found: false, start: -1, end: -1, heading: null, body: '', auto_detected: false };
}

export function detectCitationStyle(inTextMatches, bibEntries) {
  const bracketBibCount = bibEntries.filter((b) => b.numbered_style === 'bracket').length;
  const dotBibCount = bibEntries.filter((b) => b.numbered_style === 'dot').length;
  const numericCiteCount = inTextMatches.filter((c) => c.format === 'ieee' || c.format === 'numeric').length;
  const authorYearCount = inTextMatches.filter((c) => c.format === 'author_year').length;

  const hasNumericSignal = numericCiteCount > 0 || bracketBibCount > 0;
  const hasAuthorYearSignal = authorYearCount > 0;

  if (hasNumericSignal && !hasAuthorYearSignal) {
    if (bracketBibCount > 0 || inTextMatches.some((c) => c.raw?.startsWith('['))) return 'IEEE';
    if (dotBibCount > 0) return 'Vancouver';
    return 'IEEE';
  }
  if (hasAuthorYearSignal && !hasNumericSignal) {
    const hasAmpersand = inTextMatches.some((c) => c.raw.includes('&'))
      || bibEntries.some((b) => b.raw.includes('&'));
    const hasColonPage = inTextMatches.some((c) => /:\s*\d+/.test(c.raw));
    if (hasAmpersand) return 'APA 7th';
    if (hasColonPage) return 'Harvard';
    const hasParenYearInBib = bibEntries.some((b) => /\(\s*(?:(?:18|19)\d{2}|20[0-3]\d)[a-z]?\s*\)/.test(b.raw));
    return hasParenYearInBib ? 'APA 7th' : 'Harvard';
  }
  if (hasNumericSignal && hasAuthorYearSignal) {
    // Only report mixed when numeric citations actually appear in text alongside author-year citations
    if (numericCiteCount > 0 && authorYearCount > 0) return 'mixed';
    return hasAuthorYearSignal ? 'APA 7th' : 'IEEE';
  }
  if (bibEntries.length > 0) {
    if (bracketBibCount > 0) return 'IEEE';
    if (dotBibCount > 0 && bibEntries.every((b) => !/\(\s*(?:19|20)\d{2}/.test(b.raw))) return 'Vancouver';
    if (bibEntries.some((b) => b.raw.includes('&'))) return 'APA 7th';
    return 'Harvard';
  }
  return 'unknown';
}

function isExplicitBibContinuation(line) {
  const trimmed = cleanInvisible(line).trim();
  if (!trimmed) return true;
  if (/^(?:https?:\/\/|www\.|doi\s*:|10\.\d{4,9}\/|isbn\b|issn\b|arxiv\s*:|available\b|retrieved\b|accessed\b|diakses\b|tersedia\b|diunduh\b|in\s*:|dalam\s*:|vol\.?|volume\b|no\.?|nomor\b|pp\.?|p\.\s*\d|hlm\.?|hal\.?|ed\.?\s*\d|edisi\b|cet\.?\s*\d|cetakan\b|jurnal\b|journal\b|prosiding\b|proceedings\b|transactions\b|international\s+journal\b|ieee\b|acm\b|springer\b|elsevier\b|wiley\b|routledge\b|sage\b|oxford\b|cambridge\b|penerbit\b|jakarta\s*:|bandung\s*:|yogyakarta\s*:|surabaya\s*:|semarang\s*:|malang\s*:|depok\s*:|bogor\s*:|medan\s*:|makassar\s*:)/i.test(trimmed)) {
    return true;
  }
  // Starts with lowercase (excluding surname particles like "van Dijk, T." or "de Vries, M.")
  if (/^[a-z0-9(]/.test(trimmed)) {
    const isParticleAuthor = /^(?:van|von|de|del|der|den|la|le|el-|al-)\s+[A-ZÀ-Þ][\p{L}'’-]+(?:,|\s+\(?(?:18|19|20)\d{2})/u.test(trimmed);
    const isListStart = /^\(\d+\)\s+[A-ZÀ-Þ]/u.test(trimmed) || /^\d+[.)]\s+[A-ZÀ-Þ]/u.test(trimmed);
    if (!isParticleAuthor && !isListStart) return true;
  }
  return false;
}

function looksLikeNewUnnumberedBibStart(line, prevEntry) {
  const trimmed = cleanInvisible(line).trim();
  if (!trimmed) return false;
  if (/^\[\d+\]\s*/.test(trimmed)) return true;
  if (/^(?:\d+[.)]|\(\d+\))\s+\S/.test(trimmed)) return true;
  if (/^[•▪*\-–—]\s+[A-ZÀ-Þ"“]/u.test(trimmed)) return true;
  if (isExplicitBibContinuation(trimmed)) return false;

  // Classic "Surname, A." or "Surname, A. B." or "van Dijk, T."
  if (/^(?:(?:van|von|de|del|der|den|la|le)\s+)?[A-ZÀ-Þ][\p{L}'’-]+,\s*[A-ZÀ-Þ]\./u.test(trimmed)) return true;
  // Indonesian / MLA / Chicago "Arikunto, Suharsimi. 2013." or "Smith, John. (2020)."
  if (/^[A-ZÀ-Þ][\p{L}'’-]+,\s+[A-ZÀ-Þ][\p{L}'’-]+(?:\s+[A-ZÀ-Þ]\.?)?\.?\s+(?:\(?(?:(?:18|19)\d{2}|20[0-3]\d)[a-z]?\)?|\(?(?:t\.?\s*t\.?|n\.?\s*d\.?)\)?)/u.test(trimmed)) return true;
  // Single-name Indonesian author: "Sugiyono. (2019)." or "Sugiyono. 2019." or "Subekti (2015)."
  if (/^[A-ZÀ-Þ][\p{L}'’-]+\.?\s+\(?(?:(?:18|19)\d{2}|20[0-3]\d)[a-z]?\)?\.?/u.test(trimmed)) return true;
  // Institutional or Statutory author start
  if (/^(?:Kementerian|Departemen|Direktorat|Badan|Lembaga|Pemerintah|Tim\s+Penyusun|Undang-Undang|Peraturan|Permendikbud|Permenkes|Perpres|WHO|UNESCO|UNICEF|OECD|BPS|W3C|ISO|Kemdikbud|Kemendikbud|Kemenkes|Kemenkeu|Kemenag|Kominfo|OJK|BRIN|LIPI|Bappenas|Bank\s+Indonesia|Anonim|Anonymous)\b/u.test(trimmed)) {
    return true;
  }
  // Author with (YYYY) or (t.t.)/(n.d.) near start, when previous entry already has a year/URL/DOI
  const head = trimmed.slice(0, 100);
  const headHasDate = /\(\s*(?:(?:18|19)\d{2}|20[0-3]\d)[a-z]?\s*\)/.test(head) || NO_DATE_RE.test(head);
  if (headHasDate && /^[A-ZÀ-Þ]/u.test(trimmed)) {
    const prevComplete = !prevEntry || prevEntry.length >= 30 && (YEAR_RE.test(prevEntry) || NO_DATE_RE.test(prevEntry) || /https?:\/\/|10\.\d{4,9}\//i.test(prevEntry));
    if (prevComplete) return true;
  }
  return false;
}

function mergeWrappedBibLines(bibBody) {
  // Preserve blank-line paragraph boundaries so entries separated by blank lines are never accidentally merged!
  const blocks = String(bibBody || '').split(/\r?\n[ \t]*\r?\n+/);
  const merged = [];

  for (const block of blocks) {
    const blockLines = block
      .split(/\r?\n/)
      .map((l) => cleanInvisible(l).trim())
      .filter((l) => l && !STANDALONE_PAGE_NO_RE.test(l));
    if (!blockLines.length) continue;

    for (let idx = 0; idx < blockLines.length; idx++) {
      const line = blockLines[idx];
      const isFirstInBlock = idx === 0;
      const prev = merged.length > 0 ? merged[merged.length - 1] : null;

      if (!prev) {
        merged.push(line);
        continue;
      }

      if (isFirstInBlock) {
        // Across a blank line, ONLY merge if the new block is strictly a bare URL/DOI/access continuation.
        const isBareTail = /^(?:https?:\/\/|www\.|doi\s*:|10\.\d{4,9}\/|diakses\s+dari|retrieved\s+from|available\s+at|tersedia\s+pada)/i.test(line);
        if (isBareTail) {
          merged[merged.length - 1] = `${prev} ${line}`.replace(/\s+/g, ' ').trim();
        } else {
          merged.push(line);
        }
        continue;
      }

      // Within the SAME paragraph block (single newline): inspect list format of previous entry!
      const prevIsBracket = /^\[\d+\]\s*/.test(prev);
      const prevIsNumbered = /^(?:\d+[.)]|\(\d+\))\s+/.test(prev);
      const prevIsBulleted = /^[•▪*\-–—]\s+/.test(prev);

      if (prevIsBracket) {
        // In [1] IEEE style, ONLY another [n] starts a new entry within the same block!
        if (/^\[\d+\]\s*/.test(line)) {
          merged.push(line);
        } else {
          merged[merged.length - 1] = `${prev} ${line}`.replace(/\s+/g, ' ').trim();
        }
        continue;
      }

      if (prevIsNumbered) {
        // In 1. / 1) / (1) numbered style, ONLY another numbered marker starts a new entry!
        if (/^(?:\d+[.)]|\(\d+\)|\[\d+\])\s*/.test(line)) {
          merged.push(line);
        } else {
          merged[merged.length - 1] = `${prev} ${line}`.replace(/\s+/g, ' ').trim();
        }
        continue;
      }

      if (prevIsBulleted) {
        if (/^[•▪*\-–—]\s+/.test(line) || looksLikeNewUnnumberedBibStart(line, prev)) {
          merged.push(line);
        } else {
          merged[merged.length - 1] = `${prev} ${line}`.replace(/\s+/g, ' ').trim();
        }
        continue;
      }

      if (looksLikeNewUnnumberedBibStart(line, prev)) {
        merged.push(line);
      } else {
        merged[merged.length - 1] = `${prev} ${line}`.replace(/\s+/g, ' ').trim();
      }
    }
  }

  return merged;
}

function expandInstitutionalAliases(rawLower, tokensSet) {
  const norm = normalizeKey(rawLower);
  for (const group of INSTITUTION_ALIAS_GROUPS) {
    const matched = group.some((alias) => {
      if (alias.includes(' ')) return norm.includes(alias);
      return tokensSet.has(alias) || new RegExp(`(?<![a-z0-9])${alias}(?![a-z0-9])`).test(norm);
    });
    if (matched) {
      for (const alias of group) {
        if (!alias.includes(' ')) tokensSet.add(alias);
        else {
          for (const w of alias.split(/\s+/)) {
            if (w.length >= 2) tokensSet.add(w);
          }
        }
      }
    }
  }
}

function extractBibAuthorTokens(raw) {
  const cleaned = cleanInvisible(raw)
    .replace(/^\[\d+\]\s*/, '')
    .replace(/^(?:\d+[.)]|\(\d+\))\s+/, '')
    .replace(/^[•▪*\-–—]\s+/, '')
    .replace(ACADEMIC_TITLES_RE, '');

  const parenYearIdx = cleaned.search(/\(\s*(?:(?:(?:18|19)\d{2}|20[0-3]\d)[a-z]?|t\.?\s*t\.?|n\.?\s*d\.?|tanpa\s+tahun)\s*\)/i);
  const bareYearIdx = cleaned.search(/\.\s*(?:(?:18|19)\d{2}|20[0-3]\d)[a-z]?\b/);
  const yearIdx = parenYearIdx > 2 ? parenYearIdx : (bareYearIdx > 2 ? bareYearIdx : -1);
  const authorSpan = yearIdx > 2 ? cleaned.slice(0, yearIdx) : cleaned.slice(0, Math.min(100, cleaned.length));

  const tokens = (normalizeKey(authorSpan).match(/[\p{L}\p{N}'’-]{2,}/gu) || [])
    .filter((t) => !['et', 'al', 'dkk', 'and', 'dan', 'the', 'of', 'in', 'di', 'ed', 'eds'].includes(t));
  const set = new Set(tokens);
  expandInstitutionalAliases(cleaned.slice(0, 140), set);
  return Array.from(set);
}

function extractBibTitleGuess(raw) {
  const cleaned = cleanInvisible(raw)
    .replace(/^\[\d+\]\s*/, '')
    .replace(/^(?:\d+[.)]|\(\d+\))\s+/, '')
    .replace(/^[•▪*\-–—]\s+/, '')
    .replace(URL_RE, ' ')
    .replace(DOI_RE, ' ');
  // Quoted title (IEEE / Chicago): "Title Here"
  const quoted = cleaned.match(/["“]([^"”]{8,160})["”]/);
  if (quoted) return quoted[1].replace(/[.,;]+$/, '').trim();
  // Text right after (YYYY). or YYYY. up to next period
  const afterYear = cleaned.match(/(?:\(\s*(?:(?:18|19)\d{2}|20[0-3]\d)[a-z]?\s*\)|(?:18|19|20)\d{2}[a-z]?)\s*[.,:]\s*([^.?!]{8,160})/);
  if (afterYear) return afterYear[1].trim();
  return '';
}

function parseBibliographyEntries(bibBody) {
  if (!bibBody || !bibBody.trim()) return [];
  const lines = mergeWrappedBibLines(bibBody);
  const entries = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (raw.length < 12) continue;

    const bracketNumMatch = raw.match(/^\[(\d+)\]\s*/);
    const dotNumMatch = !bracketNumMatch ? raw.match(/^(?:(\d+)[.)]|\((\d+)\))\s+/) : null;
    const listNum = bracketNumMatch
      ? Number(bracketNumMatch[1])
      : (dotNumMatch ? Number(dotNumMatch[1] || dotNumMatch[2]) : null);
    const numberedStyle = bracketNumMatch ? 'bracket' : (dotNumMatch ? 'dot' : 'none');

    const yearMatch = raw.match(YEAR_RE);
    const noDateMatch = !yearMatch ? raw.match(NO_DATE_RE) : null;
    // Heal accidental spaces introduced right after "doi.org/" or "10.xxxx/" during PDF line wrapping
    const doiScanText = raw.replace(/(10\.\d{4,9}\/)\s+([A-Za-z0-9])/g, '$1$2');
    const doiMatches = doiScanText.match(DOI_RE) || [];
    const isbnMatches = Array.from(raw.matchAll(ISBN_RE), (m) => m[1].replace(/[^0-9Xx]/g, ''));
    const arxivMatches = Array.from(raw.matchAll(ARXIV_RE), (m) => m[1]);
    const urlMatches = (raw.match(URL_RE) || []).map((u) => {
      const cleanedUrl = u.replace(/[.,;)\]]+$/, '');
      return /^www\./i.test(cleanedUrl) ? `https://${cleanedUrl}` : cleanedUrl;
    });
    const volIssueMatch = raw.match(/\b(\d+)\s*\((\d+)\)/);
    const pagesMatch = raw.match(/\b(\d+\s*[-–]\s*\d+)\b/);

    const cleanedForAuthor = raw
      .replace(/^\[\d+\]\s*/, '')
      .replace(/^(?:\d+[.)]|\(\d+\))\s+/, '')
      .replace(/^[•▪*\-–—]\s+/, '')
      .replace(ACADEMIC_TITLES_RE, '');
    const surnameMatch = cleanedForAuthor.match(/^(?:(?:van|von|de|del|der|den|la|le)\s+)?([A-ZÀ-Þ][\p{L}'’-]+)/u);
    const authorTokens = extractBibAuthorTokens(raw);
    const statuteKey = extractStatuteKey(cleanedForAuthor);

    const missingFields = [];
    if (!surnameMatch && authorTokens.length === 0 && !statuteKey) missingFields.push('author');
    if (!yearMatch && !noDateMatch) missingFields.push('year');
    if (raw.length < 30) missingFields.push('title_or_venue');

    const yearVal = yearMatch ? yearMatch[1] : (noDateMatch ? normalizeKey(noDateMatch[0]).replace(/\s+/g, '') : null);

    entries.push({
      index: entries.length + 1,
      ieee_number: listNum,
      numbered_style: numberedStyle,
      author_key: surnameMatch ? normalizeKey(surnameMatch[1]) : (authorTokens[0] || null),
      author_tokens: authorTokens,
      statute_key: statuteKey,
      title_guess: extractBibTitleGuess(raw),
      year: yearVal,
      is_no_date: Boolean(noDateMatch),
      volume: volIssueMatch ? volIssueMatch[1] : null,
      issue: volIssueMatch ? volIssueMatch[2] : null,
      pages: pagesMatch ? pagesMatch[1] : null,
      dois: Array.from(new Set(doiMatches.map((d) => d.replace(/[.,;)\]]+$/, '')))),
      isbns: Array.from(new Set(isbnMatches)),
      arxiv_ids: Array.from(new Set(arxivMatches)),
      urls: Array.from(new Set(urlMatches)),
      incomplete: missingFields.length > 0,
      missing_fields: missingFields,
      raw,
    });
  }
  return entries;
}

function extractPrimaryAuthorKeys(authorChunk) {
  const cleaned = cleanInvisible(authorChunk)
    .replace(ACADEMIC_TITLES_RE, '')
    .replace(/,?\s*(?:et\.?\s*al\.?|dkk\.?)\s*$/i, '')
    .trim();
  if (!cleaned) return [];

  // Split multi-author chunk by "&", "dan", "and", ","
  const parts = cleaned
    .split(/\s*(?:&|\bdan\b|\band\b|,)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const keys = [];
  for (const part of parts) {
    // Strip leading initials like "B. Santoso" -> "Santoso"
    const withoutInitials = part.replace(/^(?:[A-ZÀ-Þ]\.\s*)+/u, '').trim();
    const words = (withoutInitials || part).split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    // Skip leading surname particle ("van Dijk" -> "dijk")
    const first = normalizeKey(words[0]);
    if (['van', 'von', 'de', 'del', 'der', 'den', 'la', 'le'].includes(first) && words[1]) {
      keys.push(normalizeKey(words[1]));
    } else {
      keys.push(first);
    }
  }
  return Array.from(new Set(keys.filter((k) => k.length >= 2)));
}

function parseSingleParenCitationSegment(segment, basePos, endPos, fullGroupRaw, partCount, fromFootnote) {
  const results = [];
  let trimmed = cleanInvisible(segment).trim();
  if (!trimmed) return results;

  // Strip optional lead-in prefix ("lihat juga", "misalnya", "see", "e.g.", "dalam", "cf.")
  const originalSegment = trimmed;
  trimmed = trimmed.replace(LEADIN_PREFIX_RE, '').trim();
  if (!trimmed) return results;

  // 1. Indonesian statutory citation inside parentheses: (UU No. 20 Tahun 2003)
  const statuteKey = extractStatuteKey(trimmed);
  if (statuteKey) {
    const [, , year] = statuteKey.split(':');
    const kind = statuteKey.split(':')[0];
    results.push({
      format: 'author_year',
      raw: partCount > 1 ? `(${originalSegment})` : fullGroupRaw,
      author_key: kind,
      author_keys: [kind],
      statute_key: statuteKey,
      year,
      position: basePos,
      end_position: endPos,
      from_footnote: fromFootnote,
    });
    return results;
  }

  // 2. Secondary citation: "(Kotler dalam Sugiyono, 2019)" or "(Smith, 2015, as cited in Jones, 2020: 14)"
  const secMatch = trimmed.match(SECONDARY_SPLIT_RE);
  if (secMatch) {
    const primarySource = secMatch[2].trim();
    const origAuthors = extractPrimaryAuthorKeys(secMatch[1].replace(/,?\s*(?:18|19|20)\d{2}[a-z]?.*$/, ''));
    const parsedSecondary = parseSingleParenCitationSegment(primarySource, basePos, endPos, fullGroupRaw, partCount, fromFootnote);
    if (parsedSecondary.length > 0) {
      for (const item of parsedSecondary) {
        item.raw = partCount > 1 ? `(${originalSegment})` : fullGroupRaw;
        item.alt_author_keys = origAuthors;
        item.is_secondary = true;
      }
      return parsedSecondary;
    }
  }

  // 3. No-year "et al." / "dkk." citation: (Juan et.al), (juan et.al), or (Sari, dkk.)
  const etalNoYear = trimmed.match(/^([A-ZÀ-Þ][\p{L}'’-]+(?:\s+[A-ZÀ-Þ][\p{L}'’-]+)?)\s*,?\s*(?:et\.?\s*al\.?|dkk\.?)\s*$/iu);
  if (etalNoYear) {
    const keys = extractPrimaryAuthorKeys(etalNoYear[1]);
    const surname = keys[0] || normalizeKey(etalNoYear[1].split(/\s+/)[0]);
    if (surname.length >= 2 && !NON_AUTHOR_CITE_WORDS.has(surname)) {
      results.push({
        format: 'author_year',
        raw: partCount > 1 ? `(${originalSegment})` : fullGroupRaw,
        author_key: surname,
        author_keys: keys.length ? keys : [surname],
        year: null,
        position: basePos,
        end_position: endPos,
        from_footnote: fromFootnote,
      });
    }
    return results;
  }

  // 4. Author(s) + Year(s) or (t.t./n.d.) + optional page/locator
  // Supports comma OR space before year, colon page numbers (: 45), hal./hlm./h./p./pp., 1-5 authors, comma before &/dkk.
  const citeRe = /^((?:(?:van|von|de|del|der|den|la|le)\s+)?[A-ZÀ-Þ0-9][\p{L}\p{N}.'’\- ,&]{1,90}?)(?:,|\s+)\s*((?:(?:18|19)\d{2}|20[0-3]\d)[a-z]?(?:\s*,\s*(?:(?:18|19)\d{2}|20[0-3]\d)[a-z]?)*|t\.?\s*t\.?|n\.?\s*d\.?|tanpa\s+tahun)(?:\s*:\s*\d+(?:\s*[-–]\s*\d+)?|\s*,?\s*(?:p\.?|pp\.?|hlm\.?|hal\.?|h\.|bab|pasal|ayat|par\.?)\s*\d+(?:\s*[-–]\s*\d+)?)?\s*$/iu;
  const m = trimmed.match(citeRe);
  if (!m) return results;

  const authorRaw = m[1].replace(/[,\s]+$/, '').trim();
  const yearsRaw = m[2].trim();
  const authorKeys = extractPrimaryAuthorKeys(authorRaw);
  const surname = authorKeys[0];
  if (!surname || surname.length < 2 || NON_AUTHOR_CITE_WORDS.has(surname)) return results;

  // Guard against plain date/event phrases like "(17 Agustus, 1945)" or "(Mei 2024)"
  if (/^\d+$/.test(surname)) return results;
  const firstRawWord = normalizeKey(authorRaw.split(/[\s,&]+/)[0] || '');
  if (NON_AUTHOR_CITE_WORDS.has(firstRawWord)) return results;

  // Expand multiple years for the same author: "(Müller, 2020, 2021)" -> 2020 & 2021
  const yearList = NO_DATE_RE.test(yearsRaw)
    ? [normalizeKey(yearsRaw).replace(/\s+/g, '')]
    : yearsRaw.split(/\s*,\s*/).map((y) => y.trim()).filter(Boolean);

  for (const yr of yearList) {
    results.push({
      format: 'author_year',
      raw: partCount > 1 || yearList.length > 1 ? `(${authorRaw}, ${yr})` : fullGroupRaw,
      author_key: surname,
      author_keys: authorKeys,
      year: yr,
      is_no_date: NO_DATE_RE.test(yr),
      position: basePos,
      end_position: endPos,
      from_footnote: fromFootnote,
    });
  }
  return results;
}

function splitCommaMultiCitations(segment) {
  // Split "(Santoso, 2020, Wijaya, 2021)" into ["Santoso, 2020", "Wijaya, 2021"]
  // while keeping "(Santoso, Wijaya, & Rahman, 2021)" and "(Müller, 2020, 2021)" intact.
  const splitRe = /((?:(?:18|19)\d{2}|20[0-3]\d)[a-z]?(?:\s*:\s*\d+(?:[-–]\d+)?|\s*,\s*(?:p\.?|pp\.?|hlm\.?|hal\.?)\s*\d+(?:[-–]\d+)?)?)\s*,\s+(?=(?:lihat|see|cf\.|e\.g\.|[A-ZÀ-Þ][\p{L}'’-]+))/gu;
  const replaced = segment.replace(splitRe, '$1 ; ');
  return replaced.split(/\s*;\s*/).map((p) => p.trim()).filter(Boolean);
}

function parseNumericList(inner) {
  // Strip optional page suffix like ", p. 12", ", hlm. 5", ": 12"
  const numPart = String(inner || '')
    .replace(/\s*(?:,\s*(?:p\.?|pp\.?|hlm\.?|hal\.?|h\.)\s*\d+(?:\s*[-–]\s*\d+)?|:\s*\d+(?:\s*[-–]\s*\d+)?)\s*$/i, '')
    .trim();
  const nums = [];
  for (const part of numPart.split(/[,;]/)) {
    const clean = part.trim();
    if (!clean) continue;
    const range = clean.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      if (a > 0 && b >= a && a <= 500) {
        for (let n = a; n <= Math.min(b, a + 50); n++) nums.push(n);
      }
    } else {
      const n = Number(clean);
      if (Number.isInteger(n) && n > 0 && n <= 500) nums.push(n);
    }
  }
  return Array.from(new Set(nums));
}

function extractCitationsFromText(sourceText, { fromFootnote = false, allowSuperscripts = false } = {}) {
  const bodyText = String(sourceText || '');
  const citations = [];
  const seenPos = new Set();

  const pushCite = (cite) => {
    const key = cite.format === 'ieee'
      ? `${fromFootnote ? 'fn:' : ''}${cite.position}:ieee:${(cite.numbers || []).join(',')}`
      : `${fromFootnote ? 'fn:' : ''}${cite.position}:${cite.author_key}:${cite.year || ''}`;
    if (seenPos.has(key)) return;
    seenPos.add(key);
    citations.push(cite);
  };

  // 1. Parenthetical citation groups: (...)
  for (const m of bodyText.matchAll(PAREN_GROUP_RE)) {
    const inner = m[1];
    const startPos = m.index;
    const endPos = m.index + m[0].length;
    const semiParts = inner.split(/\s*;\s*/).flatMap((p) => splitCommaMultiCitations(p));
    for (const part of semiParts) {
      const parsed = parseSingleParenCitationSegment(part, startPos, endPos, m[0], semiParts.length, fromFootnote);
      for (const c of parsed) pushCite(c);
    }
  }

  // 2. Narrative citations: Author (YYYY), Author (YYYY: 45), Author, Author, & Author (YYYY), Author dkk. (YYYY), Prof. Dr. Author (YYYY)
  const narrativeRe = /\b((?:(?:Prof|Dr|Drs|Dra|Ir|H|Hj)\.?\s+)*(?:(?:van|von|de|del|der|den|la|le)\s+)?[A-ZÀ-Þ][\p{L}'’-]+(?:,\s*[A-ZÀ-Þ][\p{L}'’-]+){0,3}(?:\s*,?\s*(?:&|and|dan)\s+[A-ZÀ-Þ][\p{L}'’-]+|\s*,?\s*(?:et\.?\s*al\.?|dkk\.?))?)\s+\(((?:(?:(?:18|19)\d{2}|20[0-3]\d)[a-z]?(?:\s*,\s*(?:(?:18|19)\d{2}|20[0-3]\d)[a-z]?)*|t\.?\s*t\.?|n\.?\s*d\.?|tanpa\s+tahun)(?:\s*:\s*\d+(?:\s*[-–]\s*\d+)?|\s*,?\s*(?:p\.?|pp\.?|hlm\.?|hal\.?|h\.|bab|pasal)\s*\d+(?:\s*[-–]\s*\d+)?)?)\)/gu;
  for (const m of bodyText.matchAll(narrativeRe)) {
    const rawAuthor = m[1].trim();
    const insideParen = m[2].trim();
    const authorKeys = extractPrimaryAuthorKeys(rawAuthor);
    const surname = authorKeys[0];
    if (!surname || surname.length < 2 || NON_AUTHOR_CITE_WORDS.has(surname)) continue;
    const firstWord = normalizeKey(rawAuthor.replace(ACADEMIC_TITLES_RE, '').split(/[\s,&]+/)[0] || '');
    if (NON_AUTHOR_CITE_WORDS.has(firstWord)) continue;

    // Extract year(s) from insideParen (stripping page locator)
    const yearsPart = insideParen
      .replace(/\s*:\s*\d+(?:\s*[-–]\s*\d+)?.*$/, '')
      .replace(/\s*,?\s*(?:p\.?|pp\.?|hlm\.?|hal\.?|h\.|bab|pasal)\s*\d+.*$/i, '')
      .trim();
    const yearList = NO_DATE_RE.test(yearsPart)
      ? [normalizeKey(yearsPart).replace(/\s+/g, '')]
      : yearsPart.split(/\s*,\s*/).map((y) => y.trim()).filter(Boolean);

    for (const yr of yearList) {
      pushCite({
        format: 'author_year',
        raw: m[0],
        author_key: surname,
        author_keys: authorKeys,
        year: yr,
        is_no_date: NO_DATE_RE.test(yr),
        position: m.index,
        end_position: m.index + m[0].length,
        from_footnote: fromFootnote,
      });
    }
  }

  // 3. Narrative secondary: "Kotler (dalam Sugiyono, 2019)" -> already captured by paren group #1 via LEADIN_PREFIX_RE!

  // 4. Narrative Indonesian statutory mentions (outside parentheses): "Undang-Undang Nomor 20 Tahun 2003"
  const narrativeStatuteRe = /\b((?:Undang-Undang|UU|Peraturan\s+Pemerintah|PP|Peraturan\s+Presiden|Perpres|Permendikbud(?:ristek)?|Permenkes)\s+(?:Republik\s+Indonesia\s+|RI\s+)?(?:No\.?|Nomor)\s*\d+[a-z]?\s+Tahun\s*(?:19|20)\d{2})\b/gi;
  for (const m of bodyText.matchAll(narrativeStatuteRe)) {
    // Skip if already inside parentheses (handled above)
    const charBefore = m.index > 0 ? bodyText[m.index - 1] : '';
    if (charBefore === '(') continue;
    const sk = extractStatuteKey(m[1]);
    if (!sk) continue;
    const [kind, , year] = sk.split(':');
    pushCite({
      format: 'author_year',
      raw: m[0],
      author_key: kind,
      author_keys: [kind],
      statute_key: sk,
      year,
      is_statutory: true,
      position: m.index,
      end_position: m.index + m[0].length,
      from_footnote: fromFootnote,
    });
  }

  // 5. Numeric IEEE / bracketed citations: [1], [1, 2], [1-3], [1; 2], [1, p. 12], [1, hlm. 5]
  for (const m of bodyText.matchAll(IEEE_CITE_RE)) {
    const nums = parseNumericList(m[1]);
    if (!nums.length) continue;
    pushCite({
      format: 'ieee',
      raw: m[0],
      numbers: nums,
      position: m.index,
      end_position: m.index + m[0].length,
      from_footnote: fromFootnote,
    });
  }

  // 6. Unicode superscript numeric citations (e.g., "studi sebelumnya¹,²") ONLY when numbered bib exists
  if (allowSuperscripts) {
    for (const m of bodyText.matchAll(SUPERSCRIPT_CITE_RE)) {
      const prevChar = m[1];
      const supRaw = m[2];
      // Avoid unit exponents like m², cm³, km²
      const wordBefore = bodyText.slice(Math.max(0, m.index - 4), m.index + 1);
      if (/\b(?:m|cm|mm|km|dm|ft|in|x|y|n|10)$/i.test(wordBefore)) continue;
      const ascii = Array.from(supRaw).map((ch) => SUPERSCRIPT_MAP[ch] || ch).join('');
      const nums = parseNumericList(ascii);
      if (!nums.length) continue;
      pushCite({
        format: 'ieee',
        raw: supRaw,
        numbers: nums,
        position: m.index + prevChar.length,
        end_position: m.index + m[0].length,
        from_footnote: fromFootnote,
      });
    }
  }

  return citations;
}

const QUOTE_ATTRIBUTION_RE = /\b(?:menurut|menyatakan|mengungkapkan|menjelaskan|berpendapat|menegaskan|mendefinisikan|mengatakan|menulis|menuturkan|mengemukakan|memaparkan|menyimpulkan|ujar|kata|tutur|states?|argues?|writes?|explains?|notes?|defines?|observes?)\b/i;

const PAGE_LOCATOR_RE = /(?::\s*\d+(?:\s*[-–]\s*\d+)?|\b(?:hlm|hal|h|p|pp)\.?\s*\d+(?:\s*[-–]\s*\d+)?)/i;

const ABBREV_DOT_RE = /\b(?:et\s+al|al|dkk|no|hlm|hal|h|p|pp|prof|dr|drs|dra|ir|mr|mrs|ms|vol|ed|eds|fig|tab|bab|t|n|d|etc|vs)$/i;

function findEnclosingSentenceStart(source, paraStart, pos) {
  const minPos = Math.max(paraStart, pos - 160);
  // Walk backwards from pos to find the start of the current sentence
  for (let i = pos - 1; i >= minPos; i--) {
    const ch = source[i];
    if (ch === '\n') {
      // If previous non-space char before \n was sentence-ending punctuation (e.g., DOCX single-\n paragraph break), stop here!
      const prevChunk = source.slice(minPos, i).trimEnd();
      if (/[.!?]["”»)]?$/.test(prevChunk) && !ABBREV_DOT_RE.test(prevChunk.replace(/[.!?]["”»)]?$/, ''))) {
        return i + 1;
      }
    }
    if ((ch === '.' || ch === '!' || ch === '?') && i + 1 < pos && /\s/.test(source[i + 1])) {
      const beforeDot = source.slice(Math.max(minPos, i - 16), i);
      if (!ABBREV_DOT_RE.test(beforeDot)) {
        return i + 1;
      }
    }
  }
  return minPos;
}

function findEnclosingSentenceEnd(source, paraEnd, pos) {
  const maxPos = Math.min(paraEnd, pos + 110);
  for (let i = pos; i < maxPos; i++) {
    const ch = source[i];
    if (ch === '\n') {
      // Allow immediate parenthetical citation on the next wrapped PDF line, otherwise stop after punctuation
      const soFar = source.slice(pos, i).trim();
      if (/[.!?]$/.test(soFar) && !ABBREV_DOT_RE.test(soFar.slice(0, -1))) {
        return i;
      }
    }
    if ((ch === '.' || ch === '!' || ch === '?') && (i + 1 >= maxPos || /\s/.test(source[i + 1]))) {
      const beforeDot = source.slice(Math.max(pos, i - 16), i);
      if (!ABBREV_DOT_RE.test(beforeDot)) {
        // If closing quote is immediately followed by ". (Author, Year)", allow grabbing the citation right after "."!
        const nextTrim = source.slice(i + 1, Math.min(maxPos, i + 45)).trimStart();
        if (i - pos <= 3 && /^(\(|\[)/.test(nextTrim)) continue;
        return i + 1;
      }
    }
  }
  return maxPos;
}

// Extract direct quotations ("...", “...”, «...», attributed '...') accurately per paragraph
// and link each quotation to nearby citations within the SAME sentence (both BEFORE and AFTER the quote!).
export function extractDirectQuotations(bodyText, inTextCitations = []) {
  const source = String(bodyText || '');
  if (!source.trim()) return [];

  const quotes = [];
  const paragraphs = [];
  let cursor = 0;
  for (const part of source.split(/\n\s*\n/)) {
    const at = source.indexOf(part, cursor);
    if (at >= 0) {
      paragraphs.push({ text: part, start: at, end: at + part.length });
      cursor = at + part.length;
    }
  }

  const citeSpans = (Array.isArray(inTextCitations) ? inTextCitations : [])
    .filter((c) => !c.from_footnote && Number.isInteger(c.position));

  const tryAddQuote = (para, innerStartRel, innerEndRel, fullStartRel, fullEndRel, kind) => {
    const innerText = para.text.slice(innerStartRel, innerEndRel).trim();
    const words = innerText.match(/[\p{L}\p{N}]+/gu) || [];
    const absStart = para.start + fullStartRel;
    const absEnd = para.start + fullEndRel;

    // Look for linked citations strictly within the SAME sentence (before or after the quote)
    const beforeLimit = findEnclosingSentenceStart(source, para.start, absStart);
    const afterLimit = findEnclosingSentenceEnd(source, para.end, absEnd);
    const linked = citeSpans.find((c) => {
      const cEnd = c.end_position ?? (c.position + (c.raw?.length || 1));
      const beforeMatch = cEnd <= absStart && c.position >= beforeLimit;
      const afterMatch = c.position >= absEnd && cEnd <= afterLimit;
      const insideMatch = c.position >= absStart && cEnd <= absEnd;
      return beforeMatch || afterMatch || insideMatch;
    }) || null;

    // Fallback check for nearby textual citation or statutory attribution
    const beforeSlice = source.slice(beforeLimit, absStart);
    const afterSlice = source.slice(absEnd, afterLimit);
    const hasFallbackCite = Boolean(
      linked
      || /\([A-ZÀ-Þ][\p{L}\s.&,'’-]+(?:,|\s+)(?:(?:18|19|20)\d{2}[a-z]?|t\.?\s*t\.?|n\.?\s*d\.?)/u.test(beforeSlice + ' ' + afterSlice)
      || /\[\d+(?:\s*[-–,;]\s*\d+)*\]/.test(afterSlice)
      || extractStatuteKey(beforeSlice)
      || extractStatuteKey(afterSlice),
    );

    // Filter out short scare-quotes / UI button labels like "klik", "submit", "user"
    if (kind === 'single') {
      if (words.length < 5) return;
      if (!QUOTE_ATTRIBUTION_RE.test(beforeSlice.slice(-80)) && !hasFallbackCite) return;
    } else {
      if (words.length < 4 && !(words.length >= 3 && hasFallbackCite)) return;
      if (innerText.length < 18 && !hasFallbackCite) return;
    }

    const citationRaw = linked?.raw || null;
    const locatorWindow = `${citationRaw || ''} ${beforeSlice.slice(-40)} ${afterSlice.slice(0, 60)}`;
    const hasPageNumber = PAGE_LOCATOR_RE.test(locatorWindow);

    quotes.push({
      text: source.slice(absStart, absEnd),
      inner_text: innerText,
      start_pos: absStart,
      end_pos: absEnd,
      word_count: words.length,
      is_block_quote: words.length >= 40,
      has_citation: hasFallbackCite,
      citation: citationRaw,
      has_page_number: hasPageNumber,
      status: hasFallbackCite ? 'properly_cited' : 'missing_citation',
    });
  };

  const isValidQuoteSpan = (inner) => {
    const lineBreaks = (inner.match(/\n/g) || []).length;
    if (lineBreaks > 6) return false;
    if (lineBreaks > 0 && /(?:^|\n)\s*(?:bab\s+[ivxlcdm0-9]+\b[^\n]{0,40}|daftar\s+pustaka|referensi|references|bibliography)\s*(?:\n|$)/i.test(inner)) {
      return false;
    }
    return true;
  };

  for (const para of paragraphs) {
    const p = para.text;
    // 1. Curly double quotes “...” (supports multi-line PDF wraps within paragraph)
    for (const m of p.matchAll(/“([^“”]{10,1500})”/g)) {
      if (isValidQuoteSpan(m[1])) {
        tryAddQuote(para, m.index + 1, m.index + m[0].length - 1, m.index, m.index + m[0].length, 'curly');
      }
    }
    // 2. Guillemets «...»
    for (const m of p.matchAll(/«([^«»]{10,1500})»/g)) {
      if (isValidQuoteSpan(m[1])) {
        tryAddQuote(para, m.index + 1, m.index + m[0].length - 1, m.index, m.index + m[0].length, 'guillemet');
      }
    }
    // 3. Straight double quotes "..." (supports multi-line PDF wraps within paragraph, max 6 lines)
    for (const m of p.matchAll(/"([^"]{10,1500})"/g)) {
      if (isValidQuoteSpan(m[1])) {
        tryAddQuote(para, m.index + 1, m.index + m[0].length - 1, m.index, m.index + m[0].length, 'straight');
      }
    }
    // 4. Attributed single quotes ‘...’ (only when preceded by attribution verb)
    for (const m of p.matchAll(/‘([^‘’]{20,1000})’/g)) {
      if (isValidQuoteSpan(m[1])) {
        tryAddQuote(para, m.index + 1, m.index + m[0].length - 1, m.index, m.index + m[0].length, 'single');
      }
    }
  }

  // Deduplicate overlapping quotes
  quotes.sort((a, b) => a.start_pos - b.start_pos);
  const deduped = [];
  for (const q of quotes) {
    if (deduped.some((d) => q.start_pos < d.end_pos && d.start_pos < q.end_pos)) continue;
    deduped.push(q);
  }
  return deduped;
}

function compareEntryWithMetadata(entry, meta) {
  const mismatches = [];
  const verifiedFields = [];

  if (meta.doi) verifiedFields.push('doi');

  // Compare publication year
  if (meta.year && entry.year && !entry.is_no_date) {
    if (String(meta.year) !== String(entry.year).slice(0, 4)) {
      mismatches.push({
        field: 'year',
        entry_value: entry.year,
        source_value: String(meta.year),
        message: `Tahun publikasi pada daftar pustaka (${entry.year}) tidak cocok dengan metadata sumber (${meta.year}).`,
      });
    } else {
      verifiedFields.push('year');
    }
  }

  // Compare primary author surname (diacritic-normalized)
  if (Array.isArray(meta.authors) && meta.authors.length > 0 && entry.author_key) {
    const lowerRaw = normalizeKey(entry.raw);
    const authorMatch = meta.authors.some((a) => {
      const normA = normalizeKey(a);
      const parts = normA.split(/[\s,]+/).filter((w) => w.length >= 2);
      const family = parts[parts.length - 1] || '';
      return (family && (family === entry.author_key || lowerRaw.includes(family)))
        || parts.some((p) => p.length >= 3 && (p === entry.author_key || (entry.author_tokens || []).includes(p)));
    });
    if (!authorMatch) {
      mismatches.push({
        field: 'author',
        entry_value: entry.author_key,
        source_value: meta.authors.slice(0, 3).join(', '),
        message: `Nama penulis pada daftar pustaka tidak cocok dengan metadata sumber (${meta.authors.slice(0, 3).join(', ')}).`,
      });
    } else {
      verifiedFields.push('author');
    }
  }

  // Compare title words overlap (diacritic & hyphen normalized)
  if (meta.title) {
    const normTitle = normalizeKey(meta.title).replace(/[^\p{L}\p{N}\s]/gu, ' ');
    const titleWords = normTitle.split(/\s+/).filter((w) => w.length > 3);
    const rawNorm = normalizeKey(entry.raw).replace(/[^\p{L}\p{N}\s]/gu, ' ');
    const hitCount = titleWords.filter((w) => rawNorm.includes(w)).length;
    if (titleWords.length >= 2 && hitCount / titleWords.length >= 0.4) {
      verifiedFields.push('title');
    } else if (titleWords.length >= 3 && hitCount === 0) {
      mismatches.push({
        field: 'title',
        entry_value: entry.raw.slice(0, 100),
        source_value: meta.title,
        message: `Judul pada daftar pustaka tidak cocok dengan judul DOI resmi ("${meta.title}").`,
      });
    }
  }

  if (meta.journal && normalizeKey(entry.raw).includes(normalizeKey(meta.journal).slice(0, 12))) {
    verifiedFields.push('journal');
  }
  if (meta.volume && entry.volume && String(meta.volume) === String(entry.volume)) {
    verifiedFields.push('volume');
  }
  if (meta.pages && entry.pages && entry.pages.replace(/\s+/g, '') === String(meta.pages).replace(/\s+/g, '')) {
    verifiedFields.push('pages');
  }

  let status = 'verified';
  if (mismatches.length > 0) status = 'metadata_mismatch';
  else if (verifiedFields.length < 3) status = 'partially_verified';

  return { status, verified_fields: verifiedFields, mismatches };
}

export async function verifyDoiMetadata(doi, entry, { fetchImpl = fetch, timeoutMs = 4500 } = {}) {
  const resolved = await resolveAcademicSourceByDoi(doi, { fetchImpl, timeoutMs });

  if (!resolved.found) {
    return {
      doi,
      status: resolved.invalid_doi ? 'invalid_doi' : 'source_unavailable',
      metadata_status: resolved.metadata_status,
      accessibility_status: resolved.accessibility_status,
      providers_consulted: resolved.providers_consulted,
      source: resolved.providers_consulted.join('+'),
      title: null,
      mismatches: [],
      verified_fields: [],
      reason: resolved.reason,
    };
  }

  const comparison = compareEntryWithMetadata(entry, resolved);
  const metadataStatusLabel = comparison.status === 'verified'
    ? SOURCE_STATUS.METADATA_VERIFIED
    : (comparison.status === 'metadata_mismatch'
      ? SOURCE_STATUS.METADATA_MISMATCH
      : SOURCE_STATUS.PARTIALLY_VERIFIED);

  return {
    doi,
    status: comparison.status,
    metadata_status: metadataStatusLabel,
    accessibility_status: resolved.accessibility_status,
    providers_consulted: resolved.providers_consulted,
    source: resolved.source,
    title: resolved.title,
    authors: resolved.authors,
    year: resolved.year,
    journal: resolved.journal,
    publisher: resolved.publisher || null,
    url: resolved.url,
    oa_url: resolved.oa_url || null,
    repository_institution: resolved.repository_institution || null,
    version_type: resolved.version_type || null,
    is_oa: resolved.is_oa,
    full_text_verified: Boolean(resolved.full_text_verified),
    abstract: resolved.abstract || null,
    verified_fields: comparison.verified_fields,
    mismatches: comparison.mismatches,
    claim_support_note: resolved.abstract
      ? `Metadata terverifikasi (${metadataStatusLabel}) dan abstrak terbuka berhasil diakses (${resolved.accessibility_status}).`
      : (resolved.accessibility_status === SOURCE_STATUS.PAYWALLED
        ? 'Metadata DOI terverifikasi, tetapi teks penuh berada di balik paywall (Paywalled) dan tidak diakses oleh RUNUT.'
        : 'Metadata DOI terverifikasi (Metadata Only), namun teks penuh tidak tersedia sehingga dukungan klaim perlu diperiksa manual.'),
  };
}

async function searchCrossrefByQuery(query, entry, fetchImpl, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(
      `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(query)}&rows=3`,
      {
        method: 'GET',
        headers: { Accept: 'application/json', 'User-Agent': 'Runut/1.0 (mailto:support@runut.local)' },
        signal: ctrl.signal,
      },
    );
    if (!res.ok) return { found: false, unavailable: res.status >= 500 };
    const data = await res.json().catch(() => null);
    for (const item of (data?.message?.items || [])) {
      const title = Array.isArray(item.title) ? item.title[0] : (item.title || null);
      const authors = (item.author || []).map((a) => a.family || a.name || '').filter(Boolean);
      const dateParts = item?.published?.['date-parts']?.[0] || item?.issued?.['date-parts']?.[0] || [];
      const candidate = {
        doi: item.DOI || null,
        title,
        authors,
        year: dateParts[0] || null,
        journal: Array.isArray(item['container-title']) ? item['container-title'][0] : (item.publisher || null),
        url: item.URL || (item.DOI ? `https://doi.org/${item.DOI}` : null),
      };
      const cmp = compareEntryWithMetadata(entry, candidate);
      const hasTitleMatch = cmp.verified_fields.includes('title');
      const hasAuthorOrYear = cmp.verified_fields.includes('author') || cmp.verified_fields.includes('year');
      if (hasTitleMatch && hasAuthorOrYear) {
        return { found: true, source: 'crossref', candidate, comparison: cmp };
      }
    }
    return { found: false, unavailable: false };
  } catch {
    return { found: false, unavailable: true };
  } finally {
    clearTimeout(timer);
  }
}

async function searchOpenAlexByQuery(query, entry, fetchImpl, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(
      `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=3`,
      {
        method: 'GET',
        headers: { Accept: 'application/json', 'User-Agent': 'Runut/1.0 (mailto:support@runut.local)' },
        signal: ctrl.signal,
      },
    );
    if (!res.ok) return { found: false, unavailable: res.status >= 500 };
    const data = await res.json().catch(() => null);
    for (const work of (data?.results || [])) {
      const doi = work.doi ? String(work.doi).replace(/^https?:\/\/doi\.org\//i, '') : null;
      const candidate = {
        doi,
        title: work.title || null,
        authors: (work.authorships || []).map((a) => a?.author?.display_name || '').filter(Boolean),
        year: work.publication_year || null,
        journal: work?.primary_location?.source?.display_name || null,
        url: work?.open_access?.oa_url || work?.primary_location?.landing_page_url || (doi ? `https://doi.org/${doi}` : null),
      };
      const cmp = compareEntryWithMetadata(entry, candidate);
      const hasTitleMatch = cmp.verified_fields.includes('title');
      const hasAuthorOrYear = cmp.verified_fields.includes('author') || cmp.verified_fields.includes('year');
      if (hasTitleMatch && hasAuthorOrYear) {
        return { found: true, source: 'openalex', candidate, comparison: cmp };
      }
    }
    return { found: false, unavailable: false };
  } catch {
    return { found: false, unavailable: true };
  } finally {
    clearTimeout(timer);
  }
}

async function searchExternalByBibliographicQuery(entry, fetchImpl, timeoutMs) {
  const query = String(entry.raw || '')
    .replace(/^\[\d+\]\s*/, '')
    .replace(/^(?:\d+[.)]|\(\d+\))\s+/, '')
    .replace(URL_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  if (query.length < 15) return { found: false, unavailable: false, source: 'none' };

  // 1. Check arXiv directly if entry contains an arXiv ID
  if (entry.arxiv_ids?.length > 0) {
    const ax = await queryArxivById(entry.arxiv_ids[0], { fetchImpl, timeoutMs });
    if (ax.found) {
      const cmp = compareEntryWithMetadata(entry, ax);
      return { found: true, source: 'arxiv', candidate: ax, comparison: cmp };
    }
  }

  // 2. Query Crossref & OpenAlex in parallel for fast academic article verification
  const [crRes, oaRes] = await Promise.all([
    searchCrossrefByQuery(query, entry, fetchImpl, timeoutMs),
    searchOpenAlexByQuery(query, entry, fetchImpl, timeoutMs),
  ]);
  if (crRes.found) return crRes;
  if (oaRes.found) return oaRes;

  // 3. Free Open Library lookup for books / ISBNs (very common in Indonesian theses: Sugiyono, Moleong, Kotler, etc.)
  const looksLikeBook = (entry.isbns?.length > 0)
    || (!entry.volume && !entry.issue && (entry.title_guess?.length >= 8));
  if (looksLikeBook) {
    const bookQuery = `${entry.author_key || ''} ${entry.title_guess || ''}`.trim() || query;
    const book = await queryOpenLibraryBook({
      isbn: entry.isbns?.[0] || '',
      query: bookQuery,
    }, { fetchImpl, timeoutMs });
    if (book.found) {
      const cmp = compareEntryWithMetadata(entry, book);
      const hasTitleMatch = cmp.verified_fields.includes('title');
      const hasAuthorOrYear = cmp.verified_fields.includes('author') || cmp.verified_fields.includes('year');
      if (hasTitleMatch && hasAuthorOrYear) {
        return { found: true, source: 'openlibrary', candidate: book, comparison: cmp };
      }
    }
  }

  return {
    found: false,
    unavailable: Boolean(crRes.unavailable && oaRes.unavailable),
    source: 'crossref+openalex+openlibrary',
  };
}

export async function validateCitations(text, {
  verifyExternal = false,
  footnotesText = '',
  fetchImpl = fetch,
  timeoutMs = 4500,
  maxBudgetMs = 10000,
} = {}) {
  const source = String(text || '');
  const bib = findBibliographySection(source);
  const bodyText = bib.found ? source.slice(0, bib.start) : source;
  const bibEntries = parseBibliographyEntries(bib.body);

  const hasNumericBib = bibEntries.some((e) => e.ieee_number !== null);
  const inTextBody = extractCitationsFromText(bodyText, { fromFootnote: false, allowSuperscripts: hasNumericBib });
  const inTextFootnotes = footnotesText && String(footnotesText).trim()
    ? extractCitationsFromText(String(footnotesText), { fromFootnote: true, allowSuperscripts: false })
    : [];
  const inText = [...inTextBody, ...inTextFootnotes];

  const directQuotations = extractDirectQuotations(bodyText, inTextBody);
  const detectedStyle = detectCitationStyle(inText, bibEntries);

  const missingReferences = [];
  const unusedReferences = [];
  const duplicateReferences = [];
  const incompleteReferences = [];
  const metadataMismatches = [];
  const formattingIssues = [];
  const doiChecks = [];

  if (detectedStyle === 'mixed') {
    formattingIssues.push({
      type: 'mixed_citation_style',
      message: 'Dokumen mencampurkan gaya sitasi author-year (APA/Harvard) dan numerik (IEEE/Vancouver). Gunakan satu gaya sitasi secara konsisten.',
    });
  }

  // Flag direct quotations that lack citation attribution
  const uncitedQuotations = directQuotations.filter((q) => !q.has_citation);
  for (const uq of uncitedQuotations) {
    formattingIssues.push({
      type: 'uncited_direct_quotation',
      position: uq.start_pos,
      snippet: uq.text.slice(0, 120),
      message: 'Kutipan langsung terdeteksi tanpa sitasi sumber yang jelas di sekitarnya. Tambahkan rujukan penulis, tahun, dan nomor halaman.',
    });
  }

  const seenEntries = new Map();
  for (const entry of bibEntries) {
    if (entry.incomplete) {
      incompleteReferences.push({
        index: entry.index,
        entry: entry.raw,
        missing_fields: entry.missing_fields,
      });
    }
    const norm = normalizeKey(entry.raw).replace(/\s+/g, ' ').trim();
    if (seenEntries.has(norm)) {
      duplicateReferences.push({
        entry: entry.raw,
        first_index: seenEntries.get(norm),
        duplicate_index: entry.index,
      });
    } else {
      seenEntries.set(norm, entry.index);
    }
  }

  const matchedBibIndices = new Set();

  const entryMatchesCitation = (entry, cite) => {
    // 1. Exact statutory key match (e.g., UU No. 20 Tahun 2003 <-> Undang-Undang Republik Indonesia Nomor 20 Tahun 2003)
    if (cite.statute_key && entry.statute_key && cite.statute_key === entry.statute_key) {
      return true;
    }

    const keysToTry = Array.from(new Set([
      ...(Array.isArray(cite.author_keys) ? cite.author_keys : []),
      ...(cite.author_key ? [cite.author_key] : []),
      ...(Array.isArray(cite.alt_author_keys) ? cite.alt_author_keys : []),
    ].filter(Boolean)));

    for (const authorKey of keysToTry) {
      if (entry.author_key === authorKey) return true;
      if (Array.isArray(entry.author_tokens) && entry.author_tokens.includes(authorKey)) return true;

      // Match institutional/standard acronyms inside the entry when years match (e.g. WCAG 2.2 <-> W3C 2023)
      if (cite.year && entry.year === cite.year && authorKey.length >= 2) {
        const escaped = authorKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').test(normalizeKey(entry.raw))) {
          return true;
        }
      }
    }
    return false;
  };

  const yearMatches = (entry, cite) => {
    if (!cite.year || !entry.year) return true;
    if (cite.is_no_date && entry.is_no_date) return true;
    return String(entry.year) === String(cite.year)
      || String(entry.year).slice(0, 4) === String(cite.year).slice(0, 4);
  };

  const annotatedInText = [];

  for (const cite of inText) {
    let matched = false;
    if (cite.format === 'ieee') {
      if (bib.found && !hasNumericBib && bibEntries.length > 0) {
        // Non-numeric bibliography with stray [1] markers in text (e.g., array index or footnote marker)
        annotatedInText.push({ ...cite, matched: false });
        continue;
      }
      let allMatched = true;
      for (const num of cite.numbers) {
        const found = bibEntries.find((e) => e.ieee_number === num || e.index === num);
        if (!found) {
          allMatched = false;
          missingReferences.push({ citation: `[${num}]`, position: cite.position, reason: 'Nomor sitasi tidak ditemukan di daftar pustaka.' });
        } else {
          matchedBibIndices.add(found.index);
        }
      }
      matched = allMatched && cite.numbers.length > 0;
    } else if (cite.format === 'author_year') {
      const exactMatches = bibEntries.filter((e) => entryMatchesCitation(e, cite) && yearMatches(e, cite));
      if (exactMatches.length > 0) {
        matched = true;
        for (const m of exactMatches) matchedBibIndices.add(m.index);
      } else if (bib.found) {
        // Skip false missing_references for casual statutory narrative mentions if bibliography has no statutes
        if (cite.is_statutory && !bibEntries.some((e) => e.statute_key)) {
          annotatedInText.push({ ...cite, matched: false });
          continue;
        }
        const sameAuthorDiffYear = bibEntries.find((e) => entryMatchesCitation(e, cite) && e.year && cite.year && !yearMatches(e, cite));
        if (sameAuthorDiffYear) {
          matched = true;
          matchedBibIndices.add(sameAuthorDiffYear.index);
          metadataMismatches.push({
            type: 'in_text_year_mismatch',
            citation: cite.raw,
            bibliography_entry: sameAuthorDiffYear.raw,
            message: `Tahun sitasi dalam teks (${cite.year}) berbeda dengan tahun di daftar pustaka (${sameAuthorDiffYear.year}).`,
          });
        } else {
          missingReferences.push({ citation: cite.raw, position: cite.position, reason: 'Sitasi dalam teks belum memiliki entri yang cocok di daftar pustaka.' });
        }
      }
    }
    annotatedInText.push({ ...cite, matched });
  }

  // Also match bibliography entries whose primary author surname, institutional acronym,
  // or statute is explicitly mentioned in the body or footnotes prose.
  const GENERIC_NON_AUTHOR = new Set([
    'jurnal', 'journal', 'artikel', 'article', 'prosiding', 'proceedings', 'buku', 'book',
    'laporan', 'report', 'skripsi', 'tesis', 'disertasi', 'penelitian', 'analisis', 'sistem',
    'metode', 'hasil', 'pendahuluan', 'kesimpulan', 'daftar', 'pustaka', 'tabel', 'gambar',
    'bab', 'vol', 'nomor', 'edisi', 'penerbit', 'universitas', 'institut', 'fakultas',
    'kementerian', 'badan', 'lembaga', 'direktorat', 'departemen', 'undang', 'peraturan',
  ]);
  const escapeRe = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const combinedBodyLower = normalizeKey(`${bodyText}\n${footnotesText || ''}`);

  for (const entry of bibEntries) {
    if (matchedBibIndices.has(entry.index)) continue;
    const primary = entry.author_key;
    if (!primary || GENERIC_NON_AUTHOR.has(primary)) continue;

    const firstTokenRaw = entry.raw.replace(/^\[\d+\]\s*/, '').replace(/^(?:\d+[.)]|\(\d+\))\s+/, '').split(/[\s.,:(]/)[0] || '';
    const isShortAcronym = /^[A-Z0-9]{2,5}$/.test(firstTokenRaw);
    if (primary.length >= 4 || isShortAcronym) {
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(primary)}(?![\\p{L}\\p{N}])`, 'iu');
      if (re.test(combinedBodyLower)) {
        matchedBibIndices.add(entry.index);
      }
    }
  }

  for (const entry of bibEntries) {
    if (!matchedBibIndices.has(entry.index)) {
      unusedReferences.push({
        index: entry.index,
        entry: entry.raw,
        note: 'Entri daftar pustaka ini tidak ditemukan dikutip di dalam tubuh naskah.',
      });
    }
  }

  const verifiedAbstractSources = [];
  const bibliographyVerification = new Array(bibEntries.length);
  const perEntryDoiChecks = Array.from({ length: bibEntries.length }, () => []);
  const MAX_NON_DOI_LOOKUPS = 30;
  const deadline = Date.now() + maxBudgetMs;
  const perReqTimeout = Math.min(timeoutMs, 2500);
  let nonDoiLookups = 0;

  const processEntry = async (entry, idx) => {
    const citedInText = matchedBibIndices.has(entry.index);
    const usageNote = citedInText
      ? 'Digunakan dalam sitasi tubuh naskah.'
      : 'Entri daftar pustaka ini tidak ditemukan dikutip di dalam tubuh naskah. Pertimbangkan untuk menambahkan sitasinya atau menghapusnya dari daftar pustaka.';

    let entryVerification = {
      index: entry.index,
      entry: entry.raw,
      cited_in_text: citedInText,
      usage_note: usageNote,
      verification_status: 'unverified',
      verification_note: 'Verifikasi daring belum dijalankan untuk entri ini.',
      matched_title: null,
      matched_doi: entry.dois[0] || null,
      matched_url: entry.urls[0] || null,
      source_provider: null,
    };

    const budgetRemaining = () => deadline - Date.now();

    if (entry.dois.length > 0) {
      for (const doi of entry.dois) {
        if (verifyExternal && budgetRemaining() > 300) {
          const check = await verifyDoiMetadata(doi, entry, {
            fetchImpl,
            timeoutMs: Math.min(perReqTimeout, Math.max(400, budgetRemaining())),
          });
          perEntryDoiChecks[idx].push(check);
          if (check.mismatches?.length) {
            for (const m of check.mismatches) {
              metadataMismatches.push({
                type: 'doi_metadata_mismatch',
                doi,
                field: m.field,
                entry_value: m.entry_value,
                source_value: m.source_value,
                message: m.message,
              });
            }
          }
          if (check.abstract) {
            verifiedAbstractSources.push({
              title: check.title || doi,
              author: Array.isArray(check.authors) ? check.authors.join(', ') : null,
              year: check.year || null,
              doi,
              url: check.oa_url || check.url || `https://doi.org/${doi}`,
              source_type: 'external_academic_abstract',
              accessibility_status: check.accessibility_status || SOURCE_STATUS.OPEN_ACCESS,
              text: check.abstract,
            });
          }
          entryVerification = {
            ...entryVerification,
            verification_status: check.status === 'invalid_doi'
              ? 'not_found'
              : (check.status === 'source_unavailable' ? 'unverified' : check.status),
            verification_note: check.status === 'verified' || check.status === 'partially_verified'
              ? `Terverifikasi melalui DOI pada ${check.source || 'basis data ilmiah'}.`
              : (check.status === 'metadata_mismatch'
                ? 'DOI ditemukan, tetapi terdapat ketidaksesuaian metadata (penulis/tahun/judul).'
                : (check.status === 'invalid_doi'
                  ? 'DOI tidak ditemukan pada basis data ilmiah (Crossref/OpenAlex/DataCite).'
                  : 'Layanan verifikasi daring tidak dapat dijangkau sementara.')),
            matched_title: check.title || null,
            matched_doi: doi,
            matched_url: check.oa_url || check.url || `https://doi.org/${doi}`,
            source_provider: check.source || null,
          };
        } else {
          perEntryDoiChecks[idx].push({
            doi,
            status: 'unverified',
            metadata_status: SOURCE_STATUS.UNVERIFIED,
            accessibility_status: SOURCE_STATUS.UNVERIFIED,
            source: 'offline',
            verified_fields: [],
            mismatches: [],
            reason: 'Verifikasi eksternal tidak dijalankan; aktifkan verify_citations untuk memeriksa metadata DOI via Crossref/OpenAlex/DataCite/Unpaywall/Semantic Scholar/DOAJ.',
          });
        }
      }
    } else if (verifyExternal && nonDoiLookups < MAX_NON_DOI_LOOKUPS && budgetRemaining() > 300) {
      nonDoiLookups += 1;
      const reqTimeout = Math.min(perReqTimeout, Math.max(400, budgetRemaining()));
      const lookup = await searchExternalByBibliographicQuery(entry, fetchImpl, reqTimeout);
      if (lookup.found) {
        const cmpStatus = lookup.comparison.status;
        if (lookup.candidate.abstract) {
          verifiedAbstractSources.push({
            title: lookup.candidate.title || entry.raw.slice(0, 80),
            author: Array.isArray(lookup.candidate.authors) ? lookup.candidate.authors.join(', ') : null,
            year: lookup.candidate.year || null,
            doi: lookup.candidate.doi || null,
            url: lookup.candidate.oa_url || lookup.candidate.url || null,
            source_type: 'external_academic_abstract',
            accessibility_status: lookup.candidate.is_oa ? SOURCE_STATUS.OPEN_ACCESS : SOURCE_STATUS.METADATA_ONLY,
            text: lookup.candidate.abstract,
          });
        }
        entryVerification = {
          ...entryVerification,
          verification_status: cmpStatus,
          verification_note: cmpStatus === 'metadata_mismatch'
            ? `Referensi ditemukan di ${lookup.source}, namun terdapat perbedaan metadata (tahun/penulis).`
            : `Terverifikasi secara daring melalui ${lookup.source}.`,
          matched_title: lookup.candidate.title || null,
          matched_doi: lookup.candidate.doi || null,
          matched_url: lookup.candidate.url || null,
          source_provider: lookup.source,
        };
      } else if (entry.urls.length > 0 && budgetRemaining() > 300) {
        const targetUrl = entry.urls[0];
        const fetched = await fetchAndExtractSource(targetUrl, {
          fetchImpl,
          timeoutMs: Math.min(perReqTimeout, Math.max(400, budgetRemaining())),
        });
        if (fetched.ok) {
          const pageText = normalizeKey(`${fetched.title || ''} ${fetched.text || ''}`);
          const entryWords = normalizeKey(entry.raw).replace(URL_RE, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 4);
          const overlap = entryWords.filter((w) => pageText.includes(w)).length;
          const strongMatch = entryWords.length >= 2 && overlap >= 2;
          entryVerification = {
            ...entryVerification,
            verification_status: strongMatch ? 'verified' : 'partially_verified',
            verification_note: strongMatch
              ? 'Tautan sumber aktif dan isi halaman cocok dengan entri daftar pustaka.'
              : 'Tautan sumber aktif dan dapat diakses, namun kecocokan metadata perlu ditinjau singkat.',
            matched_title: fetched.title || null,
            matched_url: fetched.url || targetUrl,
            source_provider: 'url_check',
          };
        } else if (fetched.accessibility_status === 'Paywalled') {
          entryVerification = {
            ...entryVerification,
            verification_status: 'partially_verified',
            verification_note: 'Tautan sumber aktif (berbayar/paywalled); artikel/jurnal terkonfirmasi tersedia.',
            matched_url: targetUrl,
            source_provider: 'url_check',
          };
        } else {
          entryVerification = {
            ...entryVerification,
            verification_status: 'not_found',
            verification_note: 'Tautan pada daftar pustaka tidak dapat diakses atau tidak ditemukan di basis data ilmiah.',
            matched_url: targetUrl,
            source_provider: 'url_check',
          };
        }
      } else if (!lookup.unavailable) {
        entryVerification = {
          ...entryVerification,
          verification_status: 'not_found',
          verification_note: 'Tidak ditemukan kecocokan pada basis data ilmiah terbuka (Crossref/OpenAlex/Open Library); pastikan judul, penulis, dan tahun terbit sudah benar.',
          source_provider: lookup.source,
        };
      }
    }

    bibliographyVerification[idx] = entryVerification;
  };

  // Verify bibliography entries concurrently (6 at a time) within maxBudgetMs so external lookups stay fast.
  let nextIdx = 0;
  const concurrency = Math.min(6, Math.max(1, bibEntries.length));
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (nextIdx < bibEntries.length) {
        const current = nextIdx++;
        await processEntry(bibEntries[current], current);
      }
    }),
  );

  for (const list of perEntryDoiChecks) {
    doiChecks.push(...list);
  }

  const verifiedReferences = bibliographyVerification.filter(
    (b) => b.verification_status === 'verified' || b.verification_status === 'partially_verified',
  );
  const citedQuotationsCount = directQuotations.filter((q) => q.has_citation).length;

  return {
    detected_style: detectedStyle,
    bibliography_found: bib.found,
    bibliography_auto_detected: Boolean(bib.auto_detected),
    bibliography_heading: bib.heading || null,
    bibliography_protected: true,
    bibliography_start: bib.start,
    bibliography_end: bib.end,
    in_text_count: inText.length,
    in_text_citations: annotatedInText.slice(0, 250).map((c) => ({
      raw: c.raw,
      format: c.format,
      author_key: c.author_key || null,
      year: c.year || null,
      numbers: c.numbers || null,
      position: c.position,
      end_position: c.end_position ?? (c.position + (c.raw?.length || 0)),
      matched: Boolean(c.matched),
      from_footnote: Boolean(c.from_footnote),
    })),
    direct_quotations_count: directQuotations.length,
    cited_quotations_count: citedQuotationsCount,
    uncited_quotations_count: directQuotations.length - citedQuotationsCount,
    direct_quotations: directQuotations.slice(0, 100),
    bibliography_count: bibEntries.length,
    verified_count: verifiedReferences.length,
    verified_references: verifiedReferences,
    bibliography_verification: bibliographyVerification,
    missing_references: missingReferences,
    unused_references: unusedReferences,
    duplicate_references: duplicateReferences,
    incomplete_references: incompleteReferences,
    metadata_mismatches: metadataMismatches,
    formatting_issues: formattingIssues,
    doi_checks: doiChecks,
    accessible_sources: verifiedAbstractSources,
  };
}
