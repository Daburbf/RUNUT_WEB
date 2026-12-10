<script setup>
import { computed } from 'vue'
import { canon, CATEGORIES } from '../utils/categories'
import { buildHighlightMarks, statusOfIssue } from '../utils/highlightMarks'

const props = defineProps({
  text: String,
  issues: Array,
  stats: Object,
  selected: String,
  mode: { type: String, default: 'original' }, // 'original' | 'revised'
  activeGroup: { type: String, default: '' },
})
const emit = defineEmits(['pick'])

const parts = computed(() => {
  const text = props.text || ''
  if (!text) return []

  const chosen = buildHighlightMarks({
    text,
    issues: props.issues,
    stats: props.stats,
    mode: props.mode,
    selected: props.selected,
  })

  const out = []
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
    if (props.mode === 'revised' && statusOfIssue(m) === 'applied') {
      return {
        background: 'var(--hl-safe-bg)',
        borderColor: 'var(--hl-safe-color)',
        opacity: isDimmed(m) ? 0.25 : 1,
      }
    }
    if (statusOfIssue(m) === 'rejected') {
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

const label = (m) => (m.isIssue ? `${m.title} - ${m.snippet || ''}` : m.title)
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
        :title="p.mark.title"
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
