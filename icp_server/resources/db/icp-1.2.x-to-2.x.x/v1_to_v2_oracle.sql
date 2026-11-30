-- ============================================================================
-- ICP v1 → v2 User Migration Script  (Oracle, run with SQL*Plus or SQLcl)
-- ============================================================================
--
--     sqlplus <user>/<password>@<service> @v1_to_v2_oracle.sql
--
-- The connecting user needs SELECT on the old user store tables and
-- SELECT/INSERT/UPDATE/DELETE on the new ICP v2 users, group_user_mapping,
-- user_groups and user_credentials tables (or run it as a DBA).
--
-- Tables are referenced as <schema>.<table>, using the schemas named below.
-- When the old user store or the credentials tables are in another database,
-- create a database link and synonyms for them in a local schema, and name
-- that schema below. See README.md for the setup.
-- ============================================================================

-- ============================================================================
-- CONFIGURATION  — edit these values before running
-- ============================================================================

-- Schema holding the old ICP v1 user store tables
DEFINE old_schema = ICP_V1_USERDB
-- Schema holding the new ICP v2 main tables
DEFINE main_schema = ICP_DB
-- Schema holding the new ICP v2 credentials tables
DEFINE creds_schema = ICP_CREDS
-- Set to 1 to force all migrated users to change password on first login
DEFINE reset_passwords = 0

-- ============================================================================
-- BEGIN TRANSACTION
-- Everything below is one transaction. SQL*Plus stops at the first error and
-- rolls it back, so the script can simply be re-run after fixing the cause.
-- Changes made through database links are part of the same transaction.
-- ============================================================================

SET DEFINE ON
SET VERIFY OFF
SET FEEDBACK 1
WHENEVER SQLERROR EXIT FAILURE ROLLBACK

PROMPT Starting ICP v1 → v2 user migration

SELECT COUNT(*) AS users_in_old_db
FROM &old_schema..UM_USER
WHERE UM_TENANT_ID = -1234;

-- ============================================================================
-- STEP 1 — Migrate user records into the new main database
-- ============================================================================

PROMPT STEP 1: Migrating users into main database ...

-- 1a. Remove any pre-existing non-admin users from the new DB whose username
--     also exists in the old DB.  The old system's version of those users will
--     be inserted below, taking full priority (including UUID).
--     The admin user is handled separately (credentials-merge, not replace).
--     Their group_user_mapping rows go with them (ON DELETE CASCADE).

DELETE FROM &creds_schema..user_credentials
WHERE username <> 'admin'
  AND username IN (
      SELECT ou.UM_USER_NAME FROM &old_schema..UM_USER ou
      WHERE ou.UM_TENANT_ID = -1234
  );

DELETE FROM &main_schema..users
WHERE username <> 'admin'
  AND username IN (
      SELECT ou.UM_USER_NAME FROM &old_schema..UM_USER ou
      WHERE ou.UM_TENANT_ID = -1234
  );

-- 1b. Insert all old users.  Only 'admin' can already exist here (it was
--     intentionally kept above, and exists only if someone has signed in to
--     the new ICP as admin), in which case it is skipped.
--     The seed admin's user_id lives in the credentials DB, and ICP v2 looks up
--     the users row by that id at login, so a user whose username already has
--     credentials (only the seed admin, after 1a) keeps that credentials id
--     instead of the old UM_USER_ID.

INSERT INTO &main_schema..users
    (user_id, username, display_name,
     is_super_admin, is_project_author, is_oidc_user, require_password_change)
SELECT src.user_id, src.username, src.display_name,
       src.is_super_admin, 0, 0, &reset_passwords
