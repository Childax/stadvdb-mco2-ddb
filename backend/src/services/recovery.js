const { getPool, currentNodeRole } = require('../config/db');

/**
 * Global Crash & Recovery Service (Step 4 Hook)
 *
 * Uses the homogeneous `replication_log` table to record missed writes when a
 * target node fails, and exposes recovery hooks for Step 4.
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

async function recoverNode(targetNode) {
  // required here to avoid a circular import with replication.js
  const { applyOperationOnNode } = require('./replication');
  const pending = [];
  const unreachableSources = [];

  for (const source of ['node1', 'node2', 'node3']) {
    try {
      const rows = await getPendingLogs(source, targetNode);
      pending.push(...rows.map((r) => ({ ...r, source })));
    } catch (err) {
      unreachableSources.push(source);
    }
  }

  pending.sort((a, b) =>
    new Date(a.created_at) - new Date(b.created_at) ||
    (a.source === b.source ? a.log_id - b.log_id : 0));

  const applied = [];
  const failed = [];
  const blocked = new Set();

  for (const log of pending) {
    if (blocked.has(log.source)) continue;
    try {
      const payload = typeof log.payload === 'string' ? JSON.parse(log.payload) : log.payload;
      // replay UPDATE as an upsert so a missing row gets repaired
      const operation = log.operation === 'UPDATE' ? 'INSERT' : log.operation;
      await applyOperationOnNode(targetNode, {
        operation,
        record: payload && { ...payload, service_id: log.service_id },
        serviceId: log.service_id,
      });
      await markLogApplied(log.source, log.log_id);
      applied.push({ source: log.source, logId: log.log_id });
    } catch (err) {
      blocked.add(log.source);
      failed.push({ source: log.source, logId: log.log_id, error: err.code || err.message });
    }
  }

  return { targetNode, applied, failed, unreachableSources };
}

module.exports = {
  logPendingReplication,
  getPendingLogs,
  markLogApplied,
  recoverNode
};
