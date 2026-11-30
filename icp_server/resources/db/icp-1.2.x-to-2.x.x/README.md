# ICP v1 → v2 User Migration

This directory contains SQL scripts for migrating user accounts, credentials, and role assignments from an **ICP v1** JDBC user store (ICP 1.0.0, 1.1.0 and 1.2.x, which all use the same `UM_*` schema as WSO2 Micro Integrator) to **ICP v2** (2.0.0 and 2.1.0).

Scripts are provided for **MySQL / MariaDB**, **Microsoft SQL Server**, **PostgreSQL** and **Oracle**. Each script runs in a single session that reads the old user store and writes to both new databases:

- **MySQL / MariaDB** and **SQL Server** use cross-database references, so the old and new databases must be on the same server instance.
- **PostgreSQL** cannot query across databases. The script runs in the new main database and reaches the old user store and the credentials tables as schemas, either directly or through `postgres_fdw`.
- **Oracle** references each location as a schema. A location in another database is reached through a database link and synonyms.

---

## Running the script

**Prerequisites:**

1. The new ICP v2 main DB and credentials DB must already be initialised using the standard init scripts (`dbscripts/<engine>_init.sql` and `dbscripts/credentials_<engine>_init.sql`). The script only moves data; it does not create or alter tables.
2. The new ICP v2 server must be stopped while the script runs.
3. The database user running the script must have `SELECT` privileges on the old database and `SELECT` / `INSERT` / `UPDATE` / `DELETE` privileges on the two new databases.

---

### MySQL / MariaDB (`v1_to_v2_mysql.sql`)

1. Edit the configuration variables at the top of `v1_to_v2_mysql.sql`:

   ```sql
   SET @old_db          = 'userdb';    -- Old ICP v1 database name
   SET @new_main_db     = 'icp_db';    -- New ICP v2 main database name
   SET @new_creds_db    = 'icp_creds'; -- New ICP v2 credentials database name
   SET @reset_passwords = FALSE;       -- Set TRUE to force a password change on first login
   ```

2. Run the script:

   ```bash
   mysql -u <admin_user> -p < v1_to_v2_mysql.sql 2>&1 | tee migration.log
   ```

---

### Microsoft SQL Server (`v1_to_v2_mssql.sql`)

1. Edit the configuration variables at the top of `v1_to_v2_mssql.sql`:

   ```sql
   DECLARE @old_db          NVARCHAR(128) = N'userdb';    -- Old ICP v1 database name
   DECLARE @new_main_db     NVARCHAR(128) = N'icp_db';    -- New ICP v2 main database name
   DECLARE @new_creds_db    NVARCHAR(128) = N'icp_creds'; -- New ICP v2 credentials database name
   DECLARE @reset_passwords BIT           = 0;             -- Set 1 to force a password change on first login
   ```

2. Run the script:

   ```bash
   sqlcmd -S <server> -U <user> -P <password> -i v1_to_v2_mssql.sql
   ```

   Alternatively, open the file in SSMS and execute it.

---

### PostgreSQL (`v1_to_v2_postgresql.sql`)

The script runs in the **new ICP v2 main database** and refers to the old user store tables and the `user_credentials` table through schemas of that database.

