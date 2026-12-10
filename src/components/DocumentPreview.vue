<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import {
  PAPER_GROUP_PALETTE,
  buildHighlightMarks,
  buildNormalizedIndex,
  findMatchInNormalizedIndex,
} from '../utils/highlightMarks'

const props = defineProps({
  file: { type: [Object, Blob], default: null },
  fileName: { type: String, default: '' },
  format: { type: String, default: '' }, // 'pdf' | 'docx' | ''
  maxHeight: { type: String, default: '680px' },
  loadingExternal: { type: Boolean, default: false },
  label: { type: String, default: 'Pratinjau Dokumen' },
  // Optional interactive analysis highlights (enabled in ResultView for both PDF & DOCX)
  text: { type: String, default: '' },
  issues: { type: Array, default: () => [] },
  stats: { type: Object, default: null },
  selected: { type: String, default: null },
  activeGroup: { type: String, default: '' },
  mode: { type: String, default: 'original' }, // 'original' | 'revised'
})

const emit = defineEmits(['rendered', 'error', 'switch-text', 'pick'])

const MAX_PDF_PREVIEW_PAGES = 60
const zoom = ref(100)
const rendering = ref(false)
const renderError = ref('')
const pageCount = ref(0)
const truncatedPages = ref(false)
const highlightedCount = ref(0)

const rootEl = ref(null)
const pdfContainer = ref(null)
const docxContainer = ref(null)
const docxStyleContainer = ref(null)

let renderToken = 0
let activePdfDoc = null
let pdfRenderedState = null // { pages: [{ overlayEl, width, height }], rawText, spans }
let docxRenderedReady = false

const effectiveName = computed(() => props.fileName || props.file?.name || '')

const detectedFormat = computed(() => {
  const explicit = String(props.format || '').toLowerCase()
  if (explicit === 'pdf' || explicit === 'docx') return explicit
  const name = effectiveName.value.toLowerCase()
  const mime = String(props.file?.type || '').toLowerCase()
  if (name.endsWith('.pdf') || mime === 'application/pdf') return 'pdf'
  if (
    name.endsWith('.docx')
    || mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) return 'docx'
  if (name.endsWith('.doc') || mime === 'application/msword') return 'doc'
  return ''
})

const isBusy = computed(() => props.loadingExternal || rendering.value)

const hasAnalysisHighlights = computed(() => Boolean(
  props.text && ((props.issues && props.issues.length > 0) || props.stats),
))

const highlightItems = computed(() => {
  if (!hasAnalysisHighlights.value) return []
  return buildHighlightMarks({
    text: props.text,
    issues: props.issues,
    stats: props.stats,
    mode: props.mode,
    selected: props.selected,
  })
})

function zoomIn() {
  zoom.value = Math.min(160, zoom.value + 15)
}

function zoomOut() {
  zoom.value = Math.max(55, zoom.value - 15)
}

function resetZoom() {
  zoom.value = 100
}

async function cleanupPdf() {
  pdfRenderedState = null
  if (activePdfDoc) {
    try { await activePdfDoc.destroy() } catch { /* ignore */ }
    activePdfDoc = null
  }
}

function applyMarkVisualStyle(el, group, isSelected, dimmed) {
  const palette = PAPER_GROUP_PALETTE[group] || PAPER_GROUP_PALETTE.ai
  if (isSelected) {
    el.classList.add('runut-tpl-mark-active')
    el.style.backgroundColor = 'rgba(255, 48, 0, 0.30)'
    el.style.borderBottomColor = '#FF3000'
    el.style.opacity = '1'
  } else {
    el.classList.remove('runut-tpl-mark-active')
    el.style.backgroundColor = palette.bg
    el.style.borderBottomColor = palette.border
    el.style.opacity = dimmed ? '0.16' : '1'
  }
}

function syncHighlightStates() {
  const container = detectedFormat.value === 'pdf' ? pdfContainer.value : docxContainer.value
  if (!container) return
  const marks = container.querySelectorAll('mark.runut-tpl-mark')
  const sel = props.selected || ''
  const grp = props.activeGroup || ''
  for (const el of marks) {
    const colorGroup = el.dataset.hlColor || el.dataset.hlGroup || 'ai'
    const issueId = el.dataset.issueId || ''
    const isSelected = Boolean(sel && issueId && issueId === sel)
    const dimmed = Boolean(grp && colorGroup !== grp && !isSelected)
    applyMarkVisualStyle(el, colorGroup, isSelected, dimmed)
  }
}

