-- "Visto" nas mensagens (BR-SOCIAL-014): quem participa de uma conversa vê até onde os OUTROS
-- leram. A RLS de conversation_state continua só "a própria linha" (silenciar e limpar seguem
-- privados); esta função devolve apenas user_id e last_read_at, só para quem acessa a conversa,
-- e em grupo só de quem ainda é membro. Aditivo.
CREATE FUNCTION social.conversation_read_marks(target uuid)
RETURNS TABLE (user_id uuid, last_read_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, social, platform AS $$
  SELECT s.user_id, s.last_read_at
    FROM social.conversation_state s
    JOIN social.conversations c ON c.id = s.conversation_id
   WHERE s.conversation_id = target
     AND social.can_access_conversation(target)
     AND s.user_id <> platform.current_user_id()
     AND (
       c.kind = 'direct'
       OR EXISTS (
         SELECT 1 FROM social.group_members gm
          WHERE gm.group_id = c.group_id AND gm.user_id = s.user_id
       )
     )
$$;

REVOKE ALL ON FUNCTION social.conversation_read_marks(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION social.conversation_read_marks(uuid) TO app_runtime;
