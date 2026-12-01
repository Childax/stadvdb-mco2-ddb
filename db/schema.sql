-- ============================================================
-- STADVDB MCO2 - Homogeneous Distributed Database Schema
-- Dataset: Dutch Railway (Rijden de Treinen) 2025 Services
-- ============================================================
-- Identical schema instantiated across all 3 nodes:
--   - Node 1 (Central):  ALL rows in train_services
--   - Node 2 (Fragment): service_date <  '2025-07-01' (H1 2025)
--   - Node 3 (Fragment): service_date >= '2025-07-01' (H2 2025)
-- ============================================================

CREATE TABLE IF NOT EXISTS train_services (
    service_id      VARCHAR(36)  NOT NULL,
    service_date    DATE         NOT NULL,
    service_type    VARCHAR(50)  NOT NULL,
    origin_station  VARCHAR(100) NOT NULL,
    max_delay       INT          NOT NULL DEFAULT 0,
    is_cancelled    TINYINT(1)   NOT NULL DEFAULT 0,
    PRIMARY KEY (service_id),
    INDEX idx_service_date (service_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- Shared Homogeneous Replication / Recovery Log Table (Step 4)
-- Used to persist pending/missed writes when a target node is
-- offline and replay them once the failed node recovers.
-- ============================================================
CREATE TABLE IF NOT EXISTS replication_log (
    log_id          BIGINT       NOT NULL AUTO_INCREMENT,
    tx_id           VARCHAR(64)  NOT NULL,
    source_node     VARCHAR(16)  NOT NULL,
    target_node     VARCHAR(16)  NOT NULL,
    operation       ENUM('INSERT', 'UPDATE', 'DELETE') NOT NULL,
    service_id      VARCHAR(36)  NOT NULL,
    payload         JSON         NULL,
    status          ENUM('PENDING', 'APPLIED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    applied_at      TIMESTAMP    NULL DEFAULT NULL,
    PRIMARY KEY (log_id),
    INDEX idx_target_status (target_node, status),
    INDEX idx_tx_id (tx_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
