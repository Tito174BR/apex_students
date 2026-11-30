<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import ModalTitleIcon from '@/components/app/ModalTitleIcon.vue'
import { answerConfirm, pendingConfirm } from '@/composables/useConfirm'

const cancelButton = ref<HTMLButtonElement | null>(null)
let returnFocus: HTMLElement | null = null

watch(pendingConfirm, async (request, before) => {
  if (request && !before) {
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    await nextTick()
    // Foco no "Cancelar": Enter por engano não exclui nada.
    cancelButton.value?.focus()
  } else if (!request && before) {
    returnFocus?.focus()
    returnFocus = null
  }
})
</script>

<template>
  <div
    v-if="pendingConfirm"
    class="fixed inset-0 z-[120] grid place-items-center bg-black/60 px-4 py-6"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="confirm-title"
    :aria-describedby="pendingConfirm.message ? 'confirm-message' : undefined"
    data-testid="confirm-dialog"
    @keydown.esc="answerConfirm(false)"
    @mousedown.self="answerConfirm(false)"
  >
    <div class="w-full max-w-sm rounded-3xl border border-border bg-surface p-6 shadow-2xl">
      <h2
        id="confirm-title"
        class="flex items-center gap-2.5 text-lg font-extrabold tracking-[-0.02em] text-text"
      >
        <ModalTitleIcon
          :icon="pendingConfirm.danger ? 'bi-exclamation-triangle-fill' : 'bi-question-circle-fill'"
          :tone="pendingConfirm.danger ? 'pop' : 'accent'"
        />
        {{ pendingConfirm.title }}
      </h2>
      <p v-if="pendingConfirm.message" id="confirm-message" class="mt-2 text-sm text-muted">
        {{ pendingConfirm.message }}
      </p>
      <div class="mt-5 flex justify-end gap-2">
        <button
          ref="cancelButton"
          type="button"
          class="cursor-pointer rounded-xl border border-border px-4 py-2 text-sm font-bold text-text hover:border-accent/60"
          data-testid="confirm-cancel"
          @click="answerConfirm(false)"
        >
          {{ pendingConfirm.cancelLabel ?? 'Cancelar' }}
        </button>
        <button
          type="button"
          class="cursor-pointer rounded-xl px-4 py-2 text-sm font-bold"
          :class="pendingConfirm.danger ? 'bg-danger text-white' : 'bg-accent text-on-accent'"
          data-testid="confirm-accept"
          @click="answerConfirm(true)"
        >
          {{ pendingConfirm.confirmLabel ?? 'Confirmar' }}
        </button>
      </div>
    </div>
  </div>
</template>
