<script setup lang="ts">
// Frase de propósito com moldura (rótulo entre filetes e ornamento), na tipografia e nas
// cores do Apex (faixa band--ink, segue o tema claro/escuro). A frase entra uma vez ao
// aparecer (sem depender da rolagem); com reduced-motion já nasce no lugar. Os enfeites
// são aria-hidden: o leitor de tela lê só o rótulo e a frase.
import { onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps<{
  /** Texto com trechos em destaque marcados por *asteriscos*. Frases viram linhas. */
  text: string
  label?: string
}>()

// Cada frase é um bloco que entra separado; trechos *assim* ficam em destaque.
const sentences = props.text.split(/(?<=[.!?]\*?)\s+(?=[A-ZÀ-Ú*])/).map((sentence) =>
  sentence
    .split(/(\*[^*]+\*)/)
    .filter(Boolean)
    .map((chunk) => ({ text: chunk.replace(/\*/g, ''), em: chunk.startsWith('*') })),
)

const root = ref<HTMLElement | null>(null)
const shown = ref(false)
let observer: IntersectionObserver | null = null

onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') {
    shown.value = true
    return
  }
  observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return
      shown.value = true
      observer?.disconnect()
    },
    { threshold: 0.35 },
  )
  if (root.value) observer.observe(root.value)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <section
    ref="root"
    :class="['band', 'band--ink', 'manifesto', { 'is-shown': shown }]"
    :aria-label="label ?? 'Nosso propósito'"
  >
    <div class="pub-container mf-inner">
      <p class="mf-kicker">
        <span class="mf-rule" aria-hidden="true" />
        <span>Nosso propósito</span>
        <span class="mf-rule" aria-hidden="true" />
      </p>

      <p class="mf-text">
        <span
          v-for="(sentence, s) in sentences"
          :key="s"
          class="mf-sentence"
          :style="{ '--d': `${0.25 + s * 0.45}s` }"
          ><template v-for="(chunk, c) in sentence" :key="c"
            ><em v-if="chunk.em">{{ chunk.text }}</em
            ><template v-else>{{ chunk.text }}</template></template
          >{{ ' ' }}</span
        >
      </p>

      <div class="mf-ornament" aria-hidden="true">
        <span class="mf-line" /><span class="mf-diamond" /><span class="mf-line" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.manifesto {
  display: grid;
  align-items: center;
  min-height: min(100svh, 900px);
  padding-block: clamp(88px, 11vw, 160px);
}

/* ---------- Conteúdo ---------- */
.mf-inner {
  display: grid;
  gap: clamp(28px, 4vw, 48px);
  justify-items: center;
  text-align: center;
}

.mf-kicker {
  display: flex;
  gap: 18px;
  align-items: center;
  margin: 0;
  color: var(--band-em);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 700;
  letter-spacing: 0.42em;
  text-transform: uppercase;
}

.mf-rule {
  width: clamp(28px, 6vw, 72px);
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--band-em));
}

.mf-rule:last-child {
  background: linear-gradient(90deg, var(--band-em), transparent);
}

.mf-text {
  max-width: 20ch;
  margin: 0;
  color: var(--band-text);
  font-family: Manrope, Inter, ui-sans-serif, system-ui, sans-serif;
  font-size: calc(clamp(34px, 5.2vw, 76px) * var(--font-scale, 1));
  font-weight: 800;
  line-height: 1.06;
  letter-spacing: -0.035em;
  text-wrap: balance;
}

.mf-sentence {
  display: block;
}

.mf-sentence + .mf-sentence {
  margin-top: 0.42em;
  color: var(--band-muted);
  font-size: 0.58em;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -0.02em;
}

.mf-text em {
  color: var(--band-em);
  font-style: italic;
}

/* ---------- Ornamento ---------- */
.mf-ornament {
  display: flex;
  gap: 14px;
  align-items: center;
}

.mf-line {
  width: clamp(60px, 12vw, 160px);
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--band-em));
  transform-origin: right;
}

.mf-line:last-child {
  background: linear-gradient(90deg, var(--band-em), transparent);
  transform-origin: left;
}

.mf-diamond {
  width: 9px;
  height: 9px;
  border: 1px solid var(--band-em);
  transform: rotate(45deg);
}

/* ---------- Entrada (uma vez, ao aparecer) ---------- */
@media (prefers-reduced-motion: no-preference) {
  .mf-kicker,
  .mf-sentence,
  .mf-diamond {
    opacity: 0;
    transform: translate3d(0, 26px, 0);
    transition:
      opacity 1.4s ease var(--d, 0s),
      transform 1.6s cubic-bezier(0.16, 1, 0.3, 1) var(--d, 0s);
  }

  .mf-diamond {
    --d: 1.3s;
    transform: rotate(45deg) scale(0.4);
  }

  .mf-line {
    transform: scaleX(0);
    transition: transform 1.4s cubic-bezier(0.16, 1, 0.3, 1) 1.1s;
  }

  .is-shown .mf-kicker,
  .is-shown .mf-sentence {
    opacity: 1;
    transform: none;
  }

  .is-shown .mf-diamond {
    opacity: 1;
    transform: rotate(45deg);
  }

  .is-shown .mf-line {
    transform: none;
  }
}

/* ---------- Responsivo ---------- */
@media (max-width: 720px) {
  .manifesto {
    min-height: 0;
  }

  .mf-text {
    max-width: 16ch;
  }

  .mf-kicker {
    gap: 12px;
    letter-spacing: 0.3em;
  }
}
</style>
