-- ============================================================================
-- ICP v1 → v2 User Migration Script  (PostgreSQL, run with psql)
-- ============================================================================
--
-- Run it connected to the new ICP v2 main database:
--
--     psql -h <host> -U <user> -d <icp_main_db> -f v1_to_v2_postgresql.sql
--
-- The script reads the old user store tables (um_user, um_role, ...) and
-- writes user_credentials through the schemas named below. PostgreSQL cannot
-- query across databases, so both must be reachable as schemas of the main
-- database, either:
--   * directly, when the old user store and/or the credentials tables live in
--     the main database under their own schemas, or
--   * through postgres_fdw foreign tables, when they live in other databases
--     or on other servers. See README.md for the setup.
-- ============================================================================

-- ============================================================================
-- CONFIGURATION  — edit these values before running
-- ============================================================================

-- (psql \set takes no trailing comments: everything after the name is the value.)

-- Schema holding the old ICP v1 user store tables
\set old_schema icp_v1_userdb
-- Schema holding the new ICP v2 main tables
\set main_schema public
-- Schema holding the new ICP v2 credentials tables
\set creds_schema icp_v2_creds
-- Set to true to force all migrated users to change password on first login
\set reset_passwords false

-- ============================================================================
-- BEGIN TRANSACTION
-- Everything below is atomic. psql stops at the first error and the open
-- transaction is rolled back, so the script can simply be re-run after fixing
-- the cause. Writes through postgres_fdw are committed together with the
-- local transaction.
-- ============================================================================

\set ON_ERROR_STOP on
\set ON_ERROR_ROLLBACK off

BEGIN;

\echo 'Starting ICP v1 → v2 user migration'

SELECT COUNT(*) AS users_in_old_db
FROM :"old_schema".um_user
WHERE um_tenant_id = -1234;

-- ============================================================================
-- STEP 1 — Migrate user records into the new main database
-- ============================================================================

\echo 'STEP 1: Migrating users into main database ...'

-- 1a. Remove any pre-existing non-admin users from the new DB whose username
--     also exists in the old DB.  The old system's version of those users will
--     be inserted below, taking full priority (including UUID).
--     The admin user is handled separately (credentials-merge, not replace).
--     Their group_user_mapping rows go with them (ON DELETE CASCADE).

DELETE FROM :"creds_schema".user_credentials
WHERE username <> 'admin'
  AND username IN (
      SELECT ou.um_user_name FROM :"old_schema".um_user ou
      WHERE ou.um_tenant_id = -1234
  );

DELETE FROM :"main_schema".users
WHERE username <> 'admin'
  AND username IN (
      SELECT ou.um_user_name FROM :"old_schema".um_user ou
      WHERE ou.um_tenant_id = -1234
  );

-- 1b. Insert all old users.  Only 'admin' can already exist here (it was
--     intentionally kept above, and exists only if someone has signed in to
--     the new ICP as admin), in which case ON CONFLICT DO NOTHING skips it.
--     The seed admin's user_id lives in the credentials DB, and ICP v2 looks up
--     the users row by that id at login, so a user whose username already has
--     credentials (only the seed admin, after 1a) keeps that credentials id
--     instead of the old UM_USER_ID.

INSERT INTO :"main_schema".users
    (user_id, username, display_name,
     is_super_admin, is_project_author, is_oidc_user, require_password_change)
SELECT
    COALESCE(
        (SELECT nc.user_id FROM :"creds_schema".user_credentials nc
         WHERE nc.username = u.um_user_name),
        u.um_user_id
    ),
    u.um_user_name,
    -- Use displayName claim when available, fall back to username
    COALESCE(
        (SELECT MIN(ua.um_attr_value)
         FROM :"old_schema".um_user_attribute ua
         WHERE ua.um_user_id   = u.um_id
           AND ua.um_tenant_id = u.um_tenant_id
           AND ua.um_attr_name = 'http://wso2.org/claims/displayName'),
        u.um_user_name
    ),
    -- Super admin if the user has the 'admin' or 'Internal/admin' role
    EXISTS (
        SELECT 1
        FROM :"old_schema".um_user_role ur
        JOIN :"old_schema".um_role r
             ON r.um_id = ur.um_role_id AND r.um_tenant_id = ur.um_tenant_id
        WHERE ur.um_user_id   = u.um_id
          AND ur.um_tenant_id = u.um_tenant_id
          AND LOWER(r.um_role_name) = 'admin'
    ) OR EXISTS (
        SELECT 1
        FROM :"old_schema".um_hybrid_user_role hur
        JOIN :"old_schema".um_hybrid_role hr
             ON hr.um_id = hur.um_role_id AND hr.um_tenant_id = hur.um_tenant_id
        WHERE hur.um_user_name = u.um_user_name
          AND hur.um_tenant_id = u.um_tenant_id
          AND LOWER(hr.um_role_name) = 'internal/admin'
    ),
    FALSE,              -- is_project_author
    FALSE,              -- is_oidc_user
    :reset_passwords    -- require_password_change
FROM :"old_schema".um_user u
WHERE u.um_tenant_id = -1234
ON CONFLICT DO NOTHING;

-- ============================================================================
-- STEP 2 — Migrate credentials into the new credentials database
-- ============================================================================

\echo 'STEP 2: Migrating credentials ...'

-- 2a. Merge the seed admin specifically.
--     The init script creates user_id 550e8400-... with password 'admin'.
--     We overwrite its hash/salt with the old system's production credentials.
--     We match on user_id (not username) to be unambiguous — any other
--     pre-existing user is left completely untouched.

