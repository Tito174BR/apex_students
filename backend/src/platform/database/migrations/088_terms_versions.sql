-- Termos de Uso editáveis pelo painel (BR-TERMS-001). Cada publicação é uma versão nova e
-- imutável; quem aceitou outra versão vê o aviso no app e recebe e-mail (uma vez por versão,
-- `terms_notices`). A versão que já estava no código vira a primeira linha (semente), então quem
-- se cadastrou com ela não recebe aviso. Tabelas novas e aditivas.
CREATE TABLE platform.terms_versions (
  version text PRIMARY KEY CHECK (version ~ '^[A-Za-z0-9._-]{3,40}$'),
  body text NOT NULL CHECK (char_length(body) BETWEEN 200 AND 60000),
  summary text NOT NULL CHECK (char_length(summary) BETWEEN 10 AND 600),
  published_by uuid REFERENCES identity.users(id) ON DELETE SET NULL,
  published_at timestamptz NOT NULL DEFAULT now()
);

-- Quem já foi avisado por e-mail de cada versão (ou esgotou 3 tentativas): a rodada de envio é
-- idempotente e sobrevive a restart.
CREATE TABLE platform.terms_notices (
  version text NOT NULL REFERENCES platform.terms_versions(version),
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  emailed_at timestamptz,
  attempts smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (version, user_id)
);

-- O texto dos termos é público (a tela de cadastro o lê); só ADMIN publica.
GRANT SELECT, INSERT ON platform.terms_versions TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON platform.terms_notices TO app_runtime;

ALTER TABLE platform.terms_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.terms_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY terms_versions_read ON platform.terms_versions FOR SELECT USING (true);
CREATE POLICY terms_versions_admin_insert ON platform.terms_versions
  FOR INSERT WITH CHECK (platform.current_role() IN ('ADMIN', 'SERVICE'));

ALTER TABLE platform.terms_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.terms_notices FORCE ROW LEVEL SECURITY;
CREATE POLICY terms_notices_service ON platform.terms_notices
  USING (platform.current_role() = 'SERVICE') WITH CHECK (platform.current_role() = 'SERVICE');

-- A auditoria ganha o alvo TERMS (mantém 'PAYMENTS', que o banco compartilhado já tem).
ALTER TABLE platform.admin_actions DROP CONSTRAINT admin_actions_target_type_check;
ALTER TABLE platform.admin_actions ADD CONSTRAINT admin_actions_target_type_check
  CHECK (target_type IN (
    'USER', 'MESSAGE_REPORT', 'FEEDBACK', 'SUPPORT_TICKET', 'CLOSED_BETA',
    'DEVIN_JOB', 'PREDICTION_MODEL', 'EMAIL', 'PAYMENTS', 'TERMS'
  ));

INSERT INTO platform.terms_versions (version, body, summary)
VALUES ('2026-11-draft-4', $terms$## O serviço

O Apex Student é uma plataforma de estudos que organiza um plano personalizado e oferece um tutor com inteligência artificial para tirar dúvidas.

Esta é uma versão de prévia: funcionalidades podem mudar, falhar ou ser removidas sem aviso.

## Sua conta

Você é responsável pelas informações que fornece e por manter sua senha em segredo.

Seu nome de usuário (@usuario#0000) é público dentro da plataforma e deve ser único.

## Uso aceitável

Não use a plataforma para fraudar avaliações, assediar outras pessoas, enviar conteúdo ilegal ou tentar burlar a segurança do sistema.

## Respostas da IA

O tutor de IA pode errar. As respostas servem de apoio ao estudo e não substituem professores, material oficial ou orientação profissional.

## Conteúdo de estudo gerado pela IA

As perguntas, aulas e verificações que a IA gera para um assunto ficam guardadas e são reaproveitadas por outras contas que estudam o mesmo assunto. Assim você não espera nem gasta o seu limite de IA com algo que já existe.

Esse conteúdo é guardado sem nome, e-mail ou qualquer dado que identifique quem o pediu. Como ele pode ter sido escrito a partir do material de estudo de quem o pediu (um arquivo ou uma pesquisa), não envie material que você não queira ver resumido em perguntas e aulas para outras pessoas.

## Comunidade, moderação e penalidades

Conteúdo sexual, nudez e violência gráfica não são permitidos em mensagens, fotos, capas ou publicações. Mensagens são filtradas automaticamente e imagens são verificadas antes de serem salvas.

Tentativas repetidas de enviar conteúdo proibido levam a perda de pontos, marca de "sinais de risco" no perfil, restrição de mensagens diretas e, por fim, banimento da conta. Quem foi banido não pode abrir outra conta com o mesmo e-mail.

Se achar que a penalidade foi um engano, escreva para suporte@sistemasapex.com.br.

## Planos, beta e exclusão da conta

Os planos Gratuito, Pro e Apex têm limites de uso (tokens de IA, perguntas, flashcards e outros) que aparecem na página de Planos. Durante o beta, quem entra até a data divulgada recebe o plano Pro por 6 meses, sem cobrança, e a equipe pode liberar recursos de planos maiores para teste; depois disso a conta volta ao plano que você tiver assinado.

Você pode excluir sua conta quando quiser em Configurações. A exclusão é imediata, cancela a assinatura e não gera reembolso do período já pago.

## Alterações e contato

Podemos atualizar estes termos; mudanças relevantes serão avisadas e poderão exigir um novo aceite.

Contato: suporte@sistemasapex.com.br.$terms$, 'Versão inicial dos Termos de Uso.');
