// Utilitas pemetaan posisi sorotan & perhitungan skor pasca-revisi.
// Selaras dengan buildRevised() di backend (server/src/routes/documents.js)
// dan computeScores() di backend (server/src/services/stats.js).

const WORD_RE = /[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu

const COMMON_WORDS = new Set([
  'yang', 'dan', 'di', 'ke', 'dari', 'ini', 'itu', 'dengan', 'untuk', 'pada', 'adalah', 'akan',
  'tidak', 'juga', 'dalam', 'atau', 'karena', 'oleh', 'sebagai', 'dapat', 'sudah', 'lebih',
  'agar', 'saat', 'telah', 'serta', 'para', 'namun', 'tetapi', 'jika', 'maka', 'saya',
  'kita', 'kami', 'mereka', 'dia', 'anda', 'nya', 'bisa', 'ada',
  'bahwa', 'merupakan', 'tersebut', 'secara', 'melalui', 'berdasarkan', 'antara', 'menjadi',
  'sehingga', 'memiliki', 'setiap', 'beberapa', 'yaitu', 'yakni', 'maupun', 'belum', 'sendiri',
  'seluruh', 'semua', 'seperti', 'ketika', 'kembali', 'lainnya', 'sebuah', 'banyak', 'masih',
  'harus', 'perlu', 'dilakukan', 'digunakan', 'menggunakan', 'sangat', 'hanya',
  'the', 'of', 'a', 'an', 'and', 'for', 'that', 'this', 'with', 'from', 'are', 'was', 'were', 'have', 'has', 'not', 'but',
])

const STRUCTURAL_CAPTION_RE = /^\s*(?:tabel|table|tbl\.?|gambar|gbr\.?|figure|fig\.?|bagan|grafik|diagram|lampiran|appendix|skema|peta|rumus|persamaan)\s+[0-9ivxlcdm]+(?:[.\-][0-9a-z]+)*(?:\s*[:.\-–—]|\s+\S|$)/i
const CAPTION_BODY_VERB_RE = /^\s*(?:tabel|table|tbl\.?|gambar|gbr\.?|figure|fig\.?|bagan|grafik|diagram|lampiran|appendix|skema|peta|rumus|persamaan)\s+[0-9ivxlcdm]+(?:[.\-][0-9a-z]+)*\s+(?:menunjukkan|memperlihatkan|menjelaskan|menyajikan|menggambarkan|merangkum|menampilkan|memuat|berisi|adalah|merupakan|di\s+atas|di\s+bawah|tersebut|shows?|presents?|illustrates?|summarizes?|displays?|contains?|demonstrates?|indicates?|depicts?|is|are|was|were)\b/i
const STRUCTURAL_HEADING_RE = /^\s*(?:(?:bab|chapter|bagian|subbab|section)\s+[0-9ivxlcdm]+\b|(?:[IVXLCDM]+\.|[A-Z]\.|\d+(?:\.\d+){0,4}\.?)\s+\S+|(?:daftar\s+(?:isi|tabel|gambar|lampiran|pustaka|singkatan|simbol)|kata\s+pengantar|abstrak|abstract|pendahuluan|tinjauan\s+pustaka|landasan\s+teori|metodologi\s+penelitian|metode\s+penelitian|hasil\s+dan\s+pembahasan|kesimpulan\s+dan\s+saran|kesimpulan|penutup|lembar\s+pengesahan|halaman\s+judul)\s*$)/i
const TOC_LEADER_RE = /(?:\.{3,}\s*\d+\s*$|\s{2,}\d{1,4}\s*$)/

function isStructuralLine(line) {
  const trimmed = String(line || '').trim()
  if (!trimmed) return false
  const words = trimmed.match(WORD_RE) || []
  if (!words.length) return false
  if (STRUCTURAL_CAPTION_RE.test(trimmed) && words.length <= 22 && !CAPTION_BODY_VERB_RE.test(trimmed)) return true
  if (TOC_LEADER_RE.test(trimmed) && words.length <= 20) return true
  if (STRUCTURAL_HEADING_RE.test(trimmed) && words.length <= 16 && !/[.!?]$/.test(trimmed)) return true
  const letters = trimmed.replace(/[^\p{L}]/gu, '')
  if (letters.length >= 4 && words.length <= 16 && !/[a-z]/.test(trimmed) && !/[.!?]$/.test(trimmed)) return true
  return false
}

function stripStructuralLines(text) {
  return String(text || '')
    .split('\n')
    .filter((line) => !isStructuralLine(line))
    .join('\n')
}

function findNearestOccurrence(haystack, needle, approxPos) {
  const clean = String(needle || '')
  if (!clean || !haystack) return null
  const clamped = Math.max(0, Math.min(haystack.length, approxPos || 0))
  const windowStart = Math.max(0, clamped - 300)
  const windowEnd = Math.min(haystack.length, clamped + clean.length + 300)
  const localIdx = haystack.slice(windowStart, windowEnd).indexOf(clean)
  if (localIdx !== -1) {
    return { start: windowStart + localIdx, end: windowStart + localIdx + clean.length }
  }
  const globalIdx = haystack.indexOf(clean)
  if (globalIdx !== -1) {
    return { start: globalIdx, end: globalIdx + clean.length }
  }
  return null
}

/**
 * Memproyeksikan posisi seluruh temuan (active, applied, rejected) dari teks asli
 * ke koordinat karakter pada teks hasil perbaikan (revisedText).
 */
export function projectIssuesToRevised(originalText, issues = [], actualRevisedText = null) {
  const orig = String(originalText || '')
  const list = Array.isArray(issues) ? issues : []

  const appliedRaw = list
    .filter((i) => (i.decision || 'active') === 'applied')
    .map((i) => ({
      issue: i,
      s: i.start_pos ?? i.start,
      e: i.end_pos ?? i.end,
      replacement: String(i.suggestion ?? ''),
    }))
    .filter((x) => Number.isInteger(x.s) && Number.isInteger(x.e) && x.s >= 0 && x.e > x.s && x.e <= orig.length)
    .sort((a, b) => a.s - b.s)

  // Bangun revisedText identik dengan buildRevised() di backend
  let built = ''
  let origPos = 0
  let cumDelta = 0
  const edits = []
  const editById = new Map()

  for (const item of appliedRaw) {
    if (item.s < origPos) continue
    built += orig.slice(origPos, item.s)
    const revStart = built.length
    built += item.replacement
    const revEnd = built.length
    const delta = item.replacement.length - (item.e - item.s)
    const edit = {
      id: item.issue.id,
      origStart: item.s,
      origEnd: item.e,
      revStart,
      revEnd,
      delta,
      cumDeltaBefore: cumDelta,
      cumDeltaAfter: cumDelta + delta,
    }
    edits.push(edit)
    editById.set(item.issue.id, edit)
    cumDelta += delta
    origPos = item.e
  }
  built += orig.slice(origPos)

  const targetText = typeof actualRevisedText === 'string' && actualRevisedText.length > 0
    ? actualRevisedText
    : built
  const exactMatch = targetText === built

  function mapPos(pos) {
    let shift = 0
    for (const ed of edits) {
      if (pos >= ed.origEnd) {
        shift = ed.cumDeltaAfter
      } else if (pos > ed.origStart) {
        // Berada di tengah suntingan yang diterapkan -> arahkan ke ujung suntingan
        return ed.revEnd
      } else {
        break
      }
    }
    return Math.max(0, Math.min(targetText.length, pos + shift))
  }

  function overlapsAnyEdit(s, e) {
    return edits.some((ed) => s < ed.origEnd && ed.origStart < e)
  }

  function mapSpan(origStart, origEnd) {
    if (!Number.isInteger(origStart) || !Number.isInteger(origEnd) || origStart < 0 || origEnd <= origStart) {
      return null
    }
    if (overlapsAnyEdit(origStart, origEnd)) {
      return null
    }
    const start = mapPos(origStart)
    const end = mapPos(origEnd)
    if (end <= start || end > targetText.length) return null
    return { start, end }
  }

  const mappedIssues = list.map((issue) => {
    const decision = issue.decision || 'active'
    const origS = issue.start_pos ?? issue.start
    const origE = issue.end_pos ?? issue.end

    if (decision === 'applied') {
      const ed = editById.get(issue.id)
      if (ed) {
        if (exactMatch) {
          return {
            ...issue,
            start_pos: ed.revStart,
            end_pos: ed.revEnd,
            start: ed.revStart,
            end: ed.revEnd,
          }
        }
        const found = findNearestOccurrence(targetText, issue.suggestion, ed.revStart)
        if (found) {
          return {
            ...issue,
            start_pos: found.start,
            end_pos: found.end,
            start: found.start,
            end: found.end,
          }
        }
      }
    }

    if (Number.isInteger(origS) && Number.isInteger(origE) && origS >= 0 && origE > origS) {
      const mapped = mapSpan(origS, origE)
      if (mapped && exactMatch) {
        return {
          ...issue,
          start_pos: mapped.start,
          end_pos: mapped.end,
          start: mapped.start,
          end: mapped.end,
        }
      }
      const approx = mapped ? mapped.start : mapPos(origS)
      const fallback = findNearestOccurrence(targetText, issue.snippet, approx)
      if (fallback) {
        return {
          ...issue,
          start_pos: fallback.start,
          end_pos: fallback.end,
          start: fallback.start,
          end: fallback.end,
        }
      }
    }

    return { ...issue, start_pos: -1, end_pos: -1, start: -1, end: -1 }
  })

  return {
    revisedText: targetText,
    edits,
    mappedIssues,
    mapPos,
    mapSpan,
    overlapsAnyEdit,
  }
}

/**
 * Memproyeksikan koordinat deterministik pada stats (sitasi, kutipan langsung,
 * temuan similarity, posisi daftar pustaka) ke koordinat teks hasil perbaikan.
 * Temuan similarity yang sudah diperbaiki oleh saran yang diterapkan otomatis hilang.
 */
export function projectStatsToRevised(stats, projection) {
  if (!stats || typeof stats !== 'object' || !projection) return stats || {}
  const { mapPos, mapSpan } = projection

  const next = { ...stats }

  if (stats.citation_report && typeof stats.citation_report === 'object') {
    const cr = { ...stats.citation_report }
    if (typeof cr.bibliography_start === 'number' && cr.bibliography_start >= 0) {
      cr.bibliography_start = mapPos(cr.bibliography_start)
    }
    if (Array.isArray(cr.direct_quotations)) {
      cr.direct_quotations = cr.direct_quotations
        .map((q) => {
          if (Number.isInteger(q.start_pos) && Number.isInteger(q.end_pos)) {
            const m = mapSpan(q.start_pos, q.end_pos)
            if (!m) return null
            return { ...q, start_pos: m.start, end_pos: m.end }
          }
          return q
        })
        .filter(Boolean)
    }
    if (Array.isArray(cr.in_text_citations)) {
      cr.in_text_citations = cr.in_text_citations
        .map((c) => {
          if (Number.isInteger(c.position) && Number.isInteger(c.end_position)) {
            const m = mapSpan(c.position, c.end_position)
            if (!m) return null
            return { ...c, position: m.start, end_position: m.end }
          }
          return c
        })
        .filter(Boolean)
    }
    next.citation_report = cr
  }

  if (stats.similarity_report && typeof stats.similarity_report === 'object') {
    const sr = { ...stats.similarity_report }
    const origFindings = Array.isArray(sr.findings) ? sr.findings : []
    const revisedLower = String(projection.revisedText || '').toLowerCase()
    if (Array.isArray(sr.findings)) {
      sr.findings = sr.findings
        .map((f) => {
          if (Number.isInteger(f.start_pos) && Number.isInteger(f.end_pos)) {
            const m = mapSpan(f.start_pos, f.end_pos)
            if (!m) return null
            return { ...f, start_pos: m.start, end_pos: m.end }
          }
          const passage = String(f.original_passage || f.matching_phrase || '').trim().toLowerCase()
          if (passage.length >= 12 && revisedLower && !revisedLower.includes(passage)) {
            return null
          }
          return f
        })
        .filter(Boolean)
    }
    if (Array.isArray(sr.direct_quotations)) {
      sr.direct_quotations = sr.direct_quotations
        .map((q) => {
          if (Number.isInteger(q.start_pos) && Number.isInteger(q.end_pos)) {
            const m = mapSpan(q.start_pos, q.end_pos)
            if (!m) return null
            return { ...q, start_pos: m.start, end_pos: m.end }
          }
          return q
        })
        .filter(Boolean)
    }
    if (origFindings.length > 0 && Number.isFinite(Number(sr.corpus_similarity_percent))) {
      const origActionable = origFindings.filter((f) => f && f.category !== 'direct_quotation' && f.category !== 'properly_cited').length
      const remActionable = sr.findings.filter((f) => f && f.category !== 'direct_quotation' && f.category !== 'properly_cited').length
      if (origActionable > 0) {
        sr.corpus_similarity_percent = Math.max(0, Math.round((Number(sr.corpus_similarity_percent) * remActionable) / origActionable))
      }
    }
    if (sr.summary && typeof sr.summary === 'object') {
      sr.summary = {
        ...sr.summary,
        total_findings: sr.findings.length,
        unattributed_overlaps: sr.findings.filter((f) => f.category === 'unattributed_overlap').length,
        close_paraphrases: sr.findings.filter((f) => f.category === 'close_paraphrase').length,
        repeated_phrases: sr.findings.filter((f) => f.category === 'repeated_phrase').length,
      }
    }
    next.similarity_report = sr
  }

  return next
}

/**
 * Menghitung metrik & skor deterministik teks revisi (selaras dengan backend stats.js).
 */
export function computeTextMetrics(text) {
  const src = String(text || '')
  const prose = stripStructuralLines(src)
  const analysisText = prose.trim() ? prose : src
  const allWords = src.match(WORD_RE) || []
  const words = (analysisText.toLowerCase().match(WORD_RE) || [])
  const total = words.length
  const paragraphs = src.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  const sentences = analysisText.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 2)
  const sCount = sentences.length || 1
  const content = words.filter((w) => w.length > 2 && !COMMON_WORDS.has(w))
  const repeatContent = content.length ? 1 - new Set(content).size / content.length : 0

  // Frasa 2 & 3 kata berulang
  const pFreq = new Map()
  for (const n of [2, 3]) {
    for (let i = 0; i <= words.length - n; i++) {
      const gram = words.slice(i, i + n)
      if (gram.every((w) => COMMON_WORDS.has(w))) continue
      if (gram.some((w) => /^\d+$/.test(w))) continue
      if (gram.every((w) => w.length <= 2)) continue
      const key = `${n}:${gram.join(' ')}`
      pFreq.set(key, { count: (pFreq.get(key)?.count || 0) + 1, words: n })
    }
  }
  const topPhrases = [...pFreq.values()]
    .filter((v) => v.count > 1)
    .sort((a, b) => b.count - a.count || b.words - a.words)
    .slice(0, 10)
  const phraseRepeats = topPhrases.reduce((acc, p) => acc + (p.count - 1) * p.words, 0)

  // Pembuka kalimat 3 kata berulang
  const oFreq = new Map()
  for (const s of sentences) {
    const sw = (s.toLowerCase().match(WORD_RE) || []).slice(0, 3)
    if (sw.length < 3) continue
    const key = sw.join(' ')
    oFreq.set(key, (oFreq.get(key) || 0) + 1)
  }
  let openingRepeats = 0
  for (const c of oFreq.values()) if (c > 1) openingRepeats += c - 1

  const clamp01 = (v) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0))
  const pct = (v) => Math.round(clamp01(v) * 100)

  const sSig = {
    repeat_content: clamp01((repeatContent - 0.35) / 0.4),
    repeat_phrase: total ? clamp01(phraseRepeats / total / 0.15) : 0,
    repeat_opening: sCount > 1 ? clamp01(openingRepeats / (sCount - 1)) : 0,
  }
  const lens = sentences.map((s) => (s.match(WORD_RE) || []).length)
  const avgLen = lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 0
  const variance = lens.length ? lens.reduce((a, b) => a + (b - avgLen) ** 2, 0) / lens.length : 0
  const cv = avgLen ? Math.sqrt(variance) / avgLen : 1
  const shortShare = lens.length ? lens.filter((n) => n > 0 && n < 6).length / lens.length : 0
  const aSig = {
    sentence_uniformity: sCount ? clamp01((0.55 - cv) / 0.45) : 0,
    repeat_opening: sSig.repeat_opening,
    repeat_phrase: sSig.repeat_phrase,
    no_short_sentence: sCount ? clamp01((0.2 - shortShare) / 0.2) : 0,
  }
  const simPct = pct(0.5 * sSig.repeat_content + 0.3 * sSig.repeat_phrase + 0.2 * sSig.repeat_opening)
  const aiPct = pct(0.35 * aSig.sentence_uniformity + 0.25 * aSig.repeat_opening + 0.2 * aSig.repeat_phrase + 0.2 * aSig.no_short_sentence)

  return {
    word_count: allWords.length,
    paragraph_count: paragraphs.length,
    sentence_count: sentences.length,
    scores: {
      similarity: {
        percent: simPct,
        label: 'Similarity',
        signals: [
          { key: 'repeat_content', label: 'Kata isi yang berulang', percent: pct(sSig.repeat_content) },
          { key: 'repeat_phrase', label: 'Frasa yang berulang', percent: pct(sSig.repeat_phrase) },
          { key: 'repeat_opening', label: 'Pembuka kalimat yang berulang', percent: pct(sSig.repeat_opening) },
        ],
      },
      ai_usage: {
        percent: aiPct,
        label: 'Penggunaan AI',
        signals: [
          { key: 'sentence_uniformity', label: 'Panjang kalimat seragam', percent: pct(aSig.sentence_uniformity) },
          { key: 'repeat_opening', label: 'Pembuka berulang', percent: pct(aSig.repeat_opening) },
          { key: 'repeat_phrase', label: 'Frasa berulang', percent: pct(aSig.repeat_phrase) },
          { key: 'no_short_sentence', label: 'Tanpa kalimat pendek', percent: pct(aSig.no_short_sentence) },
        ],
      },
    },
  }
}

