<script setup lang="ts">
// Portão do closed beta ligado e a conta sem convite (BR-BETA-006): o servidor recusa o
// resto da API; aqui só explica, oferece o contato e a saída. Os dados ficam guardados.
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()

function signOut(): void {
  auth.logout()
  void router.push('/')
}
</script>

<template>
  <main
    class="app-backdrop flex min-h-screen items-center justify-center bg-bg px-4 py-10"
    aria-labelledby="closed-beta-locked-title"
    data-testid="closed-beta-locked"
  >
    <div class="w-full max-w-xl rounded-3xl border border-border bg-surface p-6 sm:p-10">
      <span
        class="inline-flex w-fit items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-xs font-bold tracking-[0.14em] text-accent uppercase"
      >
        <i class="bi bi-shield-lock-fill" aria-hidden="true" />
        Closed beta · acesso por convite
      </span>
      <h1
        id="closed-beta-locked-title"
        class="mt-5 text-2xl font-extrabold tracking-[-0.03em] text-text sm:text-4xl"
      >
        O Apex Student está fechado para convidados.
      </h1>
      <p class="mt-4 text-base leading-relaxed text-muted">
        Nesta fase, só entra quem recebeu convite da equipe. Sua conta e seus dados continuam
        guardados: quando o acesso for liberado para você, é só entrar de novo.
      </p>
      <p class="mt-6 rounded-xl bg-surface-2 px-4 py-3 text-sm text-muted">
        Quer participar ou acha que é um engano? Escreva para
        <a class="text-accent" href="mailto:suporte@sistemasapex.com.br"
          >suporte@sistemasapex.com.br</a
        >.
      </p>
      <button
        type="button"
        class="mt-8 cursor-pointer rounded-xl bg-accent px-6 py-3 text-sm font-bold text-on-accent transition hover:brightness-110"
        data-testid="closed-beta-locked-logout"
        @click="signOut"
      >
        Sair da conta
      </button>
    </div>
  </main>
</template>
