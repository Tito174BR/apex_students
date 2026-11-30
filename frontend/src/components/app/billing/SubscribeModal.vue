<script setup lang="ts">
// Assinar Pro/Apex. PIX mostra o QR Code oficial; cartão é digitado aqui,
// cifrado no navegador (só a Aurora Payments abre) e cobrado ao clicar em
// pagar — nada é criado antes disso. O plano só muda quando o backend
// confirma o pagamento com a Aurora Payments.
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { api, ApiError, type PaidPlan, type PaymentMethod, type PlanDefinition } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'
import { useBillingStore } from '@/stores/billing'
import { useUiStore } from '@/stores/ui'
import {
  cardBrand,
  digits,
  lookupCep,
  lookupCnpj,
  luhn,
  hideCardMiddle,
  maskCardNumber,
  maskCep,
  maskCpfCnpj,
  maskPhone,
} from '@/lib/brFormat'
import { encryptCard } from '@/lib/cardCrypto'

const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ plan: PlanDefinition | null }>()
const billing = useBillingStore()
const ui = useUiStore()

const form = reactive({
  method: 'PIX' as PaymentMethod,
  cpfCnpj: '',
  mobilePhone: '',
  postalCode: '',
  address: '',
  addressNumber: '',
  province: '',
})
// Fora do `form` para nunca ir junto ao backend em claro; limpo após cada tentativa.
const card = reactive({ number: '', holderName: '', month: '', year: '', ccv: '' })
const BRAND_LABELS = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  elo: 'Elo',
  amex: 'Amex',
  hipercard: 'Hipercard',
  diners: 'Diners',
  discover: 'Discover',
  jcb: 'JCB',
} as const
const brand = computed(() => cardBrand(card.number))
// Fora do foco o campo mostra só os 4 primeiros e os 4 últimos dígitos.
const numberFocused = ref(false)
const cardPending = ref(false)
const paying = ref(false)
const error = ref('')
const copied = ref(false)
const checking = ref(false)
const cpfInput = ref<HTMLInputElement | null>(null)
const company = ref('')
const cepStatus = ref<'' | 'loading' | 'missing'>('')

watch(
  () => form.cpfCnpj,
  async (v) => {
    form.cpfCnpj = maskCpfCnpj(v)
    const cnpj = digits(v)
    if (cnpj.length !== 14) return (company.value = '')
    const found = await lookupCnpj(cnpj)
    if (digits(form.cpfCnpj) !== cnpj || !found) return // mudou durante a busca, ou sem dados
    company.value = found.name
    // Só completa o que o aluno ainda não digitou; o CEP dispara a busca de endereço.
    if (!form.mobilePhone && found.phone) form.mobilePhone = found.phone
    if (!form.addressNumber && found.number) form.addressNumber = found.number
    if (!form.postalCode && found.postalCode) form.postalCode = found.postalCode
    if (!form.address && found.street) form.address = found.street
    if (!form.province && found.neighborhood) form.province = found.neighborhood
  },
)
watch(
  () => form.mobilePhone,
  (v) => (form.mobilePhone = maskPhone(v)),
)
/** Mascara sem jogar o cursor para o fim: senão, corrigir um dígito no meio embaralha o número. */
function onCardNumberInput(event: Event): void {
  const el = event.target as HTMLInputElement
  const digitsBeforeCaret = digits(el.value.slice(0, el.selectionStart ?? el.value.length)).length
  card.number = el.value = maskCardNumber(el.value)
  if (document.activeElement !== el) return
  let caret = 0
  for (let seen = 0; caret < el.value.length && seen < digitsBeforeCaret; caret++)
    if (/\d/.test(el.value.charAt(caret))) seen++
  el.setSelectionRange(caret, caret)
}
watch(
  () => [card.month, card.year, card.ccv],
  () => {
    card.month = digits(card.month).slice(0, 2)
    card.year = digits(card.year).slice(0, 4)
    card.ccv = digits(card.ccv).slice(0, 4)
  },
)
watch(
  () => form.postalCode,
  async (v) => {
    form.postalCode = maskCep(v)
    const cep = digits(v)
    if (cep.length !== 8) return (cepStatus.value = '')
    cepStatus.value = 'loading'
    const found = await lookupCep(cep)
    if (digits(form.postalCode) !== cep) return // o aluno mudou o CEP durante a busca
    cepStatus.value = found ? '' : 'missing'
    if (found?.street) form.address = found.street
    if (found?.neighborhood) form.province = found.neighborhood
  },
)

