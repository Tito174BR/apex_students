import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { createBuildWatcher, entryScript } from '@/lib/buildUpdate'

declare module 'vue-router' {
  interface RouteMeta {
    layout?: 'minimal' | 'app'
    /** Página controla a própria largura/padding (ex.: painel com sidebar fixa). */
    wide?: boolean
    /** Título e descrição das páginas públicas (aplicados em router.afterEach). */
    title?: string
    description?: string
  }
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior(to, from) {
    // Abrir/fechar uma publicação em modal (?post=id) não mexe na rolagem.
    if (to.path === from.path && (to.query.post || from.query.post)) return false
    if (to.hash) return { el: to.hash, top: 96, behavior: 'smooth' }
    return { top: 0 }
  },
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
      meta: {
        title: 'Apex Student: estude com clareza',
        description:
          'Tutor de estudos com IA, plano que se adapta ao seu objetivo e flashcards com revisão. Para concursos, ENEM, vestibulares e cursos.',
      },
    },
    {
      path: '/flashcards',
      name: 'flashcards',
      component: () => import('../views/FlashcardsView.vue'),
      meta: { layout: 'app' },
    },
    {
      // Link do e-mail de confirmação; funciona logado ou não.
      path: '/verificar-email',
      name: 'verify-email',
      component: () => import('../views/VerifyEmailView.vue'),
    },
    {
      // Recuperação de senha: pedido do link e destino do link do e-mail.
      path: '/esqueci-senha',
      name: 'forgot-password',
      component: () => import('../views/ForgotPasswordView.vue'),
    },
    {
      // Link do e-mail de convite do closed beta (BR-BETA-002).
      path: '/beta',
      name: 'closed-beta-signup',
      component: () => import('../views/ClosedBetaSignupView.vue'),
    },
    {
      path: '/redefinir-senha',
      name: 'reset-password',
      component: () => import('../views/ResetPasswordView.vue'),
    },
    {
      path: '/objetivos',
      name: 'objectives',
      component: () => import('../views/ObjectivesView.vue'),
      meta: {
        title: 'Objetivos',
        description:
          'Concursos, ENEM, vestibulares e cursos: escolha seu objetivo e monte um plano de estudos com tutor de IA e flashcards.',
      },
    },
    {
      path: '/ferramentas',
      name: 'tools',
      component: () => import('../views/ToolsView.vue'),
      meta: {
        title: 'Ferramentas',
        description:
          'Tutor de IA, plano de estudos adaptativo, flashcards com revisão espaçada e acompanhamento de progresso.',
      },
    },
    {
      path: '/radar-do-futuro',
      name: 'retention-radar',
      component: () => import('../views/RetentionRadarView.vue'),
      meta: {
        title: 'Radar do Futuro',
        description:
          'Compare como uma revisão curta ou uma prática hoje pode mudar sua retenção até a prova.',
      },
    },
    {
      path: '/planos',
      name: 'plans',
      component: () => import('../views/PlansView.vue'),
      meta: {
        title: 'Planos',
        description: 'Compare os planos Gratuito, Pro e Apex e veja os limites de cada um.',
      },
    },
    {
      path: '/quem-somos',
      name: 'about',
      component: () => import('../views/AboutView.vue'),
      meta: {
        title: 'Quem somos',
        description:
          'Tecnologia para estudar com menos ansiedade e mais direção. Conheça o Apex Student.',
      },
    },
    {
      path: '/suporte',
      name: 'help',
      component: () => import('../views/HelpView.vue'),
      meta: {
        title: 'Suporte e ajuda',
        description: 'Perguntas frequentes e contato com a equipe do Apex Student.',
      },
    },
    {
      path: '/apoie',
      name: 'support',
      component: () => import('../views/SupportView.vue'),
      meta: {
        title: 'Apoie o projeto',
        description: 'Ajude o Apex Student, uma ferramenta independente, a continuar evoluindo.',
      },
    },
    {
      path: '/patrocine',
      name: 'sponsor',
      component: () => import('../views/SponsorView.vue'),
      meta: {
        title: 'Seja patrocinador',
        description: 'Apresente sua marca para quem está construindo o próximo passo nos estudos.',
      },
    },
    {
      path: '/comecar',
      name: 'onboarding',
      component: () => import('../views/OnboardingView.vue'),
      meta: { layout: 'minimal' },
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: () => import('../views/DashboardView.vue'),
      meta: { layout: 'app', wide: true },
    },
    {
      path: '/progresso',
      name: 'progress',
      component: () => import('../views/ProgressView.vue'),
      meta: { layout: 'app' },
    },
    {
      path: '/trilha',
      name: 'trail',
      component: () => import('../views/TrailView.vue'),
      meta: { layout: 'app' },
    },
    {
      path: '/agent',
      name: 'agent',
      component: () => import('../views/AgentWorkspaceView.vue'),
      meta: { layout: 'app' },
    },
    {
      // Feed: linha do tempo social (quem você segue + comunidades + geral).
      path: '/feed',
      name: 'feed',
      component: () => import('../views/FeedView.vue'),
      meta: { layout: 'app', wide: true },
    },
    {
      // Nome antigo do feed; mantém links (?tag=…) funcionando.
      path: '/comunidade',
      redirect: (to) => ({ path: '/feed', query: to.query }),
    },
    {
      path: '/ranking',
      name: 'ranking',
      component: () => import('../views/RankingView.vue'),
      meta: { layout: 'app' },
    },
    {
      // Link compartilhável de uma publicação (no app ela abre em modal).
      path: '/p/:id',
      name: 'post',
      component: () => import('../views/PostView.vue'),
      meta: { layout: 'app' },
    },
    {
      path: '/grupos',
      name: 'groups',
      component: () => import('../views/GroupsView.vue'),
      meta: { layout: 'app' },
    },
    {
      // Convite por link: entra direto no grupo (mesmo fechado).
      path: '/grupos/convite/:code',
      name: 'group-invite',
      component: () => import('../views/GroupInviteView.vue'),
      meta: { layout: 'app' },
    },
    {
      path: '/grupos/:id',
      name: 'group',
      component: () => import('../views/GroupView.vue'),
      meta: { layout: 'app' },
    },
    {
      path: '/comunidades',
      name: 'communities',
      component: () => import('../views/CommunitiesView.vue'),
      meta: { layout: 'app' },
    },
    {
      path: '/c/:slug',
      name: 'community-detail',
      component: () => import('../views/CommunityDetailView.vue'),
      meta: { layout: 'app' },
    },
    {
      // Mensagens diretas; sem id = só a lista (no celular).
      path: '/mensagens/:id?',
      name: 'messages',
      component: () => import('../views/MessagesView.vue'),
      meta: { layout: 'app', wide: true },
    },
    {
      path: '/salvos',
      name: 'saved',
      component: () => import('../views/SavedView.vue'),
      meta: { layout: 'app' },
    },
    {
      path: '/praticar',
      name: 'practice',
      component: () => import('../views/PracticeView.vue'),
      meta: { layout: 'app' },
    },
    {
      path: '/perfil',
      name: 'profile',
      component: () => import('../views/ProfileView.vue'),
      meta: { layout: 'app' },
    },
    {
      // Perfil público por "usuario-1234"; por enquanto só o próprio existe.
      path: '/u/:handle',
      name: 'public-profile',
      component: () => import('../views/ProfileView.vue'),
      meta: { layout: 'app' },
    },
    {
      // Sessão de estudo de um assunto; o id do assunto é "disciplina:assunto".
      path: '/aprender/:disciplineId/:topicSlug',
      name: 'learn',
      component: () => import('../views/LearnView.vue'),
      meta: { layout: 'app', wide: true },
    },
  ],
})

