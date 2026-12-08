<script setup>
import { ref, onMounted } from 'vue'
import BaseButton from '../components/BaseButton.vue'
import BaseCard from '../components/BaseCard.vue'
import SectionLabel from '../components/SectionLabel.vue'
import { documents } from '../store/documents'

const props = defineProps({ id: String })
const data = ref(null)
const loading = ref(true)
const error = ref('')
const renamed = ref('')
const notice = ref('')

async function load(id) {
  loading.value = true
  error.value = ''
  try {
    data.value = await documents.get(id)
    renamed.value = data.value.document.title
  } catch (e) { error.value = e.message || 'Dokumen tidak ditemukan.' }
  finally { loading.value = false }
}
async function saveTitle() {
  const next = renamed.value.trim()
  if (!next || next === data.value.document.title) return
  try {
    const r = await documents.rename(data.value.document.id, next)
    data.value.document.title = r.title
    renamed.value = r.title
    notice.value = 'Judul diperbarui.'
    clearTimeout(saveTitle.t); saveTitle.t = setTimeout(() => (notice.value = ''), 2600)
  } catch (e) { error.value = e.message }
}
const pendingDownload = ref(null)
async function download(format) {
  error.value = ''
  try {
    const res = await documents.download(data.value.document.id, format, `${data.value.document.title}-revisi.${format}`)
    if (res?.status === 'cancelled') {
      notice.value = res.message || 'Unduhan dibatalkan. Token Anda tidak dipotong.'
      clearTimeout(download.t); download.t = setTimeout(() => (notice.value = ''), 3200)
      return
    }
    if (res?.status === 'awaiting_confirmation') {
      pendingDownload.value = res
      notice.value = res.message
      return
    }
    if (res?.status === 'busy') {
      notice.value = res.message
      return
    }
    notice.value = `Dokumen (.${format.toUpperCase()}) berhasil disimpan (-1 token).`
    clearTimeout(download.t); download.t = setTimeout(() => (notice.value = ''), 2600)
  } catch (e) { error.value = e.message || 'File gagal dibuat. Silakan coba kembali.' }
}
async function confirmPendingDownload() {
  if (!pendingDownload.value) return
  try {
    await documents.confirmDownload(pendingDownload.value.documentId, pendingDownload.value.transactionId)
    pendingDownload.value = null
    notice.value = 'Unduhan dikonfirmasi (-1 token).'
  } catch (e) { error.value = e.message || 'Konfirmasi unduhan belum berhasil.' }
}
async function cancelPendingDownload() {
  if (!pendingDownload.value) return
  try {
    const res = await documents.cancelDownload(pendingDownload.value.documentId, pendingDownload.value.transactionId, 'user_cancelled_fallback')
    pendingDownload.value = null
    notice.value = res?.message || 'Unduhan dibatalkan. Token Anda tidak dipotong.'
  } catch (e) { error.value = e.message || 'Gagal membatalkan reservasi.' }
}
onMounted(() => load(props.id || window.location.hash.match(/\/dokumen\/([^/?]+)/)?.[1]))
</script>

