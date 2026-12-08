/**
 * Shared helpers for the concurrency + recovery test scripts.
 *
 * Backend URLs default to the local ports from .env.example.
 * Override with:  set NODE_URLS=http://ip1:3001,http://ip2:3001,http://ip3:3001
 */
const fs = require('fs');
const path = require('path');

const DEFAULT_URLS = ['http://10.20.200.158:3001', 'http://10.20.200.159:3001', 'http://10.20.200.157:3001'];
const NODE_URLS = process.env.NODE_URLS ? process.env.NODE_URLS.split(',') : DEFAULT_URLS;

// Real row from db/node2_fragment/seed.sql (2025-01-01, so it lives on Node 1 + Node 2).
const TEST_ID = process.env.TEST_ID || '15086865';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One HTTP call that records start/end time and never throws. */
async function timedRequest(label, url, options = {}) {
  const startedAt = Date.now();
  try {
    const res = await fetch(url, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
    const body = await res.json().catch(() => null);
    return { label, url, status: res.status, body, startedAt, endedAt: Date.now() };
  } catch (err) {
    return { label, url, status: 0, error: err.code || err.message, startedAt, endedAt: Date.now() };
  }
}

/** Fire all requests at the same moment. Each item: { label, url, options } */
async function fireParallel(requests) {
  return Promise.all(requests.map((r) => timedRequest(r.label, r.url, r.options)));
}

/** GET /api/cluster/status from one backend: online flags, row counts, countConsistent. */
async function getClusterStatus(baseUrl = NODE_URLS[0]) {
  const r = await timedRequest('status', `${baseUrl}/api/cluster/status`);
  return r.body;
}

/** Read the row straight from one node's DB through the cluster inspection endpoint. */
async function getRowOnNode(baseUrl, nodeKey, serviceId = TEST_ID) {
  // The per-node endpoint has no id filter, so page through and look for the id.
  const r = await timedRequest('row', `${baseUrl}/api/cluster/nodes/${nodeKey}/services?limit=1000`);
  const rows = r.body && r.body.rows ? r.body.rows : [];
  return rows.find((x) => String(x.service_id) === String(serviceId)) || null;
}

/** Append one run to tests/results/<caseName>.json (kept for the report appendix). */
function logResult(caseName, entry) {
  const dir = path.join(__dirname, 'results');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${caseName}.json`);
  let all = [];
  try { all = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { /* first run */ }
  all.push({ timestamp: new Date().toISOString(), ...entry });
  fs.writeFileSync(file, JSON.stringify(all, null, 2));
  return file;
}

module.exports = {
  NODE_URLS, TEST_ID, sleep, timedRequest, fireParallel,
  getClusterStatus, getRowOnNode, logResult,
};