1. Make the old user store and the credentials tables visible in the main database.

   - If they already live in the main database under their own schemas, skip to step 2 and use those schema names.
   - Otherwise, map them in with `postgres_fdw`. Run the following in the main database as a user allowed to create extensions, adjusting the connection details:

     ```sql
     CREATE EXTENSION IF NOT EXISTS postgres_fdw;

     -- Old ICP v1 user store
     CREATE SERVER icp_v1_userdb_srv FOREIGN DATA WRAPPER postgres_fdw
         OPTIONS (host '<host>', port '5432', dbname '<old_userdb>');
     CREATE USER MAPPING FOR CURRENT_USER SERVER icp_v1_userdb_srv
         OPTIONS (user '<user>', password '<password>');
     CREATE SCHEMA icp_v1_userdb;
     IMPORT FOREIGN SCHEMA public
         LIMIT TO (um_user, um_user_attribute, um_role, um_user_role,
                   um_hybrid_role, um_hybrid_user_role)
         FROM SERVER icp_v1_userdb_srv INTO icp_v1_userdb;

     -- New ICP v2 credentials database
     CREATE SERVER icp_v2_creds_srv FOREIGN DATA WRAPPER postgres_fdw
         OPTIONS (host '<host>', port '5432', dbname '<icp_creds_db>');
     CREATE USER MAPPING FOR CURRENT_USER SERVER icp_v2_creds_srv
         OPTIONS (user '<user>', password '<password>');
     CREATE SCHEMA icp_v2_creds;
     IMPORT FOREIGN SCHEMA public
         LIMIT TO (user_credentials)
         FROM SERVER icp_v2_creds_srv INTO icp_v2_creds;
     ```

     Replace `public` in `IMPORT FOREIGN SCHEMA` if the tables are in another schema of the remote database.

2. Edit the configuration variables at the top of `v1_to_v2_postgresql.sql`:

   ```text
   -- Schema holding the old ICP v1 user store tables
   \set old_schema icp_v1_userdb
   -- Schema holding the new ICP v2 main tables
   \set main_schema public
   -- Schema holding the new ICP v2 credentials tables
   \set creds_schema icp_v2_creds
   -- Set to true to force all migrated users to change password on first login
   \set reset_passwords false
   ```

   Keep comments on their own lines: `psql` treats everything after the variable name as the value.

3. Run the script:

   ```bash
   psql -h <host> -U <user> -d <icp_main_db> -f v1_to_v2_postgresql.sql 2>&1 | tee migration.log
   ```

4. If you used `postgres_fdw`, remove the mapping once you have checked the result:

   ```sql
   DROP SCHEMA icp_v1_userdb CASCADE;
   DROP SCHEMA icp_v2_creds CASCADE;
   DROP SERVER icp_v1_userdb_srv CASCADE;
   DROP SERVER icp_v2_creds_srv CASCADE;
   ```

---

### Oracle (`v1_to_v2_oracle.sql`)

The script refers to every table as `<schema>.<table>`.

1. If the old user store or the new credentials tables are in a **different database** from the one you connect to, create a database link and synonyms for them in a local schema, and use that schema name in step 2:

   ```sql
   CREATE DATABASE LINK icp_v1_link
       CONNECT TO <old_user> IDENTIFIED BY <password> USING '<host>:1521/<service>';

   CREATE SYNONYM ICP_MIG.UM_USER             FOR <OLD_SCHEMA>.UM_USER@icp_v1_link;
   CREATE SYNONYM ICP_MIG.UM_USER_ATTRIBUTE   FOR <OLD_SCHEMA>.UM_USER_ATTRIBUTE@icp_v1_link;
   CREATE SYNONYM ICP_MIG.UM_ROLE             FOR <OLD_SCHEMA>.UM_ROLE@icp_v1_link;
   CREATE SYNONYM ICP_MIG.UM_USER_ROLE        FOR <OLD_SCHEMA>.UM_USER_ROLE@icp_v1_link;
   CREATE SYNONYM ICP_MIG.UM_HYBRID_ROLE      FOR <OLD_SCHEMA>.UM_HYBRID_ROLE@icp_v1_link;
   CREATE SYNONYM ICP_MIG.UM_HYBRID_USER_ROLE FOR <OLD_SCHEMA>.UM_HYBRID_USER_ROLE@icp_v1_link;
   ```

   The credentials tables work the same way: a link to the credentials database and a synonym for `user_credentials`. Changes made through a database link are part of the same transaction.

2. Edit the configuration variables at the top of `v1_to_v2_oracle.sql`:

   ```sql
   -- Schema holding the old ICP v1 user store tables
   DEFINE old_schema = ICP_V1_USERDB
   -- Schema holding the new ICP v2 main tables
   DEFINE main_schema = ICP_DB
   -- Schema holding the new ICP v2 credentials tables
   DEFINE creds_schema = ICP_CREDS
   -- Set to 1 to force all migrated users to change password on first login
   DEFINE reset_passwords = 0
   ```

