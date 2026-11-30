<script setup lang="ts">
// Boas-vindas do beta: aparece uma única vez, na primeira entrada depois que a
// conta é inscrita (o servidor guarda que já foi vista).
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { BETA_BENEFITS, PLAN_LABELS } from '@/lib/planLabels'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const auth = useAuthStore()
const ui = useUiStore()
// A boas-vindas do closed beta tem prioridade; esta aparece depois.
const open = computed(() => auth.betaWelcomePending && !auth.closedBetaWelcomePending)
const closeButton = ref<HTMLButtonElement | null>(null)

const until = computed(() =>
  auth.betaExpiresAt
    ? new Date(auth.betaExpiresAt).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : '',
)

const planLabel = computed(() => PLAN_LABELS[auth.betaPlan])
const benefits = computed(() => BETA_BENEFITS[auth.betaPlan])

watch(open, async (value) => {
  if (!value) return
  await nextTick()
  closeButton.value?.focus()
})

function close(): void {
  auth.dismissBetaWelcome()
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-3 sm:p-6"
    role="dialog"
    aria-modal="true"
    aria-labelledby="beta-welcome-title"
    data-testid="beta-welcome"
    @keydown.esc="close"
  >
    <!-- Altura limitada à tela visível: em celular pequeno, fonte grande ou deitado, o texto rola
         e os botões continuam à vista no rodapé. -->
    <div
      class="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-2xl sm:max-h-[calc(100dvh-3rem)]"
    >
      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 sm:p-8">
        <span
          class="grid h-14 w-14 place-items-center rounded-2xl bg-pop/18 text-3xl text-pop-2"
          aria-hidden="true"
        >
          <i class="bi bi-rocket-takeoff-fill" />
        </span>
        <h2
          id="beta-welcome-title"
          class="mt-4 text-2xl font-extrabold tracking-[-0.03em] text-text"
        >
          Bem-vindo ao beta do Apex Student!
        </h2>
        <p class="mt-2 text-sm leading-relaxed text-muted">
          Você chegou cedo e ganhou o plano
          <strong class="text-text">{{ planLabel }} por 90 dias</strong>, até
          <strong class="text-text" data-testid="beta-until">{{ until }}</strong
          >. Sem cartão e sem compromisso.
        </p>
        <ul class="mt-4 space-y-2 text-sm text-text">
          <li v-for="benefit in benefits" :key="benefit" class="flex items-start gap-2">
            <i class="bi bi-check-circle-fill mt-0.5 text-grow" aria-hidden="true" />
            {{ benefit }}
          </li>
        </ul>
        <p class="mt-4 rounded-xl bg-surface-2 px-3.5 py-2.5 text-xs text-muted">
          Você também ganhou o selo <strong class="text-text">Beta</strong> no perfil. Ele fica com
          você mesmo depois do período do plano {{ planLabel }}. Achou algo estranho? Escreva para
          <a class="text-accent" href="mailto:suporte@sistemasapex.com.br"
            >suporte@sistemasapex.com.br</a
          >.
        </p>
        <p class="mt-3 text-xs text-muted">
          Veja como cuidamos dos seus dados na
          <button
            type="button"
            class="cursor-pointer font-bold text-accent underline-offset-2 hover:underline"
            data-testid="beta-privacy-link"
            @click="ui.openLegal('privacy')"
          >
            Política de Privacidade
          </button>
          e nos
          <button
            type="button"
            class="cursor-pointer font-bold text-accent underline-offset-2 hover:underline"
            @click="ui.openLegal('terms')"
          >
            Termos de Uso
          </button>
          .
        </p>
      </div>
      <div class="flex flex-wrap gap-2 border-t border-border px-5 py-4 sm:px-8">
        <button
          ref="closeButton"
          type="button"
          class="flex-1 cursor-pointer rounded-xl bg-accent px-5 py-3 text-sm font-bold text-on-accent transition hover:brightness-110"
          @click="close"
        >
          Começar a estudar
        </button>
        <RouterLink
          to="/planos"
          class="flex-1 rounded-xl border border-border px-5 py-3 text-center text-sm font-bold text-text no-underline transition hover:bg-surface-2"
          @click="close"
        >
          Ver os planos
        </RouterLink>
      </div>
    </div>
  </div>
</template>
