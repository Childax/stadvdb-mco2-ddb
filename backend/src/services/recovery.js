const { getPool, currentNodeRole } = require('../config/db');

/**
 * Global Crash & Recovery Service (Step 4 Hook)
 *
 * Uses the homogeneous `replication_log` table to record missed writes when a
 * target node fails, and exposes recovery hooks for Step 4.
 * TODO (Step 4 Teammate): Complete full recovery replay, ordering/idempotency,
 * and health-monitor / catch-up workflows for Recovery Cases #1-#4.
 */

async function logPendingReplication({
  txId,
  sourceNode = currentNodeRole,
  targetNode,
  operation,
  serviceId,
  payload = null,
}) {
  try {
    const pool = getPool(sourceNode);
    const [result] = await pool.query(
      `INSERT INTO replication_log (tx_id, source_node, target_node, operation, service_id, payload, status)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING')`,
      [txId, sourceNode, targetNode, operation, serviceId, payload ? JSON.stringify(payload) : null]
    );
    return { logged: true, logId: result.insertId };
  } catch (err) {
    return { logged: false, error: err.code || err.message };
  }
}

async function getPendingLogs(sourceNode = currentNodeRole, targetNode = null) {
  const pool = getPool(sourceNode);
  if (targetNode) {
    const [rows] = await pool.query(
      `SELECT * FROM replication_log WHERE target_node = ? AND status = 'PENDING' ORDER BY log_id ASC`,
      [targetNode]
    );
    return rows;
  }
  const [rows] = await pool.query(
    `SELECT * FROM replication_log WHERE status = 'PENDING' ORDER BY log_id ASC`
  );
  return rows;
}

async function markLogApplied(sourceNode, logId) {
  const pool = getPool(sourceNode);
  await pool.query(
    `UPDATE replication_log SET status = 'APPLIED', applied_at = NOW() WHERE log_id = ?`,
    [logId]
  );
}

module.exports = {
  logPendingReplication,
  getPendingLogs,
  markLogApplied,
};