function mergeLineRects(rects) {
  if (!rects.length) return []
  const sorted = [...rects].sort((a, b) => a.pageIndex - b.pageIndex || a.top - b.top || a.left - b.left)
  const merged = []
  for (const r of sorted) {
    const prev = merged[merged.length - 1]
    if (
      prev
      && prev.pageIndex === r.pageIndex
      && Math.abs(prev.top - r.top) <= Math.max(4, prev.height * 0.48)
      && r.left <= prev.left + prev.width + Math.max(16, prev.height * 1.4)
      && r.left >= prev.left - 6
    ) {
      const right = Math.max(prev.left + prev.width, r.left + r.width)
      const bottom = Math.max(prev.top + prev.height, r.top + r.height)
      prev.left = Math.min(prev.left, r.left)
      prev.top = Math.min(prev.top, r.top)
      prev.width = right - prev.left
      prev.height = bottom - prev.top
    } else {
      merged.push({ ...r })
    }
  }
  return merged
}

function applyPdfHighlights() {
  if (!pdfRenderedState) return
  for (const p of pdfRenderedState.pages) {
    if (p.overlayEl) p.overlayEl.innerHTML = ''
  }

  const items = highlightItems.value
  if (!items.length || !pdfRenderedState.rawText) {
    highlightedCount.value = 0
    return
  }

  const normIndex = buildNormalizedIndex(pdfRenderedState.rawText)
  const spans = pdfRenderedState.spans
  const totalTextLen = Math.max(1, props.text.length)
  const claimed = []
  let matchedTotal = 0

  for (const item of items) {
    const approxRatio = Math.max(0, Math.min(1, (item.s || 0) / totalTextLen))
    const hit = findMatchInNormalizedIndex(normIndex, item.text, {
      altNeedle: item.altText,
      approxRatio,
      claimed,
    })
    if (!hit) continue

    claimed.push({ start: hit.rawStart, end: hit.rawEnd })
    const rawRects = []
    for (const sp of spans) {
      if (sp.end <= hit.rawStart) continue
      if (sp.start >= hit.rawEnd) break
      const ovStart = Math.max(hit.rawStart, sp.start)
      const ovEnd = Math.min(hit.rawEnd, sp.end)
      if (ovEnd <= ovStart) continue
      const spLen = Math.max(1, sp.end - sp.start)
      const fStart = (ovStart - sp.start) / spLen
      const fEnd = (ovEnd - sp.start) / spLen
      rawRects.push({
        pageIndex: sp.pageIndex,
        left: sp.left + sp.width * fStart,
        top: sp.top,
        width: Math.max(4, sp.width * (fEnd - fStart)),
        height: sp.height,
        pageW: sp.pageW,
        pageH: sp.pageH,
      })
    }

    const mergedRects = mergeLineRects(rawRects)
    if (!mergedRects.length) continue
    matchedTotal += 1

    mergedRects.forEach((rect, idx) => {
      const pageMeta = pdfRenderedState.pages[rect.pageIndex]
      if (!pageMeta?.overlayEl) return
      const mark = document.createElement('mark')
      mark.className = item.isIssue
        ? 'runut-tpl-mark runut-pdf-mark runut-tpl-mark-clickable scroll-mt-24'
        : 'runut-tpl-mark runut-pdf-mark scroll-mt-24'
      mark.dataset.hlColor = item.group
      if (idx === 0) {
        mark.dataset.hlGroup = item.group
        if (item.isIssue && item.id) {
          mark.id = `m-${item.id}`
        }
      } else {
        mark.dataset.hlGroupPart = item.group
      }
      if (item.isIssue && item.id) {
        mark.dataset.issueId = item.id
        mark.setAttribute('role', 'button')
        mark.setAttribute('tabindex', '0')
        mark.setAttribute('aria-label', `${item.title} - ${item.snippet || item.text || ''}`)
      }
      mark.title = item.title || ''
      const leftPct = Math.max(0, Math.min(99, (rect.left / rect.pageW) * 100))
      const topPct = Math.max(0, Math.min(99, (rect.top / rect.pageH) * 100))
      const widthPct = Math.max(0.6, Math.min(100 - leftPct, (rect.width / rect.pageW) * 100))
      const heightPct = Math.max(0.8, Math.min(100 - topPct, (rect.height / rect.pageH) * 100))
      mark.style.left = `${leftPct}%`
      mark.style.top = `${topPct}%`
      mark.style.width = `${widthPct}%`
      mark.style.height = `${heightPct}%`
      pageMeta.overlayEl.appendChild(mark)
    })
  }

  highlightedCount.value = matchedTotal
  syncHighlightStates()
}

