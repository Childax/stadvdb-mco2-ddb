const express = require('express');
const { NODE_KEYS, getPool, pingNode } = require('../config/db');
const { FRAGMENTATION_CUTOFF } = require('../utils/sharding');

/**
 * GET /api/reports
 * Text-based reports over the logical train_services table.
 *
 * Source selection (transparent to the user):
 *   - Node 1 (Central) is up   -> every report is computed on Node 1.
 *   - Node 1 is down           -> the same aggregates are computed on Node 2 and Node 3
 *                                 and merged here (sums and counts add up, so the merged
 *                                 numbers equal what Node 1 would have returned).
 *
 * Optional query: ?stations=N  (how many origin stations to list, default 10, max 50)
 */

const router = express.Router();

const AGG = `COUNT(*) AS services,
  COALESCE(SUM(max_delay), 0) AS delaySum,
  COALESCE(MAX(max_delay), 0) AS maxDelay,
  COALESCE(SUM(is_cancelled), 0) AS cancelled`;

const QUERIES = {
  summary: `SELECT ${AGG}, MIN(service_date) AS firstDate, MAX(service_date) AS lastDate
            FROM train_services`,
  byType: `SELECT service_type AS k, ${AGG} FROM train_services GROUP BY service_type`,
  byStation: `SELECT origin_station AS k, ${AGG} FROM train_services GROUP BY origin_station`,
  byMonth: `SELECT DATE_FORMAT(service_date, '%Y-%m') AS k, ${AGG}
            FROM train_services GROUP BY DATE_FORMAT(service_date, '%Y-%m')`,
};

// Runs every aggregate query on one node.
async function aggregatesFrom(nodeKey) {
  const pool = getPool(nodeKey);
  const [[summary], byType, byStation, byMonth] = await Promise.all([
    pool.query(QUERIES.summary).then(([rows]) => rows),
    pool.query(QUERIES.byType).then(([rows]) => rows),
    pool.query(QUERIES.byStation).then(([rows]) => rows),
    pool.query(QUERIES.byMonth).then(([rows]) => rows),
  ]);
  return { node: nodeKey, summary, byType, byStation, byMonth };
}

// Node 1 first; if it is unreachable, Node 2 + Node 3.
async function collectAggregates() {
  try {
    return { source: 'node1', parts: [await aggregatesFrom('node1')] };
  } catch (_err) {
    // Central is down: fall back to the fragments
  }

  const settled = await Promise.allSettled(['node2', 'node3'].map(aggregatesFrom));
  const parts = settled.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  return { source: 'fragments', parts };
}

const emptyStats = () => ({ services: 0, delaySum: 0, maxDelay: 0, cancelled: 0 });

function addStats(acc, row) {
  acc.services += Number(row.services) || 0;
  acc.delaySum += Number(row.delaySum) || 0;
  acc.cancelled += Number(row.cancelled) || 0;
  acc.maxDelay = Math.max(acc.maxDelay, Number(row.maxDelay) || 0);
  return acc;
}

const round1 = (n) => Math.round(n * 10) / 10;

function finish(stats) {
  const { services, delaySum, maxDelay, cancelled } = stats;
  return {
    services,
    avgDelay: services ? round1(delaySum / services) : 0,
    maxDelay,
    cancelled,
    cancelRate: services ? round1((cancelled / services) * 100) : 0,
  };
}

// Merges grouped rows ({ k, services, ... }) coming from one or more nodes.
function mergeGroups(parts, field) {
  const map = new Map();
  for (const part of parts) {
    for (const row of part[field]) {
      const key = row.k ?? '(blank)';
      map.set(key, addStats(map.get(key) || emptyStats(), row));
    }
  }
  return [...map.entries()].map(([key, stats]) => ({ key, ...finish(stats) }));
}

