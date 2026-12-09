/**
 * tests/cleanup.js - reset the cluster after demos or test runs.
 *
 *   node tests/cleanup.js            dry run: only reports what it would change
 *   node tests/cleanup.js --apply    actually makes the changes
 *   node tests/cleanup.js --apply --logs   also deletes APPLIED rows from replication_log
 *
 * What it does, on every node it can reach:
 *   1. Deletes leftover recovery-test rows (service_id starts with "RT-").
 *   2. Restores the Case #2 / #3 test row (default 15086865) on Node 1 and Node 2
 *      to its seed values (max_delay 1, service_type Intercity, is_cancelled 0).
 *   3. With --logs: deletes APPLIED replication_log rows. PENDING rows are NEVER deleted.
 *   4. Prints row counts and compares them with 20000 / 10000 / 10000.
 *
 * Optional overrides: TEST_ID, ORIG_MAX_DELAY, ORIG_SERVICE_TYPE, ORIG_IS_CANCELLED.
 * If a node has PENDING log rows, run recovery first (POST /api/recovery/:node), then rerun this.
 */
const path = require('path');
const mysql = require(path.join(__dirname, '../backend/node_modules/mysql2/promise'));
const { nodes } = require('../backend/src/config/nodes');

const APPLY = process.argv.includes('--apply');
const CLEAR_LOGS = process.argv.includes('--logs');
const TEST_ID = process.env.TEST_ID || '15086865';
const ORIG = {
  max_delay: Number(process.env.ORIG_MAX_DELAY ?? 1),
  service_type: process.env.ORIG_SERVICE_TYPE || 'Intercity',
  is_cancelled: Number(process.env.ORIG_IS_CANCELLED ?? 0),
};
const EXPECTED = { node1: 20000, node2: 10000, node3: 10000 };
const HAS_DEMO_ROW = ['node1', 'node2']; // 2025-01-01 lives on Node 1 + Node 2

const one = async (conn, sql, params = []) => (await conn.query(sql, params))[0];

async function cleanNode(key) {
  const cfg = nodes[key];
  let conn;
  try {
    conn = await mysql.createConnection({
      host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password,
      database: cfg.database, connectTimeout: 3000, dateStrings: true,
    });
  } catch (err) {
    console.log(`\n[${key}] UNREACHABLE (${err.code || err.message}) - skipped`);
    return { key, ok: false, reachable: false };
  }
  console.log(`\n[${key}] ${cfg.host}:${cfg.port}/${cfg.database}`);
  let ok = true;
  try {
    // 1. leftover recovery-test rows
    const rt = (await one(conn, "SELECT COUNT(*) AS n FROM train_services WHERE service_id LIKE 'RT-%'"))[0].n;
    console.log(`  recovery-test rows (RT-*): ${rt}`);
    if (rt > 0 && APPLY) {
      await one(conn, "DELETE FROM train_services WHERE service_id LIKE 'RT-%'");
      console.log(`  -> deleted ${rt}`);
    }

    // 2. demo/test row back to seed values
    if (HAS_DEMO_ROW.includes(key)) {
      const rows = await one(conn,
        'SELECT max_delay, service_type, is_cancelled FROM train_services WHERE service_id = ?', [TEST_ID]);
      if (!rows.length) {
        console.log(`  test row ${TEST_ID}: NOT FOUND`);
        ok = false;
      } else {
        const r = rows[0];
        const same = Number(r.max_delay) === ORIG.max_delay && r.service_type === ORIG.service_type &&
          Number(r.is_cancelled) === ORIG.is_cancelled;
        console.log(`  test row ${TEST_ID}: max_delay=${r.max_delay}, service_type=${r.service_type}, ` +
          `is_cancelled=${r.is_cancelled} ${same ? '(already original)' : '(differs from seed)'}`);
        if (!same && APPLY) {
          await one(conn,
            'UPDATE train_services SET max_delay = ?, service_type = ?, is_cancelled = ? WHERE service_id = ?',
            [ORIG.max_delay, ORIG.service_type, ORIG.is_cancelled, TEST_ID]);
          console.log('  -> restored to seed values');
        }
      }
    }

    // 3. replication log
    const log = await one(conn, 'SELECT status, COUNT(*) AS n FROM replication_log GROUP BY status');
    const byStatus = Object.fromEntries(log.map((x) => [x.status, Number(x.n)]));
    console.log(`  replication_log: ${JSON.stringify(byStatus)}`);
    if (byStatus.PENDING) {
      console.log('  !! PENDING entries exist: run recovery first (POST /api/recovery/:node). Not deleting them.');
      ok = false;
    }
    if (CLEAR_LOGS && byStatus.APPLIED && APPLY) {
      await one(conn, "DELETE FROM replication_log WHERE status = 'APPLIED'");
      console.log(`  -> deleted ${byStatus.APPLIED} APPLIED log rows`);
    }

    // 4. final count
    const total = Number((await one(conn, 'SELECT COUNT(*) AS n FROM train_services'))[0].n);
    const dryRt = APPLY ? 0 : rt;
    const good = total - dryRt === EXPECTED[key];
    console.log(`  row count: ${total}${dryRt ? ` (would be ${total - dryRt} after cleanup)` : ''} ` +
      `- expected ${EXPECTED[key]} ${good ? 'OK' : 'MISMATCH'}`);
    if (!good) ok = false;
  } finally {
    await conn.end().catch(() => {});
  }
  return { key, ok, reachable: true };
}

(async () => {
  console.log(APPLY ? 'MODE: APPLY (changes will be made)' : 'MODE: DRY RUN (no changes; add --apply to clean up)');
  const results = [];
  for (const key of ['node1', 'node2', 'node3']) results.push(await cleanNode(key));
  const bad = results.filter((r) => !r.ok);
  console.log(`\n${bad.length ? 'NEEDS ATTENTION: ' + bad.map((r) => r.key).join(', ') : 'ALL CLEAN'}`);
  process.exit(bad.length ? 1 : 0);
})();