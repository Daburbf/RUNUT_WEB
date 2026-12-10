<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import BaseButton from '../components/BaseButton.vue'
import { api } from '../utils/api'

const route = useRoute()
const loading = ref(true)
const valid = ref(false)
const error = ref('')
const certificate = ref(null)

const logo = import.meta.env.BASE_URL + 'images/logo.svg'

const token = computed(() => String(route.query.c || route.query.code || '').trim())

function formatDate(iso) {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('id-ID', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZoneName: 'short',
  })
}

async function verify() {
  loading.value = true
  valid.value = false
  error.value = ''
  certificate.value = null

  if (!token.value) {
    loading.value = false
    error.value = 'Kode verifikasi sertifikat tidak ditemukan pada tautan ini.'
    return
  }

  try {
    const res = await api(`/api/verify?c=${encodeURIComponent(token.value)}`, {}, false)
    if (res?.valid && res?.certificate) {
      valid.value = true
      certificate.value = res.certificate
    } else {
      error.value = res?.error || 'Sertifikat tidak valid atau telah dimodifikasi.'
    }
  } catch (err) {
    error.value = err?.message || 'Sertifikat tidak valid atau tanda tangan digital tidak cocok.'
  } finally {
    loading.value = false
  }
}

onMounted(verify)
watch(token, verify)
</script>

