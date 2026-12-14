-- Migration: unique runtime names that allow any number of unnamed runtimes (Microsoft SQL Server)
-- Replaces the uq_runtime_identity constraint on runtimes (component_id, environment_id, name)
-- with a unique index filtered on name IS NOT NULL. SQL Server treats NULLs as equal in a unique
-- constraint, so only one unnamed runtime could exist per component and environment: a second
-- unnamed replica could not register, and retiring a second runtime (which clears its name)
-- failed. Named runtimes stay unique. Only SQL Server needs this.
-- Idempotent - safe to re-run. Fresh installs get this from mssql_init.sql.
-- Run once against the main ICP DB.

-- A filtered index needs these options when it is created.
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

-- One transaction, so named runtimes stay unique throughout: the DROP locks the table until the
-- index exists, and if anything fails the original constraint is restored.
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'uq_runtime_identity' AND parent_object_id = OBJECT_ID('runtimes'))
    ALTER TABLE runtimes DROP CONSTRAINT uq_runtime_identity;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'uq_runtime_identity' AND object_id = OBJECT_ID('runtimes'))
    CREATE UNIQUE INDEX uq_runtime_identity ON runtimes (component_id, environment_id, name) WHERE name IS NOT NULL;

COMMIT TRANSACTION;
GO
