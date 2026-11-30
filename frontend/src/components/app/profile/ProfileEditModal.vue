<script setup lang="ts">
// Edição do perfil público. A validação e a normalização (limites, links só
// http(s)) são do backend (core/social/public-profile.ts); o modal só mostra
// os erros que ele devolve.
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { api } from '@/lib/api'
import { PROFILE_COVERS } from '@/lib/profileCovers'
import { getInitials } from '@/lib/avatar'
import ImagePickerButton from '@/components/app/ImagePickerButton.vue'
import type { ProfileField, ProfileVisibility, PublicProfile } from '@/types/api'

type ProfileImages = { avatarUrl: string | null; coverUrl: string | null }

const props = defineProps<{
  open: boolean
  profile: PublicProfile
  images: ProfileImages
  name: string
}>()
const emit = defineEmits<{ close: []; saved: [profile: PublicProfile, images: ProfileImages] }>()

// Foto e capa enviadas: aplicadas junto com o resto ao salvar. A capa enviada
// tem prioridade; escolher uma capa pronta descarta a imagem.
const avatarImage = ref<string | null>(null)
const coverImage = ref<string | null>(null)

function pickPreset(id: PublicProfile['cover']): void {
  form.cover = id
  coverImage.value = null
}

const HEADLINE_MAX = 80
const BIO_MAX = 300
const MAX_LINKS = 4

const VISIBILITY: { id: ProfileVisibility; label: string; hint: string; icon: string }[] = [
  {
    id: 'public',
    label: 'Público',
    hint: 'Qualquer pessoa com o link vê seu perfil.',
    icon: 'bi-globe2',
  },
  {
    id: 'followers',
    label: 'Seguidores',
    hint: 'Só quem você aprovar (quando seguir existir).',
    icon: 'bi-people',
  },
  { id: 'private', label: 'Privado', hint: 'Só você vê o seu perfil.', icon: 'bi-lock' },
]

const form = reactive<PublicProfile>({
  headline: '',
  bio: '',
  links: [],
  visibility: 'public',
  cover: 'theme',
})
const errors = ref<Partial<Record<ProfileField, string>>>({})
const saving = ref(false)
const failed = ref(false)

// Recarrega o formulário a cada abertura (descarta edição não salva).
watch(
  () => props.open,
  (open) => {
    if (!open) return
    // Cópia profunda via JSON: o perfil vem de um store reativo (Proxy), que
    // structuredClone não aceita.
    Object.assign(form, JSON.parse(JSON.stringify(props.profile)) as PublicProfile)
    if (!form.links.length) form.links.push({ label: '', url: '' })
    errors.value = {}
    failed.value = false
    avatarImage.value = props.images.avatarUrl
    coverImage.value = props.images.coverUrl
  },
  { immediate: true },
)

function onEscape(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('close')
}
watch(
  () => props.open,
  (open) => {
    if (open) window.addEventListener('keydown', onEscape)
    else window.removeEventListener('keydown', onEscape)
  },
)
onBeforeUnmount(() => window.removeEventListener('keydown', onEscape))

const canAddLink = computed(() => form.links.length < MAX_LINKS)

function addLink(): void {
  if (canAddLink.value) form.links.push({ label: '', url: '' })
}

function removeLink(index: number): void {
  form.links.splice(index, 1)
}

async function save(): Promise<void> {
  saving.value = true
  failed.value = false
  try {
    const result = await api.validateProfile({ ...form, links: form.links })
    if (result.ok) {
      emit('saved', result.profile, { avatarUrl: avatarImage.value, coverUrl: coverImage.value })
    } else {
      errors.value = result.errors
    }
  } catch {
    failed.value = true
  } finally {
    saving.value = false
  }
}

const field =
  'w-full rounded-xl border bg-bg px-3.5 py-2.5 text-sm text-text outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-3 focus:ring-accent/15'
