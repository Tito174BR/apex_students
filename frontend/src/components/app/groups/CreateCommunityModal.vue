<script setup lang="ts">
// Criar comunidade (BR-SOCIAL-015): qualquer aluno com e-mail confirmado, até 3 por conta; quem
// cria vira moderador. Limites, ícones aceitos e filtro de texto são do backend; aqui só os
// limites de tamanho, para avisar antes.
import { nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import ModalTitleIcon from '@/components/app/ModalTitleIcon.vue'
import { PICKABLE_GOALS } from '@/lib/onboardingOptions'
import { useGroupsStore } from '@/stores/groups'
import { useUiStore } from '@/stores/ui'
import type { StudyGoal } from '@/stores/onboarding'

const open = defineModel<boolean>('open', { required: true })
const groups = useGroupsStore()
const ui = useUiStore()
const router = useRouter()

const NAME_MAX = 60
const DESCRIPTION_MAX = 300
const GOALS_MAX = 3
const RULES_MAX = 5
// Espelho da lista do backend (core/social/communities.ts), que é quem valida.
const ICONS = [
  'bi-globe2',
  'bi-mortarboard',
  'bi-pencil-square',
  'bi-pc-display',
  'bi-cone-striped',
  'bi-hdd-network',
  'bi-book',
  'bi-calculator',
  'bi-translate',
  'bi-bank',
  'bi-briefcase',
  'bi-heart-pulse',
]

const form = reactive({
  name: '',
  description: '',
  icon: 'bi-globe2',
  goals: [] as StudyGoal[],
  rules: '',
})
const error = ref('')
const submitting = ref(false)
const nameInput = ref<HTMLInputElement | null>(null)

function toggleGoal(goal: StudyGoal): void {
  const index = form.goals.indexOf(goal)
  if (index >= 0) form.goals.splice(index, 1)
  else if (form.goals.length < GOALS_MAX) form.goals.push(goal)
}

async function submit(): Promise<void> {
  if (submitting.value) return
  error.value = ''
  submitting.value = true
  const result = await groups.createCommunity({
    name: form.name,
    description: form.description,
    icon: form.icon,
    goals: form.goals,
    rules: form.rules
      .split('\n')
      .map((rule) => rule.trim())
      .filter(Boolean)
      .slice(0, RULES_MAX),
  })
  submitting.value = false
  if (!result.ok) {
    error.value = result.error
    return
  }
  open.value = false
  ui.toast('Comunidade criada. Você é o moderador.')
  void router.push(`/c/${result.community.slug}`)
}

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') open.value = false
}

