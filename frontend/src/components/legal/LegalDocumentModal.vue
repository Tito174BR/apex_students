<script setup lang="ts">
// Global (App.vue): abre a partir do cadastro, do rodapé, do banner de
// cookies e das Configurações — por isso fica acima de todos os outros modais.
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { useUiStore } from '@/stores/ui'
import { useLegalStore } from '@/stores/legal'
import { LEGAL_DOCUMENTS, PRIVACY_UPDATED_AT, PRIVACY_VERSION, SUPPORT_EMAIL } from '@/lib/legal'

const ui = useUiStore()
const legal = useLegalStore()

const doc = computed(() =>
  ui.legalDocument === 'terms'
    ? legal.termsDocument
    : ui.legalDocument
      ? LEGAL_DOCUMENTS[ui.legalDocument]
      : null,
)
const version = computed(() => (ui.legalDocument === 'terms' ? legal.version : PRIVACY_VERSION))
const updatedAt = computed(() => (ui.legalDocument === 'privacy' ? PRIVACY_UPDATED_AT : null))
const body = ref<HTMLElement | null>(null)

/** Divide o parágrafo para transformar o e-mail de suporte em link. */
function parts(text: string): { text: string; email: boolean }[] {
  return text.split(SUPPORT_EMAIL).flatMap((chunk, index, all) =>
    index < all.length - 1
      ? [
          { text: chunk, email: false },
          { text: SUPPORT_EMAIL, email: true },
        ]
      : [{ text: chunk, email: false }],
  )
}

function slug(title: string, index: number): string {
  return `legal-section-${index}`
}

function goTo(index: number): void {
  body.value
    ?.querySelector<HTMLElement>(`#${slug('', index)}`)
    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// Guarda o overflow anterior: este modal pode abrir por cima de outro
// (Configurações) que já travou a rolagem da página.
let previousOverflow = ''

function handleKeydown(event: KeyboardEvent): void {
  if (ui.legalDocument && event.key === 'Escape') {
    event.stopImmediatePropagation()
    ui.closeLegal()
  }
}

watch(
  () => ui.legalDocument,
  (open, wasOpen) => {
    if (open === 'terms') void legal.load()
    if (open && !wasOpen) {
      previousOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    } else if (!open && wasOpen) {
      document.body.style.overflow = previousOverflow
    }
  },
)

// capture: true pra fechar só este modal no Esc, sem fechar o de baixo.
onMounted(() => window.addEventListener('keydown', handleKeydown, true))
onBeforeUnmount(() => window.removeEventListener('keydown', handleKeydown, true))
</script>

<template>
  <Transition name="legal-fade">
    <div
      v-if="doc"
      class="legal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-title"
      @mousedown.self="ui.closeLegal()"
    >
      <article class="legal-panel">
        <header class="legal-header">
          <div>
            <p class="legal-eyebrow" data-testid="legal-version">
              Versão {{ version
              }}<template v-if="updatedAt"> · atualizada em {{ updatedAt }}</template>
            </p>
            <h2 id="legal-title">{{ doc.title }}</h2>
          </div>
          <button type="button" class="legal-close" aria-label="Fechar" @click="ui.closeLegal()">
            <i class="bi bi-x-lg" aria-hidden="true" />
          </button>
        </header>

        <div ref="body" class="legal-body">
          <p class="legal-draft">
            <i class="bi bi-exclamation-triangle" aria-hidden="true" />
            Versão de beta — o texto vale para o uso atual, mas ainda passa por revisão jurídica. Os
            trechos entre colchetes serão preenchidos.
          </p>

          <nav class="legal-toc" aria-label="Neste documento" data-testid="legal-toc">
            <button
              v-for="(section, index) in doc.sections"
              :key="section.title"
              type="button"
              @click="goTo(index)"
            >
              {{ section.title }}
            </button>
          </nav>

          <section
            v-for="(section, index) in doc.sections"
            :id="slug(section.title, index)"
            :key="section.title"
            :class="{ 'legal-highlight': section.highlight }"
          >
            <h3>{{ section.title }}</h3>
            <p v-for="paragraph in section.paragraphs" :key="paragraph">
              <template v-for="(piece, i) in parts(paragraph)" :key="i"
                ><a v-if="piece.email" :href="`mailto:${piece.text}`">{{ piece.text }}</a
                ><template v-else>{{ piece.text }}</template></template
              >
            </p>
          </section>
        </div>

        <footer class="legal-footer">
          <button type="button" class="primary-button" @click="ui.closeLegal()">Entendi</button>
        </footer>
      </article>
    </div>
  </Transition>
</template>

<style scoped>
.legal-backdrop {
  position: fixed;
  z-index: 120;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 16px;
  background: color-mix(in srgb, var(--backdrop) 60%, transparent);
  backdrop-filter: blur(4px);
}

.legal-panel {
  display: flex;
  flex-direction: column;
  width: min(680px, 100%);
  height: min(80dvh, 760px);
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 18px;
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 30px 90px color-mix(in srgb, var(--backdrop) 45%, transparent);
}

.legal-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 22px 24px 16px;
  border-bottom: 1px solid var(--border);
}

.legal-eyebrow {
  color: var(--muted);
  font-size: calc(11px * var(--font-scale, 1));
  font-weight: 700;
  letter-spacing: 0.04em;
}

.legal-header h2 {
  margin-top: 4px;
  font-size: calc(20px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: -0.02em;
}

.legal-close {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--bg);
  color: var(--muted);
  cursor: pointer;
}

.legal-close:hover {
  color: var(--text);
  background: var(--surface-2);
}

.legal-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 18px 24px 24px;
}

.legal-draft {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, #f59e0b 45%, transparent);
  border-radius: 10px;
  background: color-mix(in srgb, #f59e0b 10%, transparent);
  color: var(--text);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 600;
  line-height: 1.5;
}

.legal-draft i {
  color: #f59e0b;
}

.legal-body section {
  margin-top: 20px;
  scroll-margin-top: 12px;
}

.legal-toc {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 14px;
}

.legal-toc button {
  padding: 5px 10px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--bg);
  color: var(--muted);
  font-size: calc(11px * var(--font-scale, 1));
  font-weight: 700;
  cursor: pointer;
}

.legal-toc button:hover {
  border-color: var(--accent);
  color: var(--text);
}

.legal-body section a {
  color: var(--accent);
  font-weight: 700;
}

.legal-highlight {
  padding: 14px 16px;
  border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
  border-radius: 12px;
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}

.legal-highlight p {
  color: var(--text);
}

.legal-body h3 {
  font-size: calc(14px * var(--font-scale, 1));
  font-weight: 800;
}

.legal-body section p {
  margin-top: 8px;
  color: var(--muted);
  font-size: calc(13px * var(--font-scale, 1));
  line-height: 1.65;
}

.legal-footer {
  display: flex;
  justify-content: flex-end;
  padding: 14px 24px;
  border-top: 1px solid var(--border);
}

.legal-footer .primary-button {
  min-height: 42px;
  padding: 0 22px;
  font-size: calc(13px * var(--font-scale, 1));
}

.legal-fade-enter-active,
.legal-fade-leave-active {
  transition: opacity 0.2s ease;
}

.legal-fade-enter-from,
.legal-fade-leave-to {
  opacity: 0;
}
</style>