function unwrapDocxMarks(host) {
  if (!host) return
  const existing = host.querySelectorAll('mark.runut-docx-mark')
  const touchedParents = new Set()
  for (const mark of existing) {
    const parent = mark.parentNode
    if (!parent) continue
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark)
    }
    parent.removeChild(mark)
    touchedParents.add(parent)
  }
  for (const p of touchedParents) {
    p.normalize()
  }
}

const BLOCK_TAGS = new Set([
  'P', 'DIV', 'LI', 'TD', 'TH', 'TR', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER',
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE',
])

function closestBlockElement(node, boundary) {
  let cur = node?.parentElement
  while (cur && cur !== boundary) {
    if (BLOCK_TAGS.has(cur.tagName)) return cur
    cur = cur.parentElement
  }
  return boundary
}

function applyDocxHighlights() {
  const host = docxContainer.value
  if (!host || !docxRenderedReady) return
  unwrapDocxMarks(host)

  const items = highlightItems.value
  if (!items.length) {
    highlightedCount.value = 0
    return
  }

  // Build flat text map across all visible text nodes inside rendered DOCX pages
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parentTag = node.parentElement?.tagName
      if (!node.nodeValue || parentTag === 'STYLE' || parentTag === 'SCRIPT' || parentTag === 'NOSCRIPT') {
        return NodeFilter.FILTER_REJECT
      }
      return NodeFilter.FILTER_ACCEPT
    },
  })

  let rawDocText = ''
  const nodeEntries = []
  let prevBlock = null
  let current = walker.nextNode()
  while (current) {
    const block = closestBlockElement(current, host)
    if (prevBlock && block !== prevBlock && rawDocText && !rawDocText.endsWith('\n')) {
      rawDocText += '\n'
    }
    prevBlock = block
    const val = current.nodeValue || ''
    const start = rawDocText.length
    rawDocText += val
    nodeEntries.push({ node: current, start, end: rawDocText.length })
    current = walker.nextNode()
  }

  if (!rawDocText || !nodeEntries.length) {
    highlightedCount.value = 0
    return
  }

  const normIndex = buildNormalizedIndex(rawDocText)
  const totalTextLen = Math.max(1, props.text.length)
  const claimed = []
  const slicesByNode = new Map()
  let matchedTotal = 0

  for (const item of items) {
    const approxRatio = Math.max(0, Math.min(1, (item.s || 0) / totalTextLen))
    const hit = findMatchInNormalizedIndex(normIndex, item.text, {
      altNeedle: item.altText,
      approxRatio,
      claimed,
    })
    if (!hit) continue

    claimed.push({ start: hit.rawStart, end: hit.rawEnd })
    let assignedPrimary = false
    let addedSlice = false

    for (const entry of nodeEntries) {
      if (entry.end <= hit.rawStart) continue
      if (entry.start >= hit.rawEnd) break
      const localStart = Math.max(0, hit.rawStart - entry.start)
      const localEnd = Math.min(entry.end - entry.start, hit.rawEnd - entry.start)
      if (localEnd <= localStart) continue
      const sliceText = (entry.node.nodeValue || '').slice(localStart, localEnd)
      if (!sliceText.trim()) continue

      const list = slicesByNode.get(entry.node) || []
      list.push({
        localStart,
        localEnd,
        item,
        isPrimary: !assignedPrimary,
      })
      slicesByNode.set(entry.node, list)
      assignedPrimary = true
      addedSlice = true
    }

    if (addedSlice) matchedTotal += 1
  }

  // Wrap text slices in reverse offset order per text node so splits never shift earlier offsets
  for (const [textNode, slices] of slicesByNode.entries()) {
    if (!textNode.parentNode) continue
    slices.sort((a, b) => b.localStart - a.localStart)
    for (const sl of slices) {
      const valLen = textNode.nodeValue?.length || 0
      if (sl.localStart < 0 || sl.localEnd > valLen || sl.localEnd <= sl.localStart) continue
      try {
        if (sl.localEnd < valLen) {
          textNode.splitText(sl.localEnd)
        }
        const middle = sl.localStart > 0 ? textNode.splitText(sl.localStart) : textNode
        const mark = document.createElement('mark')
        mark.className = sl.item.isIssue
          ? 'runut-tpl-mark runut-docx-mark runut-tpl-mark-clickable scroll-mt-24'
          : 'runut-tpl-mark runut-docx-mark scroll-mt-24'
        mark.dataset.hlColor = sl.item.group
        if (sl.isPrimary) {
          mark.dataset.hlGroup = sl.item.group
          if (sl.item.isIssue && sl.item.id) {
            mark.id = `m-${sl.item.id}`
          }
        } else {
          mark.dataset.hlGroupPart = sl.item.group
        }
        if (sl.item.isIssue && sl.item.id) {
          mark.dataset.issueId = sl.item.id
          mark.setAttribute('role', 'button')
          mark.setAttribute('tabindex', '0')
          mark.setAttribute('aria-label', `${sl.item.title} - ${sl.item.snippet || sl.item.text || ''}`)
        }
        mark.title = sl.item.title || ''
        middle.parentNode.insertBefore(mark, middle)
        mark.appendChild(middle)
      } catch {
        // Ignore isolated DOM split errors on unusual Word XML fragments
      }
    }
  }

  highlightedCount.value = matchedTotal
  syncHighlightStates()
}

