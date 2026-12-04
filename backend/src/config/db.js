const mysql = require("mysql2/promise");
const fs = require("fs");
const path = require("path");
const { currentNodeRole, nodes } = require("./nodes");

const NODE_KEYS = Object.keys(nodes);
const pools = {};

function createPoolForNode(nodeKey) {
  const cfg = nodes[nodeKey];
  if (!cfg) {
    throw new Error(`Unknown node key: ${nodeKey}`);
  }

  const certPath = path.join(__dirname, "../../certs", `${nodeKey}_public_key.pem`);
  const serverPublicKey = fs.existsSync(certPath)
    ? fs.readFileSync(certPath, "utf8")
    : undefined;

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
    dateStrings: true,
    enableKeepAlive: true,
    ssl: { rejectUnauthorized: false },
    ...(serverPublicKey && { serverPublicKey }),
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
};
