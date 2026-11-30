<script setup lang="ts">
// Formulário público de contato (BR-SUPPORT-001): sem login, para que quem está
// suspenso também consiga falar com a equipe. A validação final é do servidor.
import { computed, ref } from 'vue'
import { ApiError, api, type SupportCategory } from '@/lib/api'
import { SUPPORT_CATEGORIES } from '@/lib/help'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ initialCategory?: SupportCategory }>()

const auth = useAuthStore()
const name = ref(auth.user?.name ?? '')
const email = ref(auth.user?.email ?? '')
const category = ref<SupportCategory>(props.initialCategory ?? 'conta')
const subject = ref('')
const message = ref('')
// Armadilha para robôs: pessoas não veem nem preenchem este campo.
const website = ref('')
const sending = ref(false)
const error = ref('')
const protocol = ref('')

const MESSAGE_MAX = 4000
const valid = computed(
  () =>
    name.value.trim().length >= 2 &&
    /^\S+@\S+\.\S+$/.test(email.value.trim()) &&
    subject.value.trim().length >= 3 &&
    message.value.trim().length >= 10 &&
    message.value.length <= MESSAGE_MAX,
)

async function submit(): Promise<void> {
  if (!valid.value || sending.value) return
  sending.value = true
  error.value = ''
  try {
    const result = await api.openSupportTicket({
      name: name.value,
      email: email.value,
      category: category.value,
      subject: subject.value,
      message: message.value,
      website: website.value,
    })
    protocol.value = result.protocol
  } catch (failure) {
    error.value =
      failure instanceof ApiError && failure.status < 500
        ? failure.message
        : 'Não foi possível enviar agora. Tente de novo em instantes ou escreva por e-mail.'
  } finally {
    sending.value = false
  }
}

function again(): void {
  protocol.value = ''
  subject.value = ''
  message.value = ''
}
</script>

<template>
  <div class="contact-form" data-testid="contact-form">
    <div v-if="protocol" class="contact-done" role="status" data-testid="contact-done">
      <i class="bi bi-check2-circle" aria-hidden="true" />
      <h3>Recebemos seu pedido.</h3>
      <p>
        Protocolo <strong data-testid="contact-protocol">{{ protocol }}</strong
        >. A resposta chega por e-mail, em <strong>{{ email }}</strong
        >.
      </p>
      <button type="button" class="secondary-button" @click="again">Enviar outro pedido</button>
    </div>

    <form v-else @submit.prevent="submit">
      <div class="row">
        <label>
          Seu nome
          <input v-model="name" type="text" autocomplete="name" maxlength="80" required />
        </label>
        <label>
          E-mail para a resposta
          <input v-model="email" type="email" autocomplete="email" maxlength="254" required />
        </label>
      </div>
      <div class="row">
        <label>
          Assunto
          <select v-model="category">
            <option v-for="item in SUPPORT_CATEGORIES" :key="item.id" :value="item.id">
              {{ item.label }}
            </option>
          </select>
        </label>
        <label>
          Título
          <input v-model="subject" type="text" maxlength="120" required />
        </label>
      </div>
      <label>
        Mensagem
        <textarea v-model="message" rows="6" :maxlength="MESSAGE_MAX" required />
        <small>{{ message.length }}/{{ MESSAGE_MAX }}</small>
      </label>
      <label class="trap" aria-hidden="true">
        Site
        <input v-model="website" type="text" tabindex="-1" autocomplete="off" />
      </label>
      <p v-if="error" class="error" role="alert" data-testid="contact-error">{{ error }}</p>
      <button type="submit" class="primary-button" :disabled="!valid || sending">
        {{ sending ? 'Enviando…' : 'Enviar para a equipe' }}
      </button>
    </form>
  </div>
</template>

<style scoped>
.contact-form {
  padding: 28px;
  border: 1px solid var(--border);
  border-radius: 18px;
  background: var(--surface);
}

form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  color: var(--muted);
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 700;
}

input,
select,
textarea {
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-weight: 400;
}

textarea {
  resize: vertical;
}

small {
  align-self: flex-end;
  font-weight: 400;
}

.trap {
  position: absolute;
  left: -10000px;
  width: 1px;
  height: 1px;
  overflow: hidden;
}

.error {
  color: var(--danger, #ef4444);
  font-size: calc(14px * var(--font-scale, 1));
}

form .primary-button {
  align-self: flex-start;
}

.contact-done {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
}

.contact-done i {
  color: var(--accent);
  font-size: calc(30px * var(--font-scale, 1));
}

.contact-done h3 {
  font-size: calc(22px * var(--font-scale, 1));
}

.contact-done p {
  color: var(--muted);
  line-height: 1.6;
}

@media (max-width: 720px) {
  .row {
    grid-template-columns: 1fr;
  }
}
</style>