function onContainerClick(event) {
  const mark = event.target?.closest?.('mark.runut-tpl-mark[data-issue-id]')
  if (mark?.dataset?.issueId) {
    emit('pick', mark.dataset.issueId)
  }
}

function onContainerKeydown(event) {
  if (event.key !== 'Enter' && event.key !== ' ') return
  const mark = event.target?.closest?.('mark.runut-tpl-mark[data-issue-id]')
  if (mark?.dataset?.issueId) {
    event.preventDefault()
    emit('pick', mark.dataset.issueId)
  }
}

async function renderPdfPages(blob, token) {
  await cleanupPdf()
  docxRenderedReady = false

  const [pdfjsLib, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  if (token !== renderToken) return

  if (workerMod?.default && pdfjsLib.GlobalWorkerOptions.workerSrc !== workerMod.default) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default
  }

  const data = new Uint8Array(await blob.arrayBuffer())
  if (token !== renderToken) return

  const loadingTask = pdfjsLib.getDocument({ data, useSystemFonts: true })
  const pdf = await loadingTask.promise
  if (token !== renderToken) {
    await pdf.destroy().catch(() => {})
    return
  }

  activePdfDoc = pdf
  pageCount.value = pdf.numPages
  truncatedPages.value = pdf.numPages > MAX_PDF_PREVIEW_PAGES

  await nextTick()
  const host = pdfContainer.value
  if (!host || token !== renderToken) return
  host.innerHTML = ''

  const limit = Math.min(pdf.numPages, MAX_PDF_PREVIEW_PAGES)
  const containerWidth = Math.max(320, (host.clientWidth || 780) - 32)
  const dpr = Math.min(window.devicePixelRatio || 1, 2)

  const pagesMeta = []
  const spans = []
  let rawText = ''

  for (let p = 1; p <= limit; p += 1) {
    if (token !== renderToken) return
    const page = await pdf.getPage(p)
    const baseViewport = page.getViewport({ scale: 1 })
    const fitScale = Math.min(1.45, containerWidth / baseViewport.width)
    const scale = Math.max(0.5, fitScale * (zoom.value / 100))
    const viewport = page.getViewport({ scale })

    const sheet = document.createElement('div')
    sheet.className = 'runut-paper-sheet mx-auto mb-5 overflow-hidden border border-black/20 shadow-md'
    sheet.style.width = `${Math.round(viewport.width)}px`
    sheet.style.maxWidth = '100%'

    const pageStage = document.createElement('div')
    pageStage.className = 'relative w-full'

    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(viewport.width * dpr)
    canvas.height = Math.floor(viewport.height * dpr)
    canvas.style.width = '100%'
    canvas.style.height = 'auto'
    canvas.style.display = 'block'

    const overlayEl = document.createElement('div')
    overlayEl.className = 'runut-pdf-hl-layer'

    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      await page.render({ canvasContext: ctx, viewport }).promise
    }
    if (token !== renderToken) return

    // Extract precise text bounding boxes on this page for interactive highlights
    const textContent = await page.getTextContent().catch(() => null)
    if (token !== renderToken) return

    const pageIdx = p - 1
    pagesMeta.push({ overlayEl, width: viewport.width, height: viewport.height })

    if (rawText && !rawText.endsWith('\n')) rawText += '\n'
    let prevBox = null
    for (const item of (textContent?.items || [])) {
      const str = String(item?.str || '')
      if (!str) {
        if (item?.hasEOL && rawText && !rawText.endsWith('\n')) rawText += '\n'
        continue
      }
      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform)
      const fontHeight = Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || 10
      const left = tx[4]
      const top = tx[5] - fontHeight * 0.86
      const rawWidth = Math.abs(item.width || 0) * viewport.scale
      const width = rawWidth > 0 ? Math.max(2, rawWidth) : Math.max(6, str.trim().length * fontHeight * 0.52)
      const height = Math.max(10, fontHeight * 1.16)

      if (prevBox) {
        const lineChanged = Math.abs(top - prevBox.top) > Math.max(5, fontHeight * 0.55)
        const hGap = left - (prevBox.left + prevBox.width)
        if (lineChanged) {
          if (rawText && !rawText.endsWith('\n') && !rawText.endsWith(' ')) rawText += '\n'
        } else if (hGap > Math.max(1.5, fontHeight * 0.16) && !rawText.endsWith(' ') && !str.startsWith(' ')) {
          rawText += ' '
        }
      }

      const start = rawText.length
      rawText += str
      const end = rawText.length
      spans.push({
        pageIndex: pageIdx,
        start,
        end,
        left,
        top,
        width,
        height,
        pageW: viewport.width,
        pageH: viewport.height,
      })
      prevBox = { left, top, width, height }
      if (item.hasEOL && !rawText.endsWith('\n')) {
        rawText += '\n'
      }
    }

    const footer = document.createElement('div')
    footer.className = 'runut-paper-meta flex items-center justify-between border-t border-black/10 px-3 py-1 font-mono text-[10px] uppercase tracking-wider'
    footer.textContent = `Halaman ${p} / ${pdf.numPages}`

    pageStage.appendChild(canvas)
    pageStage.appendChild(overlayEl)
    sheet.appendChild(pageStage)
    sheet.appendChild(footer)
    host.appendChild(sheet)
  }

  pdfRenderedState = { pages: pagesMeta, rawText, spans }
  applyPdfHighlights()
  emit('rendered', { format: 'pdf', pages: pdf.numPages, highlights: highlightedCount.value })
}