const price = computed(() =>
  props.plan?.priceCents
    ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
        props.plan.priceCents / 100,
      )
    : '',
)
/** Etapa do QR: já existe cobrança PIX deste plano esperando pagamento. */
const showingPix = computed(
  () =>
    billing.pix !== null &&
    billing.awaitingPayment &&
    billing.subscription?.plan === props.plan?.id &&
    billing.subscription?.method === 'PIX',
)

const METHODS: { id: PaymentMethod; label: string; hint: string; icon: string }[] = [
  {
    id: 'PIX',
    label: 'PIX',
    hint: 'QR Code mensal, liberação após a confirmação.',
    icon: 'bi-qr-code',
  },
  {
    id: 'CREDIT_CARD',
    label: 'Cartão de crédito',
    hint: 'Pague aqui mesmo; renova todo mês no cartão.',
    icon: 'bi-credit-card',
  },
]

function clearCard(): void {
  Object.assign(card, { number: '', holderName: '', month: '', year: '', ccv: '' })
}

/** Checagem de UX; quem valida de fato é a Aurora Payments e a operadora. */
function cardProblem(): string {
  const now = new Date()
  const month = Number(card.month)
  const year = card.year.length === 2 ? 2000 + Number(card.year) : Number(card.year)
  if (!luhn(card.number)) return 'Confira o número do cartão.'
  if (!card.holderName.trim()) return 'Informe o nome impresso no cartão.'
  if (month < 1 || month > 12 || ![2, 4].includes(card.year.length)) return 'Confira a validade.'
  if (year < now.getFullYear() || (year === now.getFullYear() && month < now.getMonth() + 1))
    return 'Este cartão está vencido.'
  if (card.ccv.length !== (brand.value === 'amex' ? 4 : 3)) return 'Confira o CVV.'
  return ''
}

async function submit(): Promise<void> {
  if (!props.plan || props.plan.id === 'free' || paying.value) return
  error.value = ''
  const isCard = form.method === 'CREDIT_CARD'
  const base = {
    plan: props.plan.id as PaidPlan,
    method: form.method,
    cpfCnpj: digits(form.cpfCnpj),
  }
  if (!isCard) {
    const result = await billing.subscribe(base)
    if (!result.ok) return void (error.value = result.error)
    if (!billing.pix) {
      const pix = await billing.loadPix()
      if (!pix.ok) error.value = pix.error
    }
    return
  }

  const problem = cardProblem()
  const accountId = useAuthStore().user?.id
  if (problem || !accountId) return void (error.value = problem || 'Entre na sua conta de novo.')
  paying.value = true
  const holderName = card.holderName.trim()
  try {
    const encryptedCard = await encryptCard(await api.getCardEncryptionKey(), accountId, {
      holderName,
      number: digits(card.number),
      expiryMonth: card.month.padStart(2, '0'),
      expiryYear: card.year,
      ccv: card.ccv,
    }).catch((e: unknown) => {
      throw e instanceof ApiError ? e : new Error('Seu navegador não conseguiu proteger o cartão.')
    })
    clearCard()
    const result = await billing.subscribe({
      ...base,
      holderName,
      mobilePhone: digits(form.mobilePhone),
      postalCode: digits(form.postalCode),
      address: form.address,
      addressNumber: form.addressNumber,
      province: form.province,
      encryptedCard,
    })
    if (!result.ok) return void (error.value = result.error)
    if (billing.subscription?.hasAccess) {
      open.value = false
      ui.toast(`Plano ${props.plan.name} liberado`)
      return
    }
    cardPending.value = true
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Não foi possível concluir o pagamento.'
  } finally {
    clearCard()
    paying.value = false
  }
}

/** "Já paguei": o backend reconcilia com a Asaas e devolve o plano da conta. */
async function checkPayment(): Promise<void> {
  checking.value = true
  await billing.load()
  checking.value = false
  if (billing.subscription?.hasAccess) {
    open.value = false
    ui.toast(`Plano ${props.plan?.name ?? ''} liberado`)
    return
  }
  // Consulta falhou: o estado em memória é antigo e não prova que o pagamento não caiu.
  error.value =
    billing.status === 'error' || billing.syncFailed
      ? 'Não conseguimos consultar o pagamento agora. Tente de novo em instantes.'
      : 'O pagamento ainda não foi confirmado. Pode levar alguns instantes.'
}

async function copyPix(): Promise<void> {
  if (!billing.pix) return
  try {
    await navigator.clipboard.writeText(billing.pix.copyPaste)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    error.value = 'Não foi possível copiar. Selecione o código e copie manualmente.'
  }
}

function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape') open.value = false
}