UPDATE :"main_schema".users
SET    require_password_change = :reset_passwords
WHERE  user_id = '550e8400-e29b-41d4-a716-446655440000'
  AND  EXISTS (
           SELECT 1 FROM :"old_schema".um_user
           WHERE um_user_name = 'admin' AND um_tenant_id = -1234
       );

UPDATE :"creds_schema".user_credentials nc
SET    password_hash = ou.um_user_password,
       password_salt = NULLIF(ou.um_salt_value, ''),
       updated_at    = CURRENT_TIMESTAMP
FROM   :"old_schema".um_user ou
WHERE  ou.um_user_name = nc.username
  AND  ou.um_tenant_id = -1234
  AND  nc.user_id = '550e8400-e29b-41d4-a716-446655440000';

-- 2b. Insert credentials for all remaining users.
--     ON CONFLICT DO NOTHING skips any username that already exists (which
--     after 2a includes the seed admin and any other pre-existing users —
--     both are left untouched).

-- created_at/updated_at are set explicitly: postgres_fdw foreign tables do
-- not carry the remote column defaults.
INSERT INTO :"creds_schema".user_credentials
    (user_id, username, display_name, password_hash, password_salt,
     created_at, updated_at)
SELECT
    u.um_user_id,
    u.um_user_name,
    COALESCE(
        (SELECT MIN(ua.um_attr_value)
         FROM :"old_schema".um_user_attribute ua
         WHERE ua.um_user_id   = u.um_id
           AND ua.um_tenant_id = u.um_tenant_id
           AND ua.um_attr_name = 'http://wso2.org/claims/displayName'),
        u.um_user_name
    ),
    u.um_user_password,
    NULLIF(u.um_salt_value, ''),
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM :"old_schema".um_user u
WHERE u.um_tenant_id = -1234
ON CONFLICT DO NOTHING;

-- ============================================================================
-- STEP 3 — Assign users to ICP v2 groups
-- ============================================================================
--
-- Mapping: admin / Internal/admin -> Super Admins
--          every other user       -> Developers

\echo 'STEP 3: Assigning group memberships ...'

-- 3a. Users with "admin" or "Internal/admin" role -> Super Admins

INSERT INTO :"main_schema".group_user_mapping (group_id, user_uuid)
SELECT
    (SELECT group_id FROM :"main_schema".user_groups
     WHERE group_name = 'Super Admins' AND org_uuid = 1),
    nu.user_id
FROM :"old_schema".um_user u
JOIN :"main_schema".users nu ON nu.username = u.um_user_name
WHERE u.um_tenant_id = -1234
  AND (
      EXISTS (
          SELECT 1
          FROM :"old_schema".um_user_role ur
          JOIN :"old_schema".um_role r
               ON r.um_id = ur.um_role_id AND r.um_tenant_id = ur.um_tenant_id
          WHERE ur.um_user_id   = u.um_id
            AND ur.um_tenant_id = u.um_tenant_id
            AND LOWER(r.um_role_name) = 'admin'
      )
      OR EXISTS (
          SELECT 1
          FROM :"old_schema".um_hybrid_user_role hur
          JOIN :"old_schema".um_hybrid_role hr
               ON hr.um_id = hur.um_role_id AND hr.um_tenant_id = hur.um_tenant_id
          WHERE hur.um_user_name = u.um_user_name
            AND hur.um_tenant_id = u.um_tenant_id
            AND LOWER(hr.um_role_name) = 'internal/admin'
      )
  )
ON CONFLICT DO NOTHING;

-- 3b. All remaining users (any other role or no role) -> Developers

INSERT INTO :"main_schema".group_user_mapping (group_id, user_uuid)
SELECT
    (SELECT group_id FROM :"main_schema".user_groups
     WHERE group_name = 'Developers' AND org_uuid = 1),
    nu.user_id
FROM :"old_schema".um_user u
JOIN :"main_schema".users nu ON nu.username = u.um_user_name
WHERE u.um_tenant_id = -1234
  AND NOT EXISTS (
      SELECT 1 FROM :"main_schema".group_user_mapping gum
      WHERE gum.user_uuid = nu.user_id
  )
ON CONFLICT DO NOTHING;

-- ============================================================================
-- STEP 4 — Summary report
-- ============================================================================

\echo 'STEP 4: Migration summary'

SELECT
    COUNT(*)                                          AS total_users_in_old_db,
    COUNT(*) FILTER (WHERE nu.is_super_admin)         AS super_admins,
    (SELECT COUNT(*) FROM :"main_schema".group_user_mapping gum
     JOIN :"main_schema".user_groups ug ON gum.group_id = ug.group_id
     WHERE ug.group_name = 'Super Admins')            AS in_super_admins_group,
    (SELECT COUNT(*) FROM :"main_schema".group_user_mapping gum
     JOIN :"main_schema".user_groups ug ON gum.group_id = ug.group_id
     WHERE ug.group_name = 'Developers')              AS in_developers_group,
    COUNT(*) FILTER (WHERE nu.require_password_change) AS require_password_change
FROM :"main_schema".users nu
WHERE nu.username IN (
    SELECT um_user_name FROM :"old_schema".um_user WHERE um_tenant_id = -1234
);

-- ============================================================================
-- COMMIT
-- ============================================================================

COMMIT;

-- ============================================================================
-- DONE
-- ============================================================================

\echo '================================================================'
\echo 'Migration complete.'
\echo 'POST-MIGRATION ACTION REQUIRED:'
\echo 'Set  passwordHashingAlgorithm = "<old_algorithm>"  at the top level of'
\echo '<ICP_HOME>/conf/deployment.toml before starting ICP, so that migrated users can log in.'
\echo '================================================================'
