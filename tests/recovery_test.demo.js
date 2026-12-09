/**
 * DEMO COPY of recovery_test.js: identical, except it pauses (1) before restarting MySQL and
 * (2) after recovery, before the cleanup deletes the test rows, so you can show the web app.
 * Keep in tests/. Run it the same way as recovery_test.js.
 */
/**
 * Step 4 - Global Failure and Recovery tests.
 *
 *   node tests/recovery_test.js node1   Cases 1-2 (central Node 1 is down)
 *   node tests/recovery_test.js node2   Cases 3-4 (fragment Node 2 is down)
 *   node tests/recovery_test.js node3   Cases 3-4 (fragment Node 3 is down)
 *
 * node1 : BASE_URL must be a FRAGMENT backend, e.g.
 *         BASE_URL=http://10.20.200.159:3001 node tests/recovery_test.js node1
 * node2/3: BASE_URL defaults to the central backend http://127.0.0.1:3001 (run on artemis)
 *
 * AUTO=1 : the script runs `systemctl stop mysql` / `systemctl start mysql` itself,
 *          so run it ON THE VM OF THE TARGET NODE (node1 -> artemis, node2 -> athena,
 *          node3 -> hera). For node2/node3 then use BASE_URL=http://10.20.200.158:3001.
 * no AUTO: it pauses and asks you to run those commands on the target VM.
 * Either way everything is verified through the backend API. Every run is appended to
 * tests/results/recovery_case*.json. It creates N test rows (service_id RT-...-k,
 * N = CONCURRENT env var, default 5), written CONCURRENTLY (all requests fired at
 * the same moment) while the target node is down, and deletes them at the end.
 */
const readline = require('readline');
const { execSync } = require('child_process');
const { sleep, timedRequest, logResult } = require('./helpers');

const target = process.argv[2];
if (!['node1', 'node2', 'node3'].includes(target)) {
  console.error('Usage: node tests/recovery_test.js node1|node2|node3');
  process.exit(1);
}
const centralDown = target === 'node1';
const BASE_URL = process.env.BASE_URL || (centralDown ? null : 'http://127.0.0.1:3001');
if (!BASE_URL) {
  console.error('For node1 runs set BASE_URL to a fragment backend, e.g.');
  console.error('  set BASE_URL=http://10.20.200.159:3001');
  process.exit(1);
}

const VM = {
  node1: 'artemis (10.20.200.158)',
  node2: 'athena (10.20.200.159)',
  node3: 'hera (10.20.200.157)',
};
const FIELDS = ['service_date', 'service_type', 'origin_station', 'max_delay', 'is_cancelled'];

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) =>
  new Promise((resolve) => rl.question(`\n>>> ${q}\n    Press Enter when done... `, () => resolve()));

const AUTO = process.env.AUTO === '1';
let mysqlStopped = false;
async function mysqlCtl(action) {
  if (!AUTO) return ask(`On ${VM[target]} run:  systemctl ${action} mysql`);
  console.log(`\n>>> AUTO: systemctl ${action} mysql (on this VM)`);
  execSync(`systemctl ${action} mysql`, { stdio: 'inherit' });
  mysqlStopped = action === 'stop';
  return null;
}

