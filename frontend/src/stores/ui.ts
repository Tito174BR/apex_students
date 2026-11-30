import { defineStore } from 'pinia'
import type { LegalDocumentId } from '@/lib/legal'
import type { UpgradeReason } from '@/lib/upgradeCopy'

let toastTimer: ReturnType<typeof setTimeout> | null = null

export const useUiStore = defineStore('ui', {
  state: () => ({
    mobileMenuOpen: false,
    isScrolled: false,
    // Configurações do dashboard abrem como modal, não como página.
    settingsOpen: false,
    // Aba aberta junto (ex.: 'seguranca' quando a conta precisa cadastrar o segundo fator).
    settingsTab: null as 'seguranca' | 'pagamentos' | null,
    // Termos/Privacidade abrem num modal global (cadastro, rodapé, banner).
    legalDocument: null as LegalDocumentId | null,
    // Modal de objetivo: criar um novo ou configurar um que veio do
    // onboarding sem plano (aí já chega com o id do objetivo).
    objectiveModal: null as { mode: 'new' } | { mode: 'configure'; objectiveId: string } | null,
    // Janela de feedback do beta (menu e Configurações).
    feedbackOpen: false,
    // Categoria e texto já preenchidos ao abrir (ex.: aviso de falha na trilha); `null` = em branco.
    feedbackDraft: null as {
      category: 'bug' | 'sugestao' | 'elogio' | 'outro'
      message: string
    } | null,
    // Tela cheia da sessão de estudo: o shell esconde o header e os avisos do topo.
    immersive: false,
    // Anúncio de plano pago (modal global do app); `null` = fechado.
    upgradeReason: null as UpgradeReason | null,
    // Tour inicial do app (AppTour.vue); também reaberto em Configurações.
    tourOpen: false,
    // O tour abre o menu lateral (☰) para explicar os itens dele.
    tourDrawer: false,
    // Aviso rápido no rodapé ("Link copiado", "Publicado").
    toastMessage: '',
  }),
  actions: {
    toggleMobileMenu(): void {
      this.mobileMenuOpen = !this.mobileMenuOpen
    },
    closeMobileMenu(): void {
      this.mobileMenuOpen = false
    },
    setScrolled(scrolled: boolean): void {
      this.isScrolled = scrolled
    },
    openSettings(tab: 'seguranca' | 'pagamentos' | null = null): void {
      this.settingsTab = tab
      this.settingsOpen = true
    },
    closeSettings(): void {
      this.settingsOpen = false
    },
    startTour(): void {
      this.tourOpen = true
    },
    closeTour(): void {
      this.tourOpen = false
      this.tourDrawer = false
    },
    openUpgrade(reason: UpgradeReason): void {
      this.upgradeReason = reason
    },
    closeUpgrade(): void {
      this.upgradeReason = null
    },
    openLegal(document: LegalDocumentId): void {
      this.legalDocument = document
    },
    closeLegal(): void {
      this.legalDocument = null
    },
    openFeedback(
      draft: { category: 'bug' | 'sugestao' | 'elogio' | 'outro'; message: string } | null = null,
    ): void {
      this.feedbackDraft = draft
      this.feedbackOpen = true
    },
    closeFeedback(): void {
      this.feedbackOpen = false
    },
    openNewObjective(): void {
      this.objectiveModal = { mode: 'new' }
    },
    openConfigureObjective(objectiveId: string): void {
      this.objectiveModal = { mode: 'configure', objectiveId }
    },
    closeObjectiveModal(): void {
      this.objectiveModal = null
    },
    toast(message: string): void {
      this.toastMessage = message
      if (toastTimer) clearTimeout(toastTimer)
      toastTimer = setTimeout(() => (this.toastMessage = ''), 4000)
    },
  },
})