async function renderDocxDocument(blob, token) {
  await cleanupPdf()
  docxRenderedReady = false

  const { renderAsync } = await import('docx-preview')
  if (token !== renderToken) return

  const buffer = await blob.arrayBuffer()
  if (token !== renderToken) return

  await nextTick()
  const host = docxContainer.value
  const styleHost = docxStyleContainer.value
  if (!host || token !== renderToken) return

  host.innerHTML = ''
  if (styleHost) styleHost.innerHTML = ''

  await renderAsync(buffer, host, styleHost || undefined, {
    className: 'runut-docx',
    inWrapper: true,
    ignoreWidth: false,
    ignoreHeight: false,
    ignoreFonts: false,
    breakPages: true,
    ignoreLastRenderedPageBreak: true,
    experimental: false,
    trimXmlDeclaration: true,
    useBase64URL: true,
    renderHeaders: true,
    renderFooters: true,
    renderFootnotes: true,
    renderEndnotes: true,
  })
  if (token !== renderToken) return

  docxRenderedReady = true
  const sections = host.querySelectorAll('section.runut-docx')
  pageCount.value = sections.length || 1
  truncatedPages.value = false
  applyDocxHighlights()
  emit('rendered', { format: 'docx', pages: pageCount.value, highlights: highlightedCount.value })
}

