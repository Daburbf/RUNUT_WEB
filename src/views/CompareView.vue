<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BaseButton from '../components/BaseButton.vue'
import BaseCard from '../components/BaseCard.vue'
import SectionLabel from '../components/SectionLabel.vue'
import { documents } from '../store/documents'
import { api } from '../utils/api'

const route = useRoute()
const router = useRouter()
const draft = ref(documents.getCurrent())
const preservation = ref(null)
const error = ref('')
const viewMode = ref('diff') // 'diff' | 'side'
const diffFilter = ref('compact') // 'modified' | 'compact' | 'all'
const expandedGroups = ref(new Set())
const searchQuery = ref('')
const activeChangeIdx = ref(0)
const copied = ref(false)

const original = computed(() => draft.value?.document?.original_text || '')
const revised = computed(() => draft.value?.document?.revised_text || draft.value?.revised_text || '')
const issues = computed(() => draft.value?.issues || [])
const changed = computed(() => original.value !== revised.value)

const appliedChanges = computed(() => issues.value.filter((i) => i.decision === 'applied'))
const rejectedChanges = computed(() => issues.value.filter((i) => i.decision === 'rejected'))
const pendingChanges = computed(() => issues.value.filter((i) => i.decision === 'active'))

// Word-level LCS diff for visual preview only; original text stays immutable.
function diffWords(oldText, newText) {
  const a = String(oldText || '').split(/(\s+)/).filter((t) => t.length > 0)
  const b = String(newText || '').split(/(\s+)/).filter((t) => t.length > 0)
  if (a.length * b.length > 40000) {
    return [
      ...(oldText ? [{ type: 'del', text: oldText }] : []),
      ...(newText ? [{ type: 'ins', text: newText }] : []),
    ]
  }
  const m = a.length
  const n = b.length
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1))
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  const out = []
  let i = 0
  let j = 0
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ type: 'eq', text: a[i] })
      i += 1
      j += 1
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: 'del', text: a[i] })
      i += 1
    } else {
      out.push({ type: 'ins', text: b[j] })
      j += 1
    }
  }
  while (i < m) out.push({ type: 'del', text: a[i++] })
  while (j < n) out.push({ type: 'ins', text: b[j++] })
  return out
}

const paragraphPairs = computed(() => {
  const origParas = original.value.split('\n')
  const revParas = revised.value.split('\n')
  const count = Math.max(origParas.length, revParas.length)
  const rows = []
  let seq = 0
  for (let idx = 0; idx < count; idx++) {
    const o = origParas[idx] ?? ''
    const r = revParas[idx] ?? ''
    if (!o.trim() && !r.trim()) continue
    seq += 1
    const isModified = o !== r
    rows.push({
      index: seq,
      original: o,
      revised: r,
      modified: isModified,
      tokens: isModified ? diffWords(o, r) : [{ type: 'eq', text: o }],
    })
  }
  return rows
})

const modifiedRows = computed(() => paragraphPairs.value.filter((r) => r.modified))
const unchangedCount = computed(() => paragraphPairs.value.length - modifiedRows.value.length)

watch(
  () => modifiedRows.value.length,
  (len) => {
    if (len > 0 && diffFilter.value === 'all') return
    diffFilter.value = len > 0 ? 'compact' : 'all'
    activeChangeIdx.value = 0
  },
  { immediate: true },
)

const filteredRows = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  let base = paragraphPairs.value
  if (diffFilter.value === 'modified') {
    base = modifiedRows.value
  }
  if (!q) return base
  return base.filter(
    (r) => r.original.toLowerCase().includes(q) || r.revised.toLowerCase().includes(q),
  )
})

// Collapse consecutive unchanged paragraphs in compact mode so long documents stay scannable.
const displayItems = computed(() => {
  const rows = filteredRows.value
  if (diffFilter.value !== 'compact' || searchQuery.value.trim()) {
    return rows.map((row) => ({ kind: 'row', key: `p-${row.index}`, row }))
  }

  const items = []
  let i = 0
  while (i < rows.length) {
    if (rows[i].modified) {
      items.push({ kind: 'row', key: `p-${rows[i].index}`, row: rows[i] })
      i += 1
      continue
    }
    const start = i
    while (i < rows.length && !rows[i].modified) i += 1
    const run = rows.slice(start, i)
    const groupKey = `g-${run[0].index}-${run[run.length - 1].index}`
    if (run.length <= 2 || expandedGroups.value.has(groupKey)) {
      for (const row of run) {
        items.push({ kind: 'row', key: `p-${row.index}`, row })
      }
      if (run.length > 2) {
        items.push({
          kind: 'collapse',
          key: `${groupKey}-hide`,
          groupKey,
          count: run.length,
          from: run[0].index,
          to: run[run.length - 1].index,
        })
      }
    } else {
      items.push({
        kind: 'collapsed',
        key: groupKey,
        groupKey,
        count: run.length,
        from: run[0].index,
        to: run[run.length - 1].index,
      })
    }
  }
  return items
})