function mergeSummary(parts) {
  const stats = emptyStats();
  let firstDate = null;
  let lastDate = null;
  for (const { summary } of parts) {
    addStats(stats, summary);
    if (summary.firstDate && (!firstDate || summary.firstDate < firstDate)) firstDate = summary.firstDate;
    if (summary.lastDate && (!lastDate || summary.lastDate > lastDate)) lastDate = summary.lastDate;
  }
  return { ...finish(stats), firstDate, lastDate };
}

// Per-node health of the fragmentation: counts, misplaced rows, pending recovery logs.
async function distributionReport() {
  const pings = await Promise.all(NODE_KEYS.map((key) => pingNode(key)));
  const rules = {
    node1: 'All rows (central)',
    node2: `service_date < ${FRAGMENTATION_CUTOFF}`,
    node3: `service_date >= ${FRAGMENTATION_CUTOFF}`,
  };
  const misplacedSql = {
    node2: 'SELECT COUNT(*) AS n FROM train_services WHERE service_date >= ?',
    node3: 'SELECT COUNT(*) AS n FROM train_services WHERE service_date < ?',
  };

  const nodes = await Promise.all(
    pings.map(async (p) => {
      const entry = {
        node: p.node,
        name: p.name,
        online: p.online,
        rowCount: p.rowCount,
        rule: rules[p.node] || '',
        misplacedRows: null,
        pendingLogs: null,
        latencyMs: p.latencyMs,
      };
      if (!p.online) return entry;
      const pool = getPool(p.node);
      try {
        if (misplacedSql[p.node]) {
          const [[row]] = await pool.query(misplacedSql[p.node], [FRAGMENTATION_CUTOFF]);
          entry.misplacedRows = Number(row.n);
        } else {
          entry.misplacedRows = 0; // the central node holds every row by design
        }
        const [[logs]] = await pool.query(
          "SELECT COUNT(*) AS n FROM replication_log WHERE status = 'PENDING'"
        );
        entry.pendingLogs = Number(logs.n);
      } catch (_err) {
        // leave as null if the node dropped between the ping and these queries
      }
      return entry;
    })
  );

  const byKey = Object.fromEntries(nodes.map((n) => [n.node, n]));
  const allOnline = nodes.every((n) => n.online);
  const countConsistent =
    allOnline && byKey.node1.rowCount === byKey.node2.rowCount + byKey.node3.rowCount;

  return { cutoff: FRAGMENTATION_CUTOFF, allOnline, countConsistent, nodes };
}

router.get('/', async (req, res) => {
  const stationLimit = Math.min(Math.max(Number(req.query.stations) || 10, 1), 50);

  try {
    const [{ source, parts }, distribution] = await Promise.all([
      collectAggregates(),
      distributionReport(),
    ]);

    if (parts.length === 0) {
      return res.status(503).json({
        error: 'No node is reachable, so the reports cannot be generated right now.',
        distribution,
      });
    }

    const byServiceType = mergeGroups(parts, 'byType').sort(
      (a, b) => b.services - a.services || String(a.key).localeCompare(String(b.key))
    );
    const allStations = mergeGroups(parts, 'byStation').sort(
      (a, b) => b.services - a.services || String(a.key).localeCompare(String(b.key))
    );
    const monthly = mergeGroups(parts, 'byMonth')
      .sort((a, b) => String(a.key).localeCompare(String(b.key)))
      .map((m) => ({
        ...m,
        fragment: `${m.key}-01` < FRAGMENTATION_CUTOFF ? 'node2' : 'node3',
      }));

    return res.json({
      generatedAt: new Date().toISOString(),
      source,
      servedBy: parts.map((p) => p.node),
      // Fragments answered but one of them was missing, so totals are partial
      degraded: source === 'fragments' && parts.length < 2,
      summary: mergeSummary(parts),
      byServiceType,
      topStations: allStations.slice(0, stationLimit),
      stationCount: allStations.length,
      monthly,
      distribution,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to generate reports', detail: err.message });
  }
});

module.exports = router;