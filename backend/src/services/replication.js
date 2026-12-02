const crypto = require('crypto');
const { currentNodeRole } = require('../config/db');
const { getTargetNodes, getFragmentNode, isFragmentChanged } = require('../utils/sharding');
const { withTransaction, DEFAULT_ISOLATION_LEVEL, lockRow } = require('./concurrency');
const { logPendingReplication } = require('./recovery');

/**
 * Replication & Distributed Write Service (Step 2 Routing + Step 3/4 Hooks)
 *
 * Routes every write to BOTH:
 *   1. Node 1 (Central)
 *   2. The owning fragment node (Node 2 if service_date < '2025-07-01', else Node 3)
 */

async function applyOperationOnNode(nodeKey, { operation, record, serviceId, isolationLevel }) {
  return withTransaction(
    nodeKey,
    async (conn) => {
      if (operation === 'INSERT') {
        await conn.query(
          `INSERT INTO train_services
             (service_id, service_date, service_type, origin_station, max_delay, is_cancelled)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             service_date = VALUES(service_date),
             service_type = VALUES(service_type),
             origin_station = VALUES(origin_station),
             max_delay = VALUES(max_delay),
             is_cancelled = VALUES(is_cancelled)`,
          [
            record.service_id,
            record.service_date,
            record.service_type,
            record.origin_station,
            record.max_delay,
            record.is_cancelled,
          ]
        );
        return { affectedRows: 1 };
      }

      if (operation === 'UPDATE') {
        const [result] = await conn.query(
          `UPDATE train_services
           SET service_date = ?, service_type = ?, origin_station = ?, max_delay = ?, is_cancelled = ?
           WHERE service_id = ?`,
          [
            record.service_date,
            record.service_type,
            record.origin_station,
            record.max_delay,
            record.is_cancelled,
            serviceId,
          ]
        );
        return { affectedRows: result.affectedRows };
      }

      if (operation === 'DELETE') {
        const [result] = await conn.query(
          'DELETE FROM train_services WHERE service_id = ?',
          [serviceId]
        );
        return { affectedRows: result.affectedRows };
      }

      throw new Error(`Unsupported operation: ${operation}`);
    },
    isolationLevel
  );
}

/**
 * Executes a distributed INSERT, UPDATE, or DELETE across Central + owning Fragment.
 * If an UPDATE changes service_date across the fragmentation boundary, migrates the row
 * from the old fragment to the new fragment.
 */
async function writeAndReplicate({
  operation,
  record = null,
  oldRecord = null,
  serviceId,
  isolationLevel = DEFAULT_ISOLATION_LEVEL,
}) {
  const txId = crypto.randomUUID();
  const effectiveId = serviceId || record?.service_id;
  const targetDate = record?.service_date || oldRecord?.service_date;
  const { central, fragment } = getTargetNodes(targetDate);

  // Build ordered per-node operations (write to local node first if it is one of the targets)
  const ops = [];
  if (operation === 'UPDATE' && oldRecord && isFragmentChanged(oldRecord.service_date, record.service_date)) {
    const oldFragment = getFragmentNode(oldRecord.service_date);
    ops.push({ node: central, operation: 'UPDATE', record, serviceId: effectiveId });
    ops.push({ node: oldFragment, operation: 'DELETE', record: null, serviceId: effectiveId });
    ops.push({ node: fragment, operation: 'INSERT', record, serviceId: effectiveId });
  } else {
    ops.push({ node: central, operation, record, serviceId: effectiveId });
    ops.push({ node: fragment, operation, record, serviceId: effectiveId });
  }

  // Prioritize current node if it is in the target set
  ops.sort((a, b) => (a.node === currentNodeRole ? -1 : b.node === currentNodeRole ? 1 : 0));

  const applied = [];
  const queuedForRecovery = [];

  for (const step of ops) {
    try {
      const res = await applyOperationOnNode(step.node, {
        operation: step.operation,
        record: step.record,
        serviceId: step.serviceId,
        isolationLevel,
      });
      applied.push({ node: step.node, operation: step.operation, ...res });
    } catch (err) {
      const logResult = await logPendingReplication({
        txId,
        sourceNode: currentNodeRole,
        targetNode: step.node,
        operation: step.operation,
        serviceId: step.serviceId,
        payload: step.record,
      });
      queuedForRecovery.push({
        node: step.node,
        operation: step.operation,
        error: err.code || err.message,
        ...logResult,
      });
    }
  }

  return {
    txId,
    originNode: currentNodeRole,
    targetNodes: { central, fragment },
    applied,
    queuedForRecovery,
  };
}