FROM (
    SELECT
        COALESCE(
            (SELECT nc.user_id FROM &creds_schema..user_credentials nc
             WHERE nc.username = u.UM_USER_NAME),
            u.UM_USER_ID
        ) AS user_id,
        u.UM_USER_NAME AS username,
        -- Use displayName claim when available, fall back to username
        COALESCE(
            (SELECT MIN(ua.UM_ATTR_VALUE)
             FROM &old_schema..UM_USER_ATTRIBUTE ua
             WHERE ua.UM_USER_ID   = u.UM_ID
               AND ua.UM_TENANT_ID = u.UM_TENANT_ID
               AND ua.UM_ATTR_NAME = 'http://wso2.org/claims/displayName'),
            u.UM_USER_NAME
        ) AS display_name,
        -- Super admin if the user has the 'admin' or 'Internal/admin' role
        CASE WHEN EXISTS (
            SELECT 1
            FROM &old_schema..UM_USER_ROLE ur
            JOIN &old_schema..UM_ROLE r
                 ON r.UM_ID = ur.UM_ROLE_ID AND r.UM_TENANT_ID = ur.UM_TENANT_ID
            WHERE ur.UM_USER_ID   = u.UM_ID
              AND ur.UM_TENANT_ID = u.UM_TENANT_ID
              AND LOWER(r.UM_ROLE_NAME) = 'admin'
        ) OR EXISTS (
            SELECT 1
            FROM &old_schema..UM_HYBRID_USER_ROLE hur
            JOIN &old_schema..UM_HYBRID_ROLE hr
                 ON hr.UM_ID = hur.UM_ROLE_ID AND hr.UM_TENANT_ID = hur.UM_TENANT_ID
            WHERE hur.UM_USER_NAME = u.UM_USER_NAME
              AND hur.UM_TENANT_ID = u.UM_TENANT_ID
              AND LOWER(hr.UM_ROLE_NAME) = 'internal/admin'
        ) THEN 1 ELSE 0 END AS is_super_admin
    FROM &old_schema..UM_USER u
    WHERE u.UM_TENANT_ID = -1234
) src
WHERE NOT EXISTS (
    SELECT 1 FROM &main_schema..users x
    WHERE x.username = src.username OR x.user_id = src.user_id
);

-- ============================================================================
-- STEP 2 — Migrate credentials into the new credentials database
-- ============================================================================

PROMPT STEP 2: Migrating credentials ...

-- 2a. Merge the seed admin specifically.
--     The init script creates user_id 550e8400-... with password 'admin'.
--     We overwrite its hash/salt with the old system's production credentials.
--     We match on user_id (not username) to be unambiguous — any other
--     pre-existing user is left completely untouched.

UPDATE &main_schema..users
SET    require_password_change = &reset_passwords
WHERE  user_id = '550e8400-e29b-41d4-a716-446655440000'
  AND  EXISTS (
           SELECT 1 FROM &old_schema..UM_USER
           WHERE UM_USER_NAME = 'admin' AND UM_TENANT_ID = -1234
       );

UPDATE &creds_schema..user_credentials nc
SET    (password_hash, password_salt, updated_at) = (
           SELECT ou.UM_USER_PASSWORD, ou.UM_SALT_VALUE, CURRENT_TIMESTAMP
           FROM   &old_schema..UM_USER ou
           WHERE  ou.UM_USER_NAME = nc.username
             AND  ou.UM_TENANT_ID = -1234
       )
WHERE  nc.user_id = '550e8400-e29b-41d4-a716-446655440000'
  AND  EXISTS (
           SELECT 1 FROM &old_schema..UM_USER ou
           WHERE  ou.UM_USER_NAME = nc.username
             AND  ou.UM_TENANT_ID = -1234
       );

-- 2b. Insert credentials for all remaining users.
--     Any username that already exists (which after 2a includes the seed
--     admin and any other pre-existing users) is skipped and left untouched.

INSERT INTO &creds_schema..user_credentials
    (user_id, username, display_name, password_hash, password_salt,
     created_at, updated_at)
SELECT
    u.UM_USER_ID,
    u.UM_USER_NAME,
    COALESCE(
        (SELECT MIN(ua.UM_ATTR_VALUE)
         FROM &old_schema..UM_USER_ATTRIBUTE ua
         WHERE ua.UM_USER_ID   = u.UM_ID
           AND ua.UM_TENANT_ID = u.UM_TENANT_ID
           AND ua.UM_ATTR_NAME = 'http://wso2.org/claims/displayName'),
        u.UM_USER_NAME
    ),
    u.UM_USER_PASSWORD,
    u.UM_SALT_VALUE,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM &old_schema..UM_USER u
WHERE u.UM_TENANT_ID = -1234
  AND NOT EXISTS (
      SELECT 1 FROM &creds_schema..user_credentials x
      WHERE x.username = u.UM_USER_NAME OR x.user_id = u.UM_USER_ID
  );