3. Run the script with SQL*Plus or SQLcl:

   ```bash
   sqlplus <user>/<password>@<host>:1521/<service> @v1_to_v2_oracle.sql
   ```

---

The script prints a status message after each step and a summary table at the end.

All changes run in a single transaction. If the script fails, nothing is written, and it can be re-run after fixing the cause. Re-running it on an already migrated database is also safe: migrated users are replaced with a fresh copy from the old database.

---

## Post-migration checklist

1. **`<ICP_HOME>/conf/deployment.toml`** — set `passwordHashingAlgorithm` to match the old `PasswordDigest`. It is a top-level key, so add it above the first `[section]` header (for example, above `[icp_server.storage]`):

   ```toml
   passwordHashingAlgorithm = "sha-256"   # or sha-1, sha-384, sha-512, md5, plain_text
   ```

2. **Start** the ICP v2 server.

---

## What is migrated

| Data | Source (ICP v1) | Destination (ICP v2) |
|---|---|---|
| User identity | `UM_USER` (`UM_USER_ID`, `UM_USER_NAME`) | `users` (main DB) |
| Display name | `UM_USER_ATTRIBUTE` (`displayName` claim) | `users.display_name` |
| Password hash + salt | `UM_USER` (`UM_USER_PASSWORD`, `UM_SALT_VALUE`) | `user_credentials` (credentials DB) |
| Role → group assignment | `UM_USER_ROLE` + `UM_HYBRID_USER_ROLE` | `group_user_mapping` (main DB) |

**What is NOT migrated:** refresh tokens, OIDC sessions, audit logs, custom attributes beyond display name, or project/environment data (which does not exist in ICP v1).

---

## Conflict resolution

The ICP v2 init scripts seed a default `admin` user. When the migration script encounters a username that already exists in the new database it applies the following rules:

| Existing username in new DB | Action |
|---|---|
| `admin` | **Merge** — keep the v2 seed admin's UUID (`550e8400-…` from the credentials DB) and any group membership; overwrite `password_hash`/`password_salt` with old system values |
| any other username | **Replace** — delete the pre-existing v2 user (and their group mappings) then insert the old system's version of that user with its original UUID |

The replace strategy gives the old system full priority: any user account that was pre-created in ICP v2 before migration (other than the seed admin) will be overwritten by the migrated account.

---

## Password migration

ICP v1 stored passwords as:

```text
Base64( Digest( password + salt ) )
```

where `Digest` is the algorithm set in `user-mgt.xml` → `PasswordDigest` (default: `SHA-256`). Salt storage is controlled by `StoreSaltedPassword` (default: `true`).

ICP v2's default authentication backend (`default_user_service.bal`) supports the **same algorithm family** via the `passwordHashingAlgorithm` setting in `<ICP_HOME>/conf/deployment.toml`:

| Old `PasswordDigest` value | ICP v2 `passwordHashingAlgorithm` |
|---|---|
| `SHA-256` *(default)* | `sha-256` |
| `SHA-1` / `SHA` | `sha-1` |
| `SHA-384` | `sha-384` |
| `SHA-512` | `sha-512` |
| `MD5` | `md5` |
| *(null / `PLAIN_TEXT`)* | `plain_text` |

The migration script copies hashes and salts **as-is**. After migration, set `passwordHashingAlgorithm` in `<ICP_HOME>/conf/deployment.toml` to match your old `PasswordDigest` value. Migrated users will not be forced to change their password on first login by default. Set `reset_passwords` in the script configuration to require a password change on first login.

---

## Role → group mapping

ICP v1 used flat WSO2 roles. ICP v2 uses a group-based RBAC model. The migration applies a simple two-bucket mapping:

| Old role (`UM_ROLE` or `UM_HYBRID_ROLE`) | ICP v2 group |
|---|---|
| `admin` / `Internal/admin` | Super Admins |
| any other role (or no role) | Developers |

Users assigned to Super Admins also get `is_super_admin = TRUE` in the `users` table.
