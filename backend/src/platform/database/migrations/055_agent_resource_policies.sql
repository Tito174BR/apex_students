-- Split broad ALL policies so read visibility never implies mutation rights.

DROP POLICY documents_authorized ON agent.documents;
CREATE POLICY documents_read ON agent.documents FOR SELECT
  USING (
    organization_id = platform.current_organization_id()
    AND platform.is_current_org_member()
    AND (visibility = 'ORGANIZATION' OR owner_user_id = platform.current_user_id())
  );
CREATE POLICY documents_create ON agent.documents FOR INSERT
  WITH CHECK (
    organization_id = platform.current_organization_id()
    AND owner_user_id = platform.current_user_id()
    AND platform.is_current_org_member()
    AND platform.current_org_role() <> 'VIEWER'
  );
CREATE POLICY documents_update ON agent.documents FOR UPDATE
  USING (
    organization_id = platform.current_organization_id()
    AND platform.is_current_org_member()
    AND (
      owner_user_id = platform.current_user_id()
      OR (visibility = 'ORGANIZATION' AND platform.current_org_role() IN ('OWNER','ADMIN'))
    )
  )
  WITH CHECK (organization_id = platform.current_organization_id());
CREATE POLICY documents_delete ON agent.documents FOR DELETE
  USING (
    organization_id = platform.current_organization_id()
    AND platform.is_current_org_member()
    AND (
      owner_user_id = platform.current_user_id()
      OR (visibility = 'ORGANIZATION' AND platform.current_org_role() IN ('OWNER','ADMIN'))
    )
  );

DROP POLICY memories_authorized ON agent.memories;
CREATE POLICY memories_read ON agent.memories FOR SELECT
  USING (
    organization_id = platform.current_organization_id()
    AND platform.is_current_org_member()
    AND (visibility = 'ORGANIZATION' OR owner_user_id = platform.current_user_id())
  );
CREATE POLICY memories_create ON agent.memories FOR INSERT
  WITH CHECK (
    organization_id = platform.current_organization_id()
    AND owner_user_id = platform.current_user_id()
    AND platform.is_current_org_member()
    AND platform.current_org_role() <> 'VIEWER'
  );
CREATE POLICY memories_update ON agent.memories FOR UPDATE
  USING (
    organization_id = platform.current_organization_id()
    AND owner_user_id = platform.current_user_id()
    AND platform.is_current_org_member()
  )
  WITH CHECK (
    organization_id = platform.current_organization_id()
    AND owner_user_id = platform.current_user_id()
  );
CREATE POLICY memories_delete ON agent.memories FOR DELETE
  USING (
    organization_id = platform.current_organization_id()
    AND owner_user_id = platform.current_user_id()
    AND platform.is_current_org_member()
  );
