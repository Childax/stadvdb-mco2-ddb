const mysql = require('mysql2/promise');
const { currentNodeRole, nodes } = require('./nodes');

const NODE_KEYS = Object.keys(nodes);
const pools = {};

function createPoolForNode(nodeKey) {
  const cfg = nodes[nodeKey];
  if (!cfg) {
    throw new Error(`Unknown node key: ${nodeKey}`);
  }

  return mysql.createPool({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    connectTimeout: 3000,
    dateStrings: true, // Keep DATE columns as 'YYYY-MM-DD' strings for deterministic sharding
  });
}

function getPool(nodeKey) {
  if (!pools[nodeKey]) {
    pools[nodeKey] = createPoolForNode(nodeKey);
  }
  return pools[nodeKey];
}

function getLocalPool() {
  return getPool(currentNodeRole);
}

async function pingNode(nodeKey) {
  const start = Date.now();
  try {
    const pool = getPool(nodeKey);
    const [[row]] = await pool.query('SELECT COUNT(*) AS rowCount FROM train_services');
    return {
      node: nodeKey,
      name: nodes[nodeKey].name,
      host: nodes[nodeKey].host,
      port: nodes[nodeKey].port,
      online: true,
      rowCount: Number(row.rowCount),
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      node: nodeKey,
      name: nodes[nodeKey]?.name || nodeKey,
      host: nodes[nodeKey]?.host,
      port: nodes[nodeKey]?.port,
      online: false,
      rowCount: null,
      latencyMs: Date.now() - start,
      error: err.code || err.message,
    };
  }
}

async function closeAllPools() {
  await Promise.all(
    Object.values(pools).map((pool) => pool.end().catch(() => {}))
  );
}

module.exports = {
  NODE_KEYS,
  currentNodeRole,
  nodes,
  getPool,
  getLocalPool,
  pingNode,
  closeAllPools,
};