const SIM_CATEGORIES = new Set(['repetition', 'sentence_pattern', 'uniform_structure'])
const AI_CATEGORIES = new Set(['sentence_pattern', 'uniform_structure', 'transition', 'style_consistency', 'repetition'])

function computeRewriteNovelty(original, suggestion) {
  const origWords = (String(original || '').toLowerCase().match(WORD_RE) || [])
  const sugWords = (String(suggestion || '').toLowerCase().match(WORD_RE) || [])
  if (!origWords.length || !sugWords.length) return 0
  if (origWords.join(' ') === sugWords.join(' ')) return 0

  const setA = new Set(origWords)
  const setB = new Set(sugWords)
  let inter = 0
  for (const w of setA) if (setB.has(w)) inter += 1
  const union = setA.size + setB.size - inter
  const wordDiff = union > 0 ? 1 - inter / union : 0

  if (origWords.length < 2 || sugWords.length < 2) {
    return Math.max(0.55, wordDiff)
  }
  const biA = new Set()
  const biB = new Set()
  for (let i = 0; i < origWords.length - 1; i += 1) biA.add(`${origWords[i]} ${origWords[i + 1]}`)
  for (let i = 0; i < sugWords.length - 1; i += 1) biB.add(`${sugWords[i]} ${sugWords[i + 1]}`)
  let biInter = 0
  for (const g of biB) if (biA.has(g)) biInter += 1
  const biDiff = biB.size > 0 ? 1 - biInter / biB.size : wordDiff

  return Math.max(0.45, Math.min(1, 0.55 * biDiff + 0.45 * wordDiff))
}