const label = 'mb-1.5 block text-xs font-extrabold tracking-wide text-muted uppercase'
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
        class="fixed inset-0 z-[70] grid place-items-center bg-black/50 p-2 sm:p-4"
        @click.self="emit('close')"
      >
        <form
          class="flex max-h-[calc(100dvh-1rem)] w-full max-w-xl flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-2xl sm:max-h-[88dvh]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-profile-title"
          @submit.prevent="save"
        >
          <header
            class="flex items-center justify-between border-b border-border px-5 py-4 sm:px-6"
          >
            <h2 id="edit-profile-title" class="text-lg font-extrabold text-text">Editar perfil</h2>
            <button
              type="button"
              class="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
              aria-label="Fechar"
              @click="emit('close')"
            >
              <i class="bi bi-x-lg" aria-hidden="true" />
            </button>
          </header>

          <div class="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
            <!-- Foto -->
            <div>
              <p :class="label">Foto</p>
              <div class="flex items-center gap-4">
                <span
                  class="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-accent to-accent-3 text-lg font-extrabold text-on-accent"
                >
                  <img
                    v-if="avatarImage"
                    :src="avatarImage"
                    alt="Sua foto"
                    class="h-full w-full object-cover"
                  />
                  <template v-else>{{ getInitials(name) }}</template>
                </span>
                <ImagePickerButton
                  kind="avatar"
                  label="Trocar foto"
                  class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-bold text-text transition hover:border-accent/50"
                  @picked="(url) => (avatarImage = url)"
                >
                  <i class="bi bi-camera" aria-hidden="true" /> Trocar foto
                </ImagePickerButton>
                <button
                  v-if="avatarImage"
                  type="button"
                  class="cursor-pointer text-sm font-bold text-muted hover:text-danger"
                  @click="avatarImage = null"
                >
                  Remover
                </button>
              </div>
            </div>

            <!-- Capa -->
            <fieldset>
              <legend :class="label">Capa</legend>
              <div class="grid grid-cols-3 gap-2 sm:grid-cols-5">
                <ImagePickerButton
                  kind="cover"
                  label="Enviar imagem de capa"
                  class="group flex cursor-pointer flex-col gap-1.5 text-left"
                  @picked="(url) => (coverImage = url)"
                >
                  <span
                    class="grid h-12 w-full place-items-center rounded-lg border-2 bg-cover bg-center transition"
                    :class="
                      coverImage
                        ? 'border-accent ring-3 ring-accent/20'
                        : 'border-dashed border-border text-muted group-hover:border-accent/50'
                    "
                    :style="coverImage ? { backgroundImage: `url(&quot;${coverImage}&quot;)` } : {}"
                  >
                    <i v-if="!coverImage" class="bi bi-image" aria-hidden="true" />
                  </span>
                  <span
                    class="text-[length:calc(11px*var(--font-scale,1))] font-bold"
                    :class="coverImage ? 'text-accent' : 'text-muted'"
                    >{{ coverImage ? 'Sua imagem' : 'Enviar…' }}</span
                  >
                </ImagePickerButton>
                <button
                  v-for="cover in PROFILE_COVERS"
                  :key="cover.id"
                  type="button"
                  class="group flex cursor-pointer flex-col gap-1.5 text-left"
                  :aria-pressed="!coverImage && form.cover === cover.id"
                  @click="pickPreset(cover.id)"
                >
                  <span
                    class="block h-12 w-full rounded-lg border-2 transition"
                    :class="
                      !coverImage && form.cover === cover.id
                        ? 'border-accent ring-3 ring-accent/20'
                        : 'border-border group-hover:border-accent/50'
                    "
                    :style="cover.style"
                  />
                  <span
                    class="text-[length:calc(11px*var(--font-scale,1))] font-bold"
                    :class="!coverImage && form.cover === cover.id ? 'text-accent' : 'text-muted'"
                    >{{ cover.label }}</span
                  >
                </button>
              </div>
              <p v-if="errors.cover" class="mt-1.5 text-xs text-danger">{{ errors.cover }}</p>
            </fieldset>

            <!-- Título -->
            <div>
              <label for="profile-headline" :class="label">Título</label>
              <input
                id="profile-headline"
                v-model="form.headline"
                :maxlength="HEADLINE_MAX + 20"
                :class="[field, errors.headline ? 'border-danger' : 'border-border']"
                placeholder="Ex: Vestibulanda de Medicina · ENEM 2026"
              />
              <p class="mt-1 flex justify-between text-xs text-muted">
                <span class="text-danger">{{ errors.headline }}</span>
                <span :class="{ 'text-danger': form.headline.length > HEADLINE_MAX }"
                  >{{ form.headline.length }}/{{ HEADLINE_MAX }}</span
                >
              </p>
            </div>

            <!-- Bio -->
            <div>
              <label for="profile-bio" :class="label">Sobre</label>
              <textarea
                id="profile-bio"
                v-model="form.bio"
                rows="4"
                :class="[field, 'resize-y', errors.bio ? 'border-danger' : 'border-border']"
                placeholder="Conte o que você estuda, seus objetivos e o que te motiva."
              />
              <p class="mt-1 flex justify-between text-xs text-muted">
                <span class="text-danger">{{ errors.bio }}</span>
                <span :class="{ 'text-danger': form.bio.length > BIO_MAX }"
                  >{{ form.bio.length }}/{{ BIO_MAX }}</span
                >
              </p>
            </div>

            <!-- Links -->
            <fieldset>
              <legend :class="label">Links</legend>
              <ul class="space-y-2">
                <li v-for="(link, index) in form.links" :key="index" class="flex gap-2">
                  <input
                    v-model="link.label"
                    :aria-label="`Nome do link ${index + 1}`"
                    placeholder="GitHub"
                    class="w-28 shrink-0 sm:w-36"
                    :class="[field, 'border-border']"
                  />
                  <input
                    v-model="link.url"
                    :aria-label="`Endereço do link ${index + 1}`"
                    placeholder="github.com/seu-usuario"
                    inputmode="url"
                    class="min-w-0 flex-1"
                    :class="[field, 'border-border']"
                  />
                  <button
                    type="button"
                    class="grid w-10 shrink-0 cursor-pointer place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-danger"
                    :aria-label="`Remover link ${index + 1}`"
                    @click="removeLink(index)"
                  >
                    <i class="bi bi-trash3" aria-hidden="true" />
                  </button>
                </li>
              </ul>
              <button
                v-if="canAddLink"
                type="button"
                class="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold text-accent hover:bg-accent/10"
                @click="addLink"
              >
                <i class="bi bi-plus-lg" aria-hidden="true" /> Adicionar link
              </button>
              <p v-if="errors.links" class="mt-1.5 text-xs text-danger">{{ errors.links }}</p>
            </fieldset>

            <!-- Visibilidade -->
            <fieldset>
              <legend :class="label">Quem pode ver</legend>
              <div class="grid gap-2 sm:grid-cols-3" role="radiogroup">
                <button
                  v-for="option in VISIBILITY"
                  :key="option.id"
                  type="button"
                  role="radio"
                  :aria-checked="form.visibility === option.id"
                  class="flex cursor-pointer flex-col gap-1 rounded-xl border p-3 text-left transition"
                  :class="
                    form.visibility === option.id
                      ? 'border-accent bg-accent/10'
                      : 'border-border hover:border-accent/40'
                  "
                  @click="form.visibility = option.id"
                >
                  <span
                    class="flex items-center gap-2 text-sm font-bold"
                    :class="form.visibility === option.id ? 'text-accent' : 'text-text'"
                  >
                    <i :class="['bi', option.icon]" aria-hidden="true" /> {{ option.label }}
                  </span>
                  <span
                    class="text-[length:calc(11px*var(--font-scale,1))] leading-snug text-muted"
                    >{{ option.hint }}</span
                  >
                </button>
              </div>
              <p v-if="errors.visibility" class="mt-1.5 text-xs text-danger">
                {{ errors.visibility }}
              </p>
            </fieldset>
          </div>

          <footer
            class="flex items-center justify-end gap-2 border-t border-border px-5 py-4 sm:px-6"
          >
            <p v-if="failed" class="mr-auto text-xs text-danger" role="alert">
              <i class="bi bi-exclamation-circle" aria-hidden="true" /> Não foi possível salvar
              agora.
            </p>
            <button
              type="button"
              class="cursor-pointer rounded-lg px-4 py-2.5 text-sm font-bold text-muted hover:text-text"
              @click="emit('close')"
            >
              Cancelar
            </button>
            <button type="submit" class="primary-button compact" :disabled="saving">
              {{ saving ? 'Salvando…' : 'Salvar' }}
            </button>
          </footer>
        </form>
      </div>
    </Transition>
  </Teleport>
</template>
