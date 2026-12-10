// Shared analysis highlight builder & tolerant text-matching engine
// Used by BOTH HighlightedText.vue (plain text view) and DocumentPreview.vue (PDF & DOCX template views)
// so all 7 Warna Laporan Analisis, finding IDs (#m-<id>), and click-to-jump behavior stay 100% in sync.
import { canon, CATEGORIES } from './categories.js'

export const PAPER_GROUP_PALETTE = {
  ai: {
    border: '#2563EB',
    bg: 'rgba(37, 99, 235, 0.20)',
    hoverBg: 'rgba(37, 99, 235, 0.32)',
    label: 'Indikator Gaya AI',
  },
  formality: {
    border: '#7E22CE',
    bg: 'rgba(126, 34, 206, 0.20)',
    hoverBg: 'rgba(126, 34, 206, 0.32)',
    label: 'Ejaan & Formalitas (KBBI)',
  },
  sim: {
    border: '#CA8A04',
    bg: 'rgba(202, 138, 4, 0.24)',
    hoverBg: 'rgba(202, 138, 4, 0.36)',
    label: 'Kemiripan Umum & Pengulangan',
  },
  strong: {
    border: '#DC2626',
    bg: 'rgba(220, 38, 38, 0.22)',
    hoverBg: 'rgba(220, 38, 38, 0.34)',
    label: 'Kecocokan Kuat Tanpa Sitasi',
  },
  citation: {
    border: '#EA580C',
    bg: 'rgba(234, 88, 12, 0.22)',
    hoverBg: 'rgba(234, 88, 12, 0.34)',
    label: 'Masalah Sitasi & Pustaka',
  },
  safe: {
    border: '#16A34A',
    bg: 'rgba(22, 163, 74, 0.20)',
    hoverBg: 'rgba(22, 163, 74, 0.32)',
    label: 'Aman / Kutipan Bersitasi Benar',
  },
  neutral: {
    border: '#6B7280',
    bg: 'rgba(107, 114, 128, 0.20)',
    hoverBg: 'rgba(107, 114, 128, 0.32)',
    label: 'Ungkapan Umum / Dikecualikan',
  },
}

const STRUCTURAL_CAPTION_RE = /^\s*(?:tabel|table|tbl\.?|gambar|gbr\.?|figure|fig\.?|bagan|grafik|diagram|lampiran|appendix|skema|peta|rumus|persamaan)\s+[0-9ivxlcdm]+(?:[.\-][0-9a-z]+)*(?:\s*[:.\-–—]|\s+\S|$)/i
const CAPTION_BODY_VERB_RE = /^\s*(?:tabel|table|tbl\.?|gambar|gbr\.?|figure|fig\.?|bagan|grafik|diagram|lampiran|appendix|skema|peta|rumus|persamaan)\s+[0-9ivxlcdm]+(?:[.\-][0-9a-z]+)*\s+(?:menunjukkan|memperlihatkan|menjelaskan|menyajikan|menggambarkan|merangkum|menampilkan|memuat|berisi|adalah|merupakan|di\s+atas|di\s+bawah|tersebut|shows?|presents?|illustrates?|summarizes?|displays?|contains?|demonstrates?|indicates?|depicts?|is|are|was|were)\b/i
const STRUCTURAL_HEADING_RE = /^\s*(?:(?:bab|chapter|bagian|subbab|section)\s+[0-9ivxlcdm]+\b|(?:[IVXLCDM]+\.|[A-Z]\.|\d+(?:\.\d+){0,4}\.?)\s+\S+|(?:daftar\s+(?:isi|tabel|gambar|lampiran|pustaka|singkatan|simbol)|kata\s+pengantar|abstrak|abstract|pendahuluan|tinjauan\s+pustaka|landasan\s+teori|metodologi\s+penelitian|metode\s+penelitian|hasil\s+dan\s+pembahasan|kesimpulan\s+dan\s+saran|kesimpulan|penutup|lembar\s+pengesahan|halaman\s+judul)\s*$)/i
const TOC_LEADER_RE = /(?:\.{3,}\s*\d+\s*$|\s{2,}\d{1,4}\s*$)/

