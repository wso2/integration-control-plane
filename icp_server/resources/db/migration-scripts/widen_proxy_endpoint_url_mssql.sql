-- Migration: proxy service endpoint URLs up to 4000 characters (Microsoft SQL Server)
-- Recreates mi_proxy_service_endpoint_artifacts with a 4000-character endpoint_url and an id
-- primary key. The old key included endpoint_url, so a JMS proxy address longer than 500
-- characters (250 on MSSQL) failed the insert and ICP rejected the runtime's whole heartbeat.
-- The table holds no data of its own: ICP rewrites it from every full heartbeat, and every
-- runtime sends one after ICP restarts. Run with ICP stopped.
-- Idempotent - safe to re-run. Fresh installs get this from mssql_init.sql.
-- Run once against the main ICP DB.

DROP TABLE IF EXISTS mi_proxy_service_endpoint_artifacts;
GO

CREATE TABLE mi_proxy_service_endpoint_artifacts (
    id BIGINT IDENTITY (1, 1) PRIMARY KEY,
    runtime_id CHAR(36) NOT NULL,
    proxy_name NVARCHAR (150) NOT NULL,
    endpoint_url NVARCHAR (4000) NOT NULL,
    created_at DATETIME2 NOT NULL DEFAULT GETDATE (),
    updated_at DATETIME2 NOT NULL DEFAULT GETDATE (),
    CONSTRAINT fk_mi_proxy_service_endpoint_artifacts_runtime FOREIGN KEY (runtime_id) REFERENCES runtimes (runtime_id) ON DELETE CASCADE,
    INDEX idx_mi_proxy_service_endpoint_artifacts_runtime_id (runtime_id),
    INDEX idx_mi_proxy_service_endpoint_artifacts_proxy_name (proxy_name)
);
GO

CREATE TRIGGER trg_mi_proxy_service_endpoint_artifacts_updated_at
ON mi_proxy_service_endpoint_artifacts
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE mi_proxy_service_endpoint_artifacts
    SET updated_at = GETDATE()
    FROM mi_proxy_service_endpoint_artifacts rpse
    INNER JOIN inserted i ON rpse.id = i.id;
END;
GO
