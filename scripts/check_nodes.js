/**
 * Environment Connectivity Checker (Step 2)
 * Verifies that all 3 database node MySQL ports and backend API health endpoints
 * configured in .env are reachable.
 *
 * Usage:
 *   node scripts/check_nodes.js            # Check both MySQL ports and API /api/health
 *   node scripts/check_nodes.js --db-only  # Check MySQL ports only
 */
const fs = require('fs');
const http = require('http');
const https = require('https');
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

function checkHttpHealth(baseUrl, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const start = Date.now();
    let url;
    try {
      url = new URL('/api/health', baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
    } catch (err) {
      resolve({ ok: false, detail: `invalid URL (${err.message})`, latencyMs: 0 });
      return;
    }

    const client = url.protocol === 'https:' ? https : http;
    let settled = false;
    const finish = (ok, detail) => {
      if (settled) return;
      settled = true;
      resolve({ ok, detail, latencyMs: Date.now() - start });
    };

    const req = client.get(url, { timeout: timeoutMs }, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          finish(true, `HTTP ${res.statusCode} ${body.trim().slice(0, 80)}`);
        } else {
          finish(false, `HTTP ${res.statusCode}`);
        }
      });
    });

    req.on('timeout', () => {
      req.destroy();
      finish(false, `timeout after ${timeoutMs}ms`);
    });
    req.on('error', (err) => finish(false, err.message));
  });
}

async function main() {
  const dbOnly = process.argv.includes('--db-only');
  const env = loadEnv(path.resolve(__dirname, '../.env'));

  const dbTargets = [
    {
      label: 'Node 1 (Central)',
      host: env.NODE1_HOST || '127.0.0.1',
      port: Number(env.NODE1_PORT || 3306),
      apiUrl: env.NODE1_API_URL || 'http://127.0.0.1:3001',
    },
    {
      label: 'Node 2 (Fragment 1)',
      host: env.NODE2_HOST || '127.0.0.1',
      port: Number(env.NODE2_PORT || 3307),
      apiUrl: env.NODE2_API_URL || 'http://127.0.0.1:3002',
    },
    {
      label: 'Node 3 (Fragment 2)',
      host: env.NODE3_HOST || '127.0.0.1',
      port: Number(env.NODE3_PORT || 3308),
      apiUrl: env.NODE3_API_URL || 'http://127.0.0.1:3003',
    },
  ];

  console.log('Checking MySQL TCP connectivity to all 3 DDB nodes...\n');
  let allOk = true;
  for (const t of dbTargets) {
    const res = await checkTcpPort(t.host, t.port);
    const status = res.ok ? 'OK' : 'FAIL';
    if (!res.ok) allOk = false;
    console.log(`[${status}] DB  ${t.label} (${t.host}:${t.port}) — ${res.detail} (${res.latencyMs}ms)`);
  }

  if (!dbOnly) {
    console.log('\nChecking Backend API /api/health across all 3 DDB nodes...\n');
    for (const t of dbTargets) {
      const res = await checkHttpHealth(t.apiUrl);
      const status = res.ok ? 'OK' : 'FAIL';
      if (!res.ok) allOk = false;
      console.log(`[${status}] API ${t.label} (${t.apiUrl}/api/health) — ${res.detail} (${res.latencyMs}ms)`);
    }
  }

  process.exit(allOk ? 0 : 1);
}

main();
