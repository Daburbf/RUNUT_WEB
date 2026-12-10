<script setup>
import { computed } from 'vue'
import { canon, CATEGORIES } from '../utils/categories'

const props = defineProps({
  text: String,
  issues: Array,
  stats: Object,
  selected: String,
  mode: { type: String, default: 'original' }, // 'original' | 'revised'
  activeGroup: { type: String, default: '' },
})
const emit = defineEmits(['pick'])

const statusOf = (i) => i.decision || 'active'

function issueGroup(i) {
  if (props.mode === 'revised' && statusOf(i) === 'applied') return 'safe'
  const c = canon(i.category || i.type)
  if (c === 'formality') return 'formality'
  if (c === 'repetition') return 'sim'
  return 'ai'
}

function escapeRegex(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const STRUCTURAL_CAPTION_RE = /^\s*(?:tabel|table|tbl\.?|gambar|gbr\.?|figure|fig\.?|bagan|grafik|diagram|lampiran|appendix|skema|peta|rumus|persamaan)\s+[0-9ivxlcdm]+(?:[.\-][0-9a-z]+)*(?:\s*[:.\-–—]|\s+\S|$)/i
const CAPTION_BODY_VERB_RE = /^\s*(?:tabel|table|tbl\.?|gambar|gbr\.?|figure|fig\.?|bagan|grafik|diagram|lampiran|appendix|skema|peta|rumus|persamaan)\s+[0-9ivxlcdm]+(?:[.\-][0-9a-z]+)*\s+(?:menunjukkan|memperlihatkan|menjelaskan|menyajikan|menggambarkan|merangkum|menampilkan|memuat|berisi|adalah|merupakan|di\s+atas|di\s+bawah|tersebut|shows?|presents?|illustrates?|summarizes?|displays?|contains?|demonstrates?|indicates?|depicts?|is|are|was|were)\b/i
const STRUCTURAL_HEADING_RE = /^\s*(?:(?:bab|chapter|bagian|subbab|section)\s+[0-9ivxlcdm]+\b|(?:[IVXLCDM]+\.|[A-Z]\.|\d+(?:\.\d+){0,4}\.?)\s+\S+|(?:daftar\s+(?:isi|tabel|gambar|lampiran|pustaka|singkatan|simbol)|kata\s+pengantar|abstrak|abstract|pendahuluan|tinjauan\s+pustaka|landasan\s+teori|metodologi\s+penelitian|metode\s+penelitian|hasil\s+dan\s+pembahasan|kesimpulan\s+dan\s+saran|kesimpulan|penutup|lembar\s+pengesahan|halaman\s+judul)\s*$)/i
const TOC_LEADER_RE = /(?:\.{3,}\s*\d+\s*$|\s{2,}\d{1,4}\s*$)/

function isStructuralLineText(line) {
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

const deterministicMarks = computed(() => {
  const text = props.text || ''
  const st = props.stats || {}
  if (!text) return []

  const bibStart = st.citation_report?.bibliography_start
  const bodyEnd = typeof bibStart === 'number' && bibStart > 0 ? bibStart : text.length
  const out = []

  // 1. Masalah Sitasi (Terakota): sitasi dalam teks yang tidak ada di daftar pustaka
  const missingRefs = st.citation_report?.missing_references || []
  for (const m of missingRefs) {
    const raw = typeof m === 'string' ? m : (m?.citation || m?.raw || m?.text || '')
    if (!raw) continue
    for (const [s, e] of findAllOccurrences(text, raw, bodyEnd, 5)) {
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

  // 2. Temuan Similarity Report (Crimson / Forest / Ochre) — sorot penuh per kalimat / paragraf seperti Turnitin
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
      && !isInsideStructuralLine(text, f.start_pos)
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
    for (const [s, e] of findAllOccurrences(text, passage, bodyEnd, 6)) {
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

  // 3. Kutipan Langsung & Sitasi Valid (Hijau / Terakota): gunakan posisi presisi dari citation_report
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
      if (Number.isInteger(s) && Number.isInteger(e) && s >= 0 && e > s && e <= bodyEnd && !isInsideStructuralLine(text, s)) {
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
    const bodyHay = text.slice(0, bodyEnd)
    let cm
    let safeCount = 0
    while ((cm = validCiteRe.exec(bodyHay)) !== null && safeCount < 25) {
      if (!missingSet.has(cm[0].toLowerCase()) && !isInsideStructuralLine(text, cm.index)) {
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

  // 4. Ungkapan Umum / Dikecualikan (Abu-abu): tandai judul Daftar Pustaka yang dikecualikan dari similarity
  if (typeof bibStart === 'number' && bibStart >= 0 && bibStart < text.length) {
    const bibLineEnd = text.indexOf('\n', bibStart)
    const headingEnd = bibLineEnd === -1 ? Math.min(text.length, bibStart + 40) : bibLineEnd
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
})

// Gabungkan sorotan saran AI (prioritas 1, bisa diklik) + sorotan indikator deterministik tanpa tumpang tindih.
const parts = computed(() => {
  const text = props.text || ''
  const out = []

  const aiMarks = [...(props.issues || [])]
    .filter((i) => statusOf(i) !== 'rejected' || props.selected === i.id)
    .map((i) => ({
      ...i,
      s: i.start_pos ?? i.start,
      e: i.end_pos ?? i.end,
      priority: props.selected === i.id ? 0 : 1,
      isIssue: true,
      group: issueGroup(i),
    }))
    .filter((i) => Number.isInteger(i.s) && Number.isInteger(i.e) && i.s >= 0 && i.e > i.s && i.e <= text.length)

  // Prioritaskan saran AI lalu temuan dengan prioritas lebih tinggi; hindari overlap
  const allCandidates = [...aiMarks, ...deterministicMarks.value]
    .sort((a, b) => a.priority - b.priority || a.s - b.s || (b.e - b.s) - (a.e - a.s))

  const chosen = []
  const overlaps = (a, b) => a.s < b.e && b.s < a.e
  for (const cand of allCandidates) {
    if (chosen.some((c) => overlaps(c, cand))) continue
    chosen.push(cand)
  }
  chosen.sort((a, b) => a.s - b.s)

  let pos = 0
  for (const item of chosen) {
    if (item.s < pos) continue
    if (item.s > pos) out.push({ t: text.slice(pos, item.s) })
    out.push({ t: text.slice(item.s, item.e), mark: item })
    pos = item.e
  }
  out.push({ t: text.slice(pos) })
  return out
})

const cat = (i) => CATEGORIES[canon(i.category || i.type)]

function isDimmed(m) {
  return Boolean(props.activeGroup) && m.group !== props.activeGroup && props.selected !== m.id
}

function markStyle(m) {
  if (m.isIssue) {
    if (props.selected === m.id) return {}
    if (props.mode === 'revised' && statusOf(m) === 'applied') {
      return {
        background: 'var(--hl-safe-bg)',
        borderColor: 'var(--hl-safe-color)',
        opacity: isDimmed(m) ? 0.25 : 1,
      }
    }
    if (statusOf(m) === 'rejected') {
      return {
        background: 'var(--hl-neutral-bg)',
        borderColor: 'var(--hl-neutral-color)',
        opacity: isDimmed(m) ? 0.25 : 0.85,
      }
    }
    const meta = cat(m)
    return {
      background: meta.bg,
      borderColor: meta.color,
      opacity: isDimmed(m) ? 0.25 : 1,
    }
  }
  return {
    background: m.bg,
    borderColor: m.color,
    opacity: isDimmed(m) ? 0.25 : 1,
  }
}

const markTitle = (m) => {
  if (!m.isIssue) return m.title
  const base = cat(m).label
  if (props.mode === 'revised' && statusOf(m) === 'applied') return `Sudah diterapkan · ${base}`
  if (statusOf(m) === 'rejected') return `Ditolak · ${base}`
  return base
}

const label = (m) => (m.isIssue ? `${markTitle(m)} - ${m.snippet || ''}` : m.title)
</script>

<template>
  <div class="whitespace-pre-wrap break-words text-[16px] leading-[1.9] text-black">
    <template v-for="(p, idx) in parts" :key="idx">
      <mark
        v-if="p.mark && p.mark.isIssue"
        :id="'m-' + p.mark.id"
        :data-hl-group="p.mark.group"
        role="button"
        tabindex="0"
        :aria-label="label(p.mark)"
        :title="markTitle(p.mark)"
        :class="[
          'swiss-mark scroll-mt-24 border-b-2',
          selected === p.mark.id && 'swiss-mark-active',
        ]"
        :style="markStyle(p.mark)"
        @click="emit('pick', p.mark.id)"
        @keydown.enter.prevent="emit('pick', p.mark.id)"
        @keydown.space.prevent="emit('pick', p.mark.id)"
      >{{ p.t }}</mark>
      <mark
        v-else-if="p.mark"
        :data-hl-group="p.mark.group"
        :title="p.mark.title"
        class="rounded-[2px] border-b-2 px-0.5 text-inherit transition-opacity duration-200"
        :style="markStyle(p.mark)"
      >{{ p.t }}</mark>
      <span v-else>{{ p.t }}</span>
    </template>
  </div>
</template>
