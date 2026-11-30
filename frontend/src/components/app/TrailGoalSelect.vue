<script setup lang="ts">
// Seletor de objetivo da trilha. Trocar aqui troca o ambiente ativo (o mesmo
// da sidebar/drawer), então paleta, painel e trilha andam juntos.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useOnboardingStore, goalIcon, goalLabel, type Objective } from '@/stores/onboarding'
import { useUiStore } from '@/stores/ui'

const onboarding = useOnboardingStore()
const ui = useUiStore()
const open = ref(false)
const confirmingId = ref<string | null>(null)
const root = ref<HTMLElement | null>(null)

function detailOf(objective: Objective, index: number): string {
  if (!objective.configured) return 'A configurar'
  const type = goalLabel(objective.goal)
  const label = onboarding.objectiveLabel(objective)
  const detail = label !== type ? type : 'Sem curso/foco definido'
  return index === 0 ? `${detail} · principal` : detail
}

function select(id: string): void {
  onboarding.setActiveObjective(id)
  open.value = false
}

function newObjective(): void {
  open.value = false
  ui.openNewObjective()
}

function remove(id: string): void {
  onboarding.removeObjective(id)
  confirmingId.value = null
}

function onOutsideClick(event: MouseEvent): void {
  if (root.value && !root.value.contains(event.target as Node)) {
    open.value = false
    confirmingId.value = null
  }
}

onMounted(() => window.addEventListener('click', onOutsideClick))
onBeforeUnmount(() => window.removeEventListener('click', onOutsideClick))
</script>

<template>
  <div ref="root" class="relative" @keydown.esc="open = false">
    <button
      type="button"
      class="flex w-full min-w-[280px] cursor-pointer items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-left shadow-sm transition hover:border-accent/50 sm:w-auto"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="open = !open"
    >
      <span
        class="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent/12 text-accent"
        aria-hidden="true"
      >
        <i :class="['bi', goalIcon(onboarding.currentObjective?.goal)]" />
      </span>
      <span class="min-w-0 flex-1">
        <span
          class="block text-[length:calc(10px*var(--font-scale,1))] font-extrabold tracking-wide text-muted uppercase"
          >Objetivo</span
        >
        <span class="block max-w-[260px] truncate text-sm font-extrabold text-text">{{
          onboarding.objectiveLabel(onboarding.currentObjective)
        }}</span>
      </span>
      <i
        class="bi bi-chevron-down text-xs text-muted transition-transform"
        :class="{ 'rotate-180': open }"
        aria-hidden="true"
      />
    </button>

    <Transition
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="scale-95 opacity-0"
      leave-active-class="transition duration-100 ease-in"
      leave-to-class="scale-95 opacity-0"
    >
      <div
        v-if="open"
        class="absolute right-0 z-30 mt-2 w-full min-w-[320px] origin-top-right rounded-xl border border-border bg-surface p-1.5 shadow-xl"
      >
        <ul role="listbox" aria-label="Objetivos">
          <li
            v-for="(objective, index) in onboarding.objectives"
            :key="objective.id"
            class="group relative"
          >
            <div
              v-if="confirmingId === objective.id"
              class="flex items-center gap-2 rounded-lg border border-danger/40 bg-danger/10 px-2.5 py-2"
              role="alert"
            >
              <span class="min-w-0 flex-1 truncate text-xs font-bold text-text"
                >Remover “{{ onboarding.objectiveLabel(objective) }}”?</span
              >
              <button
                type="button"
                class="cursor-pointer rounded-md bg-danger px-2 py-1 text-[length:calc(11px*var(--font-scale,1))] font-bold text-white"
                @click="remove(objective.id)"
              >
                Remover
              </button>
              <button
                type="button"
                class="cursor-pointer px-1 text-[length:calc(11px*var(--font-scale,1))] font-bold text-muted hover:text-text"
                @click="confirmingId = null"
              >
                Cancelar
              </button>
            </div>
            <template v-else>
              <button
                type="button"
                role="option"
                :aria-selected="onboarding.currentObjective?.id === objective.id"
                class="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 pr-10 text-left transition hover:bg-surface-2"
                :class="{ 'bg-accent/8': onboarding.currentObjective?.id === objective.id }"
                @click="select(objective.id)"
              >
                <i
                  :class="[
                    'bi text-base',
                    goalIcon(objective.goal),
                    onboarding.currentObjective?.id === objective.id ? 'text-accent' : 'text-muted',
                  ]"
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1">
                  <span
                    class="block truncate text-sm font-bold"
                    :class="
                      onboarding.currentObjective?.id === objective.id ? 'text-accent' : 'text-text'
                    "
                    >{{ onboarding.objectiveLabel(objective) }}</span
                  >
                  <span
                    class="block truncate text-[length:calc(11px*var(--font-scale,1))] text-muted"
                    >{{ detailOf(objective, index) }}</span
                  >
                </span>
                <i
                  v-if="onboarding.currentObjective?.id === objective.id"
                  class="bi bi-check-lg text-accent"
                  aria-hidden="true"
                />
              </button>
              <!-- O principal (plano do onboarding) não pode ser removido. -->
              <button
                v-if="index > 0"
                type="button"
                class="absolute top-1/2 right-1.5 grid h-7 w-7 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-muted opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-surface hover:text-danger [@media(hover:none)]:opacity-100"
                :aria-label="`Remover ${onboarding.objectiveLabel(objective)}`"
                title="Remover objetivo"
                @click.stop="confirmingId = objective.id"
              >
                <i class="bi bi-trash3 text-xs" aria-hidden="true" />
              </button>
            </template>
          </li>
        </ul>
        <div class="mt-1 border-t border-border pt-1">
          <button
            type="button"
            class="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm font-bold text-accent transition hover:bg-accent/10"
            @click="newObjective"
          >
            <i class="bi bi-plus-lg" aria-hidden="true" /> Novo objetivo
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>
