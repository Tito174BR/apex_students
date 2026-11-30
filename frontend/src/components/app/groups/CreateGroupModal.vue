<script setup lang="ts">
import ModalTitleIcon from '@/components/app/ModalTitleIcon.vue'
// Criar grupo de estudo: modal (tarefa curta). Ao criar, vai pra página do
// grupo. A validação final será do backend social.
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useGroupsStore, GROUP_DESCRIPTION_MAX, GROUP_NAME_MAX } from '@/stores/groups'
import { useOnboardingStore } from '@/stores/onboarding'
import { useUiStore } from '@/stores/ui'
import type { GroupPrivacy } from '@/types/social'

const open = defineModel<boolean>('open', { required: true })
/** Comunidade pré-selecionada (criado a partir da página dela). */
const props = defineProps<{ communityId?: string | null }>()
const groups = useGroupsStore()
const onboarding = useOnboardingStore()
const ui = useUiStore()
const router = useRouter()

const form = reactive({
  name: '',
  description: '',
  privacy: 'closed' as GroupPrivacy,
  topic: '',
  communityId: null as string | null,
})
const error = ref('')
const nameInput = ref<HTMLInputElement | null>(null)

const topicOptions = computed(() => [
  ...new Set([
    ...onboarding.objectives.map((o) => onboarding.objectiveLabel(o)),
    ...groups.communities.map((c) => c.name),
  ]),
])

const PRIVACY: { id: GroupPrivacy; label: string; hint: string; icon: string }[] = [
  {
    id: 'closed',
    label: 'Fechado',
    hint: 'Entra por convite ou com a sua aprovação. Recomendado.',
    icon: 'bi-lock',
  },
  { id: 'open', label: 'Aberto', hint: 'Qualquer pessoa pode entrar.', icon: 'bi-globe2' },
]

const submitting = ref(false)

async function submit(): Promise<void> {
  if (submitting.value) return
  submitting.value = true
  const result = await groups.createGroup(form)
  submitting.value = false
  if (!result.ok) {
    error.value = result.error
    return
  }
  open.value = false
  ui.toast('Grupo criado')
  void router.push(`/grupos/${result.group.id}`)
}

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') open.value = false
}

watch(open, async (value) => {
  if (value) {
    Object.assign(form, {
      name: '',
      description: '',
      privacy: 'closed',
      topic: '',
      communityId: props.communityId ?? null,
    })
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

// Fechado (recomendado) na cor de progresso; aberto na de destaque.
const PRIVACY_TONE: Record<GroupPrivacy, { selected: string; icon: string }> = {
  closed: { selected: 'border-grow bg-grow/10', icon: 'text-grow' },
  open: { selected: 'border-pop bg-pop/15', icon: 'text-pop-2' },
}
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
          aria-labelledby="create-group-title"
          @submit.prevent="submit"
        >
          <header class="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <h2
              id="create-group-title"
              class="flex items-center gap-2.5 text-base font-extrabold text-text"
            >
              <ModalTitleIcon icon="bi-people-fill" tone="grow" />
              Novo grupo de estudo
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
              <label for="group-name" :class="label">Nome</label>
              <input
                id="group-name"
                ref="nameInput"
                v-model="form.name"
                :maxlength="GROUP_NAME_MAX"
                :class="field"
                placeholder="Ex.: Revisão de Biologia — sábados"
              />
            </div>
            <div>
              <label for="group-description" :class="label">Descrição (opcional)</label>
              <textarea
                id="group-description"
                v-model="form.description"
                rows="3"
                :maxlength="GROUP_DESCRIPTION_MAX"
                :class="[field, 'resize-y']"
                placeholder="Pra quem é, o que vocês vão estudar e como (horários, combinados)."
              />
              <p class="mt-1 text-right text-xs text-muted tabular-nums">
                {{ form.description.length }}/{{ GROUP_DESCRIPTION_MAX }}
              </p>
            </div>
            <div>
              <label for="group-community" :class="label">Comunidade (opcional)</label>
              <select id="group-community" v-model="form.communityId" :class="field">
                <option :value="null">Nenhuma — grupo independente</option>
                <option v-for="c in groups.myCommunities" :key="c.id" :value="c.id">
                  {{ c.name }}
                </option>
              </select>
              <p class="mt-1 text-xs text-muted">
                O grupo aparece na aba "Grupos" da comunidade. Só comunidades de que você participa.
              </p>
            </div>
            <div>
              <label for="group-topic" :class="label">Foco (opcional)</label>
              <input
                id="group-topic"
                v-model="form.topic"
                list="group-topics"
                maxlength="60"
                :class="field"
                placeholder="Ex.: ENEM, Técnico em Informática"
              />
              <datalist id="group-topics">
                <option v-for="topic in topicOptions" :key="topic" :value="topic" />
              </datalist>
            </div>
            <fieldset>
              <legend :class="label">Quem pode entrar</legend>
              <div class="grid gap-2 sm:grid-cols-2">
                <label
                  v-for="option in PRIVACY"
                  :key="option.id"
                  class="flex cursor-pointer gap-3 rounded-xl border p-3 transition focus-within:ring-3 focus-within:ring-accent/25"
                  :class="
                    form.privacy === option.id
                      ? PRIVACY_TONE[option.id].selected
                      : 'border-border hover:border-accent/50'
                  "
                >
                  <input
                    v-model="form.privacy"
                    type="radio"
                    name="group-privacy"
                    class="sr-only"
                    :value="option.id"
                  />
                  <i
                    :class="['bi mt-0.5', option.icon, PRIVACY_TONE[option.id].icon]"
                    aria-hidden="true"
                  />
                  <span>
                    <span class="block text-sm font-bold text-text">{{ option.label }}</span>
                    <span class="block text-xs text-muted">{{ option.hint }}</span>
                  </span>
                </label>
              </div>
            </fieldset>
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
            <button type="submit" class="primary-button compact" :disabled="!form.name.trim()">
              Criar grupo
            </button>
          </footer>
        </form>
      </div>
    </Transition>
  </Teleport>
</template>
