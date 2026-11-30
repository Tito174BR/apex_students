// Versões dos documentos: quando o texto mudar de forma relevante, suba a
// versão — o cadastro registra qual versão foi aceita, e o banner de cookies
// volta a perguntar se a versão da política de cookies mudar.
import { BETA_PLAN_LABEL } from '@/lib/planLabels'

export const TERMS_VERSION = '2026-11-draft-4'
export const COOKIE_POLICY_VERSION = '2026-11-draft-2'
/** Versão e data do texto da política de privacidade (mostradas na janela). */
export const PRIVACY_VERSION = '2026-11-beta-6'
export const PRIVACY_UPDATED_AT = '15 de novembro de 2026'
export const SUPPORT_EMAIL = 'suporte@sistemasapex.com.br'
export const COMERCIAL_EMAIL = 'comercial@sistemasapex.com.br'

export type LegalDocumentId = 'terms' | 'privacy'

export interface LegalSection {
  title: string
  paragraphs: string[]
  /** Quadro de destaque ("Em resumo"). */
  highlight?: boolean
}

export interface LegalDocument {
  id: LegalDocumentId
  title: string
  sections: LegalSection[]
}

// NOTE: RASCUNHO. Texto escrito a partir do que o app faz hoje, mas definir
// termos e política de privacidade é decisão de produto/jurídico (LGPD) — os
// trechos entre colchetes precisam de dados reais e o texto inteiro precisa
// de revisão jurídica antes de ir pra produção.
export const LEGAL_DOCUMENTS: Record<LegalDocumentId, LegalDocument> = {
  terms: {
    id: 'terms',
    title: 'Termos de Uso',
    sections: [
      {
        title: 'O serviço',
        paragraphs: [
          'O Apex Student é uma plataforma de estudos que organiza um plano personalizado e oferece um tutor com inteligência artificial para tirar dúvidas.',
          'Esta é uma versão de prévia: funcionalidades podem mudar, falhar ou ser removidas sem aviso.',
        ],
      },
      {
        title: 'Sua conta',
        paragraphs: [
          'Você é responsável pelas informações que fornece e por manter sua senha em segredo.',
          'Seu nome de usuário (@usuario#0000) é público dentro da plataforma e deve ser único.',
        ],
      },
      {
        title: 'Uso aceitável',
        paragraphs: [
          'Não use a plataforma para fraudar avaliações, assediar outras pessoas, enviar conteúdo ilegal ou tentar burlar a segurança do sistema.',
        ],
      },
      {
        title: 'Respostas da IA',
        paragraphs: [
          'O tutor de IA pode errar. As respostas servem de apoio ao estudo e não substituem professores, material oficial ou orientação profissional.',
        ],
      },
      {
        title: 'Conteúdo de estudo gerado pela IA',
        paragraphs: [
          'As perguntas, aulas e verificações que a IA gera para um assunto do nosso catálogo ficam guardadas e são reaproveitadas por outras contas que estudam o mesmo assunto, por até 30 dias no caso da aula. Assim você não espera nem gasta o seu limite de IA com algo que já existe.',
          'Esse conteúdo é guardado sem nome, e-mail ou qualquer dado que identifique quem o pediu. O que a IA gera a partir do seu próprio material (arquivo ou pesquisa) fica só na sua conta e não é compartilhado.',
        ],
      },
      {
        title: 'Comunidade, moderação e penalidades',
        paragraphs: [
          'Conteúdo sexual, nudez e violência gráfica não são permitidos em mensagens, fotos, capas ou publicações. Mensagens são filtradas automaticamente e imagens são verificadas antes de serem salvas.',
          'Tentativas repetidas de enviar conteúdo proibido levam a perda de pontos, marca de "sinais de risco" no perfil, restrição de mensagens diretas e, por fim, banimento da conta. Quem foi banido não pode abrir outra conta com o mesmo e-mail.',
          'Se achar que a penalidade foi um engano, escreva para suporte@sistemasapex.com.br.',
        ],
      },
      {
        title: 'Planos, beta e exclusão da conta',
        paragraphs: [
          `Os planos Gratuito, Pro e Apex têm limites de uso (tokens de IA, perguntas, flashcards e outros) que aparecem na página de Planos. Durante o beta, quem entra até a data divulgada recebe o plano ${BETA_PLAN_LABEL} por 6 meses, sem cobrança, e a equipe pode liberar recursos de planos maiores para teste; depois disso a conta volta ao plano que você tiver assinado.`,
          'Você pode excluir sua conta quando quiser em Configurações. A exclusão é imediata, cancela a assinatura e não gera reembolso do período já pago.',
        ],
      },
      {
        title: 'Alterações e contato',
        paragraphs: [
          'Podemos atualizar estes termos; mudanças relevantes serão avisadas e poderão exigir um novo aceite.',
          'Contato: suporte@sistemasapex.com.br.',
        ],
      },
    ],
  },
  privacy: {
    id: 'privacy',
    title: 'Política de Privacidade e Cookies',
    sections: [
      {
        title: 'Em resumo',
        highlight: true,
        paragraphs: [
          'Guardamos só o que o Apex Student precisa para funcionar: sua conta, seu plano e progresso de estudo, suas conversas com o tutor de IA e o que você publica na comunidade.',
          'Não vendemos seus dados e não usamos nada para publicidade. Você pode excluir sua conta a qualquer momento em Configurações e tudo é apagado na hora.',
          'Dúvidas ou pedidos sobre seus dados: suporte@sistemasapex.com.br.',
        ],
      },
      {
        title: 'Quem é responsável pelos seus dados',
        paragraphs: [
          'O Apex Student é mantido pela equipe Apex Systems. [Preencher: razão social e CNPJ.]',
          'Contato e encarregado de dados (DPO): suporte@sistemasapex.com.br. [Preencher: nome do encarregado.]',
        ],
      },
      {
        title: 'Quais dados coletamos',
        paragraphs: [
          'Conta: nome, e-mail, data de nascimento, nome de usuário (@usuario#0000) e senha (guardada apenas como um código irreversível, nunca em texto). Foto e capa, se você enviar.',
          'Segurança da conta: datas, endereço de IP e navegador de cada sessão e dos aceites dos termos e desta política, para mantê-lo conectado e proteger sua conta.',
          'Estudo: respostas do questionário inicial, objetivos, plano de estudos, progresso por assunto, sessões, caderno de erros, revisões e flashcards.',
          'Tutor de IA: suas perguntas, as respostas e o histórico das conversas, além do assunto que você estava estudando. Também registramos quantos tokens a IA usou e quando, para aplicar os limites do seu plano.',
          'Comunidade: perfil público, publicações, comentários, grupos, seguidores, mensagens diretas e de grupo, denúncias que você fizer ou receber e as imagens de perfil, capa e grupo.',
          'Moderação: registros de mensagens bloqueadas, de tentativas de enviar imagem proibida e de denúncias, e o grau de suspeita da conta calculado a partir deles.',
          'Assuntos pessoais: os assuntos que você escolher estudar fora da nossa base e, se você pedir a pesquisa, trechos de páginas públicas com o endereço de cada fonte. Só você vê, e não dão pontos de rank.',
          'Importação de conteúdo: os títulos e subtítulos do arquivo que você enviar (ementa, apostila) e quais assuntos casaram com a nossa base. O arquivo em si e o texto corrido não são guardados. As perguntas e aulas que a IA gerar a partir do seu material ficam só na sua conta e não são reaproveitadas por outras pessoas; só os assuntos do nosso catálogo têm perguntas e aulas compartilhadas, sem identificar quem as pediu.',
          'Assinatura e beta: seu plano, o estado da assinatura, a data de entrada no beta e o que você nos enviar pelo canal de feedback.',
          'Dados de pagamento (CPF/CNPJ e cartão) são informados diretamente ao serviço de pagamentos. Não ficam guardados no Apex Student.',
        ],
      },
      {
        title: 'Para que usamos e em que base legal',
        paragraphs: [
          'Execução do serviço que você contratou: criar sua conta, montar seu plano, responder suas dúvidas, controlar o limite do plano e processar sua assinatura.',
          'Legítimo interesse: proteger a plataforma e as pessoas, com login seguro, bloqueio de robôs, limites de uso, filtros de mensagens e de imagens, prevenção de fraude e de abuso e o recurso de acessibilidade em Libras (VLibras).',
          'Consentimento: ao usar a plataforma você concorda com o uso de cookies e do armazenamento local descritos nesta política, inclusive os de terceiros opcionais, como o login com Google. Você pode restringir para "só essenciais" em Configurações quando quiser.',
          'Obrigação legal: quando a lei ou uma ordem judicial exigir.',
          'Não tomamos decisões sobre você apenas por IA: o tutor explica e sugere, mas regras do produto, permissões e penalidades são aplicadas por regras fixas e podem ser revistas pelo suporte.',
        ],
      },
      {
        title: 'Com quem compartilhamos',
        paragraphs: [
          'Provedor de IA: recebe as perguntas e o histórico recente da conversa para gerar a resposta, junto com o assunto em estudo. Não enviamos seu nome, e-mail nem outros dados de cadastro. Evite digitar dados pessoais nas perguntas.',
          'Serviço de pagamentos (Aurora Payments e Asaas): processa a assinatura por PIX ou cartão.',
          'Serviço de e-mail: entrega as mensagens de confirmação de conta.',
          'Firecrawl (busca na web): só se você marcar "pesquisar na web" para um assunto pessoal. Recebe apenas o título do assunto, sem seu nome, e-mail ou outros dados, e devolve páginas públicas.',
          'Métricas de desempenho: o app envia ao nosso servidor quanto tempo as páginas levaram para carregar e responder (Web Vitals), sem login, nome, e-mail, endereço da página ou outro dado seu.',
          'Recomendações de estudo: para os assuntos do nosso catálogo, buscamos na web vídeos, perfis e livros gratuitos usando só o nome do assunto e da matéria, nunca dados seus. A equipe revisa cada link antes de ele aparecer. Ao abrir um link você sai do Apex Student e passa a valer a política do site visitado.',
          'hCaptcha: verificação anti-robô no login e no cadastro. Google: apenas se você escolher entrar com sua conta Google. VLibras (governo federal): carrega um script de vlibras.gov.br, que recebe seu endereço de IP e dados do navegador, como em qualquer site; não enviamos seus dados de cadastro.',
          'Outras pessoas na plataforma: veem seu perfil público, suas publicações e comentários conforme a visibilidade que você escolher. Mensagens diretas só chegam à pessoa com quem você conversa.',
          'As imagens enviadas são analisadas por modelos que rodam no nosso próprio servidor; elas não vão para terceiros nessa verificação.',
          'Arquivos importados são lidos no nosso próprio servidor. Os títulos que não encontramos na nossa base aparecem para a equipe de forma agregada (quantas pessoas pediram), sem identificar quem enviou, para decidirmos o que incluir. Títulos com e-mail, CPF, telefone ou links são descartados. Se você escolher "Sugerir ao catálogo", a equipe vê a lista de títulos daquele arquivo, sem o seu nome e sem o arquivo; você pode retirar a sugestão quando quiser. Você também pode apagar uma importação: saem os títulos e a sugestão, e fica só um registro mínimo (tipo do arquivo e data) até a exclusão da conta, usado para o limite diário de importações.',
        ],
      },
      {
        title: 'Moderação e segurança da comunidade',
        paragraphs: [
          'Mensagens passam por um filtro automático que bloqueia conteúdo sexual e avisa quando alguém pede ou passa contato externo, como telefone, e-mail e redes sociais. Mensagens sinalizadas podem ser denunciadas.',
          'Imagens de perfil, capa e grupo são verificadas antes de serem salvas. Tentativas repetidas de enviar conteúdo proibido geram perda de pontos, marca de "sinais de risco" no perfil, restrição de mensagens e, por fim, banimento.',
          'Para impedir que uma conta banida volte com o mesmo e-mail, guardamos apenas um código irreversível (hash) desse e-mail, mesmo depois da exclusão da conta.',
        ],
      },
      {
        title: 'Cookies e armazenamento local',
        paragraphs: [
          'Essenciais (sempre ativos): cookie seguro de renovação da sessão, preferências como o tema, progresso do questionário, a verificação anti-robô e o VLibras, tradutor de português para Libras do governo federal, carregado de vlibras.gov.br. O VLibras é um recurso de acessibilidade e por isso funciona mesmo com "só essenciais".',
          'Terceiros (opcionais): o login com Google carrega um script do Google que usa cookies próprios. Se você escolher "só essenciais", o login com Google fica desativado.',
          'Não usamos cookies de análise nem de publicidade.',
        ],
      },
      {
        title: 'Por quanto tempo guardamos',
        paragraphs: [
          'Enquanto sua conta existir. Ao excluí-la em Configurações, apagamos na hora sua conta, plano, importações de conteúdo, assuntos pessoais, flashcards, conversas com o tutor, publicações, mensagens e vínculos, além dos registros de auditoria ligados a você.',
          'Cópias de segurança do banco são mantidas por até 30 dias, então dados já excluídos podem ainda existir nelas até o ciclo de cópias passar, sem uso para outra finalidade.',
          'Registros financeiros ficam com o serviço de pagamentos pelo prazo exigido pela legislação fiscal.',
          'O código irreversível do e-mail de contas banidas é mantido para evitar o retorno de quem foi banido.',
        ],
      },
      {
        title: 'Seus direitos',
        paragraphs: [
          'Pela LGPD (art. 18), você pode confirmar que tratamos seus dados, acessá-los, corrigi-los, pedir a eliminação, a anonimização ou o bloqueio de dados desnecessários, revogar consentimentos, saber com quem compartilhamos e se opor a um tratamento.',
          'Você edita o perfil e exclui a conta em Configurações e muda as preferências de cookies quando quiser. A exportação dos seus dados ainda não está disponível na plataforma: peça por e-mail e respondemos em até 15 dias.',
          'Se achar que seus direitos não foram respeitados, você pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).',
        ],
      },
      {
        title: 'Crianças e adolescentes',
        paragraphs: [
          'O Apex Student é voltado a estudantes. Menores de 18 anos devem usar a plataforma com o conhecimento de um responsável.',
          '[Definir com o jurídico a idade mínima e o consentimento do responsável (LGPD, art. 14).]',
        ],
      },
      {
        title: 'Segurança',
        paragraphs: [
          'A comunicação é protegida por HTTPS, as senhas usam criptografia própria para senhas (Argon2id), cada conta só acessa os próprios dados no banco e a sessão usa cookie protegido.',
          'Nenhum sistema é totalmente seguro. Se houver um incidente que afete seus dados de forma relevante, avisaremos você e a ANPD, como a lei determina.',
        ],
      },
      {
        title: 'Mudanças nesta política',
        paragraphs: [
          'Podemos atualizar esta política. Mudanças relevantes serão avisadas e a versão vigente aparece no topo desta janela.',
        ],
      },
    ],
  },
}

/** Texto publicado pelo painel (`## Título` + parágrafos separados por linha em branco) → seções. */
export function parseTermsBody(body: string): LegalSection[] {
  return body
    .replace(/\r\n?/g, '\n')
    .split(/^##\s+/m)
    .slice(1)
    .map((chunk) => {
      const [title = '', ...rest] = chunk.split('\n')
      return {
        title: title.trim(),
        paragraphs: rest
          .join('\n')
          .split(/\n\s*\n/)
          .map((paragraph) => paragraph.trim())
          .filter(Boolean),
      }
    })
    .filter((section) => section.title)
}
