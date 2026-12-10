<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter } from 'vue-router'
import BaseButton from '../components/BaseButton.vue'
import DocumentPreview from '../components/DocumentPreview.vue'
import { auth } from '../store/auth'
import {
  MIN_ANALYSIS_WORDS,
  AI_MAX_CHARS,
  MAX_UPLOAD_BYTES,
  countWords,
  calculateTokenCost,
} from '../utils/categories'
import { job, startJob, estimateJob, setPendingFile, hydratePendingFile } from '../store/analysis'

const router = useRouter()
const file = computed({
  get: () => job.pendingFile,
  set: (v) => { setPendingFile(v || null) },
})
const extracting = ref(false)
const showRules = ref(false)
const error = ref('')
const autoFilledTitle = ref('')
const serverLanguageCheck = ref(null)
const lastEstimatedText = ref('')
const viewMode = ref('text') // 'preview' | 'text'
let alive = true

const canPreviewFile = computed(() => Boolean(
  file.value && /\.(pdf|docx)$/i.test(String(file.value.name || '')),
))

const FE_ID_WORDS = new Set([
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada', 'dengan', 'dalam', 'adalah', 'ini', 'itu',
  'oleh', 'tidak', 'juga', 'sebagai', 'dapat', 'atau', 'karena', 'bahwa', 'telah', 'akan', 'sudah',
  'menjadi', 'lebih', 'sangat', 'tersebut', 'secara', 'antara', 'melalui', 'terhadap', 'berdasarkan',
  'serta', 'namun', 'tetapi', 'jika', 'maka', 'agar', 'sehingga', 'merupakan', 'memiliki', 'menggunakan',
  'dilakukan', 'menunjukkan', 'penelitian', 'metode', 'hasil', 'kesimpulan', 'pembahasan', 'sistem',
  'analisis', 'evaluasi', 'tujuan', 'masalah', 'laporan', 'dokumen', 'mahasiswa', 'pendidikan',
  'masyarakat', 'pemerintah', 'kebijakan', 'kalimat', 'paragraf', 'bahasa', 'tulisan', 'naskah',
  'sumber', 'kutipan', 'sitasi', 'daftar', 'pustaka', 'seluruh', 'setiap', 'beberapa', 'banyak',
  'sebagian', 'harus', 'perlu', 'bisa', 'mampu', 'menurut', 'abstrak', 'skripsi', 'jurnal',
])
const FE_EN_FUNC_WORDS = new Set([
  'the', 'and', 'of', 'to', 'in', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'that', 'this', 'these', 'those', 'for', 'with', 'from', 'by', 'on', 'at', 'an',
  'have', 'has', 'had', 'which', 'who', 'their', 'there', 'they', 'them', 'we', 'our',
  'you', 'your', 'it', 'its', 'not', 'but', 'or', 'if', 'than', 'then', 'when', 'where',
  'while', 'although', 'however', 'therefore', 'moreover', 'furthermore', 'because', 'since',
  'between', 'through', 'during', 'without', 'within', 'into', 'about', 'such', 'each',
  'both', 'many', 'most', 'some', 'other', 'can', 'could', 'may', 'might', 'must', 'should',
  'will', 'would', 'does', 'did', 'using', 'used', 'across', 'also', 'only', 'very',
])
const FE_BIB_LINE_RE = /^(?:\s*)(?:(?:#{1,4}\s*)?(?:(?:bab|chapter)\s+[ivxlcdm0-9]+[.\s:-]*)?(?:(?:\d+(?:\.\d+)*|[ivxlcdm]+|[a-z])[.)]\s*)?)(?:daftar\s+(?:pustaka|referensi|kepustakaan|rujukan)|referensi|refrensi|references|bibliography|works\s+cited)\s*:?\s*$/i

function checkIndonesianFocusLocal(rawText) {
  const src = String(rawText || '')
  if (!src.trim()) return { allowed: true, isPartialEnglish: false, skippedEnglishParagraphs: 0, reason: '' }
  const lines = src.split('\n')
  let bibOffset = -1
  let offset = 0
  for (const line of lines) {
    const t = line.trim()
    if (t && !/(?:\.{2,}\s*\d+\s*$|\s{3,}\d+\s*$)/.test(t) && FE_BIB_LINE_RE.test(t)) {
      bibOffset = offset
    }
    offset += line.length + 1
  }
  const body = (bibOffset > 0 ? src.slice(0, bibOffset) : src)
    .replace(/https?:\/\/\S+|www\.\S+|\b10\.\d{4,9}\/\S+/gi, ' ')
  const allLetters = body.match(/\p{L}/gu) || []
  const nonLatin = body.match(/[\p{Script=Arabic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Devanagari}\p{Script=Thai}\p{Script=Greek}]/gu) || []

  const scoreWordList = (list) => {
    let idC = 0
    let enF = 0
    for (const tok of list) {
      if (FE_ID_WORDS.has(tok) || (tok.length >= 6 && /(?:kan|nya)$/.test(tok) && /^(?:mem|men|meng|meny|ber|ter|di|ke|pe)/.test(tok))) {
        idC += 1
      } else if (FE_EN_FUNC_WORDS.has(tok)) {
        enF += 1
      }
    }
    return { idC, enF }
  }

  const tokens = body.toLowerCase().match(/[\p{L}]+/gu) || []
  const { idC: idCount, enF: enFunc } = scoreWordList(tokens)
  if (allLetters.length >= 60 && nonLatin.length / allLetters.length >= 0.7 && idCount < 4) {
    return {
      allowed: false,
      isPartialEnglish: false,
      skippedEnglishParagraphs: 0,
      reason: 'Dokumen ini terdeteksi bukan berbahasa Indonesia. RUNUT difokuskan untuk tulisan berbahasa Indonesia; sebagian istilah atau kutipan asing tetap diperbolehkan.',
    }
  }

  const rawSentences = body
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => (s.match(/[\p{L}]+/gu) || []).length >= 4)

  let idSent = 0
  let enSent = 0
  let mixSent = 0
  let idSentWords = 0
  let enSentWords = 0
  let mixSentWords = 0
  for (const s of rawSentences) {
    const sw = s.toLowerCase().match(/[\p{L}]+/gu) || []
    const sc = scoreWordList(sw)
    if (sc.idC >= 2 && sc.enF >= 2) {
      mixSent += 1
      mixSentWords += sw.length
    } else if (sc.idC > sc.enF) {
      idSent += 1
      idSentWords += sw.length
    } else if (sc.enF > sc.idC && sc.enF >= 1) {
      enSent += 1
      enSentWords += sw.length
    } else if (sc.idC > 0) {
      idSent += 1
      idSentWords += sw.length
    }
  }

  const total = idCount + enFunc
  const enRatio = total > 0 ? enFunc / total : 0
  const idRatio = total > 0 ? idCount / total : 0
  const enDensity = tokens.length > 0 ? enFunc / tokens.length : 0
  const classifiedSent = idSent + enSent + mixSent
  const idSentShare = classifiedSent > 0 ? (idSent + mixSent) / classifiedSent : (idCount > 0 ? 1 : 0)
  const classifiedWords = idSentWords + enSentWords + mixSentWords
  const enWordShare = classifiedWords > 0 ? enSentWords / classifiedWords : enRatio

  const isFullEnglish = (enFunc >= 5 && enRatio >= 0.72 && (idCount <= 3 || (idRatio <= 0.28 && idSentShare < 0.30)))
    || (enFunc >= 4 && idCount === 0 && enDensity >= 0.10)
  const isPredominantlyEnglish = enFunc >= 6 && idSentShare < 0.45 && ((enWordShare > 0.55 && enRatio >= 0.45) || enRatio > 0.55)

  if (isFullEnglish || isPredominantlyEnglish) {
    const pct = Math.round(Math.max(enRatio, enWordShare) * 100)
    const msg = isFullEnglish && pct >= 80
      ? `Dokumen ini terdeteksi ditulis penuh dalam bahasa Inggris (~${pct}% bahasa Inggris). RUNUT difokuskan untuk tulisan berbahasa Indonesia (minimal 50% isi naskah berbahasa Indonesia); sebagian teks Inggris (abstrak, istilah teknis, atau kutipan) tetap diperbolehkan.`
      : `Dokumen ini didominasi bahasa Inggris (~${pct}% bahasa Inggris). RUNUT difokuskan untuk tulisan berbahasa Indonesia (minimal 50% isi naskah berbahasa Indonesia). Abstrak, istilah teknis, atau kutipan bahasa Inggris sebagian tetap diperbolehkan.`
    return {
      allowed: false,
      isPartialEnglish: false,
      skippedEnglishParagraphs: 0,
      reason: msg,
    }
  }

  // Hitung estimasi paragraf bahasa Inggris utuh untuk info pra-analisis
  let skippedEnglishParagraphs = 0
  for (const block of body.split(/\n[ \t]*\n+/)) {
    const bw = block.toLowerCase().match(/[\p{L}]+/gu) || []
    if (bw.length < 6) continue
    const bsc = scoreWordList(bw)
    const bt = bsc.idC + bsc.enF
    if (bt > 0 && bsc.enF >= 2 && bsc.enF / bt >= 0.78 && bsc.idC <= Math.max(1, Math.floor(bsc.enF / 5))) {
      skippedEnglishParagraphs += 1
    }
  }

  const isPartialEnglish = skippedEnglishParagraphs > 0 || (enFunc >= 5 && enRatio >= 0.12) || (enSent >= 1 && (idSent >= 1 || idCount >= 4))
  return { allowed: true, isPartialEnglish, skippedEnglishParagraphs, reason: '' }
}

onMounted(async () => {
  auth.refreshProfile()
  const restored = await hydratePendingFile()
  if (!alive || !restored) return
  if (/\.(pdf|docx)$/i.test(String(restored.name || ''))) {
    viewMode.value = 'preview'
  }
  // Cegah kondisi badge file tampil namun teks editor kosong (mis. buka tab baru saat file masih di IndexedDB)
  if (!String(text.value || '').trim()) {
    extracting.value = true
    try {
      const est = await estimateJob({ file: restored })
      if (!alive) return
      if (typeof est.extracted_text === 'string') {
        lastEstimatedText.value = est.extracted_text
        text.value = est.extracted_text
      }
      serverLanguageCheck.value = est.language_check || null
      if (!title.value.trim()) {
        const nextTitle = est.title || restored.name.replace(/\.(txt|doc|docx|pdf)$/i, '')
        title.value = nextTitle
        autoFilledTitle.value = nextTitle
      }
      if (est.balance !== undefined) {
        auth.setBalance(est.balance)
      }
    } catch {
      // Bila file tersimpan sudah tidak valid, lepaskan agar tidak meninggalkan badge kosong
      if (alive) {
        file.value = null
        viewMode.value = 'text'
      }
    } finally {
      if (alive) extracting.value = false
    }
  }
})

onBeforeUnmount(() => { alive = false })

const text = computed({
  get: () => job.draft.text,
  set: (v) => { job.draft.text = v },
})
const title = computed({
  get: () => job.draft.title,
  set: (v) => { job.draft.title = v },
})
const aiConsent = computed({
  get: () => job.draft.aiConsent === true,
  set: (v) => { job.draft.aiConsent = Boolean(v) },
})

const words = computed(() => countWords(text.value))
const chars = computed(() => (text.value || '').length)
const tokenCost = computed(() => (words.value >= MIN_ANALYSIS_WORDS ? calculateTokenCost(words.value) : 0))
const balance = computed(() => Math.max(0, Number(auth.user?.token_balance) || 0))
const balanceAfter = computed(() => balance.value - tokenCost.value)
const isInsufficient = computed(() => words.value >= MIN_ANALYSIS_WORDS && tokenCost.value > balance.value)
const isTooShort = computed(() => words.value > 0 && words.value < MIN_ANALYSIS_WORDS)
const isTooLarge = computed(() => chars.value > AI_MAX_CHARS)
const localLanguageCheck = computed(() => (words.value >= MIN_ANALYSIS_WORDS ? checkIndonesianFocusLocal(text.value) : { allowed: true, isPartialEnglish: false, skippedEnglishParagraphs: 0, reason: '' }))
const isUnsupportedLanguage = computed(() => {
  if (serverLanguageCheck.value && serverLanguageCheck.value.allowed === false) return true
  return !localLanguageCheck.value.allowed
})
const languageWarningText = computed(() => {
  if (serverLanguageCheck.value && serverLanguageCheck.value.allowed === false) {
    return serverLanguageCheck.value.reason || localLanguageCheck.value.reason
  }
  return localLanguageCheck.value.reason
})
const partialEnglishNotice = computed(() => {
  if (isUnsupportedLanguage.value || words.value < MIN_ANALYSIS_WORDS) return ''
  if (serverLanguageCheck.value && serverLanguageCheck.value.allowed !== false && serverLanguageCheck.value.is_partial_english) {
    const n = Number(serverLanguageCheck.value.skipped_english_paragraphs) || 0
    return n > 0
      ? `Terdeteksi ${n} paragraf berbahasa Inggris utuh (mis. Abstract/kutipan asing) yang otomatis dilindungi dari suntingan; analisis difokuskan pada Bahasa Indonesia.`
      : 'Terdeteksi sebagian teks/istilah bahasa Inggris — tetap diperbolehkan dan analisis difokuskan pada Bahasa Indonesia.'
  }
  if (localLanguageCheck.value.isPartialEnglish) {
    const n = localLanguageCheck.value.skippedEnglishParagraphs || 0
    return n > 0
      ? `Terdeteksi ${n} paragraf berbahasa Inggris utuh (mis. Abstract/kutipan asing) yang akan otomatis dilindungi dari suntingan; analisis difokuskan pada Bahasa Indonesia.`
      : 'Terdeteksi sebagian teks/istilah bahasa Inggris — tetap diperbolehkan dan analisis difokuskan pada Bahasa Indonesia.'
  }
  return ''
})
const running = computed(() => job.status === 'running')

const buttonLabel = computed(() => {
  if (running.value) return `Menganalisis... ${job.elapsed} dtk`
  if (tokenCost.value > 0) return `Mulai Analisis · ${tokenCost.value} Token`
  return 'Mulai Analisis'
})

async function run() {
  error.value = ''
  if (!text.value.trim() && !file.value) {
    error.value = 'Masukkan atau unggah tulisan terlebih dahulu.'
    return
  }
  if (words.value < MIN_ANALYSIS_WORDS && !file.value) {
    error.value = `Tulisan minimal ${MIN_ANALYSIS_WORDS} kata agar dapat dianalisis (saat ini ${words.value} kata).`
    return
  }
  if (isTooLarge.value) {
    error.value = `Teks melebihi batas maksimum ${AI_MAX_CHARS.toLocaleString('id-ID')} karakter.`
    return
  }
  if (isUnsupportedLanguage.value) {
    error.value = languageWarningText.value || 'Dokumen penuh berbahasa Inggris tidak dapat dianalisis. RUNUT difokuskan untuk tulisan berbahasa Indonesia.'
    return
  }
  if (!aiConsent.value) {
    error.value = 'Centang persetujuan pengiriman teks ke layanan AI terlebih dahulu.'
    return
  }
  if (tokenCost.value > balance.value) {
    error.value = `Saldo token tidak mencukupi. Dibutuhkan ${tokenCost.value} token, saldo tersedia ${balance.value} token.`
    return
  }

  await startJob({
    text: text.value,
    title: title.value,
    file: file.value,
    aiConsent: aiConsent.value,
  })
}

async function onFile(e) {
  const f = e.target.files?.[0]
  e.target.value = ''
  file.value = null
  if (!f) return
  if (f.size > MAX_UPLOAD_BYTES) {
    error.value = 'Ukuran file melebihi batas maksimal 5 MB.'
    return
  }
  if (/^image\//i.test(f.type || '') || /\.(jpe?g|png|webp|gif|bmp|heic|heif|tiff?|svg)$/i.test(f.name)) {
    error.value = 'Foto atau file gambar teks tidak dapat dianalisis. Unggah dokumen berisi teks asli (.DOCX, .PDF teks, atau .TXT) atau salin teksnya langsung ke editor.'
    return
  }
  if (!/\.(txt|doc|docx|pdf)$/i.test(f.name)) {
    error.value = 'Format file tidak didukung. Gunakan .txt, .doc, .docx, atau .pdf (maksimal 5 MB).'
    return
  }
  error.value = ''
  extracting.value = true
  try {
    const est = await estimateJob({ file: f })
    if (typeof est.extracted_text === 'string') {
      lastEstimatedText.value = est.extracted_text
      text.value = est.extracted_text
    }
    serverLanguageCheck.value = est.language_check || null
    if (!title.value.trim() || (autoFilledTitle.value && title.value === autoFilledTitle.value)) {
      const nextTitle = est.title || f.name.replace(/\.(txt|doc|docx|pdf)$/i, '')
      title.value = nextTitle
      autoFilledTitle.value = nextTitle
    }
    if (est.balance !== undefined) {
      auth.setBalance(est.balance)
    }
    // Pertahankan file asli (.doc/.docx/.pdf) di global store agar template dokumen dijaga utuh saat analisis & unduhan
    file.value = /\.(doc|docx|pdf)$/i.test(f.name) ? f : null
    viewMode.value = /\.(docx|pdf)$/i.test(f.name) ? 'preview' : 'text'
  } catch (err) {
    error.value = err.message || 'Gagal membaca isi file. Pastikan file tidak rusak.'
    viewMode.value = 'text'
  } finally {
    extracting.value = false
  }
}

function onPaste(e) {
  const items = Array.from(e.clipboardData?.items || [])
  const hasImage = items.some((it) => it.kind === 'file' && /^image\//i.test(it.type || ''))
  const hasText = Boolean(e.clipboardData?.getData('text/plain')?.trim())
  if (hasImage && !hasText) {
    e.preventDefault()
    error.value = 'Foto atau tangkapan layar teks tidak dapat ditempel ke editor. Salin teksnya dalam bentuk tulisan biasa atau unggah dokumen .DOCX/.PDF teks/.TXT.'
  }
}

function clearDraft() {
  title.value = ''
  text.value = ''
  file.value = null
  viewMode.value = 'text'
  autoFilledTitle.value = ''
  lastEstimatedText.value = ''
  serverLanguageCheck.value = null
  error.value = ''
}

watch(() => text.value, (val) => {
  if (val !== lastEstimatedText.value) {
    serverLanguageCheck.value = null
  }
  if (!String(val || '').trim() && !extracting.value && autoFilledTitle.value && title.value === autoFilledTitle.value) {
    title.value = ''
    file.value = null
    viewMode.value = 'text'
    autoFilledTitle.value = ''
  }
})
</script>

<template>
  <section class="mx-auto max-w-5xl px-4 py-8 sm:px-6 md:py-12">
    <!-- Header Minimalis + Sub-Navigasi Fitur Editor -->
    <div class="flex flex-col gap-4 border-b-2 border-black pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <div class="flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest text-black/50">
          <span class="inline-block h-2 w-2 bg-[#FF3000]"></span>
          <span>Ruang Kerja Analisis</span>
        </div>
        <h1 class="mt-1.5 text-3xl font-black uppercase tracking-tighter sm:text-4xl">
          Periksa Tulisan
        </h1>
      </div>

      <!-- Bar Fitur Ringkas (Unggah, Ketentuan, Riwayat Terakhir) -->
      <div class="flex flex-wrap items-center gap-2">
        <label class="swiss-snap-fast inline-flex min-h-[38px] cursor-pointer items-center border-2 border-black bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider hover:bg-black hover:text-white">
          <i class="fa-solid fa-file-arrow-up mr-1.5 text-[#FF3000]"></i>Unggah File
          <input type="file" accept=".txt,.doc,.docx,.pdf" class="hidden" @change="onFile" />
        </label>

        <button
          type="button"
          :aria-expanded="showRules"
          :class="[
            'swiss-snap-fast min-h-[38px] border-2 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider',
            showRules ? 'border-black bg-black text-white' : 'border-black/25 bg-white text-black/70 hover:border-black hover:text-black',
          ]"
          @click="showRules = !showRules"
        >
          <i class="fa-solid fa-circle-info mr-1.5"></i>Ketentuan
        </button>

        <router-link
          v-if="job.status === 'done' && job.documentId && !running"
          :to="`/hasil/${job.documentId}`"
          class="inline-flex min-h-[38px] items-center border-2 border-[#FF3000] bg-[#FF3000] px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-white hover:border-black hover:bg-black"
        >
          <i class="fa-solid fa-circle-check mr-1.5"></i>Hasil Terakhir
        </router-link>
      </div>
    </div>

    <!-- Panel Ketentuan (Hanya tampil saat tombol Ketentuan diklik agar layar tetap bersih) -->
    <transition name="fade">
      <div v-if="showRules" class="mt-4 flex flex-wrap items-center justify-between gap-4 border-2 border-black bg-[#F2F2F2] px-4 py-3 text-xs">
        <div class="flex flex-wrap items-center gap-x-6 gap-y-1.5 font-mono uppercase tracking-wider text-black/75">
          <span><strong class="text-[#FF3000]">■</strong> Minimal {{ MIN_ANALYSIS_WORDS }} kata</span>
          <span><strong class="text-[#FF3000]">■</strong> Maks {{ AI_MAX_CHARS.toLocaleString('id-ID') }} karakter</span>
          <span><strong class="text-[#FF3000]">■</strong> Berkas .TXT, .DOC, .DOCX, .PDF (Maks 5 MB)</span>
          <span><strong class="text-[#FF3000]">■</strong> Fokus Bahasa Indonesia (min. 50% isi naskah; abstrak/istilah Inggris tetap diperbolehkan)</span>
          <span><strong class="text-[#FF3000]">■</strong> Saldo dipotong hanya saat analisis dimulai</span>
          <span><strong class="text-[#FF3000]">■</strong> Unduh dokumen revisi: 1 token (dipotong saat tersimpan)</span>
        </div>
        <button type="button" class="font-mono text-[10px] font-bold uppercase tracking-widest underline" @click="showRules = false">
          Tutup
        </button>
      </div>
    </transition>

    <!-- Kotak Editor Utama yang Bersih & Lega -->
    <div class="mt-5 border border-black/30 bg-white">
      <!-- Bar Judul Dokumen + Switcher Pratinjau/Teks + Tombol Bersihkan -->
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-black/15 px-4 py-3.5 sm:px-6">
        <input
          id="doc-title-input"
          v-model="title"
          aria-label="Judul dokumen"
          placeholder="Judul dokumen (opsional)..."
          class="min-w-[180px] flex-1 bg-transparent text-base font-bold uppercase tracking-tight placeholder:text-black/30 focus:outline-none sm:text-lg"
        />
        <div class="flex flex-wrap items-center gap-2">
          <div
            v-if="canPreviewFile"
            class="inline-flex border border-black/25 bg-[#F4F4F4] p-0.5 font-mono text-[10px] font-bold uppercase tracking-wider"
            role="tablist"
            aria-label="Mode tampilan dokumen"
          >
            <button
              type="button"
              role="tab"
              :aria-selected="viewMode === 'preview'"
              :class="[
                'px-2.5 py-1 transition-colors',
                viewMode === 'preview' ? 'bg-black text-white' : 'text-black/65 hover:text-black',
              ]"
              @click="viewMode = 'preview'"
            >
              <i class="fa-regular fa-eye mr-1"></i>Pratinjau Dokumen
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="viewMode === 'text'"
              :class="[
                'px-2.5 py-1 transition-colors',
                viewMode === 'text' ? 'bg-black text-white' : 'text-black/65 hover:text-black',
              ]"
              @click="viewMode = 'text'"
            >
              <i class="fa-solid fa-align-left mr-1"></i>Mode Teks
            </button>
          </div>
          <span
            v-if="file"
            class="hidden shrink-0 items-center gap-1.5 border border-black bg-[#F2F2F2] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider sm:inline-flex"
            title="Dokumen asli dipertahankan untuk menjaga format saat diunduh"
          >
            <i class="fa-solid fa-shield-halved text-[#FF3000]"></i>{{ file.name }}
          </span>
          <button
            v-if="text || file || title"
            type="button"
            class="swiss-snap-fast shrink-0 font-mono text-[11px] font-bold uppercase tracking-widest text-black/45 hover:text-[#FF3000]"
            @click="clearDraft"
          >
            Hapus Teks
          </button>
        </div>
      </div>

      <!-- Area Pratinjau Dokumen Asli (PDF/DOCX) atau Area Tulis / Tempel -->
      <div class="relative">
        <DocumentPreview
          v-if="canPreviewFile && viewMode === 'preview'"
          :file="file"
          :file-name="file?.name || ''"
          max-height="640px"
          label="Pratinjau Template Dokumen Asli"
          @switch-text="viewMode = 'text'"
        />
        <textarea
          v-else
          v-model="text"
          rows="14"
          placeholder="Tempel tulisanmu di sini atau klik 'Unggah File' di kanan atas..."
          class="w-full resize-y bg-transparent px-4 py-5 text-[15px] leading-8 focus:outline-none sm:px-6"
          @paste="onPaste"
        ></textarea>
        <div v-if="extracting" class="absolute inset-0 z-10 flex items-center justify-center bg-white/90 font-mono text-xs font-bold uppercase tracking-widest">
          <i class="fa-solid fa-circle-notch fa-spin mr-2 text-[#FF3000]"></i>Mengekstrak teks dokumen...
        </div>
      </div>

      <!-- Bar Informasi Kata, Biaya Token, & Saldo (Minimalis 4 Kolom) -->
      <div class="grid grid-cols-2 divide-y border-t border-black/15 bg-[#F8F8F8] sm:grid-cols-4 sm:divide-x sm:divide-y-0 divide-black/10">
        <div class="px-4 py-3 sm:px-5">
          <p class="font-mono text-[10px] uppercase tracking-widest text-black/50">Jumlah Kata</p>
          <p class="mt-0.5 font-mono text-sm font-black tabular-nums">{{ words.toLocaleString('id-ID') }} kata</p>
        </div>
        <div class="px-4 py-3 sm:px-5">
          <p class="font-mono text-[10px] uppercase tracking-widest text-black/50">Biaya Analisis</p>
          <p class="mt-0.5 font-mono text-sm font-black tabular-nums text-[#FF3000]">{{ tokenCost }} token</p>
        </div>
        <div class="px-4 py-3 sm:px-5">
          <p class="font-mono text-[10px] uppercase tracking-widest text-black/50">Token Tersedia</p>
          <p class="mt-0.5 font-mono text-sm font-black tabular-nums">{{ balance }} token</p>
        </div>
        <div class="flex items-center justify-between px-4 py-3 sm:px-5">
          <div>
            <p class="font-mono text-[10px] uppercase tracking-widest text-black/50">Sisa Setelah Analisis</p>
            <p :class="['mt-0.5 font-mono text-sm font-black tabular-nums', balanceAfter < 0 ? 'text-[#FF3000]' : 'text-black']">
              {{ balanceAfter >= 0 ? `${balanceAfter} token` : `Kurang ${Math.abs(balanceAfter)} token` }}
            </p>
          </div>
          <router-link
            to="/token?redirect=/analisis"
            class="swiss-snap-fast border border-black/25 bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider hover:border-black hover:bg-black hover:text-white"
            title="Isi token"
          >
            + Isi Token
          </router-link>
        </div>
      </div>

      <!-- Bar Tindakan Bawah: Persetujuan AI (F-01), Info Unduh (F-02), & Tombol Mulai Analisis -->
      <div class="flex flex-col gap-4 border-t border-black/15 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div class="max-w-xl space-y-1.5">
          <label class="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-black/80">
            <input
              v-model="aiConsent"
              type="checkbox"
              class="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#FF3000]"
            />
            <span>Setujui pemrosesan teks untuk analisis (riwayat maks. 30 hari).</span>
          </label>
          <p class="pl-6 font-mono text-[10px] uppercase tracking-wider text-black/55">
            Unduh revisi &amp; laporan: <strong>1 token</strong>.
          </p>
        </div>

        <div class="flex shrink-0 flex-wrap items-center gap-2.5">
          <span v-if="isTooShort" class="font-mono text-[11px] font-bold uppercase tracking-wider text-[#FF3000]">
            Minimal {{ MIN_ANALYSIS_WORDS }} kata
          </span>
          <BaseButton
            v-if="isInsufficient"
            to="/token?redirect=/analisis"
            variant="accent"
          >
            <i class="fa-solid fa-coins"></i>Isi Token ({{ tokenCost }} Token Dibutuhkan)
          </BaseButton>
          <BaseButton
            :disabled="running || extracting || isTooShort || isTooLarge || isUnsupportedLanguage || words < MIN_ANALYSIS_WORDS || isInsufficient || !aiConsent"
            @click="run"
          >
            <i :class="['fa-solid', running ? 'fa-circle-notch fa-spin' : 'fa-wand-magic-sparkles']"></i>
            {{ buttonLabel }}
          </BaseButton>
        </div>
      </div>

      <!-- Peringatan Bahasa Tidak Didukung (Dominan/Full Bahasa Inggris) -->
      <div v-if="isUnsupportedLanguage" class="flex flex-wrap items-center justify-between gap-3 border-t-2 border-[#FF3000] bg-[#FFF6F3] px-4 py-3 sm:px-6" role="alert">
        <p class="text-xs font-bold leading-relaxed text-black">
          <i class="fa-solid fa-language mr-1.5 text-[#FF3000]"></i>
          {{ languageWarningText }}
        </p>
      </div>

      <!-- Info Non-Blokir: Sebagian Bahasa Inggris Diperbolehkan & Paragraf Inggris Utuh Dilindungi -->
      <div v-else-if="partialEnglishNotice" class="flex flex-wrap items-center justify-between gap-3 border-t border-black/15 bg-[#F8F8F8] px-4 py-2.5 sm:px-6" role="status">
        <p class="text-xs leading-relaxed text-black/75">
          <i class="fa-solid fa-shield-halved mr-1.5 text-[#FF3000]"></i>
          {{ partialEnglishNotice }}
        </p>
      </div>

      <!-- Peringatan Saldo Tidak Mencukupi -->
      <div v-if="isInsufficient" class="flex flex-wrap items-center justify-between gap-3 border-t-2 border-black bg-[#FFF6F3] px-4 py-3 sm:px-6">
        <p class="text-xs font-bold uppercase tracking-wide text-black">
          <i class="fa-solid fa-triangle-exclamation mr-1.5 text-[#FF3000]"></i>
          Saldo token belum mencukupi ({{ balance }} dari {{ tokenCost }} token). Draf tulisan tetap tersimpan saat Anda mengisi token.
        </p>
        <router-link to="/token?redirect=/analisis" class="font-mono text-xs font-bold uppercase tracking-widest underline decoration-[#FF3000] decoration-2 underline-offset-4">
          Isi Token Sekarang →
        </router-link>
      </div>

      <!-- Status Analisis Berjalan -->
      <p v-if="running" class="border-t-2 border-black bg-[#F2F2F2] px-4 py-3 font-mono text-xs uppercase tracking-widest text-black/70 sm:px-6">
        <i class="fa-solid fa-circle-notch fa-spin mr-2 text-[#FF3000]"></i>
        Sedang memeriksa tulisan ({{ job.elapsed }} dtk)... Proses tetap berjalan walau Anda berpindah halaman.
      </p>

      <!-- Pesan Error -->
      <div v-if="error || job.status === 'error'" class="flex flex-wrap items-center justify-between gap-3 border-t-2 border-black bg-black px-4 py-3 text-white sm:px-6">
        <p class="text-xs font-bold uppercase tracking-wide">
          <i class="fa-solid fa-circle-exclamation mr-2 text-[#FF3000]"></i>{{ error || job.error }}
        </p>
        <button
          v-if="!isInsufficient && job.errorCode !== 'INSUFFICIENT_TOKENS' && job.errorCode !== 'UNSUPPORTED_LANGUAGE'"
          type="button"
          class="border border-white px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest hover:bg-[#FF3000] hover:border-[#FF3000]"
          @click="run"
        >
          Coba Lagi
        </button>
      </div>
    </div>
  </section>
</template>
