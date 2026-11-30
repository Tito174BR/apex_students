-- Stable ordering for messages inserted in the same transaction/exchange.

ALTER TABLE ai.messages
  ADD COLUMN message_order bigint GENERATED ALWAYS AS IDENTITY;

CREATE UNIQUE INDEX messages_conversation_order_uq
  ON ai.messages (conversation_id, message_order);
