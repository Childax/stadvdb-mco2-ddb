/**
 * DEMO COPY: identical to the original, except it pauses once (first run) before the row is
 * restored, so the changed row can be shown in the web app. Keep in tests/concurrency/.

 * Step 3 — Concurrency Case #2:
 * One transaction is WRITING (update) while other concurrent transactions READ the same item.
 *
 * How it works (per isolation level, 3 runs each):
 *   1. A "writer" connection updates the test row on Node 1 and keeps the transaction OPEN.
 *   2. While it is open:
 *        a. 3 app readers  -> GET /api/services/:id through the backend (autocommit reads)
 *        b. 1 raw reader   -> a transaction using the SAME isolation level under test
 *   3. The writer commits (and the same change is applied to Node 2, like replication would).
 *   4. The raw reader reads AGAIN inside its still-open transaction, then app readers read again.
 *   5. The original value is restored.
 *
 * What it shows:
 *   - no dirty reads at any level (readers never see the uncommitted value)
 *   - READ COMMITTED     -> non-repeatable read (2nd read in the txn sees the new value)
 *   - REPEATABLE READ    -> stable snapshot (both reads see the old value)
 *   - SERIALIZABLE       -> the reader BLOCKS until the writer commits
 *
 * NOTE: the writer is held open by this test, not by the app, because the app's PUT commits
 * immediately. Case #3 exercises the app's real PUT path.
 *
 * Run:  node tests/concurrency/case2_read_write.js
 */
const path = require('path');
const mysql = require(path.join(__dirname, '../../backend/node_modules/mysql2/promise'));
const { nodes } = require('../../backend/src/config/nodes');
const {
  NODE_URLS, TEST_ID, sleep, fireParallel, getClusterStatus, logResult,
} = require('../helpers');

const LEVELS = ['READ COMMITTED', 'REPEATABLE READ', 'SERIALIZABLE'];
// ---- DEMO COPY: pauses ONCE (first run) before the row is restored, so you can show the web app ----
let demoPaused = false;
const demoPause = (msg) => new Promise((resolve) => {
  if (demoPaused) return resolve();
  demoPaused = true;
  const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout });
  rl.question(`\n>>> ${msg}\n    Press Enter to restore the row and continue... `, () => { rl.close(); resolve(); });
});
const RUNS_PER_LEVEL = 3;
const HOLD_MS = 1500; 

const connect = (nodeKey) =>
  mysql.createConnection({
    host: nodes[nodeKey].host,
    port: nodes[nodeKey].port,
    user: nodes[nodeKey].user,
    password: nodes[nodeKey].password,
    database: nodes[nodeKey].database,
    dateStrings: true,
  });

const readDelay = async (conn) => {
  const [rows] = await conn.query('SELECT max_delay FROM train_services WHERE service_id = ?', [TEST_ID]);
  return rows.length ? rows[0].max_delay : null;
};

const appReads = async (label) => {
  const reqs = NODE_URLS.map((base, i) => ({ label: `${label}-node${i + 1}`, url: `${base}/api/services/${TEST_ID}` }));
  const res = await fireParallel(reqs);
  return res.map((r) => ({ status: r.status, max_delay: r.body && r.body.row ? r.body.row.max_delay : null, ms: r.endedAt - r.startedAt }));
};