const ALLOWED_KEYS = ['service_date', 'service_type', 'origin_station', 'max_delay', 'is_cancelled'];

async function updateWithLock({ serviceId, patch, isolationLevel = DEFAULT_ISOLATION_LEVEL }) {
  patch = patch || {};
  const invalidKeys = Object.keys(patch).filter((k) => !ALLOWED_KEYS.includes(k));
  if (invalidKeys.length > 0) {
    const err = new Error(`Invalid patch keys: ${invalidKeys.join(', ')}`);
    err.code = 'INVALID_PATCH';
    throw err;
  }

  const txId = crypto.randomUUID();
  const applied = [];
  const queuedForRecovery = [];
  let targetNodes = {};
  let merged = null;

  await withTransaction('node1', async (conn1) => {
    const current = await lockRow(conn1, serviceId);
    if (!current) {
      const err = new Error(`Service "${serviceId}" not found`);
      err.code = 'NOT_FOUND';
      throw err;
    }

    merged = { ...current, ...patch };

    await conn1.query(
      `UPDATE train_services
       SET service_date = ?, service_type = ?, origin_station = ?, max_delay = ?, is_cancelled = ?
       WHERE service_id = ?`,
      [merged.service_date, merged.service_type, merged.origin_station,
       merged.max_delay, merged.is_cancelled, serviceId]
    );
    applied.push({ node: 'node1', operation: 'UPDATE', affectedRows: 1 });

    const newFragment = getFragmentNode(merged.service_date);
    const crossed = isFragmentChanged(current.service_date, merged.service_date);
    targetNodes = { central: 'node1', fragment: newFragment };

    const steps = crossed
      ? [
          { node: getFragmentNode(current.service_date), operation: 'DELETE', record: null },
          { node: newFragment, operation: 'INSERT', record: merged },
        ]
      : [{ node: newFragment, operation: 'UPDATE', record: merged }];

    for (const step of steps) {
      try {
        const res = await applyOperationOnNode(step.node, {
          operation: step.operation,
          record: step.record,
          serviceId,
          isolationLevel,
        });
        applied.push({ node: step.node, operation: step.operation, ...res });

        // An UPDATE that touched 0 rows means the fragment is missing the row.
        // INSERT is an upsert, so queue it as INSERT to repair.
        if (step.operation === 'UPDATE' && res.affectedRows === 0) {
          const logResult = await logPendingReplication({
            txId,
            sourceNode: currentNodeRole,
            targetNode: step.node,
            operation: 'INSERT',
            serviceId,
            payload: merged,
          });
          queuedForRecovery.push({
            node: step.node,
            operation: 'INSERT',
            error: 'ROW_MISSING_ON_FRAGMENT',
            ...logResult,
          });
        }
      } catch (err) {
        const logResult = await logPendingReplication({
          txId,
          sourceNode: currentNodeRole,
          targetNode: step.node,
          operation: step.operation,
          serviceId,
          payload: step.record ?? merged,
        });
        queuedForRecovery.push({
          node: step.node,
          operation: step.operation,
          error: err.code || err.message,
          ...logResult,
        });
      }
    }
  }, isolationLevel);

  return { txId, originNode: currentNodeRole, targetNodes, applied, queuedForRecovery, record: merged };
}

module.exports = {
  applyOperationOnNode,
  writeAndReplicate,
  updateWithLock,
};