watch(open, async (value) => {
  if (value) {
    error.value = ''
    copied.value = false
    cardPending.value = false
    window.addEventListener('keydown', onKey)
    await nextTick()
    cpfInput.value?.focus()
  } else {
    clearCard()
    window.removeEventListener('keydown', onKey)
  }
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <Transition name="modal-fade">
      <div v-if="open && plan" class="modal-backdrop" @click.self="open = false">
        <form
          class="subscribe-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="subscribe-title"
          @submit.prevent="submit"
        >
          <button type="button" class="modal-close" aria-label="Fechar" @click="open = false">
            <i class="bi bi-x-lg" aria-hidden="true" />
          </button>

          <header class="subscribe-head">
            <p class="subscribe-kicker">Assinatura mensal</p>
            <h2 id="subscribe-title">Assinar {{ plan.name }}</h2>
            <p v-if="price" class="subscribe-price">
              <strong>{{ price }}</strong
              >/mês · cancele quando quiser
            </p>
          </header>

          <!-- QR Code do PIX -->
          <div v-if="showingPix && billing.pix" class="subscribe-body subscribe-pix">
            <p>
              Escaneie o QR Code no app do seu banco. O plano é liberado assim que o pagamento for
              confirmado.
            </p>
            <img
              :src="`data:image/png;base64,${billing.pix.qrCodeBase64}`"
              alt="QR Code PIX da mensalidade"
              class="pix-qr"
            />
            <div class="field">
              <label for="pix-code">PIX copia e cola</label>
              <textarea
                id="pix-code"
                :value="billing.pix.copyPaste"
                readonly
                rows="3"
                @focus="($event.target as HTMLTextAreaElement).select()"
              />
            </div>
            <p v-if="error" role="alert" class="subscribe-error">{{ error }}</p>
            <div class="subscribe-actions">
              <button type="button" class="secondary-button compact" @click="copyPix">
                <i :class="['bi', copied ? 'bi-check2' : 'bi-clipboard']" aria-hidden="true" />
                {{ copied ? 'Copiado' : 'Copiar código' }}
              </button>
              <button
                type="button"
                class="primary-button compact"
                :disabled="checking"
                @click="checkPayment"
              >
                {{ checking ? 'Verificando…' : 'Já paguei' }}
              </button>
            </div>
          </div>

          <!-- Cartão enviado, operadora ainda analisando -->
          <div v-else-if="cardPending" class="subscribe-body subscribe-pix">
            <i class="bi bi-hourglass-split pending-icon" aria-hidden="true" />
            <p>
              Pagamento enviado. A operadora do cartão ainda está confirmando; o plano é liberado
              assim que ela aprovar.
            </p>
            <p v-if="error" role="alert" class="subscribe-error">{{ error }}</p>
            <div class="subscribe-actions">
              <button
                type="button"
                class="primary-button compact"
                :disabled="checking"
                @click="checkPayment"
              >
                {{ checking ? 'Verificando…' : 'Verificar pagamento' }}
              </button>
            </div>
          </div>

          <!-- Dados para assinar -->
          <template v-else>
            <div class="subscribe-body">
              <fieldset class="methods">
                <legend>Forma de pagamento</legend>
                <label
                  v-for="m in METHODS"
                  :key="m.id"
                  class="method"
                  :class="{ selected: form.method === m.id }"
                >
                  <input v-model="form.method" type="radio" name="method" :value="m.id" />
                  <i :class="['bi', m.icon]" aria-hidden="true" />
                  <span>
                    <strong>{{ m.label }}</strong>
                    <small>{{ m.hint }}</small>
                  </span>
                </label>
              </fieldset>

              <div class="field">
                <label for="sub-cpf">CPF ou CNPJ do pagador</label>
                <input
                  id="sub-cpf"
                  ref="cpfInput"
                  v-model="form.cpfCnpj"
                  inputmode="numeric"
                  autocomplete="off"
                  maxlength="18"
                  placeholder="000.000.000-00"
                />
                <small v-if="company" class="company" data-testid="cnpj-company">
                  <i class="bi bi-building-check" aria-hidden="true" /> {{ company }}
                </small>
                <small>
                  Exigido pelo emissor da cobrança. Vai direto ao serviço de pagamentos e não fica
                  salvo no Apex Student.
                </small>
              </div>

              <template v-if="form.method === 'CREDIT_CARD'">
                <div class="field-row">
                  <div class="field">
                    <label for="sub-phone">Celular</label>
                    <input
                      id="sub-phone"
                      v-model="form.mobilePhone"
                      inputmode="tel"
                      autocomplete="tel-national"
                      maxlength="15"
                      placeholder="(11) 98765-4321"
                    />
                  </div>
                  <div class="field">
                    <label for="sub-cep">CEP</label>
                    <input
                      id="sub-cep"
                      v-model="form.postalCode"
                      inputmode="numeric"
                      autocomplete="postal-code"
                      maxlength="9"
                      placeholder="00000-000"
                      aria-describedby="sub-cep-status"
                    />
                    <small id="sub-cep-status" aria-live="polite">
                      {{
                        cepStatus === 'loading'
                          ? 'Buscando endereço…'
                          : cepStatus === 'missing'
                            ? 'CEP não encontrado. Preencha o endereço.'
                            : ''
                      }}
                    </small>
                  </div>
                </div>
                <div class="field-row address">
                  <div class="field">
                    <label for="sub-address">Endereço</label>
                    <input
                      id="sub-address"
                      v-model="form.address"
                      autocomplete="address-line1"
                      maxlength="120"
                      placeholder="Rua, avenida…"
                    />
                  </div>
                  <div class="field">
                    <label for="sub-number">Número</label>
                    <input id="sub-number" v-model="form.addressNumber" maxlength="20" />
                  </div>
                </div>
                <div class="field">
                  <label for="sub-province">Bairro</label>
                  <input id="sub-province" v-model="form.province" maxlength="80" />
                </div>
                <div class="field">
                  <label for="sub-card-number">Número do cartão</label>
                  <div class="card-number">
                    <input
                      id="sub-card-number"
                      :value="numberFocused ? card.number : hideCardMiddle(card.number)"
                      inputmode="numeric"
                      autocomplete="cc-number"
                      @input="onCardNumberInput"
                      @focus="numberFocused = true"
                      @blur="numberFocused = false"
                      maxlength="23"
                      placeholder="0000 0000 0000 0000"
                    />
                    <span v-if="brand" class="brand-badge" data-testid="card-brand">
                      {{ BRAND_LABELS[brand] }}
                    </span>
                  </div>
                  <ul class="brands" aria-label="Bandeiras aceitas">
                    <li
                      v-for="(label, id) in BRAND_LABELS"
                      :key="id"
                      :class="{ active: brand === id }"
                    >
                      {{ label }}
                    </li>
                  </ul>
                </div>
                <div class="field">
                  <label for="sub-card-name">Nome impresso no cartão</label>
                  <input
                    id="sub-card-name"
                    v-model="card.holderName"
                    autocomplete="cc-name"
                    maxlength="100"
                    placeholder="Como aparece no cartão"
                  />
                </div>
                <div class="field-row card-meta">
                  <div class="field">
                    <label for="sub-card-month">Mês</label>
                    <input
                      id="sub-card-month"
                      v-model="card.month"
                      inputmode="numeric"
                      autocomplete="cc-exp-month"
                      maxlength="2"
                      placeholder="MM"
                    />
                  </div>
                  <div class="field">
                    <label for="sub-card-year">Ano</label>
                    <input
                      id="sub-card-year"
                      v-model="card.year"
                      inputmode="numeric"
                      autocomplete="cc-exp-year"
                      maxlength="4"
                      placeholder="AAAA"
                    />
                  </div>
                  <div class="field">
                    <label for="sub-card-ccv">CVV</label>
                    <input
                      id="sub-card-ccv"
                      v-model="card.ccv"
                      type="password"
                      inputmode="numeric"
                      autocomplete="cc-csc"
                      maxlength="4"
                      placeholder="•••"
                    />
                  </div>
                </div>
                <p class="subscribe-note">
                  <i class="bi bi-shield-lock" aria-hidden="true" />
                  O cartão é cifrado neste navegador e só o serviço de pagamentos consegue abrir. O
                  Apex Student não guarda número nem CVV. A cobrança só acontece ao clicar em pagar.
                </p>
              </template>

              <p v-if="error" role="alert" class="subscribe-error">{{ error }}</p>
            </div>

            <footer class="subscribe-actions subscribe-foot">
              <button type="button" class="secondary-button compact" @click="open = false">
                Voltar
              </button>
              <button
                type="submit"
                class="primary-button compact"
                :disabled="billing.submitting || paying"
              >
                {{
                  form.method === 'PIX'
                    ? billing.submitting
                      ? 'Preparando…'
                      : 'Gerar PIX'
                    : paying
                      ? 'Processando pagamento…'
                      : `Pagar ${price}`
                }}
              </button>
            </footer>
          </template>
        </form>
      </div>
    </Transition>
  </Teleport>
</template>

<!-- /planos é pública e não carrega o Tailwind: estilos próprios com os tokens de main.css. -->
<style scoped>
.subscribe-modal {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(520px, 100%);
  max-height: calc(100dvh - 48px);
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
  border-radius: 20px;
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 30px 100px rgba(0, 0, 0, 0.5);
}

.subscribe-head {
  padding: 26px 64px 18px 26px;
  border-bottom: 1px solid var(--border);
}

.subscribe-kicker {
  color: var(--accent);
  font-size: calc(10px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.subscribe-head h2 {
  margin-top: 6px;
  font-size: calc(24px * var(--font-scale, 1));
  letter-spacing: -0.03em;
}

.subscribe-price {
  margin-top: 6px;
  color: var(--muted);
  font-size: calc(13px * var(--font-scale, 1));
}

.subscribe-price strong {
  color: var(--text);
  font-size: calc(15px * var(--font-scale, 1));
}

.subscribe-body {
  display: grid;
  gap: 16px;
  min-height: 0;
  padding: 20px 26px;
  overflow-y: auto;
}

.methods {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin: 0;
  padding: 0;
  border: 0;
}

.methods legend,
.field label {
  display: block;
  margin-bottom: 8px;
  color: var(--muted);
  font-size: calc(11px * var(--font-scale, 1));
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.method {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface-2);
  cursor: pointer;
  transition:
    border-color 0.15s,
    background 0.15s;
}

.method:hover {
  border-color: color-mix(in srgb, var(--accent) 50%, var(--border));
}

.method.selected {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface-2));
}

.method:has(input:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.method input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.method > i {
  color: var(--accent);
  font-size: calc(20px * var(--font-scale, 1));
  line-height: 1;
}

.method strong {
  display: block;
  font-size: calc(14px * var(--font-scale, 1));
}

.method small {
  display: block;
  margin-top: 3px;
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
  line-height: 1.4;
}

.field input,
.field textarea {
  width: 100%;
  padding: 11px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--bg);
  color: var(--text);
  font: inherit;
  font-size: calc(14px * var(--font-scale, 1));
  outline: none;
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}

.field input:focus,
.field textarea:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent);
}

