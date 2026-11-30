-- Lembrete de cobrança pendente enviado pelo Apex (BR-SUBSCRIPTION-010). A
-- Asaas só processa o pagamento; quem avisa o estudante é o app. Zerados quando
-- a assinatura sai de AWAITING_PAYMENT/PAST_DUE.

ALTER TABLE billing.subscriptions
  ADD COLUMN payment_reminder_at timestamptz,
  ADD COLUMN payment_reminders integer NOT NULL DEFAULT 0
    CHECK (payment_reminders >= 0);

CREATE INDEX subscriptions_payment_reminder_idx
  ON billing.subscriptions (status, payment_reminder_at)
  WHERE status IN ('AWAITING_PAYMENT', 'PAST_DUE');
