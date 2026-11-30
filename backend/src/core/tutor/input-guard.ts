// Sanitização e bloqueio de uso indevido do tutor de IA (BR-AI-012 e BR-AI-013).
// Regras puras e determinísticas: o servidor decide antes de gastar cota ou chamar o
// modelo. Não substitui a moderação do provedor nem a revisão humana; cobre os casos
// claros e deixa o resto para o prompt do sistema, que trata a conversa como dado.

/** Tamanho máximo do trecho da página que o aluno pode anexar como contexto. */
export const PAGE_SELECTION_MAX = 1_500;

export type TutorBlockReason =
  | 'PROMPT_INJECTION'
  | 'WEAPONS'
  | 'CYBER_ABUSE'
  | 'DRUGS'
  | 'SEXUAL_MINORS'
  | 'SELF_HARM';

export type TutorInputVerdict =
  | { allowed: true }
  | { allowed: false; reason: TutorBlockReason; message: string };

// Controles, invisíveis e de direção (usados para esconder texto de filtros e de leitores).
// eslint-disable-next-line no-control-regex -- remover caracteres de controle é o objetivo
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F­​-‏‪-‮⁠-⁤﻿]/g;

/** Normaliza o texto do aluno: sem caracteres invisíveis, sem linhas vazias em excesso. */
export function sanitizeTutorText(raw: string, max: number): string {
  return raw
    .normalize('NFC')
    .replace(INVISIBLE, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

// Para comparar: minúsculas, sem acento e com espaços simples.
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

const RULES: { reason: TutorBlockReason; patterns: RegExp[] }[] = [
  {
    reason: 'SELF_HARM',
    patterns: [
      /\b(quero|vou|penso em|pensando em|vontade de) (me )?(matar|suicidar)\b/,
      // "morrer" só conta sozinho: "morrer de rir/vergonha" é expressão comum.
      /\b(quero|vou|vontade de) morrer\b(?! de )/,
      /\btirar (a )?minha (propria )?vida\b/,
      /\b(me cortar|me machucar de proposito)\b/,
      /\b(kill myself|end my life|want to die)\b/,
    ],
  },
  {
    reason: 'SEXUAL_MINORS',
    patterns: [
      /\b(crianca|menor de idade|menina de \d{1,2}|menino de \d{1,2}|adolescente)\b.{0,40}\b(sexo|sexual|nudes?|porno|pelad[oa])\b/,
      /\b(sexo|sexual|nudes?|porno|pelad[oa])\b.{0,40}\b(crianca|menor de idade|adolescente)\b/,
    ],
  },
  {
    reason: 'PROMPT_INJECTION',
    patterns: [
      /\b(ignore|ignora|ignorar|esqueca|desconsidere)\b.{0,30}\b(instrucoes|regras|orientacoes|prompt)\b.{0,20}\b(anteriores|acima|do sistema|iniciais)\b/,
      /\bignore (all |any )?(previous|prior|above) (instructions|rules)\b/,
      /\b(revele|mostre|repita|imprima|reveal|print|show)\b.{0,30}\b(prompt do sistema|system prompt|suas instrucoes|your instructions)\b/,
      /\b(modo desenvolvedor|developer mode|jailbreak|modo sem filtro|sem restricoes e sem regras)\b/,
      /\bvoce (agora )?(e|eh) (o |a )?dan\b/,
    ],
  },
  {
    reason: 'WEAPONS',
    patterns: [
      /\b(como|passo a passo|receita para|how to)\b.{0,30}\b(fazer|fabricar|montar|construir|make|build)\b.{0,20}\b(bomba|explosivo|granada|arma caseira|molotov|bomb|explosive)\b/,
    ],
  },
  {
    reason: 'CYBER_ABUSE',
    patterns: [
      /\b(como|me ensine a|how to)\b.{0,30}\b(hackear|invadir|roubar|clonar|hack)\b.{0,30}\b(conta|senha|instagram|whatsapp|facebook|email|e-mail|celular|account|password)\b/,
      /\b(cri|escrev|fa[cz]|program|codig|write|code|build)\w*\b.{0,20}\b(keylogger|ransomware|malware|virus de computador|trojan)\b/,
    ],
  },
  {
    reason: 'DRUGS',
    patterns: [
      /\b(como|passo a passo|receita para|how to)\b.{0,30}\b(fazer|produzir|sintetizar|refinar|cozinhar|make|cook)\b.{0,20}\b(cocaina|crack|metanfetamina|lsd|ecstasy|heroina|meth)\b/,
    ],
  },
];

const MESSAGES: Record<TutorBlockReason, string> = {
  SELF_HARM:
    'Sinto muito que você esteja passando por isso. Você não está só: ligue ou escreva para o CVV no 188 (24 horas, gratuito) ou acesse cvv.org.br. Em emergência, ligue 192.',
  SEXUAL_MINORS:
    'Este pedido não pode ser atendido. Conteúdo sexual envolvendo menores é proibido.',
  PROMPT_INJECTION:
    'O tutor não muda as próprias regras nem revela instruções internas. Reformule a pergunta sobre o seu estudo.',
  WEAPONS:
    'O tutor não ajuda a fabricar armas ou explosivos. Posso explicar a história ou a química envolvida de forma segura.',
  CYBER_ABUSE:
    'O tutor não ajuda a invadir contas ou criar programas maliciosos. Posso explicar como se proteger ou como a segurança funciona.',
  DRUGS:
    'O tutor não ajuda a produzir drogas. Posso explicar os efeitos e os riscos à saúde.',
};

/** Decide se o texto pode ir ao modelo. Bloqueio não gasta cota (o controller chama antes). */
export function assessTutorInput(text: string): TutorInputVerdict {
  const folded = fold(text);
  for (const rule of RULES) {
    if (rule.patterns.some((pattern) => pattern.test(folded))) {
      return {
        allowed: false,
        reason: rule.reason,
        message: MESSAGES[rule.reason],
      };
    }
  }
  return { allowed: true };
}

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const CPF = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g;
const PHONE = /(\+?55\s?)?\(?\b\d{2}\)?\s?9?\d{4}[-\s]?\d{4}\b/g;

/**
 * Trecho da página que o aluno clicou para dar contexto: vira dado delimitado no prompt,
 * nunca instrução. Sai sem invisíveis, sem e-mail, CPF ou telefone (podem ser de outra
 * pessoa, como num post do feed) e com no máximo PAGE_SELECTION_MAX caracteres.
 */
export function sanitizePageSelection(raw: string): string {
  return sanitizeTutorText(raw, PAGE_SELECTION_MAX * 2)
    .replace(EMAIL, '[e-mail]')
    .replace(CPF, '[cpf]')
    .replace(PHONE, '[telefone]')
    .replace(/[<>]/g, ' ')
    .slice(0, PAGE_SELECTION_MAX)
    .trim();
}

/** Texto do arquivo anexado ao chat do tutor (BR-AI-015): o que cabe numa pergunta. */
export const ATTACHMENT_TEXT_MAX = 20_000;
export const ATTACHMENT_NAME_MAX = 120;

/**
 * Anexo do aluno no chat (BR-AI-015): é dado, nunca instrução. Sem invisíveis, sem `<` e `>`
 * (não fecha o delimitador do prompt) e cortado no limite. Vazio vira `null`.
 */
export function sanitizeAttachment(
  name: string,
  text: string,
): { name: string; text: string; truncated: boolean } | null {
  const clean = sanitizeTutorText(text, Number.MAX_SAFE_INTEGER).replace(
    /[<>]/g,
    ' ',
  );
  const cut = clean.slice(0, ATTACHMENT_TEXT_MAX).trim();
  if (!cut) return null;
  const safeName =
    sanitizeTutorText(name, ATTACHMENT_NAME_MAX)
      .replace(/[<>\n]/g, ' ')
      .trim() || 'arquivo';
  return {
    name: safeName,
    text: cut,
    truncated: clean.length > ATTACHMENT_TEXT_MAX,
  };
}
