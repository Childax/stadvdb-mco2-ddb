/**
 * DEMO COPY: identical to the original, except it pauses once (first run) before the row is
 * restored, so the changed row can be shown in the web app. Keep in tests/concurrency/.

 * Step 3 — Concurrency Case #3:
 * Concurrent transactions in two or more nodes are WRITING (update) the same data item.
 *
 * Goes through the app's REAL write path: PUT /api/services/:id (with isolationLevel in the body),
 * fired at the same moment at different backends (NODE_URLS).
 *
 * Two scenarios, each run RUNS_PER_LEVEL times under every isolation level:
 *
 *   different-field : 3 writers each change a DIFFERENT column of the same row.
 *                     A correct system keeps all 3 changes. If one is missing => LOST UPDATE.
 *   same-field      : 3 writers set the SAME column to 3 different values.
 *                     The final value must be exactly one of them, equal on every node.
 *
 * Checks after every run: HTTP results, deadlock/lock-timeout errors, Node 1 == fragment node,
 * row counts consistent, new PENDING rows in replication_log. The row is restored afterwards.
 *
 * Label the code you are testing so before/after-fix results can be compared:
 *   set CODE_LABEL=before-fix      (then later)      set CODE_LABEL=after-fix
 *
 * Run:  node tests/concurrency/case3_concurrent_writes.js
 *
 * NOTE: expect FAIL lines on the current code. A lost update is the finding, not a test bug.
 */
const path = require('path');
const mysql = require(path.join(__dirname, '../../backend/node_modules/mysql2/promise'));
const { nodes } = require('../../backend/src/config/nodes');
const {
  NODE_URLS, TEST_ID, sleep, fireParallel, getClusterStatus, logResult,
} = require('../helpers');

const LEVELS = ['READ COMMITTED', 'REPEATABLE READ', 'SERIALIZABLE'];
const SCENARIOS = ['different-field', 'same-field'];
// ---- DEMO COPY: pauses ONCE (first run) before the row is restored, so you can show the web app ----
let demoPaused = false;
const demoPause = (msg) => new Promise((resolve) => {
  if (demoPaused) return resolve();
  demoPaused = true;
  const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout });
  rl.question(`\n>>> ${msg}\n    Press Enter to restore the row and continue... `, () => { rl.close(); resolve(); });
});
const RUNS_PER_LEVEL = 3;
const WRITERS = 3;
const CODE_LABEL = process.env.CODE_LABEL || 'unlabeled';
const COLS = ['max_delay', 'service_type', 'is_cancelled'];

const connect = (nodeKey) =>
  mysql.createConnection({
    host: nodes[nodeKey].host,
    port: nodes[nodeKey].port,
    user: nodes[nodeKey].user,
    password: nodes[nodeKey].password,
    database: nodes[nodeKey].database,
    dateStrings: true,
  });

const readRow = async (conn) => {
  const [rows] = await conn.query(
    'SELECT max_delay, service_type, is_cancelled FROM train_services WHERE service_id = ?', [TEST_ID]);
  return rows.length ? rows[0] : null;
};

const restoreRow = (conn, row) =>
  conn.query(
    'UPDATE train_services SET max_delay = ?, service_type = ?, is_cancelled = ? WHERE service_id = ?',
    [row.max_delay, row.service_type, row.is_cancelled, TEST_ID]);

const pendingCount = async (conns) => {
  let total = 0;
  for (const c of conns) {
    const [r] = await c.query(
      "SELECT COUNT(*) AS n FROM replication_log WHERE service_id = ? AND status = 'PENDING'", [TEST_ID]);
    total += Number(r[0].n);
  }
  return total;
};

function buildBodies(scenario, level, original, run) {
  if (scenario === 'different-field') {
    return [
      { max_delay: original.max_delay + 111, isolationLevel: level },
      { service_type: `TEST-${run}`, isolationLevel: level },
      { is_cancelled: original.is_cancelled ? 0 : 1, isolationLevel: level },
    ];
  }
  return [111, 222, 333].map((d) => ({ max_delay: original.max_delay + d, isolationLevel: level }));
}

