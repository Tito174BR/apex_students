-- Contas da primeira versão sem perfil social antigo ficaram sem username: a conta cai no
-- fallback student#0000, o primeiro a abrir o social fica com esse handle e todos os outros
-- batem em profiles_handle_uq (500 no feed e em toda rota social). Aqui cada uma ganha o
-- handle que o cadastro daria (usernameBase do nome) e o próximo discriminador livre.
-- Reexecutável: só toca quem ainda está sem username.
ALTER TABLE identity.student_profiles NO FORCE ROW LEVEL SECURITY;
ALTER TABLE social.profiles NO FORCE ROW LEVEL SECURITY;

WITH pending AS (
  SELECT user_id,
    left(btrim(regexp_replace(
      translate(lower(coalesce(display_name, '')),
        'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'),
      '[^a-z0-9]+', '_', 'g'), '_'), 20) AS slug
  FROM identity.student_profiles
  WHERE username IS NULL
), based AS (
  SELECT user_id,
    CASE WHEN char_length(slug) >= 3 THEN slug
         ELSE left(coalesce(nullif(slug, ''), 'est') || '_user', 20) END AS handle
  FROM pending
), taken AS (
  -- social.profiles também: o handle antigo de quem caiu no fallback ainda está lá.
  SELECT username, discriminator::int AS d FROM identity.student_profiles WHERE username IS NOT NULL
  UNION ALL
  SELECT username, discriminator::int FROM social.profiles
), numbered AS (
  SELECT b.user_id, b.handle,
    coalesce((SELECT max(t.d) FROM taken t WHERE t.username = b.handle), -1)
      + row_number() OVER (PARTITION BY b.handle ORDER BY b.user_id) AS n
  FROM based b
)
-- shortcut: acima de 9999 no mesmo handle a conta segue sem username; improvável neste volume.
UPDATE identity.student_profiles sp
SET username = n.handle, discriminator = lpad(n.n::text, 4, '0')
FROM numbered n
WHERE sp.user_id = n.user_id AND n.n <= 9999;

ALTER TABLE identity.student_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE social.profiles FORCE ROW LEVEL SECURITY;