.field textarea {
  resize: none;
  font-family: ui-monospace, monospace;
  font-size: calc(12px * var(--font-scale, 1));
}

.field > small {
  display: block;
  margin-top: 6px;
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
  line-height: 1.45;
}

.field-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.field-row.address {
  grid-template-columns: minmax(0, 1fr) 7rem;
}

.subscribe-note {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--muted);
  font-size: calc(12px * var(--font-scale, 1));
}

.card-number {
  position: relative;
}

.card-number input {
  padding-right: 110px;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}

.brand-badge {
  position: absolute;
  top: 50%;
  right: 10px;
  padding: 3px 8px;
  border-radius: 6px;
  background: var(--accent);
  color: var(--bg);
  font-size: calc(11px * var(--font-scale, 1));
  font-weight: 800;
  transform: translateY(-50%);
}

.brands {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.brands li {
  padding: 2px 7px;
  border: 1px solid var(--border);
  border-radius: 6px;
  color: var(--muted);
  font-size: calc(11px * var(--font-scale, 1));
  font-weight: 700;
  transition:
    border-color 0.15s,
    color 0.15s;
}

.brands li.active {
  border-color: var(--accent);
  color: var(--text);
}

.field-row.card-meta {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.pending-icon {
  color: var(--accent);
  font-size: calc(36px * var(--font-scale, 1));
}

.field > small.company {
  color: var(--text);
  font-weight: 700;
}

.subscribe-error {
  color: var(--danger);
  font-size: calc(13px * var(--font-scale, 1));
  font-weight: 700;
}

.subscribe-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
}

.subscribe-foot {
  padding: 14px 26px;
  border-top: 1px solid var(--border);
}

.subscribe-pix {
  text-align: center;
}

.subscribe-pix > p {
  font-size: calc(14px * var(--font-scale, 1));
  line-height: 1.5;
}

.subscribe-pix .field {
  text-align: left;
}

.subscribe-pix .subscribe-actions {
  justify-content: center;
}

.pix-qr {
  width: 224px;
  height: 224px;
  margin: 0 auto;
  padding: 8px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: #fff;
}

@media (max-width: 560px) {
  .methods,
  .field-row,
  .field-row.address {
    grid-template-columns: 1fr;
  }

  .subscribe-head,
  .subscribe-body,
  .subscribe-foot {
    padding-inline: 18px;
  }
}
</style>