// Atualização silenciosa depois de deploy (ver lib/buildUpdate.ts); só no build de produção.
const build = createBuildWatcher({
  entry: import.meta.env.PROD ? entryScript(document) : null,
  fetchIndex: () =>
    fetch('/', { cache: 'no-store' }).then((r) =>
      r.ok ? r.text() : Promise.reject(new Error(`index ${r.status}`)),
    ),
  // Acesso tardio: com o armazenamento bloqueado, ler `sessionStorage` já lança.
  storage: {
    getItem: (key) => sessionStorage.getItem(key),
    setItem: (key, value) => sessionStorage.setItem(key, value),
    removeItem: (key) => sessionStorage.removeItem(key),
  },
  navigate: (url) => window.location.assign(url),
})
router.onError((error, to) => build.reloadOnChunkError(error, to.fullPath))

router.beforeEach(async (to, from) => {
  // Primeira carga já é o build atual; nas seguintes, build novo troca a navegação por recarga.
  if (from.matched.length > 0 && build.reloadIfOutdated(to.fullPath)) return false
  const auth = useAuthStore()
  // Logado, "Planos" é a aba de pagamentos dentro do app (modal nas configurações), não a página
  // pública: o layout público não carrega o CSS do app e a pessoa sairia do sistema.
  if (to.name === 'plans' && (await auth.ensureSession())) {
    useUiStore().openSettings('pagamentos')
    return { name: 'dashboard' }
  }
  // Logado, configurar objetivo é dentro do app (modal de objetivo): o wizard público é só pra
  // quem ainda não tem conta.
  if (to.name === 'onboarding' && (await auth.ensureSession())) return { name: 'dashboard' }
  if (to.meta.layout !== 'app') return true
  if (await auth.ensureSession()) return true
  auth.openLogin()
  return { name: 'home', query: { redirect: to.fullPath } }
})

const DEFAULT_TITLE = 'Apex Student'

// Título e descrição das páginas públicas; as demais rotas voltam ao título padrão.
router.afterEach((to) => {
  build.navigated()
  void build.check()
  document.title = to.meta.title
    ? to.meta.title === DEFAULT_TITLE || to.name === 'home'
      ? to.meta.title
      : `${to.meta.title} · ${DEFAULT_TITLE}`
    : DEFAULT_TITLE
  if (to.meta.description) {
    document.querySelector('meta[name="description"]')?.setAttribute('content', to.meta.description)
  }
})

export default router