async function renderDocument() {
  const token = ++renderToken
  renderError.value = ''
  pageCount.value = 0
  truncatedPages.value = false
  highlightedCount.value = 0
  docxRenderedReady = false

  if (!props.file) {
    pdfRenderedState = null
    if (pdfContainer.value) pdfContainer.value.innerHTML = ''
    if (docxContainer.value) docxContainer.value.innerHTML = ''
    return
  }

  const fmt = detectedFormat.value
  if (fmt === 'doc') {
    renderError.value = 'Format .DOC lama tidak mendukung pratinjau langsung di browser. Gunakan Mode Teks atau simpan ulang sebagai .DOCX untuk pratinjau visual.'
    return
  }
  if (fmt !== 'pdf' && fmt !== 'docx') {
    renderError.value = 'Pratinjau dokumen visual tersedia untuk berkas .PDF dan .DOCX.'
    return
  }

  rendering.value = true
  try {
    if (fmt === 'pdf') {
      await renderPdfPages(props.file, token)
    } else {
      await renderDocxDocument(props.file, token)
    }
  } catch (err) {
    if (token !== renderToken) return
    const msg = err?.message || 'Pratinjau dokumen gagal dirender.'
    renderError.value = `Pratinjau visual tidak dapat dimuat (${msg}). Teks tetap aman dan dapat dilihat di Mode Teks.`
    emit('error', err)
  } finally {
    if (token === renderToken) rendering.value = false
  }
}

watch(
  () => [props.file, props.format, props.fileName],
  () => { renderDocument() },
)

watch(zoom, () => {
  if (detectedFormat.value === 'pdf' && props.file) {
    renderDocument()
  }
})

// Re-apply highlights dynamically without re-rendering heavy PDF/DOCX pages when issues/mode/stats change
watch(
  () => [props.text, props.issues, props.stats, props.mode],
  () => {
    if (rendering.value) return
    if (detectedFormat.value === 'pdf' && pdfRenderedState) {
      applyPdfHighlights()
    } else if (detectedFormat.value === 'docx' && docxRenderedReady) {
      applyDocxHighlights()
    }
  },
)

// Instant visual sync when selected finding or active color legend filter changes
watch(
  () => [props.selected, props.activeGroup],
  () => {
    if (props.selected && !rendering.value) {
      const container = detectedFormat.value === 'pdf' ? pdfContainer.value : docxContainer.value
      const missingSelected = container && !container.querySelector(`#m-${CSS?.escape ? CSS.escape(props.selected) : props.selected}`)
      if (missingSelected && (props.issues || []).some((i) => i.id === props.selected)) {
        if (detectedFormat.value === 'pdf' && pdfRenderedState) applyPdfHighlights()
        else if (detectedFormat.value === 'docx' && docxRenderedReady) applyDocxHighlights()
      }
    }
    syncHighlightStates()
  },
)

onMounted(() => {
  if (props.file) renderDocument()
})

onBeforeUnmount(() => {
  renderToken += 1
  cleanupPdf()
})
</script>

