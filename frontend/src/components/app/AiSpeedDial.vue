<script setup lang="ts">
// Botão flutuante da IA: abre o chat do tutor direto (sem menu de ações —
// tema e configurações já estão no header).
import { useTutorStore } from '@/stores/tutor'

const tutor = useTutorStore()
</script>

<template>
  <button
    v-if="!tutor.open"
    type="button"
    class="group fixed right-5 bottom-5 z-50 grid h-14 w-14 cursor-pointer place-items-center rounded-full bg-gradient-to-br from-accent to-accent-3 text-2xl text-on-accent shadow-lg shadow-accent/30 ring-4 ring-accent/15 transition hover:scale-105 sm:right-7 sm:bottom-7"
    aria-label="Conversar com o tutor IA"
    title="Conversar com o tutor IA"
    @click="tutor.openChat()"
  >
    <i
      class="bi bi-stars transition-transform duration-300 group-hover:rotate-12"
      aria-hidden="true"
    />
  </button>
</template>