function toggleGroup(groupKey) {
  const next = new Set(expandedGroups.value)
  if (next.has(groupKey)) next.delete(groupKey)
  else next.add(groupKey)
  expandedGroups.value = next
}

function jumpToChange(delta) {
  const list = modifiedRows.value
  if (!list.length) return
  activeChangeIdx.value = (activeChangeIdx.value + delta + list.length) % list.length
  const target = list[activeChangeIdx.value]
  const el = document.getElementById(`diff-para-${target.index}`)
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

async function copy() {
  try {
    await navigator.clipboard.writeText(revised.value)
    error.value = ''
    copied.value = true
    setTimeout(() => { copied.value = false }, 2000)
  } catch {
    error.value = 'Gagal menyalin ke clipboard.'
  }
}

async function loadPreservation(id) {
  if (!id) return
  try {
    preservation.value = await api(`/api/documents/${id}/preservation`)
  } catch {
    preservation.value = null
  }
}

onMounted(async () => {
  const id = route.params.id
  if (!id) {
    if (!draft.value) {
      router.replace('/analisis')
      return
    }
    loadPreservation(draft.value?.document?.id)
    return
  }
  try {
    draft.value = await documents.get(id)
    loadPreservation(id)
  } catch (e) {
    error.value = e.message || 'Dokumen tidak ditemukan.'
  }
})
</script>

<template>
  <section class="mx-auto max-w-6xl px-4 py-12 sm:px-6">
    <SectionLabel>Perbandingan &amp; Validasi Template</SectionLabel>
    <div class="mt-4 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div>
        <h1 class="text-4xl font-black uppercase leading-[0.95] tracking-tighter md:text-6xl">Teks asli vs revisi</h1>
        <p v-if="draft?.document" class="mt-3 font-mono text-xs uppercase tracking-widest text-black/60">{{ draft.document.title }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <BaseButton variant="secondary" size="sm" :to="draft?.document ? `/hasil/${draft.document.id}` : '/riwayat'">
          <i class="fa-solid fa-arrow-left"></i>Kembali ke hasil &amp; unduh
        </BaseButton>
        <BaseButton variant="secondary" size="sm" @click="copy">
          <i :class="copied ? 'fa-solid fa-check' : 'fa-regular fa-copy'"></i>{{ copied ? 'Tersalin' : 'Salin revisi' }}
        </BaseButton>
      </div>
    </div>

    <p v-if="error" class="mt-6 border-2 border-black bg-black px-4 py-3 text-sm font-bold uppercase tracking-wide text-white">
      <span class="text-[#FF3000]">■</span> {{ error }}
    </p>

    <div
      v-if="preservation?.has_original_file"
      :class="[
        'mt-6 border-2 px-4 py-3 text-xs font-mono',
        preservation.verified ? 'border-emerald-700 bg-emerald-50 text-emerald-950' : 'border-amber-700 bg-amber-50 text-amber-950',
      ]"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="font-bold uppercase tracking-wider">
          <i :class="preservation.verified ? 'fa-solid fa-shield-check mr-1.5' : 'fa-solid fa-triangle-exclamation mr-1.5'"></i>
          Validasi Template {{ (preservation.format || '').toUpperCase() }}:
          {{ preservation.verified ? 'Terverifikasi Utuh' : (preservation.classification || 'Perlu Tinjauan') }}
        </span>
        <span class="text-[11px] opacity-80">Berkas asli tetap immutable (tidak diubah)</span>
      </div>
      <p v-if="preservation.note" class="mt-1 font-sans text-xs leading-relaxed">{{ preservation.note }}</p>
    </div>

    <div v-if="draft?.document" class="mt-6 grid grid-cols-3 gap-3">
      <div class="border-2 border-black bg-white p-3">
        <p class="font-mono text-[10px] uppercase tracking-widest text-black/50">Diterima</p>
        <p class="mt-1 text-2xl font-black text-emerald-700">{{ appliedChanges.length }}</p>
      </div>
      <div class="border-2 border-black bg-white p-3">
        <p class="font-mono text-[10px] uppercase tracking-widest text-black/50">Ditolak</p>
        <p class="mt-1 text-2xl font-black text-black/60">{{ rejectedChanges.length }}</p>
      </div>
      <div class="border-2 border-black bg-white p-3">
        <p class="font-mono text-[10px] uppercase tracking-widest text-black/50">Belum diputuskan</p>
        <p class="mt-1 text-2xl font-black text-[#FF3000]">{{ pendingChanges.length }}</p>
      </div>
    </div>

    <p v-if="draft?.document && !changed" class="mt-6 border-2 border-black bg-[#F2F2F2] px-4 py-3 text-sm font-bold uppercase tracking-wide">
      Belum ada saran yang diterapkan, jadi teks revisi masih sama dengan teks asli.
    </p>

    <div v-if="draft?.document" class="mt-6 flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          :class="['border-2 border-black px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wider', viewMode === 'diff' ? 'bg-black text-white' : 'bg-white text-black']"
          @click="viewMode = 'diff'"
        >
          Sorotan Perubahan
        </button>
        <button
          type="button"
          :class="['border-2 border-black px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wider', viewMode === 'side' ? 'bg-black text-white' : 'bg-white text-black']"
          @click="viewMode = 'side'"
        >
          Berdampingan (Utuh)
        </button>
      </div>

      <div v-if="viewMode === 'diff' && modifiedRows.length > 0" class="flex items-center gap-1.5 font-mono text-[11px]">
        <span class="text-black/60">{{ activeChangeIdx + 1 }}/{{ modifiedRows.length }} revisi</span>
        <button
          type="button"
          class="border border-black/30 bg-white px-2 py-1 font-bold uppercase hover:bg-[#F2F2F2]"
          title="Perubahan sebelumnya"
          @click="jumpToChange(-1)"
        >
          <i class="fa-solid fa-chevron-up"></i>
        </button>
        <button
          type="button"
          class="border border-black/30 bg-white px-2 py-1 font-bold uppercase hover:bg-[#F2F2F2]"
          title="Perubahan berikutnya"
          @click="jumpToChange(1)"
        >
          <i class="fa-solid fa-chevron-down"></i>
        </button>
      </div>
    </div>

    <!-- Mode 1: Panel diff terpadu yang ringkas (tidak menumpuk kartu panjang ke bawah) -->
    <BaseCard v-if="draft?.document && viewMode === 'diff'" class="mt-4">
      <div class="flex flex-col gap-3 border-b-2 border-black bg-[#F2F2F2] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex flex-wrap items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider">
          <button
            type="button"
            :class="[
              'border px-2.5 py-1 font-bold',
              diffFilter === 'compact' ? 'border-black bg-black text-white' : 'border-black/25 bg-white text-black/75 hover:border-black',
            ]"
            @click="diffFilter = 'compact'"
          >
            Ringkas ({{ modifiedRows.length }} diubah)
          </button>
          <button
            type="button"
            :class="[
              'border px-2.5 py-1 font-bold',
              diffFilter === 'modified' ? 'border-black bg-black text-white' : 'border-black/25 bg-white text-black/75 hover:border-black',
            ]"
            @click="diffFilter = 'modified'"
          >
            Hanya Direvisi ({{ modifiedRows.length }})
          </button>
          <button
            type="button"
            :class="[
              'border px-2.5 py-1 font-bold',
              diffFilter === 'all' ? 'border-black bg-black text-white' : 'border-black/25 bg-white text-black/75 hover:border-black',
            ]"
            @click="diffFilter = 'all'"
          >
            Semua ({{ paragraphPairs.length }})
          </button>
        </div>

        <div class="flex items-center gap-2">
          <input
            v-model="searchQuery"
            type="search"
            placeholder="Cari paragraf..."
            class="w-full border border-black/25 bg-white px-2.5 py-1 font-mono text-xs sm:w-52"
          />
        </div>
      </div>

      <div class="max-h-[68vh] divide-y divide-black/10 overflow-y-auto">
        <div
          v-if="displayItems.length === 0"
          class="px-5 py-8 text-center font-mono text-xs uppercase tracking-wider text-black/50"
        >
          {{ diffFilter === 'modified' && !modifiedRows.length ? 'Belum ada paragraf yang direvisi.' : 'Tidak ada paragraf yang cocok dengan pencarian.' }}
        </div>

        <template v-for="item in displayItems" :key="item.key">
          <button
            v-if="item.kind === 'collapsed'"
            type="button"
            class="flex w-full items-center justify-between bg-[#F7F7F7] px-4 py-2 text-left font-mono text-[11px] tracking-wide text-black/60 hover:bg-[#F2F2F2]"
            @click="toggleGroup(item.groupKey)"
          >
            <span>
              <i class="fa-solid fa-ellipsis mr-2 opacity-60"></i>
              {{ item.count }} paragraf tidak berubah (P{{ item.from }}–P{{ item.to }})
            </span>
            <span class="font-bold uppercase text-black/75">Tampilkan</span>
          </button>

          <button
            v-else-if="item.kind === 'collapse'"
            type="button"
            class="flex w-full items-center justify-end bg-[#F7F7F7] px-4 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-black/55 hover:bg-[#F2F2F2]"
            @click="toggleGroup(item.groupKey)"
          >
            Sembunyikan P{{ item.from }}–P{{ item.to }}
          </button>

          <div
            v-else
            :id="`diff-para-${item.row.index}`"
            :class="[
              'grid grid-cols-[64px_1fr] gap-3 px-4 py-3 text-[14px] leading-7 transition-colors',
              item.row.modified ? 'border-l-4 border-l-[#FF3000] bg-[#FFFDFC]' : '',
            ]"
          >
            <div class="flex flex-col items-start gap-1 pt-0.5 font-mono text-[10px] uppercase tracking-wider">
              <span class="font-bold text-black/55">P{{ String(item.row.index).padStart(2, '0') }}</span>
              <span
                v-if="item.row.modified"
                class="bg-[#FF3000] px-1.5 py-0.5 text-[9px] font-bold text-white"
              >
                Revisi
              </span>
              <span v-else class="text-[9px] text-black/40">Tetap</span>
            </div>
            <div class="min-w-0 break-words">
              <template v-for="(tok, idx) in item.row.tokens" :key="idx">
                <del v-if="tok.type === 'del'" class="bg-red-100 px-0.5 text-red-800 line-through">{{ tok.text }}</del>
                <ins v-else-if="tok.type === 'ins'" class="bg-emerald-100 px-0.5 font-medium text-emerald-900 no-underline">{{ tok.text }}</ins>
                <span v-else>{{ tok.text }}</span>
              </template>
            </div>
          </div>
        </template>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 border-t border-black/15 bg-[#F2F2F2] px-4 py-2 font-mono text-[11px] text-black/60">
        <span>Total {{ paragraphPairs.length }} paragraf · {{ modifiedRows.length }} direvisi · {{ unchangedCount }} tidak berubah</span>
        <span class="flex items-center gap-3">
          <span><del class="bg-red-100 px-1 text-red-800">dihapus</del></span>
          <span><ins class="bg-emerald-100 px-1 text-emerald-900 no-underline">ditambahkan</ins></span>
        </span>
      </div>
    </BaseCard>

    <div v-if="draft?.document && viewMode === 'side'" class="mt-6 grid gap-6 md:grid-cols-2">
      <BaseCard>
        <div class="border-b-2 border-black bg-[#F2F2F2] px-6 py-3">
          <span class="font-mono text-xs font-bold uppercase tracking-widest">Teks asli (immutable)</span>
        </div>
        <p class="max-h-[70vh] overflow-y-auto whitespace-pre-wrap p-6 text-[15px] leading-8 text-black/70">{{ original }}</p>
      </BaseCard>
      <BaseCard class="!border-[#FF3000]">
        <div class="border-b-2 border-[#FF3000] bg-[#FF3000] px-6 py-3 font-mono text-xs font-bold uppercase tracking-widest text-white">
          <span>Teks revisi</span>
        </div>
        <p class="max-h-[70vh] overflow-y-auto whitespace-pre-wrap p-6 text-[15px] leading-8 font-medium">{{ revised }}</p>
      </BaseCard>
    </div>

    <div v-if="appliedChanges.length > 0 || rejectedChanges.length > 0" class="mt-8">
      <h2 class="font-mono text-xs font-bold uppercase tracking-widest text-black/60">Rincian Keputusan Perubahan</h2>
      <div class="mt-3 space-y-2">
        <div
          v-for="item in [...appliedChanges, ...rejectedChanges]"
          :key="item.id"
          class="flex flex-col gap-1 border-2 border-black/20 bg-white p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
        >
          <div class="space-y-1">
            <span
              :class="[
                'inline-block px-2 py-0.5 font-mono text-[10px] font-bold uppercase',
                item.decision === 'applied' ? 'bg-emerald-100 text-emerald-900' : 'bg-black/10 text-black/70',
              ]"
            >
              {{ item.decision === 'applied' ? 'Diterima' : 'Ditolak' }}
            </span>
            <p class="text-black/70">
              <del class="bg-red-50 px-1 text-red-800">{{ item.snippet }}</del>
              <span class="mx-1.5 font-mono text-black/40">→</span>
              <ins class="bg-emerald-50 px-1 font-medium text-emerald-900 no-underline">{{ item.suggestion }}</ins>
            </p>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
