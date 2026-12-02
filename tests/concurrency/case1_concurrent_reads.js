/**
 * Step 3 — Concurrency Case #1:
 * Concurrent transactions in two or more nodes are reading the same data item.
 *
 * Each iteration fires READS_PER_NODE simultaneous GET /api/services/:id at every
 * backend (Node 1, 2, 3), then checks:
 *   - every request returned 200
 *   - every response holds the SAME row (no node disagrees)
 *   - /api/cluster/status says row counts are consistent
 * Results are appended to tests/results/case1.json.
 *
 * Run:  node tests/concurrency/case1_concurrent_reads.js
 */
const {
  NODE_URLS, TEST_ID, fireParallel, getClusterStatus, logResult,
} = require('../helpers');

const READS_PER_NODE = 5;

async function runCase1(iterations = 3) {
  console.log(`Concurrency Case #1 — row ${TEST_ID}, ${iterations} iterations`);
  let passed = 0;

  for (let run = 1; run <= iterations; run++) {
    // building the requests: several reads against every node at once.
    const requests = [];
    NODE_URLS.forEach((base, i) => {
      for (let k = 0; k < READS_PER_NODE; k++) {
        requests.push({ label: `node${i + 1}#${k + 1}`, url: `${base}/api/services/${TEST_ID}` });
      }
    });

    // all at the same time.
    const results = await fireParallel(requests);

    // outcome
    const allOk = results.every((r) => r.status === 200);
    const rowsSeen = results
      .filter((r) => r.status === 200)
      .map((r) => JSON.stringify(r.body.row));
    const sameRowEverywhere = rowsSeen.length > 0 && new Set(rowsSeen).size === 1;
    const status = await getClusterStatus();
    const countConsistent = status ? status.countConsistent : null;

    const pass = allOk && sameRowEverywhere && countConsistent === true;
    if (pass) passed++;

    // logging
    const maxMs = Math.max(...results.map((r) => r.endedAt - r.startedAt));
    logResult('case1', {
      run,
      pass,
      allOk,
      sameRowEverywhere,
      countConsistent,
      distinctRowVersions: new Set(rowsSeen).size,
      servedBy: [...new Set(results.map((r) => r.body && r.body.servedBy))],
      slowestMs: maxMs,
    });
    console.log(
      `  run ${run}: ${pass ? 'PASS' : 'FAIL'}  ` +
      `(http ok=${allOk}, same row=${sameRowEverywhere}, counts consistent=${countConsistent}, slowest=${maxMs}ms)`
    );
  }

  console.log(`Case #1 done: ${passed}/${iterations} passed. Log: tests/results/case1.json`);
}

runCase1();