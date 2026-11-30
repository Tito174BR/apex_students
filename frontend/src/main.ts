import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { setClosedBetaLockedHandler, setMfaHandler, setUpgradeHandler } from './lib/api'
import { UPGRADE_ERROR_REASONS } from './lib/upgradeCopy'
import { useAuthStore } from './stores/auth'
import { useUiStore } from './stores/ui'

const app = createApp(App)

app.use(createPinia())
app.use(router)
// O portão pode ser ligado com a sessão aberta: a próxima recusa da API troca para a tela de convite.
setClosedBetaLockedHandler(() => useAuthStore().markClosedBetaLocked())
// Sessão sem o segundo fator entra de novo (ADR-013); o app do aluno nunca obriga cadastrar fator.
setMfaHandler(() => {
  const auth = useAuthStore()
  auth.clearSession()
  auth.openLogin()
})

// Limite de corações ou de IA no plano gratuito: mostra o anúncio do plano pago, uma vez por visita
// (repetir a cada tentativa bloqueada vira insistência; depois só vale a mensagem normal da tela).
let upgradeShown = false
setUpgradeHandler((code) => {
  const reason = UPGRADE_ERROR_REASONS[code]
  if (!reason || upgradeShown || useAuthStore().plan !== 'free') return
  upgradeShown = true
  useUiStore().openUpgrade(reason)
})

app.mount('#app')

// Web Vitals reais (BR-ADMIN-008): carregadas depois que a página abriu, fora do bundle de entrada.
addEventListener(
  'load',
  () => void import('./lib/webVitals').then(({ reportWebVitals }) => reportWebVitals()),
  { once: true },
)