export const statusOfIssue = (i) => i?.decision || 'active'

export function issueColorGroup(issue, mode = 'original') {
  if (mode === 'revised' && statusOfIssue(issue) === 'applied') return 'safe'
  if (statusOfIssue(issue) === 'rejected') return 'neutral'
  const c = canon(issue?.category || issue?.type)
  if (c === 'formality') return 'formality'
  if (c === 'repetition') return 'sim'
  return 'ai'
}

function escapeRegex(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function isStructuralLineText(line) {
  const trimmed = String(line || '').trim()
  if (!trimmed) return false
  const words = trimmed.split(/\s+/).filter(Boolean)
  if (STRUCTURAL_CAPTION_RE.test(trimmed) && words.length <= 22 && !CAPTION_BODY_VERB_RE.test(trimmed)) return true
  if (TOC_LEADER_RE.test(trimmed) && words.length <= 20) return true
  if (STRUCTURAL_HEADING_RE.test(trimmed) && words.length <= 16 && !/[.!?]$/.test(trimmed)) return true
  const letters = trimmed.replace(/[^\p{L}]/gu, '')
  if (letters.length >= 4 && words.length <= 16 && !/[a-z]/.test(trimmed) && !/[.!?]$/.test(trimmed)) return true
  return false
}

function isInsideStructuralLine(text, pos) {
  const lineStart = text.lastIndexOf('\n', Math.max(0, pos - 1)) + 1
  const lineEnd = text.indexOf('\n', pos)
  const line = text.slice(lineStart, lineEnd === -1 ? text.length : lineEnd)
  return isStructuralLineText(line)
}

function findAllOccurrences(text, needle, maxEnd, limit = 12) {
  const clean = String(needle || '').trim()
  if (clean.length < 3) return []
  const hay = text.slice(0, maxEnd)
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(clean)}(?![\\p{L}\\p{N}])`, 'giu')
  const spans = []
  let m
  while ((m = re.exec(hay)) !== null && spans.length < limit) {
    if (!isInsideStructuralLine(text, m.index)) {
      spans.push([m.index, m.index + m[0].length])
    }
    if (m.index === re.lastIndex) re.lastIndex += 1
  }
  return spans
}

export function buildDeterministicMarks(text = '', stats = {}) {
  const src = String(text || '')
  const st = stats || {}
  if (!src) return []

  const bibStart = st.citation_report?.bibliography_start
  const bodyEnd = typeof bibStart === 'number' && bibStart > 0 ? bibStart : src.length
  const out = []

  // 1. Masalah Sitasi (citation)
  const missingRefs = st.citation_report?.missing_references || []
  for (const m of missingRefs) {
    const raw = typeof m === 'string' ? m : (m?.citation || m?.raw || m?.text || '')
    if (!raw) continue
    for (const [s, e] of findAllOccurrences(src, raw, bodyEnd, 5)) {
      out.push({
        s,
        e,
        priority: 2,
        group: 'citation',
        color: 'var(--hl-citation-color)',
        bg: 'var(--hl-citation-bg)',
        badge: 'Masalah Sitasi & Pustaka',
        title: `Masalah Sitasi: "${raw}" belum ditemukan di Daftar Pustaka`,
      })
    }
  }

  // 2. Temuan Similarity Report (strong / safe / sim)
  const simFindings = st.similarity_report?.findings || []
  for (const f of simFindings.slice(0, 100)) {
    let color = 'var(--hl-sim-color)'
    let bg = 'var(--hl-sim-bg)'
    let badge = 'Kemiripan Umum'
    let group = 'sim'
    if (f.category === 'unattributed_overlap' || f.category === 'close_paraphrase') {
      color = 'var(--hl-strong-color)'
      bg = 'var(--hl-strong-bg)'
      badge = 'Kecocokan Kuat Tanpa Sitasi'
      group = 'strong'
    } else if (f.category === 'direct_quotation' || f.category === 'properly_cited') {
      color = 'var(--hl-safe-color)'
      bg = 'var(--hl-safe-bg)'
      badge = 'Kutipan Bersitasi Benar'
      group = 'safe'
    }

    const priority = (f.category === 'unattributed_overlap' || f.category === 'close_paraphrase') ? 2 : 3
    if (
      Number.isInteger(f.start_pos)
      && Number.isInteger(f.end_pos)
      && f.start_pos >= 0
      && f.end_pos > f.start_pos
      && f.end_pos <= bodyEnd
      && !isInsideStructuralLine(src, f.start_pos)
    ) {
      out.push({
        s: f.start_pos,
        e: f.end_pos,
        priority,
        group,
        color,
        bg,
        badge,
        title: `${badge}: ${f.explanation || f.original_passage || ''}`,
      })
      continue
    }

    const passage = String(f.original_passage || f.matching_phrase || '').trim()
    if (passage.length < 4) continue
    for (const [s, e] of findAllOccurrences(src, passage, bodyEnd, 6)) {
      out.push({
        s,
        e,
        priority,
        group,
        color,
        bg,
        badge,
        title: `${badge}: ${f.explanation || passage}`,
      })
    }
  }

  // 3. Kutipan Langsung & Sitasi Valid (safe / citation)
  const directQuotes = st.citation_report?.direct_quotations || st.similarity_report?.direct_quotations || []
  for (const q of directQuotes.slice(0, 60)) {
    if (
      Number.isInteger(q.start_pos)
      && Number.isInteger(q.end_pos)
      && q.start_pos >= 0
      && q.end_pos > q.start_pos
      && q.end_pos <= bodyEnd
    ) {
      out.push({
        s: q.start_pos,
        e: q.end_pos,
        priority: q.has_citation ? 3 : 2,
        group: q.has_citation ? 'safe' : 'citation',
        color: q.has_citation ? 'var(--hl-safe-color)' : 'var(--hl-citation-color)',
        bg: q.has_citation ? 'var(--hl-safe-bg)' : 'var(--hl-citation-bg)',
        badge: q.has_citation ? 'Kutipan Langsung Bersitasi' : 'Kutipan Langsung Tanpa Sitasi',
        title: q.has_citation
          ? `Kutipan langsung bersitasi (${q.citation || 'sumber terdeteksi'})${q.has_page_number ? ' dengan nomor halaman' : ''}`
          : 'Kutipan langsung terdeteksi tanpa sitasi sumber yang jelas di sekitarnya.',
      })
    }
  }

  const inTextList = st.citation_report?.in_text_citations || []
  if (inTextList.length > 0) {
    let citeMarkCount = 0
    for (const c of inTextList) {
      if (c.from_footnote || citeMarkCount >= 80) continue
      const s = c.position
      const e = c.end_position
      if (Number.isInteger(s) && Number.isInteger(e) && s >= 0 && e > s && e <= bodyEnd && !isInsideStructuralLine(src, s)) {
        if (c.matched || !st.citation_report?.bibliography_found) {
          out.push({
            s,
            e,
            priority: 3,
            group: 'safe',
            color: 'var(--hl-safe-color)',
            bg: 'var(--hl-safe-bg)',
            badge: 'Aman / Sitasi Terdeteksi',
            title: c.matched
              ? `Sitasi terhubung ke Daftar Pustaka: ${c.raw}`
              : `Sitasi dalam teks terdeteksi: ${c.raw}`,
          })
          citeMarkCount += 1
        }
      }
    }
  } else if (st.citation_report?.bibliography_found && (st.citation_report?.in_text_count || 0) > 0) {
    const missingSet = new Set(missingRefs.map((m) => String(typeof m === 'string' ? m : (m?.citation || '')).toLowerCase()))
    const validCiteRe = /\([A-ZÀ-Þ][\p{L}'’\- ]{1,45}(?:(?:et\.?\s*al\.?|dkk\.?)|(?:&|and|dan)\s+[A-ZÀ-Þ][\p{L}'’-]+)?,\s*(?:19|20)\d{2}[a-z]?\)/gu
    const bodyHay = src.slice(0, bodyEnd)
    let cm
    let safeCount = 0
    while ((cm = validCiteRe.exec(bodyHay)) !== null && safeCount < 25) {
      if (!missingSet.has(cm[0].toLowerCase()) && !isInsideStructuralLine(src, cm.index)) {
        out.push({
          s: cm.index,
          e: cm.index + cm[0].length,
          priority: 3,
          group: 'safe',
          color: 'var(--hl-safe-color)',
          bg: 'var(--hl-safe-bg)',
          badge: 'Aman / Kutipan Bersitasi Benar',
          title: `Sitasi terhubung ke Daftar Pustaka: ${cm[0]}`,
        })
        safeCount += 1
      }
    }
  }

  // 4. Ungkapan Umum / Dikecualikan (neutral)
  if (typeof bibStart === 'number' && bibStart >= 0 && bibStart < src.length) {
    const bibLineEnd = src.indexOf('\n', bibStart)
    const headingEnd = bibLineEnd === -1 ? Math.min(src.length, bibStart + 40) : bibLineEnd
    if (headingEnd > bibStart) {
      out.push({
        s: bibStart,
        e: headingEnd,
        priority: 4,
        group: 'neutral',
        color: 'var(--hl-neutral-color)',
        bg: 'var(--hl-neutral-bg)',
        badge: 'Ungkapan Umum / Dikecualikan',
        title: 'Bagian Daftar Pustaka dikecualikan dari perhitungan kemiripan teks.',
      })
    }
  }

  return out
}

export function buildHighlightMarks({ text = '', issues = [], stats = {}, mode = 'original', selected = null } = {}) {
  const src = String(text || '')
  if (!src) return []

  const aiMarks = [...(Array.isArray(issues) ? issues : [])]
    .filter((i) => statusOfIssue(i) !== 'rejected' || selected === i.id)
    .map((i) => {
      const s = i.start_pos ?? i.start
      const e = i.end_pos ?? i.end
      const catMeta = CATEGORIES[canon(i.category || i.type)]
      const decision = statusOfIssue(i)
      const group = issueColorGroup(i, mode)
      let title = catMeta.label
      if (mode === 'revised' && decision === 'applied') title = `Sudah diterapkan · ${catMeta.label}`
      else if (decision === 'rejected') title = `Ditolak · ${catMeta.label}`
      const textSlice = Number.isInteger(s) && Number.isInteger(e) && s >= 0 && e > s && e <= src.length
        ? src.slice(s, e)
        : ''
      // In revised mode on fixed-layout PDFs where in-place edit wasn't possible, fall back to original snippet
      const altText = mode === 'revised' && decision === 'applied'
        ? String(i.snippet || '')
        : String(i.suggestion || '')
      return {
        ...i,
        s,
        e,
        priority: selected === i.id ? 0 : 1,
        isIssue: true,
        group,
        title,
        text: textSlice || String(i.snippet || ''),
        altText: altText && altText !== textSlice ? altText : '',
      }
    })
    .filter((i) => Number.isInteger(i.s) && Number.isInteger(i.e) && i.s >= 0 && i.e > i.s && i.e <= src.length)

  const detMarks = buildDeterministicMarks(src, stats).map((d, idx) => ({
    ...d,
    id: `det-${d.group}-${idx}`,
    isIssue: false,
    text: src.slice(d.s, d.e),
    altText: '',
  }))

  const allCandidates = [...aiMarks, ...detMarks]
    .sort((a, b) => a.priority - b.priority || a.s - b.s || (b.e - b.s) - (a.e - a.s))

  const chosen = []
  const overlaps = (a, b) => a.s < b.e && b.s < a.e
  for (const cand of allCandidates) {
    if (chosen.some((c) => overlaps(c, cand))) continue
    chosen.push(cand)
  }
  chosen.sort((a, b) => a.s - b.s)
  return chosen
}

// ---- Tolerant Normalized-to-Raw Text Indexing (for PDF textContent & DOCX DOM text nodes) ----

function normalizeChar(ch) {
  if (ch === '\u00AD' || ch === '\u200B' || ch === '\uFEFF') return ''
  if (ch === '\uFB01') return 'fi'
  if (ch === '\uFB02') return 'fl'
  if (ch === '\u2018' || ch === '\u2019' || ch === '\u2032') return "'"
  if (ch === '\u201C' || ch === '\u201D' || ch === '\u00AB' || ch === '\u00BB') return '"'
  if (ch === '\u2013' || ch === '\u2014' || ch === '\u2212') return '-'
  if (/[\s\u00A0]/.test(ch)) return ' '
  return ch.toLowerCase()
}

export function normalizeSearchString(str) {
  let out = ''
  let prevSpace = true
  for (const ch of String(str || '')) {
    const mapped = normalizeChar(ch)
    if (!mapped) continue
    if (mapped === ' ') {
      if (!prevSpace) {
        out += ' '
        prevSpace = true
      }
    } else {
      out += mapped
      prevSpace = false
    }
  }
  return out.trim()
}

export function buildNormalizedIndex(rawText) {
  const src = String(rawText || '')
  let norm = ''
  const normToRawStart = []
  const normToRawEnd = []
  let prevSpace = true

  let alnum = ''
  const alnumToRawStart = []
  const alnumToRawEnd = []
  let prevAlnumSpace = true

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i]
    const mapped = normalizeChar(ch)
    if (!mapped) continue

    if (mapped === ' ') {
      if (!prevSpace) {
        norm += ' '
        normToRawStart.push(i)
        normToRawEnd.push(i + 1)
        prevSpace = true
      }
      if (!prevAlnumSpace) {
        alnum += ' '
        alnumToRawStart.push(i)
        alnumToRawEnd.push(i + 1)
        prevAlnumSpace = true
      }
      continue
    }

    for (const c of mapped) {
      norm += c
      normToRawStart.push(i)
      normToRawEnd.push(i + 1)
      prevSpace = false

      if (/[\p{L}\p{N}]/u.test(c)) {
        alnum += c
        alnumToRawStart.push(i)
        alnumToRawEnd.push(i + 1)
        prevAlnumSpace = false
      } else if (!prevAlnumSpace) {
        alnum += ' '
        alnumToRawStart.push(i)
        alnumToRawEnd.push(i + 1)
        prevAlnumSpace = true
      }
    }
  }

  return {
    raw: src,
    norm,
    normToRawStart,
    normToRawEnd,
    alnum,
    alnumToRawStart,
    alnumToRawEnd,
  }
}

function toAlnumQuery(str) {
  return normalizeSearchString(str)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function isRangeOverlapping(start, end, claimed) {
  for (const r of claimed) {
    if (start < r.end && r.start < end) return true
  }
  return false
}

function findUnclaimedInHaystack(haystack, needle, toStart, toEnd, approxNormPos, claimed) {
  if (!needle || needle.length < 2) return null
  const isWordChar = (c) => /[\p{L}\p{N}]/u.test(c || '')
  const requireWordBounds = needle.length <= 16 && isWordChar(needle[0]) && isWordChar(needle[needle.length - 1])

  const validAt = (idx) => {
    if (idx < 0 || idx + needle.length > haystack.length) return false
    if (requireWordBounds) {
      if (idx > 0 && isWordChar(haystack[idx - 1])) return false
      if (idx + needle.length < haystack.length && isWordChar(haystack[idx + needle.length])) return false
    }
    const rawStart = toStart[idx]
    const rawEnd = toEnd[idx + needle.length - 1]
    if (!Number.isInteger(rawStart) || !Number.isInteger(rawEnd) || rawEnd <= rawStart) return false
    return !isRangeOverlapping(rawStart, rawEnd, claimed)
  }

  // First try searching forward from approximate position, then wrap from 0
  const startFrom = Math.max(0, Math.min(haystack.length, approxNormPos || 0))
  const searchOffsets = startFrom > 0 ? [startFrom, 0] : [0]
  for (const origin of searchOffsets) {
    let at = haystack.indexOf(needle, origin)
    while (at !== -1) {
      if (origin === 0 && startFrom > 0 && at >= startFrom) break
      if (validAt(at)) {
        return {
          rawStart: toStart[at],
          rawEnd: toEnd[at + needle.length - 1],
          normStart: at,
          normEnd: at + needle.length,
        }
      }
      at = haystack.indexOf(needle, at + 1)
    }
  }
  return null
}

/**
 * Maps a single highlight needle (and optional fallback altNeedle) onto rawStart..rawEnd
 * in a normalized PDF or DOCX text index, tolerating line wraps, extra spaces, smart quotes,
 * ligatures, and minor punctuation differences across PDF text items / DOCX runs.
 */
export function findMatchInNormalizedIndex(index, needle, { altNeedle = '', approxRatio = 0, claimed = [] } = {}) {
  if (!index || !index.norm) return null
  const approxNormPos = Math.max(0, Math.floor(approxRatio * index.norm.length) - 180)
  const approxAlnumPos = Math.max(0, Math.floor(approxRatio * index.alnum.length) - 180)

  const candidates = [needle, altNeedle].filter((s) => typeof s === 'string' && s.trim().length >= 2)

  for (const rawCandidate of candidates) {
    // 1. Exact normalized match (handles whitespace, line breaks, smart quotes, dashes, ligatures)
    const normNeedle = normalizeSearchString(rawCandidate)
    if (normNeedle.length >= 2) {
      const exact = findUnclaimedInHaystack(index.norm, normNeedle, index.normToRawStart, index.normToRawEnd, approxNormPos, claimed)
      if (exact) return exact
    }

    // 2. Alphanumeric normalized match (handles PDF spacing/punctuation drift)
    const alnumNeedle = toAlnumQuery(rawCandidate)
    if (alnumNeedle.length >= 4) {
      const loose = findUnclaimedInHaystack(index.alnum, alnumNeedle, index.alnumToRawStart, index.alnumToRawEnd, approxAlnumPos, claimed)
      if (loose) return loose
    }

    // 3. Anchor prefix + suffix match for long sentences/paragraphs split by footnotes or hyphenation
    const words = alnumNeedle.split(' ').filter(Boolean)
    if (words.length >= 7) {
      const prefix = words.slice(0, 4).join(' ')
      const suffix = words.slice(-4).join(' ')
      let startAt = index.alnum.indexOf(prefix, approxAlnumPos)
      if (startAt === -1) startAt = index.alnum.indexOf(prefix, 0)
      if (startAt !== -1) {
        const maxSpan = Math.max(alnumNeedle.length + 140, Math.round(alnumNeedle.length * 1.45))
        const searchEnd = Math.min(index.alnum.length, startAt + maxSpan)
        const endAt = index.alnum.indexOf(suffix, startAt + prefix.length)
        if (endAt !== -1 && endAt + suffix.length <= searchEnd) {
          const rawStart = index.alnumToRawStart[startAt]
          let rawEnd = index.alnumToRawEnd[endAt + suffix.length - 1]
          const lastCand = rawCandidate.trim().slice(-1)
          if (rawEnd < index.raw.length && /[.!?,;:)"”']/.test(lastCand) && index.raw[rawEnd] === lastCand) {
            rawEnd += 1
          }
          if (Number.isInteger(rawStart) && Number.isInteger(rawEnd) && rawEnd > rawStart && !isRangeOverlapping(rawStart, rawEnd, claimed)) {
            return { rawStart, rawEnd, normStart: startAt, normEnd: endAt + suffix.length }
          }
        }
        // Fallback: highlight at least the opening clause (first 5 words) so user can always jump to it!
        const leadPhrase = words.slice(0, Math.min(6, words.length)).join(' ')
        const leadHit = findUnclaimedInHaystack(index.alnum, leadPhrase, index.alnumToRawStart, index.alnumToRawEnd, approxAlnumPos, claimed)
        if (leadHit) return leadHit
      }
    }
  }

  return null
}
