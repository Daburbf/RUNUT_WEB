<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BaseButton from '../components/BaseButton.vue'
import DocumentPreview from '../components/DocumentPreview.vue'
import HighlightedText from '../components/HighlightedText.vue'
import SuggestionCard from '../components/SuggestionCard.vue'
import { documents } from '../store/documents'
import { auth } from '../store/auth'
import { api, downloadFile, fetchBlob } from '../utils/api'
import { canon, CATEGORIES } from '../utils/categories'
import {
  projectIssuesToRevised,
  projectStatsToRevised,
  computePostRevisionScores,
} from '../utils/revisionHighlight'

const route = useRoute()
const router = useRouter()
const draft = ref(documents.getCurrent())
const loading = ref(!draft.value)
const loadError = ref('')

const filter = ref(null)            // null = semua kategori
const tab = ref('asli')             // asli | perbaikan
const pane = ref('doc')             // ponsel: doc | temuan
const selected = ref(null)
const activeSection = ref('tulisan-asli')
const showSummaryDrawer = ref(false)
const showDownloadDrawer = ref(false)
const temuanPulse = ref(false)
const notice = ref('')
const error = ref('')
const busyId = ref(null)
const busyAll = ref(false)
const pendingDownload = ref(null)
const dlEl = ref(null)
const reportEl = ref(null)
const moreEl = ref(null)
const preservation = ref(null)
const docRenderMode = ref('highlight') // 'highlight' | 'template'
const previewBlob = ref(null)
const previewLoading = ref(false)
const previewCacheKey = ref('')
const activeColorGroup = ref('')
const colorCursor = ref({ group: '', index: -1 })

const REPORT_COLORS = [
  { key: 'ai', color: 'var(--hl-ai-color)', bg: 'var(--hl-ai-bg)', text: 'var(--hl-ai-text)', label: 'Indikator Gaya AI (Pola, Struktur, Transisi, Gaya)' },
  { key: 'formality', color: 'var(--hl-formality-color)', bg: 'var(--hl-formality-bg)', text: 'var(--hl-formality-text)', label: 'Ejaan & Formalitas (KBBI)' },
  { key: 'sim', color: 'var(--hl-sim-color)', bg: 'var(--hl-sim-bg)', text: 'var(--hl-sim-text)', label: 'Kemiripan Umum & Pengulangan' },
  { key: 'strong', color: 'var(--hl-strong-color)', bg: 'var(--hl-strong-bg)', text: 'var(--hl-strong-text)', label: 'Kecocokan Kuat Tanpa Sitasi' },
  { key: 'citation', color: 'var(--hl-citation-color)', bg: 'var(--hl-citation-bg)', text: 'var(--hl-citation-text)', label: 'Masalah Sitasi & Pustaka' },
  { key: 'safe', color: 'var(--hl-safe-color)', bg: 'var(--hl-safe-bg)', text: 'var(--hl-safe-text)', label: 'Aman / Kutipan Bersitasi Benar' },
  { key: 'neutral', color: 'var(--hl-neutral-color)', bg: 'var(--hl-neutral-bg)', text: 'var(--hl-neutral-text)', label: 'Ungkapan Umum / Dikecualikan' },
]

function formatThresholdScore(metric) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(metric?.percent) || 0)))
  const isAi = metric?.key === 'ai_usage'
  if (pct === 0) {
    return {
      display: '0%',
      badge: 'Aman',
      color: 'var(--hl-safe-color)',
      bg: 'var(--hl-safe-bg)',
      text: 'var(--hl-safe-text)',
      note: 'Tidak ditemukan indikator yang memenuhi kriteria deteksi.',
      safe: true,
      showPassages: false,
    }
  }
  if (pct < 20) {
    return {
      display: '*%',
      badge: 'Aman (<20%)',
      color: 'var(--hl-safe-color)',
      bg: 'var(--hl-safe-bg)',
      text: 'var(--hl-safe-text)',
      note: 'Indikasi rendah (<20%) dengan potensi false positive — masih tergolong aman.',
      safe: true,
      showPassages: false,
    }
  }
  if (isAi) {
    return {
      display: `${pct}%`,
      badge: 'Indikator Gaya AI',
      color: 'var(--hl-ai-color)',
      bg: 'var(--hl-ai-bg)',
      text: 'var(--hl-ai-text)',
      note: metric?.note || 'Terdeteksi pola penulisan yang memenuhi kriteria indikator gaya AI (bukan bukti pasti penulisan AI).',
      safe: false,
      showPassages: true,
    }
  }
  const strong = pct >= 40
  return {
    display: `${pct}%`,
    badge: strong ? 'Pengulangan Tinggi' : 'Kemiripan Umum',
    color: strong ? 'var(--hl-strong-color)' : 'var(--hl-sim-color)',
    bg: strong ? 'var(--hl-strong-bg)' : 'var(--hl-sim-bg)',
    text: strong ? 'var(--hl-strong-text)' : 'var(--hl-sim-text)',
    note: metric?.note || 'Terdeteksi pengulangan atau kemiripan teks yang memenuhi kriteria indikator.',
    safe: false,
    showPassages: true,
  }
}

function signalColor(metricKey, pct) {
  const n = Math.max(0, Math.round(Number(pct) || 0))
  if (n < 20) return { color: 'var(--hl-safe-color)', bg: 'var(--hl-safe-bg)', text: 'var(--hl-safe-text)', display: n === 0 ? '0%' : '*%', tag: 'Aman' }
  if (metricKey === 'ai_usage') return { color: 'var(--hl-ai-color)', bg: 'var(--hl-ai-bg)', text: 'var(--hl-ai-text)', display: `${n}%`, tag: 'Indikator AI' }
  if (n >= 40) return { color: 'var(--hl-strong-color)', bg: 'var(--hl-strong-bg)', text: 'var(--hl-strong-text)', display: `${n}%`, tag: 'Tinggi' }
  return { color: 'var(--hl-sim-color)', bg: 'var(--hl-sim-bg)', text: 'var(--hl-sim-text)', display: `${n}%`, tag: 'Sedang' }
}

function passagesForMetric(metricKey) {
  if (metricKey === 'similarity') {
    const findings = similarityReport.value?.findings || []
    return findings
      .filter((f) => f && f.category !== 'direct_quotation' && f.category !== 'properly_cited' && f.similarity_method !== 'exact_phrase_matching')
      .slice(0, 4)
      .map((f) => {
        const snippet = String(f.original_passage || '').replace(/\s+/g, ' ').trim()
        const clipped = snippet.length > 100 ? `${snippet.slice(0, 97)}...` : snippet
        return f.source_title ? `"${clipped}" (${f.source_title})` : `"${clipped}"`
      })
      .filter(Boolean)
  }
  return issues.value
    .filter((i) => ['sentence_pattern', 'uniform_structure', 'transition', 'repetition'].includes(i.category))
    .slice(0, 4)
    .map((i) => `"${String(i.snippet || '').slice(0, 90)}"`)
}

async function downloadAnalysisReport(format) {
  if (!doc.value?.id) return
  if (reportEl.value) reportEl.value.open = false
  try {
    const base = (doc.value.title || 'dokumen').replace(/[^\p{L}\p{N}\- ]+/gu, '').trim().slice(0, 60) || 'dokumen'
    const ext = format === 'annotated' ? (preservation.value?.format || 'pdf') : format
    const name = format === 'annotated' ? `${base}-annotated.${ext}` : `${base}-analysis-report.${ext}`
    await downloadFile(`/api/documents/${doc.value.id}/analysis-report?format=${format}`, name)
    await auth.refreshProfile()
    say(`Laporan analisis (${format.toUpperCase()}) berhasil diunduh (-1 Token).`)
  } catch (e) {
    fail(e.message || 'Gagal mengunduh laporan analisis.')
  }
}

async function loadPreservation(id = doc.value?.id) {
  if (!id) return
  try {
    preservation.value = await api(`/api/documents/${id}/preservation`)
  } catch {
    preservation.value = null
  }
}

const canPreviewTemplate = computed(() => Boolean(
  preservation.value?.has_original_file
  && (preservation.value?.format === 'pdf' || preservation.value?.format === 'docx'),
))

async function loadTemplatePreview(force = false) {
  if (!doc.value?.id || !canPreviewTemplate.value) return
  const variant = tab.value === 'perbaikan' && appliedIssues.value.length > 0 ? 'revised' : 'original'
  const key = `${doc.value.id}:${variant}:${appliedIssues.value.length}`
  if (!force && previewCacheKey.value === key && previewBlob.value) return
  previewLoading.value = true
  try {
    const blob = await fetchBlob(`/api/documents/${doc.value.id}/preview?variant=${variant}`)
    previewBlob.value = blob
    previewCacheKey.value = key
  } catch (e) {
    fail(e.message || 'Gagal memuat pratinjau template dokumen.')
    docRenderMode.value = 'highlight'
  } finally {
    previewLoading.value = false
  }
}

function setDocRenderMode(mode) {
  docRenderMode.value = mode
  if (mode === 'template') {
    loadTemplatePreview()
  }
}

