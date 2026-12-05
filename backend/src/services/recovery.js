
const { getPool, currentNodeRole } = require('../config/db');
const { applyOperationOnNode } = require('./operationExecutor');

/**
 * Saves a missed replication operation on the source node.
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
      `INSERT INTO replication_log
       (tx_id, source_node, target_node, operation, service_id, payload, status)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING')`,
      [
        txId,
        sourceNode,
        targetNode,
        operation,
        serviceId,
        payload ? JSON.stringify(payload) : null,
      ]
    );

    return { logged: true, logId: result.insertId };
  } catch (err) {
    return { logged: false, error: err.code || err.message };
  }
}

/**
 * Retrieves pending operations for a specific target node.
 */
async function getPendingLogs(sourceNode = currentNodeRole, targetNode = null) {
  const pool = getPool(sourceNode);

  let query = `
    SELECT *
    FROM replication_log
    WHERE status = 'PENDING'
  `;

  const params = [];

  if (targetNode) {
    query += ' AND target_node = ?';
    params.push(targetNode);
  }

  query += ' ORDER BY log_id ASC';

  const [rows] = await pool.query(query, params);
  return rows;
}

/**
 * Marks an operation as successfully replicated.
 */
async function markLogApplied(sourceNode, logId) {
  const pool = getPool(sourceNode);

  await pool.query(
    `UPDATE replication_log
     SET status = 'APPLIED', applied_at = NOW()
     WHERE log_id = ? AND status = 'PENDING'`,
    [logId]
  );
}

/**
 * Replays pending operations from a source node
 * onto a recovered target node.
 */
async function recoverNode(targetNode, sourceNode = currentNodeRole) {
  const pendingLogs = await getPendingLogs(sourceNode, targetNode);
  const results = [];

  for (const log of pendingLogs) {
    try {
      let payload = log.payload;

      if (typeof payload === 'string') {
        payload = JSON.parse(payload);
      }

      await applyOperationOnNode(targetNode, {
        operation: log.operation,
        record: payload,
        serviceId: log.service_id,
      });

      await markLogApplied(sourceNode, log.log_id);

      results.push({
        logId: log.log_id,
        serviceId: log.service_id,
        operation: log.operation,
        success: true,
      });
    } catch (err) {
      results.push({
        logId: log.log_id,
        serviceId: log.service_id,
        operation: log.operation,
        success: false,
        error: err.code || err.message,
      });

      // Stop if an operation fails to preserve log order.
      break;
    }
  }

  return {
    sourceNode,
    targetNode,
    totalPending: pendingLogs.length,
    applied: results.filter((item) => item.success).length,
    failed: results.filter((item) => !item.success).length,
    results,
  };
}

module.exports = {
  logPendingReplication,
  getPendingLogs,
  markLogApplied,
  recoverNode,
};
