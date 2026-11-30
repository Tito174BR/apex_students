<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { normalizeTutorFormula } from '@/lib/tutorMarkdown'

const props = defineProps<{ formula: string }>()
const output = ref<HTMLElement | null>(null)

function renderFormula(): void {
  if (!output.value) return
  output.value.replaceChildren()
  katex.render(normalizeTutorFormula(props.formula), output.value, {
    displayMode: true,
    throwOnError: false,
    strict: 'warn',
    trust: false,
    output: 'htmlAndMathml',
  })
}

onMounted(renderFormula)
watch(() => props.formula, renderFormula)
</script>

<template>
  <div
    class="overflow-x-auto rounded-xl border border-border bg-surface-2 px-4 py-3 text-center text-sm"
    role="math"
    :aria-label="formula"
  >
    <div ref="output" class="min-w-max" />
  </div>
</template>
