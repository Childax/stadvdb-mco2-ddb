# MCO2 Simulation Test Suite

Per Step 5 (Evaluation), execute each test case **at least 3 times** and log the results (saved under `tests/results/` and compiled into `STADVDB-MCO2-GroupN-Test.pdf` as well as the Technical Report Appendix).

## Step 3 — Concurrency Control & Replication Cases
1. `concurrency/case1_concurrent_reads.js` — Concurrent transactions in 2+ nodes reading the same data item.
2. `concurrency/case2_read_write.js` — At least one transaction writing (update/delete) while other concurrent transactions read the same data item.
3. `concurrency/case3_concurrent_writes.js` — Concurrent transactions in 2+ nodes writing (update/delete) the same data item.

## Step 4 — Global Failure & Recovery Cases
1. `recovery/case1_node_to_central_fail.js` — Replication from Node 2 or Node 3 to Central fails in writing (insert/update).
2. `recovery/case2_central_recovery.js` — Central node recovers from failure and catches up missed write transactions.
3. `recovery/case3_central_to_node_fail.js` — Replication from Central to Node 2 or Node 3 fails in writing (insert/update).
4. `recovery/case4_node_recovery.js` — Node 2 or Node 3 recovers from failure and catches up missed write transactions.
