const { getPool, IS_NODE_ONLINE } = require('../config/db');

/**
 * Concurrency Control Service (Step 3 Hook)
 *
 * Provides transaction execution with configurable SQL isolation levels.
 * TODO (Step 3 Teammate): Extend with distributed locking / global concurrency
 * coordination and experiment logging across all 3 concurrency test cases.
 */
const VALID_ISOLATION_LEVELS = [
  'READ UNCOMMITTED',
  'READ COMMITTED',
  'REPEATABLE READ',
  'SERIALIZABLE',
];

const DEFAULT_ISOLATION_LEVEL = 'REPEATABLE READ';

function resolveIsolationLevel(level) {
  if (!level) return DEFAULT_ISOLATION_LEVEL;
  const normalized = String(level).trim().toUpperCase();
  if (!VALID_ISOLATION_LEVELS.includes(normalized)) {
    throw new Error(
      `Invalid isolation level "${level}". Allowed: ${VALID_ISOLATION_LEVELS.join(', ')}`
    );
  }
  return normalized;
}

/**
 * Runs a unit of work inside a MySQL transaction on the specified node
 * using the requested SQL isolation level.
 */
async function withTransaction(nodeKey, workFn, isolationLevel = DEFAULT_ISOLATION_LEVEL) {
  const level = resolveIsolationLevel(isolationLevel);

  if (!IS_NODE_ONLINE[nodeKey]) {
    throw new Error(`Node ${nodeKey} is simulated offline.`);
  }
  
  const pool = getPool(nodeKey);
  const conn = await pool.getConnection();

  try {
    await conn.query(`SET TRANSACTION ISOLATION LEVEL ${level}`);
    await conn.beginTransaction();
    const result = await workFn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch (_rollbackErr) {
      // Connection may already be closed during simulated node crashes
    }
    throw err;
  } finally {
    conn.release();
  }
}


// lockRow(conn, serviceId)
//   TODO: SELECT service_id, service_date, service_type, origin_station, max_delay, is_cancelled
//         FROM train_services WHERE service_id = ? FOR UPDATE
//   TODO: return rows[0], or null if the row does not exist
//   NOTE: call it only INSIDE withTransaction, otherwise the lock is released immediately.
//   Export it next to withTransaction.
async function lockRow(conn, serviceId) {
  const [rows] = await conn.query(
    'SELECT * FROM train_services WHERE service_id = ? FOR UPDATE',
    [serviceId]
  );
  return rows[0] || null;
}

module.exports = {
  VALID_ISOLATION_LEVELS,
  DEFAULT_ISOLATION_LEVEL,
  resolveIsolationLevel,
  withTransaction,
  lockRow,
};