function onTemplateRendered() {
  nextTick(() => {
    if (selected.value) {
      goTo('m-', selected.value, 120)
    } else if (activeColorGroup.value) {
      const docRoot = document.getElementById('tulisan-asli')
      const firstMark = docRoot?.querySelector(`mark[data-hl-group="${activeColorGroup.value}"]`)
      if (firstMark) scrollWithin(firstMark)
    }
  })
}

// Refs untuk animasi sliding pill pada sub-navbar
const navContainerRef = ref(null)
const navBtnMap = new Map()
const pillStyle = ref({ width: '0px', transform: 'translateX(0px)', opacity: 0 })

function setNavBtnRef(id, el) {
  if (el) navBtnMap.set(id, el)
  else navBtnMap.delete(id)
}

function updatePillPosition() {
  const el = navBtnMap.get(activeSection.value)
  if (!el || !navContainerRef.value) return
  pillStyle.value = {
    width: `${el.offsetWidth}px`,
    transform: `translateX(${el.offsetLeft}px)`,
    opacity: 1,
  }
}

async function hydrate(id = route.params.id || draft.value?.document?.id) {
  if (!id) { router.replace('/analisis'); return }
  if (draft.value?.document?.id === id && draft.value?.issues) {
    loading.value = false
    nextTick(updatePillPosition)
    return
  }
  loading.value = true
  try {
    const fresh = await documents.get(id)
    draft.value = fresh
    documents.setCurrent(fresh)
    loadError.value = ''
  } catch (e) {
    loadError.value = e.message || 'Hasil tidak bisa dimuat.'
    if (draft.value?.document?.id !== id) draft.value = null
  } finally {
    loading.value = false
    nextTick(updatePillPosition)
  }
}

onMounted(async () => {
  window.addEventListener('resize', updatePillPosition)
  await hydrate()
  await loadPreservation()
  auth.refreshProfile()
  nextTick(updatePillPosition)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', updatePillPosition)
})

watch(() => route.params.id, (id) => {
  if (id && id !== draft.value?.document?.id) {
    selected.value = null
    filter.value = null
    docRenderMode.value = 'highlight'
    previewBlob.value = null
    previewCacheKey.value = ''
    hydrate(id).then(() => loadPreservation(id))
  }
})

watch([() => tab.value, () => appliedIssues.value.length], () => {
  if (docRenderMode.value === 'template' && canPreviewTemplate.value) {
    loadTemplatePreview(false)
  }
})

const doc = computed(() => draft.value?.document)
const analysis = computed(() => draft.value?.analysis)
const stats = computed(() => analysis.value?.stats || {})
const issues = computed(() => draft.value?.issues || [])
const statusOf = (i) => i.decision || 'active'
const decided = computed(() => issues.value.filter((i) => statusOf(i) !== 'active'))
const appliedIssues = computed(() => issues.value.filter((i) => statusOf(i) === 'applied'))
const activeSafeIssues = computed(() => issues.value.filter((i) => statusOf(i) === 'active' && !i.needs_manual_review))
const manualReviewCount = computed(() => issues.value.filter((i) => statusOf(i) === 'active' && i.needs_manual_review).length)
const visible = computed(() => issues.value.filter((i) => !filter.value || canon(i.category || i.type) === filter.value))
const revised = computed(() => doc.value?.revised_text || draft.value?.revised_text || doc.value?.original_text || '')
const hasFix = computed(() => Boolean(revised.value) && revised.value !== (doc.value?.original_text || ''))
const tokenCost = computed(() => doc.value?.token_cost || draft.value?.meta?.token_cost || analysis.value?.token_cost || 1)

const navItems = computed(() => [
  { id: 'tulisan-asli', label: 'Teks Asli', icon: 'fa-file-lines', count: null },
  { id: 'perbaikan', label: 'Perbaikan', icon: 'fa-wand-magic-sparkles', count: appliedIssues.value.length },
  { id: 'ringkasan', label: 'Ringkasan', icon: 'fa-chart-simple', count: null },
])

watch([activeSection, () => issues.value.length, () => appliedIssues.value.length], () => {
  nextTick(updatePillPosition)
})

const summary = computed(() => {
  const map = new Map()
  for (const i of issues.value) {
    const k = canon(i.category || i.type)
    map.set(k, (map.get(k) || 0) + 1)
  }
  return [...map.entries()].map(([type, count]) => ({ type, count }))
})

const scores = computed(() => stats.value.scores || {})
const summaryMode = ref('before')

const revisedProjection = computed(() =>
  projectIssuesToRevised(doc.value?.original_text || '', issues.value, revised.value),
)
const revisedIssues = computed(() => revisedProjection.value.mappedIssues)
const revisedStats = computed(() => projectStatsToRevised(stats.value, revisedProjection.value))

const postRevision = computed(() =>
  computePostRevisionScores({
    originalText: doc.value?.original_text || '',
    revisedText: revised.value,
    originalStats: stats.value,
    issues: issues.value,
  }),
)
const revisedMetrics = computed(() => postRevision.value.metrics)

watch(
  () => appliedIssues.value.length,
  (len) => {
    summaryMode.value = len > 0 ? 'after' : 'before'
  },
  { immediate: true },
)

const activeScores = computed(() => {
  if (summaryMode.value === 'after' && appliedIssues.value.length > 0) {
    return postRevision.value.scores
  }
  return scores.value
})

const scoresList = computed(() => ['similarity', 'ai_usage']
  .map((key) => ({ key, ...(activeScores.value[key] || {}) }))
  .filter((m) => Number.isFinite(m.percent)))
const similarityReport = computed(() => {
  if (summaryMode.value === 'after' && appliedIssues.value.length > 0 && revisedStats.value?.similarity_report) {
    return revisedStats.value.similarity_report
  }
  return stats.value.similarity_report || null
})
const citationReport = computed(() => stats.value.citation_report || null)
const ocrReport = computed(() => stats.value.ocr_report || null)
const languagePolicy = computed(() => stats.value.language_policy || null)

const figures = computed(() => {
  const isAfter = summaryMode.value === 'after' && appliedIssues.value.length > 0
  return [
    { label: 'Kata', value: isAfter ? revisedMetrics.value.word_count : (stats.value.word_count ?? doc.value?.word_count ?? 0) },
    { label: 'Paragraf', value: isAfter ? revisedMetrics.value.paragraph_count : (stats.value.paragraph_count ?? 0) },
    { label: 'Kalimat', value: isAfter ? revisedMetrics.value.sentence_count : (stats.value.sentence_count ?? 0) },
    { label: isAfter ? 'Tersisa' : 'Temuan', value: isAfter ? Math.max(0, issues.value.length - appliedIssues.value.length) : issues.value.length },
    { label: 'Biaya Analisis', value: `${tokenCost.value} Token` },
  ]
})

const progress = computed(() => (issues.value.length ? Math.round((decided.value.length / issues.value.length) * 100) : 100))
const busy = computed(() => busyAll.value || busyId.value !== null)
const bar = (v) => Math.max(0, Math.min(100, Number(v) || 0))
const numberOf = (i) => issues.value.indexOf(i) + 1
const narrow = () => window.innerWidth < 1024

function stepIssue(delta) {
  const list = visible.value
  if (!list.length) return
  const curIdx = list.findIndex((i) => i.id === selected.value)
  const nextIdx = curIdx === -1 ? (delta > 0 ? 0 : list.length - 1) : (curIdx + delta + list.length) % list.length
  const target = list[nextIdx]
  if (target) {
    selected.value = target.id
    activeColorGroup.value = ''
    if (narrow()) pane.value = 'doc'
    nextTick(() => {
      goTo('m-', target.id)
      goTo('s-', target.id)
    })
  }
}

function say(msg) {
  notice.value = msg
  clearTimeout(say.t)
  say.t = setTimeout(() => { notice.value = '' }, 3200)
}

function fail(msg) {
  error.value = msg
  clearTimeout(fail.t)
  fail.t = setTimeout(() => { error.value = '' }, 6000)
}

function sync(d) {
  draft.value = d
  documents.setCurrent(d)
}

