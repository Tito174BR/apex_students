<script setup lang="ts">
// Cartão das páginas públicas de conta (confirmar e-mail, recuperar e redefinir senha).
// Estas páginas ficam fora do AppLayout, então não têm Tailwind: o estilo vem de
// assets/main.css (botões) e das variáveis de tema usadas aqui.
const props = withDefaults(
  defineProps<{
    icon: string
    title: string
    tone?: 'accent' | 'danger'
    loading?: boolean
    testid?: string
  }>(),
  { tone: 'accent', testid: 'auth-card-title' },
)
</script>

<template>
  <main id="conteudo-principal" class="auth-page" tabindex="-1">
    <section class="auth-card" :class="`tone-${props.tone}`" aria-live="polite">
      <span class="auth-icon" aria-hidden="true">
        <i class="bi" :class="[icon, { spin: loading }]" />
      </span>
      <h1 :data-testid="testid">{{ title }}</h1>
      <slot />
    </section>
  </main>
</template>

<style scoped>
.auth-page {
  display: grid;
  place-items: center;
  min-height: 64vh;
  padding: 56px 20px 72px;
}

.auth-card {
  width: min(100%, 440px);
  padding: 34px 30px 30px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: color-mix(in srgb, var(--surface) 92%, transparent);
  box-shadow: 0 24px 60px color-mix(in srgb, var(--bg) 60%, transparent);
  text-align: center;
}

.auth-icon {
  display: inline-grid;
  place-items: center;
  width: 58px;
  height: 58px;
  border-radius: 16px;
  font-size: calc(26px * var(--font-scale, 1));
}

.tone-accent .auth-icon {
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
}

.tone-danger .auth-icon {
  color: var(--danger);
  background: color-mix(in srgb, var(--danger) 14%, transparent);
}

.spin {
  display: inline-block;
  animation: auth-spin 0.9s linear infinite;
}

@keyframes auth-spin {
  to {
    transform: rotate(360deg);
  }
}

h1 {
  margin: 18px 0 0;
  color: var(--text);
  font-size: calc(24px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: -0.03em;
}

.auth-card :deep(.auth-text) {
  margin: 10px 0 0;
  color: var(--muted);
  font-size: calc(14px * var(--font-scale, 1));
  line-height: 1.6;
}

.auth-card :deep(.auth-text a) {
  color: var(--accent);
}

.auth-card :deep(.auth-form) {
  margin-top: 22px;
  text-align: left;
}

.auth-card :deep(.auth-form label) {
  display: block;
  margin: 14px 0 6px;
  color: var(--text);
  font-size: calc(12px * var(--font-scale, 1));
  font-weight: 700;
}

.auth-card :deep(.auth-form label:first-child) {
  margin-top: 0;
}

.auth-card :deep(.auth-field) {
  position: relative;
  display: flex;
  align-items: center;
}

.auth-card :deep(.auth-field input) {
  width: 100%;
  height: 46px;
  padding: 0 44px 0 14px;
  border: 1px solid var(--border);
  border-radius: 9px;
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: calc(14px * var(--font-scale, 1));
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

.auth-card :deep(.auth-field input:focus) {
  border-color: var(--accent-2);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-2) 13%, transparent);
}

.auth-card :deep(.auth-field button) {
  position: absolute;
  right: 5px;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.auth-card :deep(.auth-field button:hover) {
  color: var(--accent);
  background: var(--surface-2);
}

.auth-card :deep(.auth-error) {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--danger) 35%, transparent);
  border-radius: 9px;
  background: color-mix(in srgb, var(--danger) 10%, transparent);
  color: var(--danger);
  font-size: calc(12px * var(--font-scale, 1));
  line-height: 1.4;
}

.auth-card :deep(.auth-actions) {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 22px;
}

.auth-card :deep(.auth-actions .primary-button),
.auth-card :deep(.auth-actions .secondary-button) {
  width: 100%;
  min-height: 46px;
}

.auth-card :deep(.auth-actions .primary-button:disabled) {
  opacity: 0.6;
  cursor: not-allowed;
}

.auth-card :deep(.auth-help) {
  margin-top: 18px;
  color: var(--muted);
  font-size: calc(11px * var(--font-scale, 1));
}

.auth-card :deep(.auth-help a) {
  color: var(--accent);
}
</style>
