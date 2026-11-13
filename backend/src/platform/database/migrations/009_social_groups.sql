CREATE TYPE social.group_visibility AS ENUM ('PUBLIC', 'PRIVATE');
CREATE TYPE social.group_member_role AS ENUM ('OWNER', 'MEMBER');

CREATE TABLE social.groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9_]{3,40}$'),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 280),
  owner_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  visibility social.group_visibility NOT NULL DEFAULT 'PUBLIC',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE social.group_members (
  group_id uuid NOT NULL REFERENCES social.groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  role social.group_member_role NOT NULL DEFAULT 'MEMBER',
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

ALTER TABLE social.posts
  ADD COLUMN group_id uuid REFERENCES social.groups(id) ON DELETE SET NULL;

CREATE INDEX social_groups_visibility_idx ON social.groups (visibility, created_at DESC);
CREATE INDEX social_group_members_user_idx ON social.group_members (user_id, joined_at DESC);
CREATE INDEX social_posts_group_idx ON social.posts (group_id, created_at DESC);

ALTER TABLE social.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE social.group_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY social_groups_read ON social.groups
  FOR SELECT USING (
    visibility = 'PUBLIC'
    OR owner_id = platform.current_user_id()
    OR platform.is_privileged()
  );
CREATE POLICY social_groups_owner_write ON social.groups
  FOR ALL USING (owner_id = platform.current_user_id() OR platform.is_privileged())
  WITH CHECK (owner_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY social_group_members_owner_write ON social.group_members
  FOR INSERT WITH CHECK (user_id = platform.current_user_id() OR platform.is_privileged());
CREATE POLICY social_group_members_read ON social.group_members
  FOR SELECT USING (user_id = platform.current_user_id() OR platform.is_privileged());

GRANT SELECT, INSERT, UPDATE, DELETE ON social.groups TO app_runtime;
GRANT SELECT, INSERT, DELETE ON social.group_members TO app_runtime;
GRANT SELECT ON social.groups, social.group_members TO app_worker, app_readonly;