function scrollWithin(el) {
  if (!el) return
  const box = el.closest('[data-scroll]')
  if (box && box.scrollHeight > box.clientHeight + 2) {
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - (box.clientHeight - el.offsetHeight) / 2
    box.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
  } else {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
}

function goTo(prefix, id, retryMs = 0) {
  const attempt = () => {
    const el = document.getElementById(prefix + id)
    if (el) {
      scrollWithin(el)
      return true
    }
    return false
  }
  if (!attempt() && retryMs > 0) {
    setTimeout(attempt, retryMs)
  }
}

function focusColorGroup(groupKey) {
  if (docRenderMode.value === 'template' && previewLoading.value) {
    activeColorGroup.value = groupKey
    say('Pratinjau template sedang dimuat, sorotan warna akan diarahkan otomatis.')
    return
  }
  const docRoot = document.getElementById('tulisan-asli')
  const marks = docRoot ? [...docRoot.querySelectorAll(`mark[data-hl-group="${groupKey}"]`)] : []
  if (!marks.length) {
    activeColorGroup.value = activeColorGroup.value === groupKey ? '' : groupKey
    say('Tidak ada sorotan untuk kategori warna ini pada tampilan saat ini.')
    return
  }
  const sameGroup = activeColorGroup.value === groupKey
  const nextIdx = sameGroup ? (colorCursor.value.index + 1) % marks.length : 0
  activeColorGroup.value = groupKey
  colorCursor.value = { group: groupKey, index: nextIdx }
  const target = marks[nextIdx]
  if (target) {
    const issueId = target.dataset?.issueId || (target.id && target.id.startsWith('m-') ? target.id.slice(2) : '')
    if (issueId) {
      selected.value = issueId
      if (tab.value === 'perbaikan') nextTick(() => goTo('s-', selected.value))
    } else {
      selected.value = null
    }
    if (narrow()) pane.value = 'doc'
    nextTick(() => scrollWithin(target))
  }
}

function clearColorGroup() {
  activeColorGroup.value = ''
  colorCursor.value = { group: '', index: -1 }
}

function jumpToSection(sectionId) {
  if (sectionId === 'ringkasan') {
    const nextState = activeSection.value === 'ringkasan' ? !showSummaryDrawer.value : true
    showSummaryDrawer.value = nextState
    showDownloadDrawer.value = false
    activeSection.value = nextState ? 'ringkasan' : (tab.value === 'perbaikan' ? 'perbaikan' : 'tulisan-asli')
  } else if (sectionId === 'unduh') {
    const nextState = activeSection.value === 'unduh' ? !showDownloadDrawer.value : true
    showDownloadDrawer.value = nextState
    showSummaryDrawer.value = false
    activeSection.value = nextState ? 'unduh' : (tab.value === 'perbaikan' ? 'perbaikan' : 'tulisan-asli')
  } else if (sectionId === 'tulisan-asli') {
    activeSection.value = 'tulisan-asli'
    tab.value = 'asli'
    pane.value = 'doc'
    clearColorGroup()
    showSummaryDrawer.value = false
    showDownloadDrawer.value = false
  } else if (sectionId === 'perbaikan') {
    activeSection.value = 'perbaikan'
    tab.value = 'perbaikan'
    pane.value = 'doc'
    clearColorGroup()
    showSummaryDrawer.value = false
    showDownloadDrawer.value = false
  } else if (sectionId === 'temuan') {
    activeSection.value = 'temuan'
    pane.value = 'temuan'
    showSummaryDrawer.value = false
    showDownloadDrawer.value = false
    temuanPulse.value = true
    clearTimeout(jumpToSection.t)
    jumpToSection.t = setTimeout(() => { temuanPulse.value = false }, 700)
  }

  nextTick(() => {
    updatePillPosition()
    if (sectionId === 'ringkasan' || sectionId === 'unduh') {
      const el = document.getElementById(sectionId)
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  })
}

function pickFromDoc(id) {
  selected.value = id
  activeColorGroup.value = ''
  if (tab.value === 'asli') {
    tab.value = 'perbaikan'
    activeSection.value = 'perbaikan'
    if (narrow()) pane.value = 'temuan'
    nextTick(() => {
      updatePillPosition()
      goTo('s-', id, 280)
      goTo('m-', id, 280)
    })
    return
  }
  if (narrow()) {
    pane.value = 'temuan'
  }
  nextTick(() => goTo('s-', id))
}

function pickFromCard(id) {
  selected.value = id
  activeColorGroup.value = ''
  if (narrow()) {
    pane.value = 'doc'
  }
  nextTick(() => goTo('m-', id, 120))
}

function locate(id) {
  selected.value = id
  activeColorGroup.value = ''
  if (narrow()) {
    pane.value = 'doc'
  }
  nextTick(() => goTo('m-', id, 120))
}

async function sendDecision(body, okMsg, id = null) {
  busyId.value = id
  busyAll.value = id === null
  try {
    const res = await documents.decide(doc.value.id, body)
    sync({
      ...draft.value,
      issues: res.issues,
      revised_text: res.revised_text,
      document: { ...doc.value, revised_text: res.revised_text, status: res.document?.status || doc.value.status },
    })
    say(okMsg)
  } catch (e) {
    fail(e.message || 'Gagal menyimpan keputusan.')
  } finally {
    busyId.value = null
    busyAll.value = false
  }
}

function accept(issue) {
  if (issue.needs_manual_review && !confirm('Saran ini ditandai PERLU CEK MANUAL karena berisiko mengubah makna. Terapkan tetap?')) return
  sendDecision({ decisions: [{ id: issue.id, decision: 'applied', confirm_manual: true }] }, 'Saran diterapkan.', issue.id)
}

function reject(issue) {
  sendDecision({ decisions: [{ id: issue.id, decision: 'rejected' }] }, 'Saran ditolak.', issue.id)
}

function resetIssue(issue) {
  sendDecision({ decisions: [{ id: issue.id, decision: 'active' }] }, 'Status saran dikembalikan ke aktif.', issue.id)
}

function acceptAll() {
  moreEl.value?.removeAttribute('open')
  if (!activeSafeIssues.value.length) {
    say('Tidak ada saran aman yang belum diterapkan.')
    return
  }
  sendDecision({ accept_all: true }, `${activeSafeIssues.value.length} saran aman diterapkan sekaligus.`)
}

function acceptAllManual() {
  moreEl.value?.removeAttribute('open')
  const manualTargets = issues.value.filter((i) => statusOf(i) === 'active' && i.needs_manual_review)
  if (!manualTargets.length) return
  if (!confirm(`Terapkan ${manualTargets.length} saran berstatus PERLU CEK MANUAL? Pastikan angka, nama, dan sitasi tetap sesuai.`)) return
  sendDecision(
    { decisions: manualTargets.map((i) => ({ id: i.id, decision: 'applied', confirm_manual: true })) },
    `${manualTargets.length} saran cek manual berhasil diterapkan.`,
  )
}

async function restore() {
  moreEl.value?.removeAttribute('open')
  if (!decided.value.length) return
  if (!confirm('Pulihkan teks asli dan kembalikan semua keputusan saran menjadi aktif?')) return
  busyAll.value = true
  try {
    const res = await documents.restore(doc.value.id)
    const fresh = await documents.get(doc.value.id)
    sync({
      document: fresh.document,
      analysis: fresh.analysis,
      issues: fresh.issues,
      revised_text: res.revised_text,
      meta: fresh.meta || draft.value.meta,
    })
    say('Teks asli berhasil dipulihkan.')
  } catch (e) {
    fail(e.message)
  } finally {
    busyAll.value = false
  }
}

async function download(format) {
  dlEl.value?.removeAttribute('open')
  const bal = Math.max(0, Number(auth.user?.token_balance) || 0)
  if (bal < 1) {
    fail('Token Anda tidak mencukupi untuk mengunduh file ini. Silakan isi token terlebih dahulu.')
    return
  }
  try {
    const res = await documents.download(doc.value.id, format, `${doc.value.title}-revisi.${format}`)
    if (res?.status === 'cancelled') {
      say(res.message || 'Unduhan dibatalkan. Token Anda tidak dipotong.')
      return
    }
    if (res?.status === 'awaiting_confirmation') {
      pendingDownload.value = res
      say(res.message)
      return
    }
    if (res?.status === 'busy') {
      say(res.message)
      return
    }
    say(`Dokumen (.${format.toUpperCase()}) berhasil disimpan (-1 token).`)
  } catch (e) {
    fail(e.message || 'File gagal dibuat. Silakan coba kembali.')
  }
}

async function confirmPendingDownload() {
  if (!pendingDownload.value) return
  const { documentId, transactionId } = pendingDownload.value
  try {
    await documents.confirmDownload(documentId, transactionId)
    pendingDownload.value = null
    say('Unduhan dikonfirmasi (-1 token).')
  } catch (e) {
    fail(e.message || 'Konfirmasi unduhan belum berhasil. Status transaksi akan diperiksa kembali.')
  }
}

async function cancelPendingDownload() {
  if (!pendingDownload.value) return
  const { documentId, transactionId } = pendingDownload.value
  try {
    const res = await documents.cancelDownload(documentId, transactionId, 'user_cancelled_fallback')
    pendingDownload.value = null
    say(res?.message || 'Unduhan dibatalkan. Token Anda tidak dipotong.')
  } catch (e) {
    fail(e.message || 'Gagal membatalkan reservasi unduhan.')
  }
}

async function copyRevised() {
  moreEl.value?.removeAttribute('open')
  try {
    await navigator.clipboard.writeText(revised.value)
    say('Teks hasil perbaikan disalin ke clipboard.')
  } catch {
    fail('Gagal menyalin teks.')
  }
}
</script>

<template>
  <section v-if="loading" class="mx-auto max-w-6xl px-4 py-24 text-center font-mono text-sm uppercase tracking-widest sm:px-6">
    <i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Memuat hasil analisis...
  </section>

  <section v-else-if="!draft || !doc" class="mx-auto max-w-3xl px-4 py-24 text-center sm:px-6">
    <p class="font-black uppercase tracking-tight">Hasil tidak ditemukan.</p>
    <p class="mt-2 text-sm text-black/60">{{ loadError || 'Dokumen mungkin sudah dihapus atau melewati masa retensi 30 hari.' }}</p>
    <div class="mt-8 flex flex-wrap justify-center gap-2">
      <BaseButton to="/riwayat">Buka Riwayat</BaseButton>
      <BaseButton variant="secondary" to="/analisis">Analisis Baru</BaseButton>
    </div>
  </section>

  <div v-else class="pb-16">
    <!-- Konfirmasi Penyimpanan Fallback (untuk browser tanpa File System Access API) -->
    <transition name="fade">
      <div
        v-if="pendingDownload"
        class="fixed bottom-20 right-5 z-50 max-w-md border-2 border-black bg-white p-4 text-black shadow-[4px_4px_0_#000]"
        role="dialog"
        aria-label="Konfirmasi penyimpanan unduhan"
      >
        <p class="font-mono text-[11px] font-bold uppercase tracking-wider text-[#FF3000]">Konfirmasi Unduhan (1 Token Direservasi)</p>
        <p class="mt-1.5 text-xs leading-relaxed text-black/80">
          Berkas <strong>{{ pendingDownload.filename }}</strong> telah dikirim ke browser. Konfirmasi jika berkas berhasil disimpan, atau batalkan agar token tidak dipotong.
        </p>
        <div class="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            class="swiss-snap border-2 border-black bg-black px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-white hover:border-[#FF3000] hover:bg-[#FF3000]"
            @click="confirmPendingDownload"
          >
            Konfirmasi Tersimpan (-1 Token)
          </button>
          <button
            type="button"
            class="swiss-snap border-2 border-black bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-black hover:bg-[#F2F2F2]"
            @click="cancelPendingDownload"
          >
            Batalkan
          </button>
        </div>
      </div>
    </transition>

    <!-- Toast Notifikasi Melayang (Tidak Menggeser Layout / Scroll) -->
    <transition name="fade">
      <div
        v-if="notice || error"
        class="fixed bottom-5 right-5 z-50 max-w-md border-2 border-black px-4 py-3"
        :class="error ? 'bg-[#FF3000] text-white' : 'bg-black text-white'"
        :role="error ? 'alert' : 'status'"
      >
        <div class="flex items-center gap-3 text-xs font-bold uppercase tracking-wide">
          <i :class="['fa-solid', error ? 'fa-triangle-exclamation text-white' : 'fa-circle-check text-[#FF3000]']"></i>
          <span>{{ error || notice }}</span>
          <button type="button" class="ml-auto pl-2 opacity-70 hover:opacity-100" @click="notice = ''; error = ''">
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>
      </div>
    </transition>

    <!-- SUB-NAVIGATION BAR BERANIMASI (SLIDING PILL INDICATOR) -->
    <div class="sticky top-16 z-30 border-b border-black/15 bg-white/95 backdrop-blur-md">
      <div class="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8 xl:grid xl:grid-cols-[1fr_auto_1fr]">
        <!-- Kiri: Kembali + Judul Dokumen Ringkas -->
        <div class="flex min-w-0 items-center gap-2.5 xl:justify-self-start">
          <router-link
            to="/analisis"
            class="swiss-snap flex h-9 w-9 shrink-0 items-center justify-center border border-black/25 bg-white text-xs hover:border-black hover:bg-black hover:text-white"
            title="Kembali ke Editor Analisis"
          >
            <i class="fa-solid fa-arrow-left"></i>
          </router-link>
          <div class="min-w-0">
            <h1 class="max-w-[180px] truncate text-sm font-black uppercase tracking-tight sm:max-w-[260px]" :title="doc.title">
              {{ doc.title }}
            </h1>
            <p class="font-mono text-[10px] uppercase tracking-wider text-black/50">
              {{ doc.word_count }} kata · {{ issues.length }} temuan
            </p>
          </div>
        </div>

        <!-- Tengah: Segmented Navigation dengan Sliding Pill Halus -->
        <nav
          ref="navContainerRef"
          aria-label="Navigasi ruang kerja hasil"
          class="relative mx-auto flex max-w-full items-center overflow-x-auto border border-black/20 bg-[#F4F4F4] p-1 xl:mx-0 xl:justify-self-center"
        >
          <!-- Indikator Latar Hitam + Garis Aksen Oranye yang Meluncur Halus -->
          <span
            aria-hidden="true"
            class="swiss-pill-glide pointer-events-none absolute bottom-1 top-1 left-0 border-b-2 border-[#FF3000] bg-black"
            :style="pillStyle"
          ></span>

          <button
            v-for="item in navItems"
            :key="item.id"
            :ref="(el) => setNavBtnRef(item.id, el)"
            type="button"
            :aria-current="activeSection === item.id ? 'page' : undefined"
            :class="[
              'relative z-10 flex min-h-[34px] shrink-0 items-center gap-1.5 px-3.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider transition-colors duration-200',
              activeSection === item.id
                ? 'text-white'
                : 'text-black/65 hover:text-black',
            ]"
            @click="jumpToSection(item.id)"
          >
            <i
              :class="[
                'fa-solid text-[10px] transition-transform duration-200',
                item.icon,
                activeSection === item.id ? 'scale-110 text-[#FF3000]' : 'opacity-60',
              ]"
            ></i>
            <span>{{ item.label }}</span>
            <span
              v-if="item.count !== null"
              :class="[
                'ml-0.5 px-1.5 py-0.5 font-mono text-[9px] font-black leading-none tabular-nums transition-colors duration-200',
                activeSection === item.id
                  ? 'bg-[#FF3000] text-white'
                  : 'bg-black/10 text-black/75',
              ]"
            >
              {{ item.count }}
            </span>
          </button>
        </nav>

        <!-- Kanan: Dropdown Unduh Terpadu + Menu Lainnya -->
        <div class="flex shrink-0 items-center gap-2 xl:justify-self-end">
          <details
            ref="dlEl"
            name="result-toolbar-menu"
            class="relative"
            @toggle="$event.target.open && moreEl && (moreEl.open = false)"
          >
            <summary class="summary-plain swiss-snap flex min-h-[36px] cursor-pointer list-none items-center gap-1.5 whitespace-nowrap border-2 border-black bg-black px-3.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-white hover:border-[#FF3000] hover:bg-[#FF3000]">
              <i class="fa-solid fa-download text-[10px]"></i>Unduh<i class="fa-solid fa-chevron-down text-[9px]"></i>
            </summary>
            <div class="absolute right-0 z-40 mt-1 w-64 border-2 border-black bg-white">
              <div class="border-b border-black/10 bg-[#F2F2F2] px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-black/55">
                Dokumen Revisi · 1 Token
              </div>
              <button
                v-for="f in ['pdf', 'docx', 'txt']"
                :key="f"
                type="button"
                class="flex w-full items-center justify-between gap-2 border-b border-black/10 px-3 py-2 text-left font-mono text-[11px] font-bold uppercase tracking-widest hover:bg-black hover:text-white"
                @click="download(f)"
              >
                <span>Format .{{ f.toUpperCase() }}</span>
                <span class="text-[#FF3000]">1 Token</span>
              </button>
              <div class="border-b border-black/10 bg-[#F2F2F2] px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-black/55">
                Laporan Analisis · 1 Token
              </div>
              <button
                type="button"
                class="flex w-full items-center justify-between gap-2 border-b border-black/10 px-3 py-2 text-left font-mono text-[11px] font-bold uppercase tracking-wider hover:bg-black hover:text-white"
                @click="downloadAnalysisReport('pdf'); dlEl && (dlEl.open = false)"
              >
                <span><i class="fa-regular fa-file-pdf mr-1.5 text-[#FF3000]"></i>Laporan PDF + Logo &amp; QR</span>
                <span class="text-[#FF3000]">1 Token</span>
              </button>
              <button
                type="button"
                class="flex w-full items-center justify-between gap-2 border-b border-black/10 px-3 py-2 text-left font-mono text-[11px] font-bold uppercase tracking-wider last:border-b-0 hover:bg-black hover:text-white"
                @click="downloadAnalysisReport('docx'); dlEl && (dlEl.open = false)"
              >
                <span><i class="fa-regular fa-file-word mr-1.5 text-blue-700"></i>Laporan DOCX + Logo &amp; QR</span>
                <span class="text-[#FF3000]">1 Token</span>
              </button>
              <button
                v-if="preservation?.has_original_file"
                type="button"
                class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-mono text-[11px] font-bold uppercase tracking-wider hover:bg-black hover:text-white"
                @click="downloadAnalysisReport('annotated'); dlEl && (dlEl.open = false)"
              >
                <span><i class="fa-solid fa-highlighter mr-1.5 text-amber-600"></i>Salinan Asli Beranotasi</span>
                <span class="text-[#FF3000]">1 Token</span>
              </button>
            </div>
          </details>

          <!-- Menu Alat Tambahan -->
          <details
            ref="moreEl"
            name="result-toolbar-menu"
            class="relative"
            @toggle="$event.target.open && dlEl && (dlEl.open = false)"
          >
            <summary
              class="summary-plain swiss-snap flex h-9 w-9 cursor-pointer list-none items-center justify-center border-2 border-black bg-white text-xs text-black hover:bg-black hover:text-white"
              title="Menu fitur lainnya"
              aria-label="Menu fitur lainnya"
            >
              <i class="fa-solid fa-ellipsis-vertical"></i>
            </summary>
            <div class="absolute right-0 z-40 mt-1 w-56 border-2 border-black bg-white">
              <button
                type="button"
                class="flex w-full items-center gap-2.5 border-b border-black/10 px-3.5 py-2.5 text-left font-mono text-[11px] font-bold uppercase tracking-wider hover:bg-[#F2F2F2]"
                @click="copyRevised"
              >
                <i class="fa-regular fa-copy w-4 text-center"></i>Salin Teks Perbaikan
              </button>
              <router-link
                :to="`/bandingkan/${doc.id}`"
                class="flex w-full items-center gap-2.5 border-b border-black/10 px-3.5 py-2.5 text-left font-mono text-[11px] font-bold uppercase tracking-wider hover:bg-[#F2F2F2]"
              >
                <i class="fa-solid fa-code-compare w-4 text-center"></i>Bandingkan Asli vs Revisi
              </router-link>
              <router-link
                :to="`/dokumen/${doc.id}`"
                class="flex w-full items-center gap-2.5 border-b border-black/10 px-3.5 py-2.5 text-left font-mono text-[11px] font-bold uppercase tracking-wider hover:bg-[#F2F2F2]"
              >
                <i class="fa-solid fa-pen w-4 text-center"></i>Ganti Judul / Detail
              </router-link>
              <button
                v-if="decided.length"
                type="button"
                :disabled="busy"
                class="flex w-full items-center gap-2.5 border-b border-black/10 px-3.5 py-2.5 text-left font-mono text-[11px] font-bold uppercase tracking-wider text-[#FF3000] hover:bg-[#F2F2F2]"
                @click="restore"
              >
                <i class="fa-solid fa-rotate-left w-4 text-center"></i>Pulihkan Teks Asli
              </button>
              <router-link
                to="/riwayat"
                class="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left font-mono text-[11px] font-bold uppercase tracking-wider hover:bg-[#F2F2F2]"
              >
                <i class="fa-solid fa-clock-rotate-left w-4 text-center"></i>Semua Riwayat
              </router-link>
            </div>
          </details>
        </div>
      </div>
    </div>

    <section class="mx-auto max-w-[1520px] px-4 pt-5 sm:px-6 lg:px-8">
      <!-- Bar Ringkasan Satu Baris yang Bersih & Minimalis -->
      <div class="flex flex-wrap items-center justify-between gap-3 border border-black/15 bg-[#F8F8F8] px-4 py-2.5">
        <div class="flex flex-wrap items-center gap-x-6 gap-y-1 font-mono text-xs uppercase tracking-wider">
          <span v-for="m in scoresList" :key="m.key" class="flex items-center gap-1.5">
            <span class="h-2.5 w-2.5 shrink-0" :style="{ backgroundColor: formatThresholdScore(m).color }"></span>
            <span class="text-black/55">{{ m.label }}:</span>
            <strong class="text-sm font-black tabular-nums" :style="{ color: formatThresholdScore(m).color }">
              {{ formatThresholdScore(m).display }}
            </strong>
            <span
              v-if="summaryMode === 'after' && Number.isFinite(m.delta) && m.delta < 0"
              class="bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold tabular-nums text-emerald-800"
              :title="`Turun ${Math.abs(m.delta)}% setelah revisi diterapkan`"
            >
              ↓ {{ Math.abs(m.delta) }}%
            </span>
            <span
              class="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider"
              :style="{ backgroundColor: formatThresholdScore(m).bg, color: formatThresholdScore(m).color }"
            >
              {{ formatThresholdScore(m).safe ? 'Aman' : 'Tinjau' }}
            </span>
          </span>
          <span class="hidden text-black/20 sm:inline">|</span>
          <span>
            <span class="text-black/55">Ditinjau:</span>
            <strong class="ml-1 font-black tabular-nums">{{ decided.length }}/{{ issues.length }}</strong>
          </span>
          <span>
            <span class="text-black/55">Diterapkan:</span>
            <strong class="ml-1 font-black tabular-nums text-[#FF3000]">{{ appliedIssues.length }}</strong>
          </span>
          <span
            v-if="preservation?.has_original_file"
            class="inline-flex items-center gap-1 border border-emerald-700/40 bg-emerald-600/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700"
            title="Berkas asli tersedia untuk menjaga tata letak saat ekspor dokumen revisi"
          >
            <i class="fa-solid fa-shield-halved"></i>Format {{ (preservation.format || 'Asli').toUpperCase() }} Terjaga
          </span>
        </div>

        <button
          type="button"
          class="swiss-snap-fast font-mono text-[11px] font-bold uppercase tracking-widest text-black/80 underline decoration-[#FF3000] decoration-2 underline-offset-4 hover:text-[#FF3000]"
          @click="jumpToSection('ringkasan')"
        >
          {{ showSummaryDrawer ? 'Sembunyikan Rincian Analisis' : 'Buka Rincian Analisis' }}
        </button>
      </div>

      <!-- PANEL RINGKASAN & RINCIAN ANALISIS -->
      <div id="ringkasan" class="scroll-mt-32">
        <transition name="drawer-slide">
          <div v-if="showSummaryDrawer" class="mt-4 border-2 border-black bg-white p-5">
            <div class="flex flex-wrap items-center justify-between gap-3 border-b-2 border-black/10 pb-3">
              <div class="flex flex-wrap items-center gap-3">
                <p class="font-mono text-xs font-bold uppercase tracking-widest text-[#FF3000]">Ringkasan &amp; Rincian Analisis</p>
                <div class="inline-flex border border-black/25 bg-[#F4F4F4] p-0.5 font-mono text-[10px] font-bold uppercase tracking-wider">
                  <button
                    type="button"
                    :class="[
                      'px-2.5 py-1 transition-colors',
                      summaryMode === 'before' ? 'bg-black text-white' : 'text-black/65 hover:text-black',
                    ]"
                    @click="summaryMode = 'before'"
                  >
                    Sebelum Revisi
                  </button>
                  <button
                    type="button"
                    :disabled="!appliedIssues.length"
                    :title="appliedIssues.length ? 'Lihat perubahan skor sesudah revisi diterapkan' : 'Terapkan minimal 1 saran terlebih dahulu'"
                    :class="[
                      'px-2.5 py-1 transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                      summaryMode === 'after' ? 'bg-[#FF3000] text-white' : 'text-black/65 hover:text-black',
                    ]"
                    @click="summaryMode = 'after'"
                  >
                    Sesudah Revisi ({{ appliedIssues.length }})
                  </button>
                </div>
              </div>
              <button type="button" class="font-mono text-[10px] font-bold uppercase tracking-widest text-black/50 hover:text-black" @click="jumpToSection('ringkasan')">
                Tutup ✕
              </button>
            </div>

            <dl class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div v-for="f in figures" :key="f.label" class="border border-black/15 bg-[#F2F2F2] px-3.5 py-2.5">
                <dt class="font-mono text-[10px] uppercase tracking-widest text-black/50">{{ f.label }}</dt>
                <dd class="mt-1 text-lg font-black tabular-nums">{{ f.value }}</dd>
              </div>
            </dl>

            <div
              v-if="(languagePolicy?.skipped_english_paragraphs || 0) > 0"
              class="mt-4 flex items-start gap-2.5 border border-black/25 bg-[#F8F8F8] px-4 py-3 text-xs text-black/80"
            >
              <i class="fa-solid fa-shield-halved mt-0.5 text-[#FF3000]"></i>
              <p class="leading-relaxed">
                <strong class="font-mono uppercase tracking-wider text-black">Proteksi Paragraf Inggris:</strong>
                {{ languagePolicy.skipped_english_paragraphs }} paragraf berbahasa Inggris utuh (seperti Abstract atau kutipan asing) otomatis dilindungi &amp; dilewati dari suntingan agar analisis tetap berfokus pada Bahasa Indonesia.
              </p>
            </div>

            <div class="mt-4 grid gap-4 sm:grid-cols-2">
              <div v-for="m in scoresList" :key="m.key" class="border-2 border-black p-4">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <p class="font-mono text-xs font-bold uppercase tracking-widest text-black/70">{{ m.label }}</p>
                    <span
                      class="mt-1 inline-flex items-center gap-1.5 border border-black/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider"
                      :style="{ backgroundColor: formatThresholdScore(m).bg, color: formatThresholdScore(m).color }"
                    >
                      <span class="h-2 w-2 shrink-0" :style="{ backgroundColor: formatThresholdScore(m).color }"></span>
                      {{ formatThresholdScore(m).badge }}
                    </span>
                  </div>
                  <div class="text-right">
                    <p class="text-3xl font-black leading-none tabular-nums" :style="{ color: formatThresholdScore(m).color }">
                      {{ formatThresholdScore(m).display }}
                    </p>
                    <span
                      v-if="summaryMode === 'after' && Number.isFinite(m.delta) && m.delta < 0"
                      class="mt-1 inline-block bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800"
                    >
                      ↓ {{ Math.abs(m.delta) }}%
                    </span>
                  </div>
                </div>
                <div class="mt-2.5 h-1.5 w-full overflow-hidden bg-black/10" role="progressbar" :aria-label="m.label" :aria-valuenow="bar(m.percent)" aria-valuemin="0" aria-valuemax="100">
                  <div :key="m.key + '-' + summaryMode" class="bar-ltr-fill h-full" :style="{ width: bar(m.percent) + '%', backgroundColor: formatThresholdScore(m).color }"></div>
                </div>
                <p class="mt-2 text-xs leading-relaxed text-black/70">{{ formatThresholdScore(m).note }}</p>

                <!-- Bagian teks yang memenuhi kriteria indikator (hanya ditampilkan bila >= 20%) -->
                <div v-if="formatThresholdScore(m).showPassages && passagesForMetric(m.key).length" class="mt-2.5 border-l-4 pl-3" :style="{ borderColor: formatThresholdScore(m).color }">
                  <p class="font-mono text-[10px] font-bold uppercase tracking-wider text-black/60">Bagian teks yang memenuhi kriteria:</p>
                  <ul class="mt-1 space-y-1 text-xs text-black/80">
                    <li v-for="(p, idx) in passagesForMetric(m.key)" :key="idx" class="truncate">• {{ p }}</li>
                  </ul>
                </div>

                <details v-if="m.signals?.length" class="mt-2.5" open>
                  <summary class="summary-plain inline-flex cursor-pointer items-center gap-1.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-black/65 hover:text-black">
                    <i class="fa-solid fa-chevron-down text-[9px] text-[#FF3000]"></i>Rincian analisis
                  </summary>
                  <ul class="mt-2 space-y-2 border-t border-black/10 pt-2">
                    <li v-for="s in m.signals" :key="s.key">
                      <div class="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-black/75">
                        <span class="flex min-w-0 items-center gap-1.5 truncate">
                          <span class="h-2 w-2 shrink-0" :style="{ backgroundColor: signalColor(m.key, s.percent).color }"></span>
                          <span class="truncate">{{ s.label }}</span>
                        </span>
                        <span class="flex shrink-0 items-center gap-1.5 tabular-nums font-bold" :style="{ color: signalColor(m.key, s.percent).color }">
                          <span>{{ signalColor(m.key, s.percent).display }}</span>
                          <span class="px-1 py-0.5 text-[9px]" :style="{ backgroundColor: signalColor(m.key, s.percent).bg }">
                            {{ signalColor(m.key, s.percent).tag }}
                          </span>
                        </span>
                      </div>
                      <div class="mt-1 h-1 w-full overflow-hidden bg-black/10">
                        <div :key="s.key + '-' + summaryMode" class="bar-ltr-fill h-full" :style="{ width: bar(s.percent) + '%', backgroundColor: signalColor(m.key, s.percent).color }"></div>
                      </div>
                    </li>
                  </ul>
                </details>
              </div>
            </div>

            <!-- SITASI, DAFTAR PUSTAKA & ORISINALITAS (TERPADU) -->
            <div v-if="citationReport || similarityReport" class="mt-4">
              <div class="border-2 border-black p-5">
                <p class="font-mono text-xs font-bold uppercase tracking-widest text-[#FF3000]">Sitasi &amp; Daftar Pustaka</p>

                <dl class="mt-3 grid grid-cols-2 gap-3 font-mono text-[10px] uppercase sm:grid-cols-3 lg:grid-cols-6">
                  <div v-if="citationReport" class="border border-black/15 bg-[#F8F8F8] p-2.5">
                    <dt class="text-black/50">Gaya Sitasi</dt>
                    <dd class="mt-0.5 text-sm font-black">{{ citationReport.detected_style }}</dd>
                  </div>
                  <div v-if="citationReport" class="border border-black/15 bg-[#F8F8F8] p-2.5">
                    <dt class="text-black/50">Sitasi / Pustaka</dt>
                    <dd class="mt-0.5 text-sm font-black">{{ citationReport.in_text_count }} / {{ citationReport.bibliography_count }}</dd>
                  </div>
                  <div v-if="citationReport" class="border border-black/15 bg-[#F8F8F8] p-2.5">
                    <dt class="text-black/50">Verified</dt>
                    <dd class="mt-0.5 text-sm font-black text-emerald-700">{{ citationReport.verified_count ?? 0 }}</dd>
                  </div>
                  <div v-if="citationReport" class="border border-black/15 bg-[#F8F8F8] p-2.5">
                    <dt class="text-black/50">Pustaka Hilang</dt>
                    <dd class="mt-0.5 text-sm font-black text-[#FF3000]">{{ citationReport.missing_references?.length ?? 0 }}</dd>
                  </div>
                  <div v-if="similarityReport" class="border border-black/15 bg-[#F8F8F8] p-2.5">
                    <dt class="text-black/50">Tanpa Sitasi</dt>
                    <dd class="mt-0.5 text-sm font-black text-[#FF3000]">{{ similarityReport.summary?.unattributed_overlaps ?? 0 }}</dd>
                  </div>
                  <div v-if="citationReport || similarityReport" class="border border-black/15 bg-[#F8F8F8] p-2.5">
                    <dt class="text-black/50">Kutipan Langsung</dt>
                    <dd class="mt-0.5 text-sm font-black">
                      {{ citationReport?.direct_quotations_count ?? similarityReport?.summary?.direct_quotations ?? 0 }}
                    </dd>
                  </div>
                </dl>

                <div v-if="citationReport?.direct_quotations?.length" class="mt-3 border border-black/15 bg-[#FAFAFA] p-3 text-xs">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <p class="font-mono text-[10px] font-bold uppercase tracking-wider text-black/70">
                      Kutipan Langsung Terdeteksi ({{ citationReport.direct_quotations.length }})
                    </p>
                    <div class="flex flex-wrap gap-1.5 font-mono text-[9px] font-bold uppercase">
                      <span class="bg-emerald-100 px-1.5 py-0.5 text-emerald-900">
                        Bersitasi: {{ citationReport.cited_quotations_count ?? 0 }}
                      </span>
                      <span
                        v-if="(citationReport.uncited_quotations_count ?? 0) > 0"
                        class="bg-amber-100 px-1.5 py-0.5 text-amber-950"
                      >
                        Tanpa Sitasi: {{ citationReport.uncited_quotations_count }}
                      </span>
                    </div>
                  </div>
                  <ul class="mt-2 max-h-48 space-y-1.5 overflow-y-auto pr-1">
                    <li
                      v-for="(q, qIdx) in citationReport.direct_quotations"
                      :key="qIdx"
                      class="flex flex-wrap items-start justify-between gap-2 border border-black/10 bg-white px-2.5 py-2"
                    >
                      <p class="min-w-0 flex-1 italic text-black/85">{{ q.text }}</p>
                      <div class="flex shrink-0 flex-wrap items-center gap-1 font-mono text-[9px] font-bold uppercase">
                        <span
                          :class="[
                            'px-1.5 py-0.5',
                            q.has_citation ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-800',
                          ]"
                        >
                          {{ q.has_citation ? (q.citation || 'Bersitasi') : 'Tanpa Sitasi' }}
                        </span>
                        <span v-if="q.has_page_number" class="bg-black/5 px-1.5 py-0.5 text-black/70">
                          Ada Hal.
                        </span>
                      </div>
                    </li>
                  </ul>
                </div>

                <div v-if="citationReport?.metadata_mismatches?.length" class="mt-3 border border-amber-800/30 bg-amber-50 p-3 text-xs">
                  <p class="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-900">
                    Ketidaksesuaian Metadata Sitasi / Pustaka ({{ citationReport.metadata_mismatches.length }})
                  </p>
                  <ul class="mt-1.5 space-y-1 text-[11px] text-amber-950">
                    <li v-for="(mm, idx) in citationReport.metadata_mismatches" :key="idx">
                      • {{ mm.message }}
                    </li>
                  </ul>
                </div>

                <div v-if="citationReport?.missing_references?.length" class="mt-3 border border-red-800/30 bg-red-50 p-3 text-xs">
                  <p class="font-mono text-[10px] font-bold uppercase tracking-wider text-red-800">
                    Sitasi di Naskah yang Belum Ada di Daftar Pustaka ({{ citationReport.missing_references.length }})
                  </p>
                  <ul class="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[11px]">
                    <li v-for="(m, idx) in citationReport.missing_references" :key="idx" class="border border-red-800/30 bg-white px-2 py-0.5 text-red-800">
                      {{ m.citation }}
                    </li>
                  </ul>
                </div>

                <div v-if="citationReport?.bibliography_verification?.length" class="mt-4 border-t border-black/15 pt-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <p class="font-mono text-[10px] font-bold uppercase tracking-wider text-black/60">
                      Daftar Pustaka &amp; Verifikasi Tautan ({{ citationReport.bibliography_verification.length }})
                    </p>
                    <span
                      v-if="citationReport.bibliography_auto_detected"
                      class="bg-black/5 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-black/65"
                    >
                      Terdeteksi Otomatis
                    </span>
                  </div>
                  <ul class="mt-2.5 grid max-h-80 gap-2.5 overflow-y-auto pr-1 text-xs md:grid-cols-2">
                    <li
                      v-for="refItem in citationReport.bibliography_verification"
                      :key="refItem.index"
                      class="border border-black/15 bg-[#F8F8F8] p-3"
                    >
                      <div class="flex flex-wrap items-center justify-between gap-1.5 font-mono text-[9px] font-bold uppercase">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span class="text-black/50">#{{ refItem.index }}</span>
                          <span
                            :class="[
                              'px-1.5 py-0.5',
                              refItem.verification_status === 'verified'
                                ? 'bg-emerald-100 text-emerald-900'
                                : (refItem.verification_status === 'partially_verified'
                                  ? 'bg-teal-100 text-teal-900'
                                  : (refItem.verification_status === 'metadata_mismatch'
                                    ? 'bg-amber-100 text-amber-950'
                                    : (refItem.verification_status === 'unverified'
                                      ? 'bg-black/10 text-black/70'
                                      : 'bg-red-100 text-red-800'))),
                            ]"
                          >
                            {{
                              refItem.verification_status === 'verified'
                                ? 'Verified'
                                : (refItem.verification_status === 'partially_verified'
                                  ? 'Terverifikasi Sebagian'
                                  : (refItem.verification_status === 'metadata_mismatch'
                                    ? 'Beda Metadata'
                                    : (refItem.verification_status === 'unverified'
                                      ? 'Belum Diverifikasi'
                                      : 'Tidak Ditemukan')))
                            }}
                          </span>
                          <span
                            :class="[
                              'px-1.5 py-0.5',
                              refItem.cited_in_text ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-950',
                            ]"
                          >
                            {{ refItem.cited_in_text ? 'Dikutip' : 'Tidak Dikutip' }}
                          </span>
                        </div>
                        <a
                          v-if="refItem.matched_url"
                          :href="refItem.matched_url"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="font-mono text-[10px] font-bold text-[#FF3000] underline"
                        >
                          Buka Sumber ↗
                        </a>
                      </div>
                      <p class="mt-1.5 leading-relaxed text-black/85">{{ refItem.entry }}</p>
                      <p v-if="!refItem.cited_in_text && refItem.usage_note" class="mt-1 text-[11px] text-amber-950">
                        {{ refItem.usage_note }}
                      </p>
                      <p v-if="refItem.verification_note" class="mt-1 text-[11px] text-black/60">
                        {{ refItem.verification_note }}
                      </p>
                    </li>
                  </ul>
                </div>
                <p
                  v-else-if="citationReport"
                  class="mt-3 border-t border-black/15 pt-3 text-xs text-black/55"
                >
                  Belum ada bagian Daftar Pustaka yang terdeteksi pada naskah ini. Sertakan bagian <strong>Daftar Pustaka</strong> atau <strong>References</strong> untuk memverifikasi tautan dan keberadaan setiap referensi secara otomatis.
                </p>
              </div>
            </div>
          </div>
        </transition>
      </div>

      <!-- PANEL UNDUH CEPAT -->
      <div id="unduh" class="scroll-mt-32">
        <transition name="drawer-slide">
          <div v-if="showDownloadDrawer" class="mt-4 flex flex-col gap-4 border-2 border-black bg-black p-5 text-white sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p class="font-mono text-[10px] uppercase tracking-widest text-[#FF3000]">Ekspor Dokumen · 1 Token per Unduhan</p>
              <h2 class="mt-1 text-lg font-black uppercase tracking-tight">Unduh Naskah Hasil Revisi ({{ appliedIssues.length }} Saran Diterapkan)</h2>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <router-link
                v-if="(auth.user?.token_balance || 0) < 1"
                to="/token"
                class="border-2 border-[#FF3000] bg-[#FF3000] px-3.5 py-2 font-mono text-xs font-bold uppercase tracking-widest text-white"
              >
                + Isi Token
              </router-link>
              <button
                v-for="f in ['pdf', 'docx', 'txt']"
                :key="f"
                type="button"
                class="swiss-snap border-2 border-white px-4 py-2 font-mono text-xs font-bold uppercase tracking-widest text-white hover:border-[#FF3000] hover:bg-[#FF3000]"
                @click="download(f)"
              >
                .{{ f.toUpperCase() }} · 1 Token
              </button>
              <button type="button" class="ml-2 font-mono text-xs text-white/60 hover:text-white" @click="jumpToSection('unduh')">
                ✕
              </button>
            </div>
          </div>
        </transition>
      </div>

      <!-- Warna Laporan Analisis (tampil di tab Teks Asli & Perbaikan, disembunyikan di Ringkasan) -->
      <div v-if="activeSection !== 'ringkasan'" class="mt-4 border border-black/20 bg-[#FAFAFA] p-3.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="font-mono text-[10px] font-bold uppercase tracking-widest text-black/65">
            Warna Laporan Analisis
            <span class="ml-1.5 font-normal normal-case tracking-normal text-black/45">(klik warna untuk melompat ke sorotan di dokumen)</span>
          </p>
          <button
            v-if="activeColorGroup"
            type="button"
            class="font-mono text-[10px] font-bold uppercase tracking-wider text-[#FF3000] hover:underline"
            @click="clearColorGroup"
          >
            Tampilkan Semua Warna ✕
          </button>
        </div>
        <div class="mt-2 flex flex-wrap gap-2">
          <button
            v-for="item in REPORT_COLORS"
            :key="item.key"
            type="button"
            :class="[
              'swiss-snap-fast inline-flex cursor-pointer items-center gap-1.5 border px-2 py-1 font-mono text-[10px] font-bold uppercase transition-all',
              activeColorGroup === item.key
                ? 'border-2 border-black ring-2 ring-[#FF3000]/30'
                : 'border-black/15 hover:border-black/50',
            ]"
            :style="{ backgroundColor: item.bg, color: item.text }"
            @click="focusColorGroup(item.key)"
          >
            <span class="h-2 w-2 shrink-0" :style="{ backgroundColor: item.color }"></span>
            {{ item.label }}
          </button>
        </div>
      </div>

      <!-- Switcher Ponsel untuk Tab Perbaikan (Dokumen vs Temuan) -->
      <div v-if="activeSection !== 'ringkasan' && tab === 'perbaikan'" class="mt-3 grid grid-cols-2 border border-black/25 bg-[#F4F4F4] p-1 font-mono text-[11px] font-bold uppercase tracking-wider lg:hidden">
        <button
          type="button"
          :class="['py-2 transition-colors', pane === 'doc' ? 'bg-black text-white' : 'text-black/65']"
          @click="pane = 'doc'"
        >
          <i class="fa-solid fa-file-lines mr-1.5 text-[10px]"></i>Dokumen
        </button>
        <button
          type="button"
          :class="['py-2 transition-colors', pane === 'temuan' ? 'bg-[#FF3000] text-white' : 'text-black/65']"
          @click="pane = 'temuan'"
        >
          <i class="fa-solid fa-list-check mr-1.5 text-[10px]"></i>Temuan ({{ visible.length }})
        </button>
      </div>

      <!-- RUANG KERJA UTAMA: HANYA TAMPIL DI TEKS ASLI & PERBAIKAN (DISEMBUNYIKAN DI RINGKASAN) -->
      <div
        v-if="activeSection !== 'ringkasan'"
        :class="[
          'mt-4 grid gap-5 lg:items-start',
          tab === 'perbaikan' ? 'lg:grid-cols-[minmax(0,1.65fr)_minmax(350px,1fr)]' : 'grid-cols-1',
        ]"
      >
        <!-- Kolom Kiri: Pembaca Dokumen (Teks Asli Bersorotan / Hasil Perbaikan Bersorotan) -->
        <div
          id="tulisan-asli"
          :class="[
            'scroll-mt-32 flex min-w-0 flex-col border border-black/25 bg-white lg:sticky lg:top-[7.75rem] lg:h-[calc(100vh-8.75rem)] lg:min-h-[540px]',
            tab === 'perbaikan' && pane === 'temuan' ? 'hidden lg:flex' : 'flex',
          ]"
        >
          <div
            v-if="tab === 'perbaikan' || canPreviewTemplate"
            id="perbaikan"
            class="flex flex-wrap items-center justify-between gap-2 border-b border-black/15 bg-[#F8F8F8] px-4 py-2.5"
          >
            <div class="flex items-center gap-2">
              <span class="h-2 w-2 bg-[#FF3000]"></span>
              <span class="font-mono text-xs font-black uppercase tracking-wider">
                {{ tab === 'perbaikan' ? `Hasil Perbaikan (${appliedIssues.length} Diterapkan)` : 'Teks & Template Dokumen' }}
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <div
                v-if="canPreviewTemplate"
                class="inline-flex border border-black/25 bg-white p-0.5 font-mono text-[10px] font-bold uppercase tracking-wider"
              >
                <button
                  type="button"
                  :class="['px-2 py-1 transition-colors', docRenderMode === 'highlight' ? 'bg-black text-white' : 'text-black/65 hover:text-black']"
                  @click="setDocRenderMode('highlight')"
                >
                  <i class="fa-solid fa-highlighter mr-1"></i>Sorotan Teks
                </button>
                <button
                  type="button"
                  :class="['px-2 py-1 transition-colors', docRenderMode === 'template' ? 'bg-[#FF3000] text-white' : 'text-black/65 hover:text-black']"
                  @click="setDocRenderMode('template')"
                >
                  <i class="fa-regular fa-eye mr-1"></i>Template {{ (preservation?.format || '').toUpperCase() }}
                </button>
              </div>

              <button
                v-if="tab === 'perbaikan'"
                type="button"
                class="swiss-snap border border-black bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest hover:bg-black hover:text-white"
                @click="copyRevised"
              >
                <i class="fa-regular fa-copy mr-1"></i>Salin
              </button>
            </div>
          </div>

          <div data-scroll class="min-h-0 flex-1 overflow-y-auto">
            <DocumentPreview
              v-if="docRenderMode === 'template' && canPreviewTemplate"
              :file="previewBlob"
              :file-name="doc.file_name || doc.title || ''"
              :format="preservation?.format || ''"
              :loading-external="previewLoading"
              :text="tab === 'perbaikan' ? revised : (doc.original_text || '')"
              :issues="tab === 'perbaikan' ? revisedIssues : issues"
              :stats="tab === 'perbaikan' ? revisedStats : stats"
              :selected="selected"
              :active-group="activeColorGroup"
              :mode="tab === 'perbaikan' ? 'revised' : 'original'"
              max-height="none"
              :label="tab === 'perbaikan' && appliedIssues.length > 0 ? 'Pratinjau Template Hasil Revisi' : 'Pratinjau Template Dokumen Asli'"
              @pick="pickFromDoc"
              @rendered="onTemplateRendered"
              @switch-text="setDocRenderMode('highlight')"
            />
            <div v-else class="px-6 py-8 sm:px-12 sm:py-10">
              <div class="mx-auto max-w-[84ch]">
                <transition name="view-slide" mode="out-in">
                  <div v-if="tab === 'asli'" key="asli">
                    <HighlightedText
                      :text="doc.original_text"
                      :issues="issues"
                      :stats="stats"
                      :selected="selected"
                      :active-group="activeColorGroup"
                      mode="original"
                      @pick="pickFromDoc"
                    />
                  </div>
                  <div v-else key="perbaikan">
                    <HighlightedText
                      :text="revised"
                      :issues="revisedIssues"
                      :stats="revisedStats"
                      :selected="selected"
                      :active-group="activeColorGroup"
                      mode="revised"
                      @pick="pickFromDoc"
                    />
                    <div v-if="!hasFix" class="mt-8 flex flex-wrap items-center justify-between gap-3 border-t-2 border-black/15 bg-[#F2F2F2] px-4 py-3 text-xs">
                      <span class="font-medium text-black/70">Belum ada saran yang diterapkan.</span>
                      <button
                        v-if="activeSafeIssues.length"
                        type="button"
                        class="swiss-snap border border-black bg-black px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-white hover:border-[#FF3000] hover:bg-[#FF3000]"
                        @click="acceptAll"
                      >
                        Terapkan Semua Saran Aman
                      </button>
                    </div>
                  </div>
                </transition>
              </div>
            </div>
          </div>
        </div>

        <!-- Kolom Kanan: Panel Temuan (hanya tampil di tab Perbaikan) -->
        <aside
          v-if="tab === 'perbaikan'"
          id="temuan"
          :class="[
            'scroll-mt-32 flex min-w-0 flex-col border bg-white transition-colors duration-300 lg:sticky lg:top-[7.75rem] lg:h-[calc(100vh-8.75rem)] lg:min-h-[540px]',
            temuanPulse ? 'border-2 border-[#FF3000]' : 'border-black/25',
            pane === 'doc' ? 'hidden lg:flex' : 'flex',
          ]"
        >
          <!-- Header Temuan + Filter Kategori -->
          <div class="flex items-center justify-between gap-2 border-b border-black/15 bg-[#F8F8F8] px-3.5 py-2.5">
            <div class="flex items-center gap-2">
              <h2 class="font-mono text-xs font-black uppercase tracking-wider">
                Temuan ({{ visible.length }}/{{ issues.length }})
              </h2>
            </div>

            <div class="flex items-center gap-1.5">
              <div v-if="visible.length > 1" class="flex items-center gap-1">
                <button
                  type="button"
                  class="flex h-8 w-7 items-center justify-center border border-black/30 bg-white text-[10px] hover:bg-[#F2F2F2]"
                  title="Temuan sebelumnya"
                  aria-label="Temuan sebelumnya"
                  @click="stepIssue(-1)"
                >
                  <i class="fa-solid fa-chevron-up"></i>
                </button>
                <button
                  type="button"
                  class="flex h-8 w-7 items-center justify-center border border-black/30 bg-white text-[10px] hover:bg-[#F2F2F2]"
                  title="Temuan berikutnya"
                  aria-label="Temuan berikutnya"
                  @click="stepIssue(1)"
                >
                  <i class="fa-solid fa-chevron-down"></i>
                </button>
              </div>
              <template v-if="summary.length">
                <label for="category-filter" class="sr-only">Filter kategori</label>
                <select
                  id="category-filter"
                  :value="filter || ''"
                  class="h-8 border border-black bg-white px-2 font-mono text-[10px] font-bold uppercase tracking-wider text-black focus:outline-none"
                  @change="filter = $event.target.value || null"
                >
                  <option value="">Semua Kategori ({{ issues.length }})</option>
                  <option v-for="s in summary" :key="s.type" :value="s.type">
                    {{ CATEGORIES[s.type].label }} ({{ s.count }})
                  </option>
                </select>
              </template>
            </div>
          </div>

          <!-- Progress Bar Tipis -->
          <div v-if="issues.length" class="h-1 w-full bg-black/10" role="progressbar" aria-label="Progres keputusan" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100">
            <div class="h-full bg-[#FF3000] transition-[width] duration-300" :style="{ width: progress + '%' }"></div>
          </div>

          <!-- Bar Aksi Cepat Temuan (Terapkan Semua / Cek Manual) -->
          <div
            v-if="activeSafeIssues.length || manualReviewCount"
            class="flex flex-wrap items-center gap-2 border-b border-black/15 bg-[#FAFAFA] px-3 py-2"
          >
            <button
              v-if="activeSafeIssues.length"
              type="button"
              :disabled="busy"
              class="swiss-snap flex min-h-[34px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap border-2 border-[#FF3000] bg-[#FF3000] px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-white hover:border-black hover:bg-black disabled:opacity-40"
              @click="acceptAll"
            >
              <i class="fa-solid fa-check-double"></i>
              <span>Terapkan Semua ({{ activeSafeIssues.length }})</span>
            </button>
            <button
              v-if="manualReviewCount"
              type="button"
              :disabled="busy"
              :class="[
                'swiss-snap flex min-h-[34px] items-center justify-center gap-1.5 whitespace-nowrap border-2 border-black bg-white px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-black hover:border-[#FF3000] hover:bg-[#FF3000] hover:text-white disabled:opacity-40',
                !activeSafeIssues.length ? 'flex-1' : '',
              ]"
              title="Terapkan seluruh saran yang ditandai perlu cek manual (meminta konfirmasi)"
              @click="acceptAllManual"
            >
              <i class="fa-solid fa-shield-halved"></i>
              <span>Cek Manual ({{ manualReviewCount }})</span>
            </button>
          </div>

          <!-- Daftar Kartu Saran -->
          <div data-scroll class="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
            <SuggestionCard
              v-for="i in visible"
              :key="i.id"
              :issue="i"
              :index="numberOf(i)"
              :selected="selected === i.id"
              :busy="busy"
              @pick="pickFromCard"
              @locate="locate"
              @accept="accept"
              @reject="reject"
              @reset="resetIssue"
            />
            <div v-if="!visible.length" class="border border-black/15 bg-[#F2F2F2] px-4 py-10 text-center">
              <i class="fa-regular fa-circle-check mb-2 block text-2xl"></i>
              <p class="text-xs font-bold uppercase leading-relaxed tracking-wide">
                {{ issues.length ? 'Tidak ada temuan di kategori ini.' : 'Tidak ada masalah pola tulisan pada dokumen ini.' }}
              </p>
              <button
                v-if="filter"
                type="button"
                class="mt-3 font-mono text-[10px] font-bold uppercase tracking-widest underline decoration-[#FF3000] decoration-2 underline-offset-4"
                @click="filter = null"
              >
                Tampilkan semua kategori
              </button>
            </div>
          </div>
        </aside>
      </div>
    </section>
  </div>
</template>

<style scoped>
.bar-ltr-fill {
  transform-origin: left center;
  animation: barLtrFill 0.75s cubic-bezier(0.22, 1, 0.36, 1) both;
}

@keyframes barLtrFill {
  from {
    transform: scaleX(0);
    opacity: 0.4;
  }
  to {
    transform: scaleX(1);
    opacity: 1;
  }
}
</style>
