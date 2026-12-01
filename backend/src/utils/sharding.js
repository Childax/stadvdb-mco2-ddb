const { getPool, currentNodeRole } = require('../config/db');

/**
 * Horizontal Fragmentation Rule (Step 2):
 *   - Node 1 (Central):  ALL rows
 *   - Node 2 (Fragment): service_date <  '2025-07-01' (H1 2025)
 *   - Node 3 (Fragment): service_date >= '2025-07-01' (H2 2025)
 */
const FRAGMENTATION_CUTOFF = '2025-07-01';
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function normalizeDate(value) {
  if (!value) {
    throw new Error('service_date is required for fragmentation routing');
  }
  const str = String(value).slice(0, 10);
  if (!DATE_REGEX.test(str)) {
    throw new Error(`Invalid service_date format "${value}". Expected YYYY-MM-DD.`);
  }
  return str;
}

/**
 * Deterministically maps a service_date to its owning fragment node ('node2' or 'node3').
 */
function getFragmentNode(serviceDate) {
  const dateStr = normalizeDate(serviceDate);
  return dateStr < FRAGMENTATION_CUTOFF ? 'node2' : 'node3';
}

/**
 * Returns both the Central node and the owning fragment node for a given service_date.
 */
function getTargetNodes(serviceDate) {
  const fragment = getFragmentNode(serviceDate);
  return {
    central: 'node1',
    fragment,
    all: ['node1', fragment],
  };
}

/**
 * Returns whether updating service_date moves a row from one fragment to the other.
 */
function isFragmentChanged(oldDate, newDate) {
  return getFragmentNode(oldDate) !== getFragmentNode(newDate);
}

/**
 * Transparently locates a row by service_id across the cluster.
 * Tries the local node first, then falls back to Central (node1), then the fragments
 * so reads remain transparent even if one node is down.
 */
async function findRowAcrossNodes(serviceId) {
  const searchOrder = Array.from(new Set([currentNodeRole, 'node1', 'node2', 'node3']));

  for (const nodeKey of searchOrder) {
    try {
      const pool = getPool(nodeKey);
      const [rows] = await pool.query(
        'SELECT service_id, service_date, service_type, origin_station, max_delay, is_cancelled FROM train_services WHERE service_id = ?',
        [serviceId]
      );
      if (rows.length > 0) {
        return {
          row: rows[0],
          servedBy: nodeKey,
          ownerFragment: getFragmentNode(rows[0].service_date),
        };
      }
    } catch (_err) {
      // Node unreachable — continue fallback order for availability/transparency
    }
  }

  return null;
}

/**
 * Transparently fetches all rows in the logical table.
 * Prefers Central (node1); if Central is unavailable, unions Node 2 and Node 3.
 */
async function readAllRowsTransparently({ limit = 100, offset = 0 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 1000);
  const safeOffset = Math.max(Number(offset) || 0, 0);

  // Try Central (node1) first
  try {
    const pool = getPool('node1');
    const [rows] = await pool.query(
      'SELECT service_id, service_date, service_type, origin_station, max_delay, is_cancelled FROM train_services ORDER BY service_date ASC, service_id ASC LIMIT ? OFFSET ?',
      [safeLimit, safeOffset]
    );
    return { rows, servedBy: ['node1'] };
  } catch (_err) {
    // Fallback: union Node 2 + Node 3 when Central is offline
  }

  const combined = [];
  const servedBy = [];

  for (const frag of ['node2', 'node3']) {
    try {
      const pool = getPool(frag);
      const [rows] = await pool.query(
        'SELECT service_id, service_date, service_type, origin_station, max_delay, is_cancelled FROM train_services'
      );
      combined.push(...rows);
      servedBy.push(frag);
    } catch (_err) {
      // Fragment unreachable — return available partial data
    }
  }

  combined.sort(
    (a, b) =>
      String(a.service_date).localeCompare(String(b.service_date)) ||
      String(a.service_id).localeCompare(String(b.service_id))
  );

  return {
    rows: combined.slice(safeOffset, safeOffset + safeLimit),
    servedBy,
    degraded: servedBy.length < 2,
  };
}

module.exports = {
  FRAGMENTATION_CUTOFF,
  normalizeDate,
  getFragmentNode,
  getTargetNodes,
  isFragmentChanged,
  findRowAcrossNodes,
  readAllRowsTransparently,
};
