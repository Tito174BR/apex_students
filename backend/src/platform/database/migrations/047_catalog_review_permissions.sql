-- The API executes reviewer actions as app_runtime. RLS still restricts these
-- writes to REVIEWER/ADMIN/SERVICE; the grant only makes the policy reachable.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  content.sources, content.documents, content.chunks
TO app_runtime;
