<script setup lang="ts">
// Boas-vindas do closed beta: tela cheia, aparece uma vez na primeira entrada depois
// do convite (o servidor guarda que já foi vista). Sem data de fim: a equipe encerra.
import { computed, nextTick, ref, watch } from 'vue'
import { PLAN_LABELS } from '@/lib/planLabels'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const auth = useAuthStore()
const ui = useUiStore()
const open = computed(() => auth.closedBetaWelcomePending)
const startButton = ref<HTMLButtonElement | null>(null)
const firstName = computed(() => auth.user?.name.trim().split(/\s+/)[0] ?? '')

const PACT = computed(() => [
  {
    icon: 'bi-lightning-charge-fill',
    title: 'Você vê antes',
    text: 'As atualizações chegam primeiro para o grupo, às vezes ainda com arestas.',
  },
  {
    icon: 'bi-chat-square-heart-fill',
    title: 'Você conta tudo',
    text: 'Bug, estranheza, ideia ou elogio: cada feedback é lido pela equipe.',
  },
  {
    icon: 'bi-infinity',
    title: 'Sem data para acabar',
    text: `O closed beta segue até a gente encerrar. Enquanto isso, o plano ${PLAN_LABELS[auth.closedBetaPlan]} é seu.`,
  },
])

watch(
  open,
  async (value) => {
    if (!value) return
    await nextTick()
    startButton.value?.focus()
  },
  { immediate: true },
)

function close(): void {
  auth.dismissClosedBetaWelcome()
}

function feedback(): void {
  close()
  ui.openFeedback()
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-[110] overflow-y-auto bg-bg"
    role="dialog"
    aria-modal="true"
    aria-labelledby="closed-beta-title"
    data-testid="closed-beta-welcome"
    @keydown.esc="close"
  >
    <div
      class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-80 bg-gradient-to-b from-accent/20 to-transparent"
      aria-hidden="true"
    />
    <div class="mx-auto flex min-h-full max-w-3xl flex-col justify-center px-4 py-10 sm:px-8">
      <span
        class="inline-flex w-fit items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs font-bold tracking-[0.14em] text-accent uppercase"
      >
        <i class="bi bi-shield-lock-fill" aria-hidden="true" />
        Closed beta · acesso por convite
      </span>
      <h1
        id="closed-beta-title"
        class="mt-5 text-3xl font-extrabold tracking-[-0.03em] text-text sm:text-5xl"
      >
        <template v-if="firstName">{{ firstName }}, você</template
        ><template v-else>Você</template> está no grupo que testa antes.
      </h1>
      <p class="mt-4 max-w-2xl text-base leading-relaxed text-muted">
        Poucas pessoas foram chamadas para o closed beta do Apex Student. O combinado é simples:
        você usa de verdade, com frequência, e conta para a gente o que achou. É assim que decidimos
        o que sai e o que fica.
      </p>

      <ul class="mt-8 grid gap-3 sm:grid-cols-3">
        <li
          v-for="item in PACT"
          :key="item.title"
          class="rounded-2xl border border-border bg-surface p-4"
        >
          <i :class="['bi', item.icon, 'text-2xl text-accent']" aria-hidden="true" />
          <h2 class="mt-2 text-sm font-bold text-text">{{ item.title }}</h2>
          <p class="mt-1 text-sm leading-relaxed text-muted">{{ item.text }}</p>
        </li>
      </ul>

      <p class="mt-6 rounded-xl bg-surface-2 px-4 py-3 text-xs text-muted">
        Achou algo urgente? Escreva para
        <a class="text-accent" href="mailto:suporte@sistemasapex.com.br"
          >suporte@sistemasapex.com.br</a
        >. Seus dados seguem a
        <button
          type="button"
          class="cursor-pointer font-bold text-accent underline-offset-2 hover:underline"
          @click="ui.openLegal('privacy')"
        >
          Política de Privacidade</button
        >.
      </p>

      <div class="mt-8 flex flex-wrap gap-2">
        <button
          ref="startButton"
          type="button"
          class="cursor-pointer rounded-xl bg-accent px-6 py-3 text-sm font-bold text-on-accent transition hover:brightness-110"
          @click="close"
        >
          Combinado, vamos lá
        </button>
        <button
          type="button"
          class="cursor-pointer rounded-xl border border-border px-6 py-3 text-sm font-bold text-text transition hover:bg-surface-2"
          data-testid="closed-beta-feedback"
          @click="feedback"
        >
          Já tenho um feedback
        </button>
      </div>
    </div>
  </div>
</template>
