<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'

const props = defineProps({
  file: { type: [Object, Blob], default: null },
  fileName: { type: String, default: '' },
  format: { type: String, default: '' }, // 'pdf' | 'docx' | ''
  maxHeight: { type: String, default: '680px' },
  loadingExternal: { type: Boolean, default: false },
  label: { type: String, default: 'Pratinjau Dokumen' },
})

const emit = defineEmits(['rendered', 'error', 'switch-text'])

const MAX_PDF_PREVIEW_PAGES = 60
const zoom = ref(100)
const rendering = ref(false)
const renderError = ref('')
const pageCount = ref(0)
const truncatedPages = ref(false)

const pdfContainer = ref(null)
const docxContainer = ref(null)
const docxStyleContainer = ref(null)

let renderToken = 0
let activePdfDoc = null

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
  if (activePdfDoc) {
    try { await activePdfDoc.destroy() } catch { /* ignore */ }
    activePdfDoc = null
  }
}

async function renderPdfPages(blob, token) {
  await cleanupPdf()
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

    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(viewport.width * dpr)
    canvas.height = Math.floor(viewport.height * dpr)
    canvas.style.width = `${Math.round(viewport.width)}px`
    canvas.style.height = `${Math.round(viewport.height)}px`
    canvas.style.maxWidth = '100%'
    canvas.style.height = 'auto'
    canvas.style.display = 'block'

    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      await page.render({ canvasContext: ctx, viewport }).promise
    }
    if (token !== renderToken) return

    const footer = document.createElement('div')
    footer.className = 'runut-paper-meta flex items-center justify-between border-t border-black/10 px-3 py-1 font-mono text-[10px] uppercase tracking-wider'
    footer.textContent = `Halaman ${p} / ${pdf.numPages}`

    sheet.appendChild(canvas)
    sheet.appendChild(footer)
    host.appendChild(sheet)
  }

  emit('rendered', { format: 'pdf', pages: pdf.numPages })
}

async function renderDocxDocument(blob, token) {
  await cleanupPdf()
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

  const sections = host.querySelectorAll('section.runut-docx')
  pageCount.value = sections.length || 1
  truncatedPages.value = false
  emit('rendered', { format: 'docx', pages: pageCount.value })
}

async function renderDocument() {
  const token = ++renderToken
  renderError.value = ''
  pageCount.value = 0
  truncatedPages.value = false

  if (!props.file) {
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

onMounted(() => {
  if (props.file) renderDocument()
})

onBeforeUnmount(() => {
  renderToken += 1
  cleanupPdf()
})
</script>

<template>
  <div class="runut-preview-root flex flex-col">
    <!-- Toolbar Pratinjau -->
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-black/15 bg-[#F4F4F4] px-3 py-2 sm:px-4">
      <div class="flex min-w-0 items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-black/75">
        <i :class="['fa-regular text-xs', detectedFormat === 'pdf' ? 'fa-file-pdf text-[#FF3000]' : 'fa-file-word text-blue-700']"></i>
        <span class="truncate">{{ label }}</span>
        <span v-if="pageCount > 0" class="border border-black/20 bg-white px-1.5 py-0.5 text-[9px] tabular-nums">
          {{ pageCount }} Hal.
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
      class="runut-paper-stage relative overflow-auto p-4 sm:p-6"
      :style="{ maxHeight }"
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

      <!-- Host PDF -->
      <div v-show="!isBusy && !renderError && detectedFormat === 'pdf'" ref="pdfContainer" class="w-full"></div>

      <!-- Host DOCX -->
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