const checks = [];
function check(caseName, name, ok, detail = '') {
  checks.push({ caseName, name, ok });
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? '  (' + detail + ')' : ''}`);
  return ok;
}

const api = (method, path, body) =>
  timedRequest(`${method} ${path}`, `${BASE_URL}${path}`, {
    method,
    body: body ? JSON.stringify(body) : undefined,
  });

const ms = (r) => `${r.endedAt - r.startedAt}ms`;
const counts = (s) => Object.fromEntries(s.nodes.map((n) => [n.node, n.rowCount]));
const sameRow = (a, b) => !!a && !!b && FIELDS.every((f) => String(a[f]) === String(b[f]));

async function status() {
  return (await api('GET', '/api/cluster/status')).body;
}

async function waitForNode(node, wantOnline, tries = 10) {
  for (let i = 0; i < tries; i++) {
    const s = await status();
    const n = s && s.nodes && s.nodes.find((x) => x.node === node);
    if (n && n.online === wantOnline) return s;
    await sleep(2000);
  }
  return null;
}

async function rowOn(node, id) {
  const r = await api('GET', `/api/services?node=${node}&search=${encodeURIComponent(id)}&limit=5`);
  if (r.status !== 200 || !r.body) return { row: null, error: r.error || `HTTP ${r.status}` };
  return { row: (r.body.rows || []).find((x) => String(x.service_id) === id) || null };
}

async function pendingFor(prefix) {
  const r = await api('GET', '/api/recovery/pending');
  const rows = Array.isArray(r.body) ? r.body : [];
  return rows.filter((x) => String(x.service_id).startsWith(prefix) && x.target_node === target);
}

function must(ok, msg) {
  if (!ok) throw new Error(msg);
}

async function main() {
  console.log(`BASE_URL=${BASE_URL}  target=${target}`);

  // ---------- preflight ----------
  const s0 = await status();
  must(s0 && s0.nodes, `Cannot reach ${BASE_URL}/api/cluster/status`);
  const role = s0.currentNodeRole;
  must(!(centralDown && role === 'node1'), 'node1 runs need BASE_URL = a fragment backend (athena or hera), not artemis');
  must(centralDown || role === 'node1', 'node2/node3 runs need BASE_URL = the central backend (artemis)');
  must(s0.allOnline && s0.countConsistent, 'Cluster must be all online and count-consistent before testing');
  const baseline = counts(s0);
  console.log('Baseline row counts:', JSON.stringify(baseline));

  const [failCase, recCase] = centralDown
    ? ['recovery_case1', 'recovery_case2']
    : [`recovery_case3_${target}`, `recovery_case4_${target}`];

  const fragNode = centralDown ? (role === 'node3' ? 'node3' : 'node2') : target;
  const other = centralDown ? fragNode : 'node1'; // the node that stays up
  const date = fragNode === 'node2' ? '2025-03-15' : '2025-09-15';
  const N = Number(process.env.CONCURRENT) || 5;
  const prefix = `RT-${Date.now()}-`;
  const ids = Array.from({ length: N }, (_, i) => `${prefix}${i + 1}`);
  const insertBody = (sid) => ({
    service_id: sid, service_date: date, service_type: 'RecoveryTest',
    origin_station: 'RT Station', max_delay: 5, is_cancelled: 0,
  });
  const patch = { max_delay: 99, is_cancelled: 1 };
  const rowsOn = (node) => Promise.all(ids.map((sid) => rowOn(node, sid)));
  const span = (rs) => `${Math.max(...rs.map((r) => r.startedAt)) - Math.min(...rs.map((r) => r.startedAt))}ms start spread`;

  // ---------- failure case (1 or 3) ----------
  console.log(`\n=== ${failCase}: write via ${role} while ${target} is down ===`);
  await mysqlCtl('stop');
  const down = await waitForNode(target, false);
  must(check(failCase, `${target} reported offline by /api/cluster/status`, !!down),
    `${target} still online. Aborting (nothing written).`);

  // N INSERTs fired at the same moment
  const ins = await Promise.all(ids.map((sid) => api('POST', '/api/services', insertBody(sid))));
  const insApplied = ins.map((r) => ((r.body && r.body.applied) || []).map((x) => x.node));
  const insQueued = ins.map((r) => ((r.body && r.body.queuedForRecovery) || []).find((q) => q.node === target));
  check(failCase, `${N} concurrent INSERTs returned 201`, ins.every((r) => r.status === 201),
    `statuses=[${ins.map((r) => r.status)}], ${span(ins)}`);
  check(failCase, `every INSERT applied on ${other}, none on ${target}`,
    insApplied.every((n) => n.includes(other) && !n.includes(target)), `applied=${JSON.stringify(insApplied)}`);
  check(failCase, `every INSERT queued in replication_log for ${target}`,
    insQueued.every((q) => q && q.logged === true), `logIds=[${insQueued.map((q) => q && q.logId)}]`);

  // N UPDATEs fired at the same moment (one per row)
  const upd = await Promise.all(ids.map((sid) => api('PUT', `/api/services/${sid}`, patch)));
  const updApplied = upd.map((r) => ((r.body && r.body.applied) || []).map((x) => x.node));
  const updQueued = upd.map((r) => ((r.body && r.body.queuedForRecovery) || []).find((q) => q.node === target));
  check(failCase, `${N} concurrent UPDATEs returned 200`, upd.every((r) => r.status === 200),
    `statuses=[${upd.map((r) => r.status)}], ${span(upd)}`);
  check(failCase, `every UPDATE applied on ${other}, none on ${target}`,
    updApplied.every((n) => n.includes(other) && !n.includes(target)), `applied=${JSON.stringify(updApplied)}`);
  check(failCase, `every UPDATE queued in replication_log for ${target}`,
    updQueued.every((q) => q && q.logged === true), `logIds=[${updQueued.map((q) => q && q.logId)}]`);

  const pend = await pendingFor(prefix);
  check(failCase, `replication_log has ${2 * N} PENDING entries (INSERT + UPDATE per row)`,
    pend.length === 2 * N, `found=${pend.length}`);

  const live = await rowsOn(other);
  check(failCase, `${other} holds all ${N} updated rows`,
    live.every((x) => x.row && Number(x.row.max_delay) === 99 && Number(x.row.is_cancelled) === 1),
    `rows found=${live.filter((x) => x.row).length}`);

  const stale = await rowsOn(target);
  check(failCase, `${target} is unreachable / has none of the rows`, stale.every((x) => !x.row),
    stale[0].error || 'no rows');

  const f = logResult(failCase, {
    target, baseUrl: BASE_URL, serviceIds: ids, date, concurrent: N,
    inserts: ins.map((r) => ({ status: r.status, startedAt: r.startedAt, endedAt: r.endedAt, body: r.body })),
    updates: upd.map((r) => ({ status: r.status, startedAt: r.startedAt, endedAt: r.endedAt, body: r.body })),
    pending: pend,
    rowsOnLiveNode: live.map((x) => x.row),
  });
  console.log(`  saved -> ${f}`);

  // ---------- recovery case (2 or 4) ----------
  console.log(`\n=== ${recCase}: ${target} comes back and the missed writes are replayed ===`);
  if (AUTO) await ask('DEMO PAUSE 1: node is DOWN and the writes are queued. Show the dashboard now (offline node, PENDING message).');
  await mysqlCtl('start');
  const up = await waitForNode(target, true);
  must(check(recCase, `${target} reported online again`, !!up), `${target} still offline. Start MySQL and rerun.`);

  const before = await rowsOn(target);
  check(recCase, `rows are still missing on ${target} before recovery`, before.every((x) => !x.row),
    `rows found=${before.filter((x) => x.row).length}`);

  let rec;
  let attempts = 0;
  const recOk = (r) => r.status === 200 && r.body && Array.isArray(r.body.failed) && r.body.failed.length === 0;
  do {
    attempts += 1;
    rec = await api('POST', `/api/recovery/${target}`);
    if (!recOk(rec) && attempts < 2) await sleep(3000);
  } while (!recOk(rec) && attempts < 2);

  const rb = rec.body || {};
  const applied = rb.applied || [];
  check(recCase, 'POST /api/recovery returned 200 with no failed entries', recOk(rec),
    `status=${rec.status}, attempts=${attempts}, ${ms(rec)}, failed=${JSON.stringify(rb.failed || rb.error)}`);
  check(recCase, 'every pending log of the test rows was applied',
    pend.length > 0 && pend.every((p) => applied.some((a) => a.logId === p.log_id && a.source === p.source_node)),
    `applied=${applied.length}`);
  check(recCase, 'no source node was unreachable during recovery',
    Array.isArray(rb.unreachableSources) && rb.unreachableSources.length === 0,
    `unreachableSources=${JSON.stringify(rb.unreachableSources)}`);

  const after = await rowsOn(target);
  const ref = await rowsOn(other);
  check(recCase, `all ${N} rows on ${target} now match ${other}`,
    after.every((x, i) => sameRow(x.row, ref[i].row)), `rows on ${target}=${after.filter((x) => x.row).length}`);

  const pendAfter = await pendingFor(prefix);
  check(recCase, 'no PENDING entries left for the test rows', pendAfter.length === 0, `left=${pendAfter.length}`);

  const s1 = await status();
  check(recCase, 'cluster all online and counts consistent', !!s1 && s1.allOnline && s1.countConsistent,
    s1 ? JSON.stringify(counts(s1)) : 'status failed');

  const r = logResult(recCase, {
    target, baseUrl: BASE_URL, serviceIds: ids, attempts,
    recovery: { status: rec.status, ms: rec.endedAt - rec.startedAt, body: rec.body },
    rowsOnTargetAfter: after.map((x) => x.row), rowsOnReference: ref.map((x) => x.row),
    pendingAfter: pendAfter, clusterStatus: s1,
  });
  console.log(`  saved -> ${r}`);

  await ask('DEMO PAUSE 2: recovery is done and the test rows are still in the database. Show the dashboard now, then press Enter to run cleanup.');
  // ---------- cleanup ----------
  console.log('\n=== cleanup ===');
  const del = await Promise.all(ids.map((sid) => api('DELETE', `/api/services/${sid}`)));
  check('cleanup', 'test rows deleted', del.every((r) => r.status === 200), `statuses=[${del.map((r) => r.status)}]`);
  const s2 = await status();
  check('cleanup', 'row counts back to baseline',
    !!s2 && JSON.stringify(counts(s2)) === JSON.stringify(baseline),
    s2 ? JSON.stringify(counts(s2)) : 'status failed');
}

main()
  .catch((err) => {
    console.error(`\nABORTED: ${err.message}`);
    console.error(`If you stopped MySQL, restart it on ${VM[target]}:  systemctl start mysql`);
    process.exitCode = 1;
  })
  .finally(() => {
    if (AUTO && mysqlStopped) {
      try { execSync('systemctl start mysql', { stdio: 'inherit' }); console.log('AUTO: MySQL restarted (safety).'); }
      catch (e) { console.error('AUTO: could not restart MySQL - run systemctl start mysql'); }
    }
    rl.close();
    const failed = checks.filter((c) => !c.ok);
    console.log(`\nSUMMARY: ${checks.length - failed.length}/${checks.length} checks passed`);
    failed.forEach((c) => console.log(`  FAILED [${c.caseName}] ${c.name}`));
    if (failed.length) process.exitCode = 1;
  });