watch(open, async (value) => {
  if (value) {
    Object.assign(form, { name: '', description: '', icon: 'bi-globe2', goals: [], rules: '' })
    error.value = ''
    window.addEventListener('keydown', onKey)
    await nextTick()
    nameInput.value?.focus()
  } else window.removeEventListener('keydown', onKey)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const label = 'mb-1.5 block text-xs font-extrabold tracking-wide text-muted uppercase'
const field =
  'w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-sm text-text outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15'
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-150"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-150"
      leave-to-class="opacity-0"
    >
      <div
        v-if="open"
        class="fixed inset-0 z-[72] grid place-items-center bg-black/50 p-2 sm:p-4"
        @click.self="open = false"
      >
        <form
          class="flex max-h-[calc(100dvh-1rem)] w-full max-w-lg flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-2xl sm:max-h-[88dvh]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-community-title"
          data-testid="create-community"
          @submit.prevent="submit"
        >
          <header class="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <h2
              id="create-community-title"
              class="flex items-center gap-2.5 text-base font-extrabold text-text"
            >
              <ModalTitleIcon icon="bi-globe2" tone="accent" />
              Nova comunidade
            </h2>
            <button
              type="button"
              class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
              aria-label="Fechar"
              @click="open = false"
            >
              <i class="bi bi-x-lg" aria-hidden="true" />
            </button>
          </header>

          <div class="scrollbar-theme min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <div>
              <label for="community-name" :class="label">Nome</label>
              <input
                id="community-name"
                ref="nameInput"
                v-model="form.name"
                :maxlength="NAME_MAX"
                :class="field"
                placeholder="Ex.: Banco do Brasil — Escriturário"
              />
            </div>
            <div>
              <label for="community-description" :class="label">Descrição</label>
              <textarea
                id="community-description"
                v-model="form.description"
                rows="3"
                :maxlength="DESCRIPTION_MAX"
                :class="[field, 'resize-y']"
                placeholder="Sobre o que é, pra quem é e o que se compartilha aqui."
              />
              <p class="mt-1 text-right text-xs text-muted tabular-nums">
                {{ form.description.length }}/{{ DESCRIPTION_MAX }}
              </p>
            </div>
            <fieldset>
              <legend :class="label">Ícone</legend>
              <div class="flex flex-wrap gap-2">
                <label
                  v-for="icon in ICONS"
                  :key="icon"
                  class="grid h-10 w-10 cursor-pointer place-items-center rounded-xl border text-lg transition focus-within:ring-3 focus-within:ring-accent/25"
                  :class="
                    form.icon === icon
                      ? 'border-accent bg-accent/10 text-accent'
                      : 'border-border text-muted hover:border-accent/50'
                  "
                >
                  <input
                    v-model="form.icon"
                    type="radio"
                    name="community-icon"
                    class="sr-only"
                    :value="icon"
                    :aria-label="icon.replace('bi-', '')"
                  />
                  <i :class="['bi', icon]" aria-hidden="true" />
                </label>
              </div>
            </fieldset>
            <fieldset>
              <legend :class="label">Objetivos (até {{ GOALS_MAX }}, opcional)</legend>
              <p class="mb-2 text-xs text-muted">
                A comunidade aparece como sugestão para quem estuda pra esses objetivos.
              </p>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="goal in PICKABLE_GOALS"
                  :key="goal.id"
                  type="button"
                  class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition"
                  :class="
                    form.goals.includes(goal.id)
                      ? 'border-accent bg-accent/10 text-text'
                      : 'border-border text-muted hover:border-accent/50'
                  "
                  :aria-pressed="form.goals.includes(goal.id)"
                  @click="toggleGoal(goal.id)"
                >
                  <i :class="['bi', goal.icon]" aria-hidden="true" /> {{ goal.label }}
                </button>
              </div>
            </fieldset>
            <div>
              <label for="community-rules" :class="label">Regras (opcional)</label>
              <textarea
                id="community-rules"
                v-model="form.rules"
                rows="3"
                :class="[field, 'resize-y']"
                placeholder="Uma por linha, até 5. Ex.: Cite a fonte de questões e materiais."
              />
            </div>
            <p class="text-xs text-muted">
              Você vira moderador. O plano define quantas comunidades a conta cria (Gratuito 1, Pro
              2, Apex 5); nome, descrição e regras passam pelo filtro de conteúdo.
            </p>
            <p v-if="error" class="text-sm text-danger" role="alert">
              <i class="bi bi-exclamation-circle" aria-hidden="true" /> {{ error }}
            </p>
          </div>

          <footer class="flex justify-end gap-2 border-t border-border px-5 py-3.5">
            <button
              type="button"
              class="cursor-pointer rounded-lg px-4 py-2 text-sm font-bold text-muted transition hover:bg-surface-2 hover:text-text"
              @click="open = false"
            >
              Cancelar
            </button>
            <button
              type="submit"
              class="primary-button compact"
              :disabled="!form.name.trim() || !form.description.trim() || submitting"
              :aria-busy="submitting"
            >
              {{ submitting ? 'Criando…' : 'Criar comunidade' }}
            </button>
          </footer>
        </form>
      </div>
    </Transition>
  </Teleport>
</template>