<template>
  <section class="mx-auto max-w-3xl px-4 py-12 sm:px-6 md:py-16">
    <div class="border-2 border-black bg-white">
      <!-- Header Sertifikat RUNUT -->
      <div class="h-1.5 bg-[#FF3000]"></div>
      <div class="flex flex-wrap items-center justify-between gap-4 border-b-2 border-black px-6 py-5">
        <div class="flex items-center gap-3">
          <img :src="logo" alt="Logo RUNUT" class="h-10 w-10 shrink-0" />
          <div>
            <p class="text-xl font-black uppercase leading-none tracking-tighter">RUNUT</p>
            <p class="mt-1 font-mono text-[10px] font-bold uppercase tracking-widest text-black/60">
              Sertifikat Verifikasi Laporan Analisis
            </p>
          </div>
        </div>
        <span
          v-if="!loading && valid"
          class="inline-flex items-center gap-1.5 border-2 border-emerald-700 bg-emerald-50 px-3 py-1 font-mono text-[11px] font-black uppercase tracking-wider text-emerald-900"
        >
          <i class="fa-solid fa-circle-check text-emerald-700"></i>Terverifikasi Asli
        </span>
        <span
          v-else-if="!loading && !valid"
          class="inline-flex items-center gap-1.5 border-2 border-[#FF3000] bg-red-50 px-3 py-1 font-mono text-[11px] font-black uppercase tracking-wider text-red-800"
        >
          <i class="fa-solid fa-triangle-exclamation text-[#FF3000]"></i>Tidak Valid
        </span>
      </div>

      <!-- Loading -->
      <div v-if="loading" class="px-6 py-16 text-center font-mono text-xs font-bold uppercase tracking-widest text-black/65">
        <i class="fa-solid fa-circle-notch fa-spin mr-2 text-[#FF3000]"></i>Memverifikasi tanda tangan digital sertifikat...
      </div>

      <!-- Verified State -->
      <div v-else-if="valid && certificate" class="p-6 sm:p-8">
        <div class="border-l-4 border-emerald-700 bg-emerald-50 px-4 py-3 text-xs leading-relaxed text-emerald-950">
          <strong>Bukti Pemeriksaan Sah:</strong> Sertifikat ini diterbitkan secara resmi oleh sistem <strong>RUNUT</strong> dan tanda tangan digitalnya valid (tidak dimodifikasi).
        </div>

        <div class="mt-6">
          <p class="font-mono text-[10px] font-bold uppercase tracking-widest text-black/50">Judul Dokumen</p>
          <h1 class="mt-1 text-xl font-black tracking-tight sm:text-2xl">{{ certificate.title }}</h1>
        </div>

        <dl class="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="border border-black/20 bg-[#F8F8F8] p-3.5">
            <dt class="font-mono text-[10px] font-bold uppercase tracking-widest text-black/50">ID Sertifikat</dt>
            <dd class="mt-1 font-mono text-sm font-black tracking-wider">{{ certificate.certificate_id }}</dd>
          </div>
          <div class="border border-black/20 bg-[#F8F8F8] p-3.5">
            <dt class="font-mono text-[10px] font-bold uppercase tracking-widest text-black/50">Sidik Jari Dokumen (SHA-256)</dt>
            <dd class="mt-1 font-mono text-sm font-black tracking-wider">{{ certificate.document_sha256_short }}...</dd>
          </div>
          <div class="border border-black/20 bg-[#F8F8F8] p-3.5">
            <dt class="font-mono text-[10px] font-bold uppercase tracking-widest text-black/50">Tanggal Pemeriksaan</dt>
            <dd class="mt-1 text-sm font-bold">{{ formatDate(certificate.checked_at) }}</dd>
          </div>
          <div class="border border-black/20 bg-[#F8F8F8] p-3.5">
            <dt class="font-mono text-[10px] font-bold uppercase tracking-widest text-black/50">Jumlah Kata Dianalisis</dt>
            <dd class="mt-1 font-mono text-sm font-black tabular-nums">{{ (certificate.word_count || 0).toLocaleString('id-ID') }} kata</dd>
          </div>
        </dl>

        <dl class="mt-4 grid grid-cols-3 gap-3">
          <div class="border-2 border-black p-3.5 text-center">
            <dt class="font-mono text-[10px] font-bold uppercase tracking-wider text-black/55">Similarity</dt>
            <dd class="mt-1 text-2xl font-black tabular-nums">{{ certificate.similarity_percent }}%</dd>
          </div>
          <div class="border-2 border-black p-3.5 text-center">
            <dt class="font-mono text-[10px] font-bold uppercase tracking-wider text-black/55">Indikator AI</dt>
            <dd class="mt-1 text-2xl font-black tabular-nums">{{ certificate.ai_indicator_percent }}%</dd>
          </div>
          <div class="border-2 border-black p-3.5 text-center">
            <dt class="font-mono text-[10px] font-bold uppercase tracking-wider text-black/55">Revisi Diterapkan</dt>
            <dd class="mt-1 text-2xl font-black tabular-nums text-[#FF3000]">{{ certificate.revisions_applied }}</dd>
          </div>
        </dl>

        <p class="mt-6 border-t border-black/15 pt-4 text-xs leading-relaxed text-black/60">
          Catatan verifikasi: Sertifikat ini membuktikan bahwa dokumen dengan judul dan sidik jari SHA-256 di atas telah melalui pemeriksaan tata bahasa, pola penulisan, sitasi, dan kemiripan pada platform RUNUT pada waktu tertera.
        </p>

        <div class="mt-6 flex flex-wrap gap-2">
          <BaseButton to="/">Kembali ke Beranda</BaseButton>
          <BaseButton variant="secondary" to="/analisis">Periksa Dokumen di RUNUT</BaseButton>
        </div>
      </div>

      <!-- Invalid State -->
      <div v-else class="p-6 text-center sm:p-10">
        <i class="fa-solid fa-shield-xmark text-3xl text-[#FF3000]"></i>
        <h1 class="mt-3 text-lg font-black uppercase tracking-tight">Sertifikat Tidak Dapat Diverifikasi</h1>
        <p class="mx-auto mt-2 max-w-md text-xs leading-relaxed text-black/65">{{ error }}</p>
        <div class="mt-6 flex justify-center gap-2">
          <BaseButton to="/">Ke Beranda RUNUT</BaseButton>
        </div>
      </div>
    </div>
  </section>
</template>
