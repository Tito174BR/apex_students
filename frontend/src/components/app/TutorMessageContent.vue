<script setup lang="ts">
import { lazyComponent } from '@/lib/buildUpdate'
import { computed, defineComponent, h, onBeforeUnmount, ref, type PropType, type VNode } from 'vue'
import { parseTutorMarkdown, type InlineToken } from '@/lib/tutorMarkdown'
// O KaTeX (e as fontes dele) só baixa quando a mensagem tem fórmula.
const TutorMath = lazyComponent(() => import('@/components/app/TutorMath.vue'))

const props = defineProps<{ content: string }>()
const blocks = computed(() => parseTutorMarkdown(props.content))
const copiedBlock = ref<number | null>(null)
let copyReset: ReturnType<typeof setTimeout> | undefined

function headingClass(level: number): string {
  if (level === 1) return 'text-lg'
  if (level === 2) return 'text-base'
  return 'text-sm'
}

function languageLabel(language: string): string {
  const normalized = language.trim().toLowerCase()
  if (!normalized) return 'Código'
  return (
    {
      js: 'JavaScript',
      javascript: 'JavaScript',
      ts: 'TypeScript',
      typescript: 'TypeScript',
      py: 'Python',
      python: 'Python',
      sh: 'Shell',
      bash: 'Bash',
      json: 'JSON',
      sql: 'SQL',
      html: 'HTML',
      css: 'CSS',
    }[normalized] ?? language
  )
}

async function copyCode(content: string, blockIndex: number): Promise<void> {
  try {
    await navigator.clipboard.writeText(content)
  } catch {
    return
  }
  copiedBlock.value = blockIndex
  if (copyReset) clearTimeout(copyReset)
  copyReset = setTimeout(() => (copiedBlock.value = null), 1_800)
}

onBeforeUnmount(() => {
  if (copyReset) clearTimeout(copyReset)
})

const InlineContent = defineComponent({
  name: 'InlineContent',
  props: {
    tokens: { type: Array as PropType<InlineToken[]>, required: true },
  },
  setup(componentProps) {
    return (): VNode[] =>
      componentProps.tokens.map((token, index) => {
        if (token.type === 'strong')
          return h('strong', { key: index, class: 'font-bold text-text' }, token.content)
        if (token.type === 'emphasis') return h('em', { key: index }, token.content)
        if (token.type === 'code')
          return h(
            'code',
            {
              key: index,
              class: 'rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[0.9em] text-accent',
            },
            token.content,
          )
        return h('span', { key: index, class: 'whitespace-pre-line' }, token.content)
      })
  },
})
</script>

<template>
  <div class="tutor-content space-y-3 break-words">
    <template v-for="(block, blockIndex) in blocks" :key="blockIndex">
      <component
        :is="`h${Math.min(block.level, 4)}`"
        v-if="block.type === 'heading'"
        class="pt-1 font-extrabold tracking-tight text-text"
        :class="headingClass(block.level)"
      >
        <InlineContent :tokens="block.tokens" />
      </component>

      <p v-else-if="block.type === 'paragraph'" class="leading-6">
        <InlineContent :tokens="block.tokens" />
      </p>

      <component
        :is="block.ordered ? 'ol' : 'ul'"
        v-else-if="block.type === 'list'"
        class="space-y-1 pl-5 leading-6"
        :class="block.ordered ? 'list-decimal' : 'list-disc'"
      >
        <li v-for="(item, itemIndex) in block.items" :key="itemIndex" class="pl-1">
          <InlineContent :tokens="item" />
        </li>
      </component>

      <div
        v-else-if="block.type === 'table'"
        class="overflow-x-auto rounded-xl border border-border"
      >
        <table class="w-full min-w-[420px] border-collapse text-left text-xs">
          <thead class="bg-surface-2 text-text">
            <tr>
              <th
                v-for="(header, cellIndex) in block.headers"
                :key="cellIndex"
                class="border-b border-border px-3 py-2 font-bold"
              >
                <InlineContent :tokens="header" />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIndex) in block.rows" :key="rowIndex" class="even:bg-surface-2/40">
              <td
                v-for="(cell, cellIndex) in row"
                :key="cellIndex"
                class="border-b border-border/60 px-3 py-2 align-top last:border-b-0"
              >
                <InlineContent :tokens="cell" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <section
        v-else-if="block.type === 'code'"
        class="tutor-code max-w-full min-w-0 overflow-hidden rounded-2xl border border-border bg-surface-2 shadow-sm"
      >
        <header
          class="flex min-h-10 items-center justify-between gap-3 border-b border-border bg-bg/55 px-3.5 py-2"
        >
          <span
            class="flex min-w-0 items-center gap-2 text-[length:calc(11px*var(--font-scale,1))] font-bold tracking-wide text-muted"
          >
            <i class="bi bi-code-slash text-accent" aria-hidden="true" />
            <span class="truncate">{{ languageLabel(block.language) }}</span>
          </span>
          <button
            type="button"
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-[length:calc(11px*var(--font-scale,1))] font-semibold text-muted transition hover:bg-surface hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            :aria-label="copiedBlock === blockIndex ? 'Código copiado' : 'Copiar código'"
            @click="copyCode(block.content, blockIndex)"
          >
            <i
              class="bi"
              :class="copiedBlock === blockIndex ? 'bi-check2 text-accent' : 'bi-clipboard'"
              aria-hidden="true"
            />
            {{ copiedBlock === blockIndex ? 'Copiado' : 'Copiar' }}
          </button>
        </header>
        <pre
          class="m-0 overflow-x-auto p-4 font-mono text-[length:calc(13px*var(--font-scale,1))] leading-6 text-text"
        ><code class="block whitespace-pre">{{ block.content }}</code></pre>
      </section>

      <TutorMath v-else-if="block.type === 'math'" :formula="block.content" />

      <blockquote
        v-else-if="block.type === 'quote'"
        class="border-l-2 border-accent pl-3 italic text-muted"
      >
        <InlineContent :tokens="block.tokens" />
      </blockquote>

      <hr v-else class="border-border/70" />
    </template>
  </div>
</template>

<style scoped>
.tutor-code pre {
  tab-size: 2;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--accent) 45%, transparent) transparent;
}

.tutor-code pre::-webkit-scrollbar {
  height: 7px;
}

.tutor-code pre::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 45%, transparent);
}
</style>
