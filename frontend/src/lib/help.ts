import type { SupportCategory } from '@/lib/api'
import { COMERCIAL_EMAIL, SUPPORT_EMAIL } from '@/lib/legal'
import { BETA_PLAN_LABEL } from '@/lib/planLabels'

/** Perguntas frequentes da página de suporte. Os números seguem BUSINESS_RULES.md (corações, beta, prazos). */
export interface HelpItem {
  id: string
  question: string
  answer: string
}

export interface HelpGroup {
  id: string
  title: string
  items: HelpItem[]
}

export const SUPPORT_RESPONSE_NOTE =
  'Respondemos por ordem de chegada, em dias úteis. Pedidos sobre dados pessoais (LGPD) têm resposta em até 15 dias. Contas Apex têm prioridade.'

export const HELP_GROUPS: HelpGroup[] = [
  {
    id: 'conta',
    title: 'Conta e acesso',
    items: [
      {
        id: 'email-verificacao',
        question: 'Não recebi o e-mail de verificação',
        answer:
          'Olhe a caixa de spam e a aba Promoções. Depois do primeiro login, o aviso no topo do app tem o botão "Reenviar". Se mesmo assim não chegar, escreva para nós com o e-mail do cadastro.',
      },
      {
        id: 'excluir-conta',
        question: 'Como excluo minha conta?',
        answer:
          'Em Configurações, na área de exclusão de conta. Ela apaga seus dados e cancela a assinatura na hora; não dá para desfazer. Se você foi banido, o banimento é mantido.',
      },
      {
        id: 'suspensao',
        question: 'Minha conta foi suspensa. E agora?',
        answer: `Escreva para ${SUPPORT_EMAIL} com o e-mail da conta e, se quiser, a sua versão dos fatos. Analisamos cada caso.`,
      },
      {
        id: 'dados',
        question: 'Quero uma cópia dos meus dados',
        answer: `A exportação ainda não está na plataforma. Peça por e-mail (${SUPPORT_EMAIL}) e respondemos em até 15 dias.`,
      },
    ],
  },
  {
    id: 'planos',
    title: 'Planos, beta e limites',
    items: [
      {
        id: 'beta',
        question: 'O que eu ganho no beta?',
        answer: `Quem entra durante o beta recebe todos os direitos do plano ${BETA_PLAN_LABEL} por 90 dias a partir da entrada, uma vez por conta. Depois disso a conta volta ao plano que você tiver.`,
      },
      {
        id: 'coracoes',
        question: 'O que são os corações?',
        answer:
          'Cada geração de questões por IA (diagnóstico e "Questões do tutor") gasta 1 coração. Eles renovam toda segunda-feira, às 00:00 (Brasília): Gratuito 35, Pro 70 e Apex 120. Teoria e exemplos não gastam.',
      },
      {
        id: 'uso-ia',
        question: 'Como vejo quanto da IA já usei?',
        answer:
          'No chat do tutor aparece a barra "Uso de IA no mês" com a porcentagem usada. A cota zera no início de cada mês.',
      },
      {
        id: 'cancelar',
        question: 'Como cancelo minha assinatura?',
        answer:
          'Na página de Planos, em "Cancelar assinatura". O plano vale até o fim do que foi pago.',
      },
    ],
  },
  {
    id: 'comunidade',
    title: 'Comunidade e segurança',
    items: [
      {
        id: 'denunciar',
        question: 'Como denuncio uma mensagem ou publicação?',
        answer:
          'Use o botão "Denunciar" na mensagem (ou no menu "⋯" da publicação). Nossa equipe analisa a denúncia e pode suspender quem desrespeitou as regras.',
      },
      {
        id: 'contatos',
        question: 'Alguém me pediu WhatsApp ou Instagram. É permitido?',
        answer:
          'Trocar contatos externos dispara avisos e pode levar a restrições na conta. Se te pressionarem, denuncie: a denúncia ajuda a proteger você e outras pessoas.',
      },
    ],
  },
]

export function mailtoSupport(subject: string): string {
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`
}

export function mailtoComercial(subject: string): string {
  return `mailto:${COMERCIAL_EMAIL}?subject=${encodeURIComponent(subject)}`
}

/** Filtro simples da busca: ignora acento e caixa. */
export function filterHelp(groups: HelpGroup[], query: string): HelpGroup[] {
  const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const terms = fold(query).split(/\s+/).filter(Boolean)
  if (terms.length === 0) return groups
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const haystack = fold(`${item.question} ${item.answer}`)
        return terms.every((term) => haystack.includes(term))
      }),
    }))
    .filter((group) => group.items.length > 0)
}

export const SUPPORT_CATEGORIES: { id: SupportCategory; label: string }[] = [
  { id: 'conta', label: 'Minha conta ou acesso' },
  { id: 'pagamento', label: 'Pagamento ou assinatura' },
  { id: 'bug', label: 'Algo não funciona' },
  { id: 'denuncia', label: 'Denúncia ou segurança' },
  { id: 'lgpd', label: 'Meus dados (LGPD)' },
  { id: 'outro', label: 'Outro assunto' },
]
