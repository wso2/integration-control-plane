-- Migration: proxy service endpoint URLs up to 4000 characters (H2)
-- Recreates mi_proxy_service_endpoint_artifacts with a 4000-character endpoint_url and an id
-- primary key. The old key included endpoint_url, so a JMS proxy address longer than 500
-- characters (250 on MSSQL) failed the insert and ICP rejected the runtime's whole heartbeat.
-- The table holds no data of its own: ICP rewrites it from every full heartbeat, and every
-- runtime sends one after ICP restarts. Run with ICP stopped.
-- Idempotent - safe to re-run. Fresh installs get this from h2_init.sql.
-- Run once against the main ICP DB.

DROP TABLE IF EXISTS mi_proxy_service_endpoint_artifacts;

CREATE TABLE mi_proxy_service_endpoint_artifacts (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    runtime_id CHAR(36) NOT NULL,
    proxy_name VARCHAR(200) NOT NULL,
    endpoint_url VARCHAR(4000) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_mi_proxy_service_endpoint_artifacts_runtime FOREIGN KEY (runtime_id) REFERENCES runtimes (runtime_id) ON DELETE CASCADE
);

CREATE INDEX idx_mi_proxy_service_endpoint_artifacts_runtime_id ON mi_proxy_service_endpoint_artifacts (runtime_id);
CREATE INDEX idx_mi_proxy_service_endpoint_artifacts_proxy_name ON mi_proxy_service_endpoint_artifacts (proxy_name);
