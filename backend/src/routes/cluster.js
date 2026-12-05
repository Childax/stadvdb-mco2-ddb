const express = require('express');
const {
  NODE_KEYS,
  currentNodeRole,
  getPool,
  pingNode,
  IS_NODE_ONLINE,
  setNodeOnline,
} = require('../config/db');
const { FRAGMENTATION_CUTOFF } = require('../utils/sharding');
const { recoverNode } = require('../services/recovery');

const router = express.Router();

/**
 * GET /api/cluster/status
 * Reports live connectivity, latency, and row counts across all 3 DDB nodes.
 */
router.get('/status', async (_req, res) => {
  const statuses = await Promise.all(NODE_KEYS.map((key) => pingNode(key)));
  const node1 = statuses.find((s) => s.node === 'node1');
  const node2 = statuses.find((s) => s.node === 'node2');
  const node3 = statuses.find((s) => s.node === 'node3');

  const allOnline = statuses.every((s) => s.online);
  const countConsistent =
    allOnline && node1.rowCount === node2.rowCount + node3.rowCount;

  res.json({
    currentNodeRole,
    fragmentationRule: {
      column: 'service_date',
      cutoff: FRAGMENTATION_CUTOFF,
      node1: 'ALL rows (Central)',
      node2: `service_date < '${FRAGMENTATION_CUTOFF}'`,
      node3: `service_date >= '${FRAGMENTATION_CUTOFF}'`,
    },
    allOnline,
    countConsistent,
    nodes: statuses,
    timestamp: new Date().toISOString(),
  });
});

/**
 * GET /api/cluster/nodes/:nodeKey/services
 * Direct per-node inspection endpoint for verifying fragmentation & replication during demos.
 */
router.get('/nodes/:nodeKey/services', async (req, res) => {
  const { nodeKey } = req.params;
  if (!NODE_KEYS.includes(nodeKey)) {
    return res.status(400).json({
      error: `Invalid nodeKey "${nodeKey}". Expected one of: ${NODE_KEYS.join(', ')}`,
    });
  }

  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 1000);
  const offset = Math.max(Number(req.query.offset) || 0, 0);

  try {
    const pool = getPool(nodeKey);
    const [rows] = await pool.query(
      'SELECT service_id, service_date, service_type, origin_station, max_delay, is_cancelled FROM train_services ORDER BY service_date ASC, service_id ASC LIMIT ? OFFSET ?',
      [limit, offset]
    );
    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM train_services');
    return res.json({ node: nodeKey, total: Number(total), count: rows.length, rows });
  } catch (err) {
    return res.status(503).json({
      node: nodeKey,
      error: `Node "${nodeKey}" is unreachable`,
      detail: err.code || err.message,
    });
  }
});

/**
 * POST /api/cluster/nodes/:nodeKey/status
 * Simulates a node going online or offline.
 */
router.post('/nodes/:nodeKey/status', (req, res) => {
  const { nodeKey } = req.params;
  const { online } = req.body;

  if (!NODE_KEYS.includes(nodeKey)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid node key.',
    });
  }

  if (typeof online !== 'boolean') {
    return res.status(400).json({
      success: false,
      message: 'The online field must be true or false.',
    });
  }

  setNodeOnline(nodeKey, online);

  return res.json({
    success: true,
    node: nodeKey,
    online: IS_NODE_ONLINE[nodeKey],
    message: `${nodeKey} is now ${online ? 'online' : 'offline'} (simulated).`,
  });
});


/**
 * POST /api/cluster/nodes/:nodeKey/status
 * Simulates a node going online or offline.
 */
router.post('/nodes/:nodeKey/status', (req, res) => {
  const { nodeKey } = req.params;
  const { online } = req.body;

  if (!NODE_KEYS.includes(nodeKey)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid node key.',
    });
  }

  if (typeof online !== 'boolean') {
    return res.status(400).json({
      success: false,
      message: 'The online field must be true or false.',
    });
  }

  setNodeOnline(nodeKey, online);

  return res.json({
    success: true,
    node: nodeKey,
    online: IS_NODE_ONLINE[nodeKey],
    message: `${nodeKey} is now ${online ? 'online' : 'offline'} (simulated).`,
  });
});

/**
 * POST /api/cluster/recover/:nodeKey
 * Replays pending operations from other nodes
 * onto the recovered target node.
 */
router.post('/recover/:nodeKey', async (req, res) => {
  const { nodeKey } = req.params;

  if (!NODE_KEYS.includes(nodeKey)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid node key.',
    });
  }

  try {
    // Check whether the recovered node is reachable.
    const targetStatus = await pingNode(nodeKey);

    if (!targetStatus.online) {
      return res.status(503).json({
        success: false,
        message: `${nodeKey} is still offline.`,
      });
    }

    const recoveryResults = [];

    // Check every other node for pending operations
    // intended for the recovered node.
    for (const sourceNode of NODE_KEYS) {
      if (sourceNode === nodeKey) continue;

      try {
        const result = await recoverNode(nodeKey, sourceNode);
        recoveryResults.push(result);
      } catch (err) {
        recoveryResults.push({
          sourceNode,
          targetNode: nodeKey,
          error: err.code || err.message,
        });
      }
    }

    return res.json({
      success: true,
      message: `Recovery process completed for ${nodeKey}.`,
      targetNode: nodeKey,
      recoveryResults,
    });

  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Recovery process failed.',
      error: err.code || err.message,
    });
  }
});

module.exports = router;