async function runOnce(level, run) {
  const n1 = await connect('node1');   // writer
  const n2 = await connect('node2');   // replica copy of the row
  const rd = await connect('node1');   // raw reader under the level being tested
  const check = await connect('node1');

  try {
    const original = await readDelay(check);
    if (original === null) throw new Error(`Test row ${TEST_ID} not found on node1`);
    const updated = original + 100;

    //update and keep the transaction open
    await n1.query(`SET TRANSACTION ISOLATION LEVEL ${level}`);
    await n1.beginTransaction();
    await n1.query('UPDATE train_services SET max_delay = ? WHERE service_id = ?', [updated, TEST_ID]);

    // app readers while the write is uncommitted
    const appBefore = await appReads('before');

    // raw reader under the tested level
    await rd.query(`SET TRANSACTION ISOLATION LEVEL ${level}`);
    await rd.beginTransaction();
    const t0 = Date.now();
    let firstValue = null;
    let firstDoneAt = null;
    const firstRead = readDelay(rd).then((v) => { firstValue = v; firstDoneAt = Date.now(); });
    await sleep(HOLD_MS);
    const blockedWhileWriterOpen = firstDoneAt === null; // still waiting => blocked by the writer

    // commit the writer, then apply the same change on Node 2 (replication stand-in)
    await n1.commit();
    await n2.query('UPDATE train_services SET max_delay = ? WHERE service_id = ?', [updated, TEST_ID]);
    await firstRead;
    const waitedMs = firstDoneAt - t0;

    // second read inside the same reader transaction, then close it
    const secondValue = await readDelay(rd);
    await rd.commit();
    const appAfter = await appReads('after');
    const node1Final = await readDelay(check);
    const [n2rows] = await n2.query('SELECT max_delay FROM train_services WHERE service_id = ?', [TEST_ID]);
    const node2Final = n2rows[0].max_delay;
    const status = await getClusterStatus();

    await demoPause('DEMO PAUSE (Case #2): the writer has committed. Row max_delay is now original+100 (1 -> 101). Show the dashboard.');
    //restore the original value on both nodes
    await check.query('UPDATE train_services SET max_delay = ? WHERE service_id = ?', [original, TEST_ID]);
    await n2.query('UPDATE train_services SET max_delay = ? WHERE service_id = ?', [original, TEST_ID]);

    const noDirtyRead =
      appBefore.every((r) => r.max_delay === original) &&
      (blockedWhileWriterOpen ? true : firstValue === original);
    const seesCommit = appAfter.every((r) => r.max_delay === updated);
    const nodesAgree = node1Final === updated && node2Final === updated;
    const pass = noDirtyRead && seesCommit && nodesAgree && status && status.countConsistent === true;

    const entry = {
      isolationLevel: level, run, pass, original, updated,
      appReadersBefore: appBefore.map((r) => r.max_delay),
      rawReaderBlocked: blockedWhileWriterOpen,
      rawReaderWaitedMs: waitedMs,
      rawReaderFirstRead: firstValue,
      rawReaderSecondRead: secondValue,
      nonRepeatableRead: firstValue !== secondValue,
      appReadersAfter: appAfter.map((r) => r.max_delay),
      noDirtyRead, seesCommit, nodesAgree,
      countConsistent: status ? status.countConsistent : null,
    };
    logResult('case2', entry);
    console.log(
      `  ${level.padEnd(16)} run ${run}: ${pass ? 'PASS' : 'FAIL'}  ` +
      `blocked=${blockedWhileWriterOpen} (${waitedMs}ms) read1=${firstValue} read2=${secondValue} ` +
      `nonRepeatable=${entry.nonRepeatableRead} dirty=${!noDirtyRead}`
    );
    return pass;
  } finally {
    for (const c of [n1, n2, rd, check]) { try { await c.end(); } catch (_) { /* ignore */ } }
  }
}

async function runCase2() {
  console.log(`Concurrency Case #2 — row ${TEST_ID}, ${LEVELS.length} levels x ${RUNS_PER_LEVEL} runs`);
  let passed = 0;
  let total = 0;
  for (const level of LEVELS) {
    for (let run = 1; run <= RUNS_PER_LEVEL; run++) {
      total++;
      try { if (await runOnce(level, run)) passed++; }
      catch (err) { console.log(`  ${level} run ${run}: ERROR ${err.message}`); }
    }
  }
  console.log(`Case #2 done: ${passed}/${total} passed. Log: tests/results/case2.json`);
}

runCase2();