async function runOnce(level, scenario, run, summary) {
  const n1 = await connect('node1');
  const n2 = await connect('node2'); // test row lives on Node 1 + Node 2 (date 2025-01-01)
  const n3 = await connect('node3'); // only used to count PENDING log rows

  try {
    const orig1 = await readRow(n1);
    const orig2 = await readRow(n2);
    if (!orig1 || !orig2) throw new Error(`Test row ${TEST_ID} must exist on node1 AND node2`);
    if (JSON.stringify(orig1) !== JSON.stringify(orig2)) {
      throw new Error('Start state is already inconsistent between node1 and node2. Reset the data first.');
    }
    const pendingBefore = await pendingCount([n1, n2, n3]);

    // Fire the concurrent writes, each at a different backend.
    const bodies = buildBodies(scenario, level, orig1, run);
    const requests = bodies.map((b, i) => ({
      label: `writer${i + 1}`,
      url: `${NODE_URLS[i % NODE_URLS.length]}/api/services/${TEST_ID}`,
      options: { method: 'PUT', body: JSON.stringify(b) },
    }));
    const results = await fireParallel(requests);
    await sleep(300);

    const final1 = await readRow(n1);
    const final2 = await readRow(n2);
    const nodesAgree = JSON.stringify(final1) === JSON.stringify(final2);
    const status = await getClusterStatus();
    const pendingAfter = await pendingCount([n1, n2, n3]);

    const httpOk = results.map((r) => r.status);
    const allHttpOk = results.every((r) => r.status === 200);
    const blob = JSON.stringify(results.map((r) => r.body || r.error));
    const deadlocks = (blob.match(/DEADLOCK/gi) || []).length;
    const lockTimeouts = (blob.match(/LOCK_WAIT_TIMEOUT/gi) || []).length;
    const queued = results.reduce(
      (n, r) => n + (r.body && r.body.queuedForRecovery ? r.body.queuedForRecovery.length : 0), 0);
    const slowestMs = Math.max(...results.map((r) => r.endedAt - r.startedAt));

    let lostUpdate = null;
    let lostFields = [];
    let finalIsOneOfSubmitted = null;
    if (scenario === 'different-field') {
      const expected = {
        max_delay: bodies[0].max_delay,
        service_type: bodies[1].service_type,
        is_cancelled: bodies[2].is_cancelled,
      };
      lostFields = COLS.filter((c) => String(final1[c]) !== String(expected[c]));
      lostUpdate = lostFields.length > 0;
    } else {
      finalIsOneOfSubmitted = bodies.map((b) => b.max_delay).includes(final1.max_delay);
    }

    const pass =
      allHttpOk && nodesAgree && (status ? status.countConsistent === true : false) &&
      (scenario === 'different-field' ? lostUpdate === false : finalIsOneOfSubmitted === true);

    const entry = {
      codeLabel: CODE_LABEL, isolationLevel: level, scenario, run, pass,
      httpStatuses: httpOk, deadlocks, lockTimeouts, queuedForRecovery: queued,
      newPendingLogRows: pendingAfter - pendingBefore,
      lostUpdate, lostFields, finalIsOneOfSubmitted, nodesAgree,
      countConsistent: status ? status.countConsistent : null,
      final: final1, slowestMs,
    };
    logResult('case3', entry);

    const key = `${level} | ${scenario}`;
    summary[key] = summary[key] || { runs: 0, passes: 0, lost: 0, deadlocks: 0, disagree: 0 };
    summary[key].runs++;
    if (pass) summary[key].passes++;
    if (lostUpdate) summary[key].lost++;
    summary[key].deadlocks += deadlocks + lockTimeouts;
    if (!nodesAgree) summary[key].disagree++;

    console.log(
      `  ${level.padEnd(16)} ${scenario.padEnd(15)} run ${run}: ${pass ? 'PASS' : 'FAIL'}  ` +
      `http=[${httpOk}] lost=${lostUpdate === null ? 'n/a' : lostUpdate}${lostFields.length ? ` (${lostFields})` : ''} ` +
      `agree=${nodesAgree} deadlocks=${deadlocks + lockTimeouts} newPending=${pendingAfter - pendingBefore} ${slowestMs}ms`
    );

    await demoPause('DEMO PAUSE (Case #3): three concurrent writers just finished. Show the dashboard: max_delay, service_type and is_cancelled should ALL show new values (no lost update).');
    await restoreRow(n1, orig1);
    await restoreRow(n2, orig2);
    return pass;
  } finally {
    for (const c of [n1, n2, n3]) { try { await c.end(); } catch (_) { /* ignore */ } }
  }
}

async function runCase3() {
  console.log(`Concurrency Case #3 — row ${TEST_ID}, code="${CODE_LABEL}"`);
  console.log(`  DB targets : node1=${nodes.node1.host}:${nodes.node1.port}/${nodes.node1.database}  ` +
              `node2=${nodes.node2.host}:${nodes.node2.port}/${nodes.node2.database}`);
  console.log(`  Backends   : ${NODE_URLS.join(', ')}`);
  console.log(`  ${LEVELS.length} levels x ${SCENARIOS.length} scenarios x ${RUNS_PER_LEVEL} runs\n`);

  const summary = {};
  let passed = 0;
  let total = 0;
  for (const level of LEVELS) {
    for (const scenario of SCENARIOS) {
      for (let run = 1; run <= RUNS_PER_LEVEL; run++) {
        total++;
        try { if (await runOnce(level, scenario, run, summary)) passed++; }
        catch (err) { console.log(`  ${level} ${scenario} run ${run}: ERROR ${err.message}`); }
      }
    }
  }

  console.log('\nSummary (per level and scenario):');
  for (const [k, s] of Object.entries(summary)) {
    console.log(`  ${k.padEnd(34)} pass ${s.passes}/${s.runs}  lostUpdates=${s.lost}  deadlock/timeouts=${s.deadlocks}  nodesDisagree=${s.disagree}`);
  }
  console.log(`\nCase #3 done: ${passed}/${total} passed. Log: tests/results/case3.json`);
}

runCase3();