<template>
  <div ref="rootEl" class="runut-preview-root flex flex-col">
    <!-- Toolbar Pratinjau -->
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-black/15 bg-[#F4F4F4] px-3 py-2 sm:px-4">
      <div class="flex min-w-0 flex-wrap items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-black/75">
        <i :class="['fa-regular text-xs', detectedFormat === 'pdf' ? 'fa-file-pdf text-[#FF3000]' : 'fa-file-word text-blue-700']"></i>
        <span class="truncate">{{ label }}</span>
        <span v-if="pageCount > 0" class="border border-black/20 bg-white px-1.5 py-0.5 text-[9px] tabular-nums">
          {{ pageCount }} Hal.
        </span>
        <span
          v-if="hasAnalysisHighlights && highlightedCount > 0 && !isBusy"
          class="border border-[#FF3000]/40 bg-[#FFF6F3] px-1.5 py-0.5 text-[9px] tabular-nums text-[#FF3000]"
          title="Sorotan warna laporan analisis aktif dan dapat diklik pada template"
        >
          <i class="fa-solid fa-highlighter mr-1"></i>{{ highlightedCount }} Sorotan
        </span>
      </div>

      <div class="flex items-center gap-1 font-mono text-[10px] font-bold">
        <button
          type="button"
          class="flex h-7 w-7 items-center justify-center border border-black/25 bg-white hover:border-black hover:bg-black hover:text-white disabled:opacity-40"
          :disabled="zoom <= 55 || isBusy"
          title="Perkecil tampilan"
          aria-label="Perkecil tampilan"
          @click="zoomOut"
        >
          <i class="fa-solid fa-minus text-[9px]"></i>
        </button>
        <button
          type="button"
          class="h-7 border border-black/25 bg-white px-2 tabular-nums hover:border-black"
          title="Reset ke 100%"
          @click="resetZoom"
        >
          {{ zoom }}%
        </button>
        <button
          type="button"
          class="flex h-7 w-7 items-center justify-center border border-black/25 bg-white hover:border-black hover:bg-black hover:text-white disabled:opacity-40"
          :disabled="zoom >= 160 || isBusy"
          title="Perbesar tampilan"
          aria-label="Perbesar tampilan"
          @click="zoomIn"
        >
          <i class="fa-solid fa-plus text-[9px]"></i>
        </button>
      </div>
    </div>

    <!-- Area Kertas Dokumen -->
    <div
      :class="[
        'runut-paper-stage relative p-4 sm:p-6',
        maxHeight === 'none' ? 'overflow-x-auto' : 'overflow-auto',
      ]"
      :style="maxHeight === 'none' ? undefined : { maxHeight }"
      @click="onContainerClick"
      @keydown="onContainerKeydown"
    >
      <div
        v-if="isBusy"
        class="flex min-h-[260px] flex-col items-center justify-center gap-2 font-mono text-xs font-bold uppercase tracking-widest text-black/70"
      >
        <i class="fa-solid fa-circle-notch fa-spin text-lg text-[#FF3000]"></i>
        <span>Memuat pratinjau dokumen asli...</span>
      </div>

      <div
        v-else-if="renderError"
        class="mx-auto my-6 max-w-lg border-2 border-black bg-white p-5 text-center text-xs"
      >
        <i class="fa-solid fa-file-circle-exclamation mb-2 text-xl text-[#FF3000]"></i>
        <p class="font-bold leading-relaxed text-black/85">{{ renderError }}</p>
        <button
          type="button"
          class="mt-3 border-2 border-black bg-black px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-white hover:border-[#FF3000] hover:bg-[#FF3000]"
          @click="emit('switch-text')"
        >
          Buka Mode Teks
        </button>
      </div>

      <!-- Host PDF + Overlay Sorotan Interaktif -->
      <div v-show="!isBusy && !renderError && detectedFormat === 'pdf'" ref="pdfContainer" class="w-full"></div>

      <!-- Host DOCX + Sorotan Interaktif DOM -->
      <div v-show="!isBusy && !renderError && detectedFormat === 'docx'" class="runut-docx-stage w-full overflow-x-auto">
        <div ref="docxStyleContainer" class="hidden"></div>
        <div
          ref="docxContainer"
          class="runut-docx-host"
          :style="zoom !== 100 ? { zoom: zoom / 100 } : undefined"
        ></div>
      </div>

      <p
        v-if="truncatedPages && !isBusy && !renderError"
        class="mx-auto mt-2 max-w-xl border border-black/20 bg-white px-3 py-2 text-center font-mono text-[10px] uppercase tracking-wider text-black/70"
      >
        Menampilkan {{ MAX_PDF_PREVIEW_PAGES }} halaman pertama untuk menjaga kinerja browser. Seluruh isi tetap dianalisis penuh.
      </p>
    </div>
  </div>
</template>
