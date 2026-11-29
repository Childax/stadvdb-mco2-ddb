/**
 * Environment Connectivity Checker (Step 2)
 * Verifies that all 3 database node hosts/ports configured in .env are reachable.
 */
const fs = require('fs');
const net = require('net');
const path = require('path');

function loadEnv(envPath) {
  if (!fs.existsSync(envPath)) {
    console.warn('Warning: .env not found. Falling back to .env.example defaults.');
    return {};
  }
  const env = {};
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    env[key] = val;
  }
  return env;
}

function checkTcpPort(host, port, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const start = Date.now();
    let settled = false;

    const finish = (ok, detail) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ok, detail, latencyMs: Date.now() - start });
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true, 'reachable'));
    socket.once('timeout', () => finish(false, `timeout after ${timeoutMs}ms`));
    socket.once('error', (err) => finish(false, err.message));
    socket.connect(port, host);
  });
}

async function main() {
  const env = loadEnv(path.resolve(__dirname, '../.env'));
  const targets = [
    {
      label: 'Node 1 (Central)',
      host: env.NODE1_HOST || '127.0.0.1',
      port: Number(env.NODE1_PORT || 3306),
    },
    {
      label: 'Node 2 (Fragment 1)',
      host: env.NODE2_HOST || '127.0.0.1',
      port: Number(env.NODE2_PORT || 3307),
    },
    {
      label: 'Node 3 (Fragment 2)',
      host: env.NODE3_HOST || '127.0.0.1',
      port: Number(env.NODE3_PORT || 3308),
    },
  ];

  console.log('Checking TCP connectivity to all 3 DDB nodes...\n');
  let allOk = true;
  for (const t of targets) {
    const res = await checkTcpPort(t.host, t.port);
    const status = res.ok ? 'OK' : 'FAIL';
    if (!res.ok) allOk = false;
    console.log(`[${status}] ${t.label} (${t.host}:${t.port}) — ${res.detail} (${res.latencyMs}ms)`);
  }

  process.exit(allOk ? 0 : 1);
}

main();