<template>
  <section class="mx-auto max-w-6xl px-4 py-12 sm:px-6">
    <SectionLabel>Detail dokumen</SectionLabel>
    <div v-if="loading" class="mt-8 border-4 border-black bg-[#F2F2F2] p-10 text-center font-mono text-sm uppercase tracking-widest"><i class="fa-solid fa-circle-notch fa-spin mr-2"></i>Memuat...</div>
    <div v-else-if="data">
      <h1 class="mt-4 max-w-3xl text-4xl font-black uppercase leading-[0.95] tracking-tighter md:text-6xl">{{ data.document.title }}</h1>
      <p class="mt-3 font-mono text-xs uppercase tracking-widest text-black/60">
        {{ data.document.word_count }} kata · {{ data.document.token_cost || 1 }} token · {{ data.issues.length }} temuan · diperbarui {{ new Date(data.document.updated_at).toLocaleString('id-ID') }}
      </p>
      <p v-if="notice" class="mt-4 border-2 border-black bg-black px-4 py-2 text-sm font-bold uppercase tracking-wide text-white"><span class="text-[#FF3000]">■</span> {{ notice }}</p>
      <div v-if="pendingDownload" class="mt-3 flex flex-wrap items-center justify-between gap-3 border-2 border-black bg-[#F2F2F2] px-4 py-3 text-xs font-bold uppercase tracking-wide">
        <span>Konfirmasi penyimpanan <strong>{{ pendingDownload.filename }}</strong> (1 token sedang direservasi)</span>
        <div class="flex items-center gap-2">
          <BaseButton size="sm" @click="confirmPendingDownload">Konfirmasi Tersimpan (-1 Token)</BaseButton>
          <BaseButton size="sm" variant="secondary" @click="cancelPendingDownload">Batalkan (Token Tidak Dipotong)</BaseButton>
        </div>
      </div>
      <p v-if="error" class="mt-4 border-2 border-black bg-black px-4 py-2 text-sm font-bold uppercase tracking-wide text-white"><span class="text-[#FF3000]">■</span> {{ error }}</p>
      <!-- Pengaturan Judul & Aksi Dokumen -->
      <div class="mt-6 space-y-4 border-2 border-black/15 bg-[#FAFAFA] p-4 sm:p-5">
        <div>
          <label for="doc-title-input" class="block font-mono text-[10px] font-bold uppercase tracking-widest text-black/55">
            Judul Dokumen
          </label>
          <div class="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              id="doc-title-input"
              v-model="renamed"
              @keyup.enter="saveTitle"
              class="h-11 min-w-0 flex-1 border-2 border-black bg-white px-3.5 text-sm font-bold uppercase tracking-wide"
              aria-label="Judul dokumen"
            />
            <BaseButton size="sm" variant="secondary" class="shrink-0" @click="saveTitle">
              <i class="fa-solid fa-floppy-disk mr-1.5 text-xs"></i>Simpan Judul
            </BaseButton>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 border-t border-black/10 pt-3.5">
          <div class="flex flex-wrap items-center gap-2">
            <BaseButton variant="secondary" size="sm" to="/riwayat">
              <i class="fa-solid fa-arrow-left mr-1.5 text-xs"></i>Kembali
            </BaseButton>
            <BaseButton size="sm" :to="`/hasil/${data.document.id}`">
              Buka Hasil Lengkap <i class="fa-solid fa-arrow-right ml-1.5 text-xs"></i>
            </BaseButton>
            <BaseButton size="sm" variant="secondary" :to="`/bandingkan/${data.document.id}`">
              <i class="fa-solid fa-code-compare mr-1.5 text-xs"></i>Bandingkan
            </BaseButton>
          </div>

          <details class="relative">
            <summary class="summary-plain swiss-snap flex min-h-[38px] cursor-pointer list-none items-center gap-2 whitespace-nowrap border-2 border-black bg-black px-4 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-white hover:border-[#FF3000] hover:bg-[#FF3000]">
              <i class="fa-solid fa-download text-[10px]"></i>Unduh Revisi (-1 Token)<i class="fa-solid fa-chevron-down text-[9px]"></i>
            </summary>
            <div class="absolute right-0 z-40 mt-1 w-56 border-2 border-black bg-white">
              <div class="border-b border-black/10 bg-[#F2F2F2] px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-black/55">
                Pilih Format · 1 Token
              </div>
              <button
                v-for="f in ['pdf', 'docx', 'txt']"
                :key="f"
                type="button"
                class="flex w-full items-center justify-between gap-2 border-b border-black/10 px-3 py-2.5 text-left font-mono text-[11px] font-bold uppercase tracking-widest last:border-b-0 hover:bg-black hover:text-white"
                @click="download(f)"
              >
                <span>Format .{{ f.toUpperCase() }}</span>
                <span class="text-[#FF3000]">1 Token</span>
              </button>
            </div>
          </details>
        </div>
      </div>

      <div class="mt-8 grid gap-6 md:grid-cols-2">
        <BaseCard>
          <div class="border-b-2 border-black bg-[#F2F2F2] px-6 py-3">
            <span class="font-mono text-xs font-bold uppercase tracking-widest text-[#FF3000]">Teks asli</span>
          </div>
          <p class="max-h-[320px] overflow-y-auto whitespace-pre-wrap p-6 text-[15px] leading-8 text-black/70">{{ data.document.original_text }}</p>
        </BaseCard>
        <BaseCard class="!border-[#FF3000]">
          <div class="border-b-2 border-[#FF3000] bg-[#FF3000] px-6 py-3 font-mono text-xs font-bold uppercase tracking-widest text-white">
            <span>Hasil revisi terakhir</span>
          </div>
          <p class="max-h-[320px] overflow-y-auto whitespace-pre-wrap p-6 text-[15px] leading-8 font-medium">{{ data.document.revised_text }}</p>
        </BaseCard>
      </div>
    </div>

    <div v-else class="mt-8 border-4 border-black bg-[#F2F2F2] p-10 text-center">
      <p class="font-black uppercase tracking-tight">Dokumen tidak ditemukan.</p>
      <p class="mt-1 text-sm text-black/60">{{ error || 'Kemungkinan sudah dihapus, kedaluwarsa setelah 30 hari, atau bukan milik akunmu.' }}</p>
      <BaseButton to="/riwayat" class="mt-6">Balik ke riwayat</BaseButton>
    </div>
  </section>
</template>
