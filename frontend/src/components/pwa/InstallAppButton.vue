<script setup lang="ts">
import { computed, ref } from 'vue'
import { usePwaInstall } from '@/composables/usePwaInstall'

const { method, promptInstall } = usePwaInstall()
const dialog = ref<HTMLDialogElement | null>(null)

const visible = computed(() => ['prompt', 'safari-macos', 'ios'].includes(method.value))

async function install(): Promise<void> {
  if (method.value === 'prompt') {
    await promptInstall()
    return
  }
  dialog.value?.showModal()
}
</script>

<template>
  <template v-if="visible">
    <button
      type="button"
      class="install-button"
      aria-label="Instalar o Apex Student como aplicativo"
      data-tooltip="Instalar app"
      @click="install"
    >
      <i class="bi bi-arrow-down-circle" aria-hidden="true" />
    </button>

    <dialog ref="dialog" class="install-dialog" aria-labelledby="install-dialog-title">
      <h2 id="install-dialog-title">Instalar o Apex Student</h2>
      <ol v-if="method === 'safari-macos'">
        <li>No menu do Safari, abra <strong>Arquivo</strong>.</li>
        <li>Escolha <strong>Adicionar ao Dock…</strong> e confirme.</li>
      </ol>
      <ol v-else>
        <li>Toque em <strong>Compartilhar</strong> <i class="bi bi-box-arrow-up" />.</li>
        <li>Escolha <strong>Adicionar à Tela de Início</strong> e confirme.</li>
      </ol>
      <p>O app abre em janela própria e continua acessível mesmo sem conexão.</p>
      <form method="dialog">
        <button type="submit">Entendi</button>
      </form>
    </dialog>
  </template>
</template>

<style scoped>
.install-button {
  position: relative;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--muted);
  background: var(--surface);
  cursor: pointer;
  transition:
    color 0.2s,
    background-color 0.2s;
}

.install-button:hover {
  color: var(--accent);
  background: var(--surface-2);
}

.install-dialog {
  max-width: min(420px, calc(100vw - 32px));
  padding: 22px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  color: var(--text);
}

.install-dialog::backdrop {
  background: color-mix(in srgb, var(--backdrop) 55%, transparent);
  backdrop-filter: blur(4px);
}

.install-dialog h2 {
  margin: 0 0 12px;
  font-size: calc(18px * var(--font-scale, 1));
}

.install-dialog ol {
  display: grid;
  gap: 8px;
  margin: 0 0 12px;
  padding-left: 20px;
}

.install-dialog p {
  margin: 0 0 16px;
  color: var(--muted);
  font-size: calc(14px * var(--font-scale, 1));
}

.install-dialog button {
  width: 100%;
  min-height: 42px;
  border: 1px solid var(--accent);
  border-radius: 9px;
  background: linear-gradient(135deg, var(--accent), var(--accent-3));
  color: var(--on-accent);
  font-weight: 750;
  cursor: pointer;
}
</style>