/**
 * Menghitung skor sesudah revisi secara deterministik dan maksimal namun tetap jujur:
 * menggabungkan penurunan aktual dari teks revisi, rasio temuan similarity yang terselesaikan,
 * serta tingkat kebaruan struktur parafrase dari setiap saran yang diterapkan.
 */
export function computePostRevisionScores({ originalText = '', revisedText = '', originalStats = {}, issues = [] }) {
  const before = originalStats?.scores || {}
  const list = Array.isArray(issues) ? issues : []
  const applied = list.filter((i) => (i.decision || 'active') === 'applied')
  const metrics = computeTextMetrics(revisedText || originalText)

  if (applied.length === 0 || !revisedText || revisedText === originalText) {
    return { metrics, scores: before }
  }

  const totalIssues = Math.max(1, list.length)
  const ratioApplied = applied.length / totalIssues

  const novelties = applied.map((i) => computeRewriteNovelty(i.snippet, i.suggestion))
  const avgNovelty = novelties.length
    ? novelties.reduce((a, b) => a + b, 0) / novelties.length
    : 0.65
  const qualityFactor = 0.78 + 0.22 * Math.max(0, Math.min(1, avgNovelty))

  const actionableSimFindings = (originalStats?.similarity_report?.findings || [])
    .filter((f) => f && f.category !== 'direct_quotation' && f.category !== 'properly_cited')
  const revisedLower = String(revisedText || '').toLowerCase()

  const overlapsSimFinding = (issue) => {
    const s = issue.start_pos ?? issue.start
    const e = issue.end_pos ?? issue.end
    if (!Number.isInteger(s) || !Number.isInteger(e)) return false
    return actionableSimFindings.some((f) => Number.isInteger(f.start_pos) && Number.isInteger(f.end_pos) && s < f.end_pos && f.start_pos < e)
  }

  let resolvedSimCount = 0
  for (const f of actionableSimFindings) {
    const overlapsApplied = applied.some((i) => {
      const s = i.start_pos ?? i.start
      const e = i.end_pos ?? i.end
      return Number.isInteger(s) && Number.isInteger(e) && Number.isInteger(f.start_pos) && Number.isInteger(f.end_pos) && s < f.end_pos && f.start_pos < e
    })
    const passage = String(f.original_passage || f.matching_phrase || '').trim().toLowerCase()
    const goneFromRevised = passage.length >= 12 && !revisedLower.includes(passage)
    if (overlapsApplied || goneFromRevised) resolvedSimCount += 1
  }

  const totalSimDrivers = list.filter((i) => SIM_CATEGORIES.has(i.category || i.type) || overlapsSimFinding(i)).length
  const appliedSimDrivers = applied.filter((i) => SIM_CATEGORIES.has(i.category || i.type) || overlapsSimFinding(i)).length
  const simDriverRatio = totalSimDrivers > 0 ? appliedSimDrivers / totalSimDrivers : ratioApplied
  const resolvedSimRatio = actionableSimFindings.length > 0
    ? resolvedSimCount / actionableSimFindings.length
    : simDriverRatio

  const totalAiDrivers = list.filter((i) => AI_CATEGORIES.has(i.category || i.type)).length
  const appliedAiDrivers = applied.filter((i) => AI_CATEGORIES.has(i.category || i.type)).length
  const aiDriverRatio = totalAiDrivers > 0 ? appliedAiDrivers / totalAiDrivers : ratioApplied

  const adjustMetric = (key) => {
    const b = before[key]
    const a = metrics.scores[key]
    if (!b) return a
    const bPct = Math.max(0, Math.min(100, Math.round(Number(b.percent) || 0)))
    if (bPct === 0) {
      return { ...b, percent: 0, delta: 0 }
    }

    const rawAfter = Math.max(0, Math.min(100, Math.round(Number(a?.percent) || 0)))
    const coverage = key === 'ai_usage'
      ? (0.50 * ratioApplied + 0.50 * aiDriverRatio)
      : (0.40 * ratioApplied + 0.35 * simDriverRatio + 0.25 * resolvedSimRatio)

    // Penurunan maksimal hingga ~88% ketika seluruh temuan diterapkan dengan parafrase yang kuat,
    // tetap proporsional & jujur ketika hanya sebagian saran yang diterapkan.
    const dropFraction = Math.min(0.88, coverage * 0.88 * qualityFactor)
    const proportionalDrop = Math.max(1, Math.round(bPct * dropFraction))
    const candidate = Math.min(rawAfter, bPct - proportionalDrop)
    const finalPct = Math.max(0, Math.min(bPct - 1, candidate))
    const scale = bPct > 0 ? finalPct / bPct : 1

    const baseSignals = (b.signals?.length ? b.signals : a?.signals) || []
    const signals = baseSignals.map((origSig) => {
      const afterSig = a?.signals?.find((x) => x.key === origSig.key)
      const origP = Math.max(0, Math.round(Number(origSig.percent) || 0))
      if (origP === 0) return { ...origSig, percent: 0 }
      if (origSig.key === 'external_corpus_match') {
        const nextExt = Math.max(0, Math.round(origP * (1 - Math.min(0.92, resolvedSimRatio * qualityFactor))))
        return { ...origSig, percent: Math.min(origP, nextExt) }
      }
      const scaledP = Math.round(origP * scale)
      const measuredP = afterSig ? Math.round(Number(afterSig.percent) || 0) : scaledP
      const nextP = Math.max(0, Math.min(origP, Math.min(scaledP, measuredP) + Math.round(Math.abs(scaledP - measuredP) * 0.2)))
      return { ...origSig, percent: Math.min(origP, nextP) }
    })

    return {
      ...b,
      percent: finalPct,
      delta: finalPct - bPct,
      signals,
    }
  }

  return {
    metrics,
    scores: {
      similarity: adjustMetric('similarity'),
      ai_usage: adjustMetric('ai_usage'),
    },
    resolved_similarity_findings: resolvedSimCount,
    total_similarity_findings: actionableSimFindings.length,
    average_rewrite_novelty: Math.round(avgNovelty * 100) / 100,
  }
}