-- ============================================================================
-- STEP 3 — Assign users to ICP v2 groups
-- ============================================================================
--
-- Mapping: admin / Internal/admin -> Super Admins
--          every other user       -> Developers

PROMPT STEP 3: Assigning group memberships ...

-- 3a. Users with "admin" or "Internal/admin" role -> Super Admins

INSERT INTO &main_schema..group_user_mapping (group_id, user_uuid)
SELECT g.group_id, nu.user_id
FROM &old_schema..UM_USER u
JOIN &main_schema..users nu ON nu.username = u.UM_USER_NAME
CROSS JOIN (
    SELECT group_id FROM &main_schema..user_groups
    WHERE group_name = 'Super Admins' AND org_uuid = 1
) g
WHERE u.UM_TENANT_ID = -1234
  AND (
      EXISTS (
          SELECT 1
          FROM &old_schema..UM_USER_ROLE ur
          JOIN &old_schema..UM_ROLE r
               ON r.UM_ID = ur.UM_ROLE_ID AND r.UM_TENANT_ID = ur.UM_TENANT_ID
          WHERE ur.UM_USER_ID   = u.UM_ID
            AND ur.UM_TENANT_ID = u.UM_TENANT_ID
            AND LOWER(r.UM_ROLE_NAME) = 'admin'
      )
      OR EXISTS (
          SELECT 1
          FROM &old_schema..UM_HYBRID_USER_ROLE hur
          JOIN &old_schema..UM_HYBRID_ROLE hr
               ON hr.UM_ID = hur.UM_ROLE_ID AND hr.UM_TENANT_ID = hur.UM_TENANT_ID
          WHERE hur.UM_USER_NAME = u.UM_USER_NAME
            AND hur.UM_TENANT_ID = u.UM_TENANT_ID
            AND LOWER(hr.UM_ROLE_NAME) = 'internal/admin'
      )
  )
  AND NOT EXISTS (
      SELECT 1 FROM &main_schema..group_user_mapping gum
      WHERE gum.group_id = g.group_id AND gum.user_uuid = nu.user_id
  );

-- 3b. All remaining users (any other role or no role) -> Developers

INSERT INTO &main_schema..group_user_mapping (group_id, user_uuid)
SELECT g.group_id, nu.user_id
FROM &old_schema..UM_USER u
JOIN &main_schema..users nu ON nu.username = u.UM_USER_NAME
CROSS JOIN (
    SELECT group_id FROM &main_schema..user_groups
    WHERE group_name = 'Developers' AND org_uuid = 1
) g
WHERE u.UM_TENANT_ID = -1234
  AND NOT EXISTS (
      SELECT 1 FROM &main_schema..group_user_mapping gum
      WHERE gum.user_uuid = nu.user_id
  );

-- ============================================================================
-- STEP 4 — Summary report
-- ============================================================================

PROMPT STEP 4: Migration summary

SELECT
    s.total_users_in_old_db,
    s.super_admins,
    (SELECT COUNT(*) FROM &main_schema..group_user_mapping gum
     JOIN &main_schema..user_groups ug ON gum.group_id = ug.group_id
     WHERE ug.group_name = 'Super Admins')        AS in_super_admins_group,
    (SELECT COUNT(*) FROM &main_schema..group_user_mapping gum
     JOIN &main_schema..user_groups ug ON gum.group_id = ug.group_id
     WHERE ug.group_name = 'Developers')          AS in_developers_group,
    s.require_password_change
FROM (
    SELECT COUNT(*)                        AS total_users_in_old_db,
           SUM(nu.is_super_admin)          AS super_admins,
           SUM(nu.require_password_change) AS require_password_change
    FROM &main_schema..users nu
    WHERE nu.username IN (
        SELECT UM_USER_NAME FROM &old_schema..UM_USER WHERE UM_TENANT_ID = -1234
    )
) s;

-- ============================================================================
-- COMMIT
-- ============================================================================

COMMIT;

WHENEVER SQLERROR CONTINUE

-- ============================================================================
-- DONE
-- ============================================================================

PROMPT ================================================================
PROMPT Migration complete.
PROMPT POST-MIGRATION ACTION REQUIRED:
PROMPT Set  passwordHashingAlgorithm = "<old_algorithm>"  at the top level of
PROMPT <ICP_HOME>/conf/deployment.toml before starting ICP, so that migrated users can log in.
PROMPT ================================================================
