const mysql = require("mysql2/promise");
const fs = require("fs");
const path = require("path");
const { currentNodeRole, nodes } = require("./nodes");

const NODE_KEYS = Object.keys(nodes);
const pools = {};
// Simulated availability status for each database node.
const IS_NODE_ONLINE = {
  node1: true,
  node2: true,
  node3: true,
};

function setNodeOnline(nodeKey, online) {
  if (!NODE_KEYS.includes(nodeKey)) {
    throw new Error(`Unknown node key: ${nodeKey}`);
  }

  IS_NODE_ONLINE[nodeKey] = online;
}

function createPoolForNode(nodeKey) {
  const cfg = nodes[nodeKey];

  if (!cfg) {
    throw new Error(`Unknown node key: ${nodeKey}`);
  }

  const certPath = path.join(
    __dirname,
    "../../certs",
    `${nodeKey}_public_key.pem`
  );

  const poolConfig = {
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    connectTimeout: 3000,
    dateStrings: true,
    enableKeepAlive: true,

    //for local dev, to take out later
    allowPublicKeyRetrieval: true,
  };

  if (fs.existsSync(certPath)) {
    poolConfig.serverPublicKey = fs.readFileSync(certPath, "utf8");
  }

  return mysql.createPool(poolConfig);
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
    if (!IS_NODE_ONLINE[nodeKey]) {
      return {
        node: nodeKey,
        name: nodes[nodeKey].name,
        host: nodes[nodeKey].host,
        port: nodes[nodeKey].port,
        online: false,
        rowCount: null,
        latencyMs: Date.now() - start,
        error: 'SIMULATED_OFFLINE',
      };
    }

  const pool = getPool(nodeKey);
  const [[row]] = await pool.query(
    "SELECT COUNT(*) AS rowCount FROM train_services",
  );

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
    Object.values(pools).map((pool) => pool.end().catch(() => {})),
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
  IS_NODE_ONLINE,
  setNodeOnline,
};
