// Tour inicial do app: o que cada passo destaca e se já foi visto neste navegador.
// A conta não guarda isso no servidor (seria migration por um aviso de interface): o tour é
// reexibido em outro navegador, e dá para refazer em Configurações.

export interface TourStep {
  id: string
  /** Elemento destacado (CSS). */
  target: string
  /** Página onde o elemento existe; o tour navega até ela. */
  route?: string
  /** Elemento dentro do menu lateral (☰): o tour abre o menu antes de destacar. */
  drawer?: boolean
  /** Lado do cartão: 'right' para elementos na coluna da esquerda (menu e barras laterais). */
  placement?: 'below' | 'right'
  title: string
  text: string
  /** Quando o elemento não aparece (barras laterais somem no celular): destaca outro com este texto. */
  fallback?: { target: string; text: string }
}

const tab = (id: string, title: string, text: string): TourStep => ({
  id: `tab-${id}`,
  target: `[data-tour="tab-${id}"]`,
  title,
  text,
})

const drawerItem = (id: string, title: string, text: string): TourStep => ({
  id: `drawer-${id}`,
  target: `[data-tour="drawer-${id}"]`,
  drawer: true,
  placement: 'right',
  title,
  text,
})

const MENU_FALLBACK = (text: string) => ({ target: '[data-tour="menu-button"]', text })

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'header-top',
    target: '[data-tour="header-top"]',
    route: '/dashboard',
    title: 'Barra superior',
    text: 'Aqui ficam o menu ☰ (que abre a barra lateral esquerda), o seu ambiente (objetivo ativo), a busca, tema e alto contraste, suas mensagens, notificações e o menu da conta, com perfil e Configurações.',
  },
  tab(
    'dashboard',
    'Aba Home',
    'Seu painel: continue de onde parou, veja o tempo de estudo do dia, o seu plano e a atividade do feed.',
  ),
  tab(
    'progresso',
    'Aba Progresso',
    'Acompanhe a sua evolução: minutos estudados por dia nas últimas semanas e a média dos assuntos já estudados.',
  ),
  tab(
    'trilha',
    'Aba Trilha',
    'O caminho de estudo do seu objetivo: disciplinas e assuntos em ordem. É daqui que você abre uma sessão de estudo.',
  ),
  tab(
    'praticar',
    'Aba Praticar',
    'Autoteste com o seu próprio material: quiz e jogo da memória montados com o caderno de erros e com a teoria que você já viu.',
  ),
  tab(
    'agent',
    'Aba Agent',
    'Sua biblioteca de documentos e a memória do Agent: envie PDFs e textos para estudar com a IA a partir deles.',
  ),
  tab(
    'flashcards',
    'Aba Flashcards',
    'Cartões de revisão espaçada: você revisa o que está para esquecer. Há um limite diário que depende do seu plano.',
  ),
  tab(
    'feed',
    'Aba Feed',
    'A rede social do Apex: posts de quem você segue, das suas comunidades e grupos. Dá para publicar, curtir e salvar.',
  ),
  {
    id: 'drawer',
    target: '[data-tour="drawer"]',
    drawer: true,
    placement: 'right',
    title: 'Barra lateral esquerda (menu ☰)',
    text: 'Abre pelo botão ☰ do canto. No topo ficam as mesmas páginas das abas; mais abaixo, os seus objetivos, a Comunidade e o seu perfil. Vamos ver cada parte.',
  },
  drawerItem(
    'objectives',
    'Objetivos',
    'Seus ambientes de estudo, cada um com seu plano e sua cor. Toque em um para trocar e use "Novo objetivo" para criar outro (o limite depende do plano).',
  ),
  drawerItem(
    'newpost',
    'Novo post',
    'Atalho para publicar no feed sem sair da página em que você está.',
  ),
  drawerItem(
    'amigos',
    'Amigos',
    'Quem você segue e quem segue você, pedidos de amizade e sugestões de pessoas para seguir.',
  ),
  drawerItem(
    'grupos',
    'Grupos de estudo',
    'Grupos pequenos para estudar junto, com chat próprio. Você cria, entra por convite e conversa com o grupo.',
  ),
  drawerItem(
    'comunidades',
    'Comunidades',
    'Espaços maiores por tema ou concurso, com posts e membros. Você pode participar de várias e criar a sua (o limite depende do plano).',
  ),
  drawerItem(
    'mensagens',
    'Mensagens',
    'Conversas diretas com outras pessoas, com aviso de mensagens novas.',
  ),
  drawerItem('salvos', 'Salvos', 'Os posts que você guardou para ler depois.'),
  drawerItem(
    'feedback',
    'Enviar feedback do beta',
    'Achou um erro, tem uma ideia ou um elogio? Conte aqui: a equipe lê tudo.',
  ),
  drawerItem(
    'account',
    'Seu perfil e Configurações',
    'Toque no seu nome para abrir o perfil. A engrenagem abre as Configurações: conta, aparência, segurança, plano e este tour.',
  ),
  {
    id: 'home-sidebar',
    target: '[data-app-sidebar]',
    route: '/dashboard',
    placement: 'right',
    title: 'Barra lateral da Home',
    text: 'Na Home (telas largas) ela fica sempre à vista: sua conta no topo, a troca de ambiente no meio e, embaixo, os assuntos que você mais acessa, com busca.',
    fallback: MENU_FALLBACK('No celular, a conta, os ambientes e os assuntos ficam neste menu ☰.'),
  },
  {
    id: 'feed-sidebar',
    target: '[data-app-sidebar]',
    route: '/feed',
    placement: 'right',
    title: 'Barra lateral do Feed',
    text: 'No Feed (telas largas): suas comunidades, os amigos que estão online e os seus grupos. Cada seção abre e fecha.',
    fallback: MENU_FALLBACK('No celular, comunidades, amigos e grupos ficam neste menu ☰.'),
  },
]

export const TOUR_FINAL_HINT =
  'Para ver este tour de novo: menu da conta → Configurações → Personalização → Refazer o tour.'

const key = (userId: string) => `apex-student-tour-v1:${userId}`

export function tourSeen(userId: string): boolean {
  try {
    return localStorage.getItem(key(userId)) === '1'
  } catch {
    // Sem armazenamento (janela privada): não repete a cada carregamento.
    return true
  }
}

export function markTourSeen(userId: string): void {
  try {
    localStorage.setItem(key(userId), '1')
  } catch {
    // sem armazenamento: o tour só não é lembrado
  }
}
