const { NODE_KEYS, getPool } = require('../config/db');
const { normalizeDate, getFragmentNode } = require('../utils/sharding');

// ==========================================
// 1. CONFIG / HELPERS
// ==========================================

const PENDING = {
  table: 'replication_log',
  serviceId: 'service_id',
  targetNode: 'target_node',
  status: 'status',
  pendingValue: 'PENDING',
};

const round = (n, d = 2) => Number((Number.isFinite(n) ? n : 0).toFixed(d));

// Issue D: MySQL may return BIT(1) as Buffer, TINYINT as number, or strings
function toFlag(v) {
  if (Buffer.isBuffer(v)) return v[0] === 1 ? 1 : 0;
  if (typeof v === 'string') return v === '1' || v.toLowerCase() === 'true' ? 1 : 0;
  return v ? 1 : 0;
}

function normalizeRow(r) {
  return {
    ...r,
    service_date: normalizeDate(r.service_date) || r.service_date,
    max_delay: Number.parseInt(r.max_delay, 10) || 0,
    is_cancelled: toFlag(r.is_cancelled),
  };
}

const COMPARE_FIELDS = ['service_date', 'service_type', 'origin_station', 'max_delay', 'is_cancelled'];
const signature = (r) => COMPARE_FIELDS.map((f) => r[f]).join('|');

// ==========================================
// 2. RETRIEVE REPORT DATA
// ==========================================
async function fetchNode(nodeKey) {
  try {
    const [rows] = await getPool(nodeKey).query('SELECT * FROM train_services');
    return { nodeKey, ok: true, rows: rows.map(normalizeRow) };
  } catch (err) {
    return { nodeKey, ok: false, error: err.message, code: err.code };
  }
}

// Issue B: read pending replication entries from every reachable node
async function getPendingReplication(availableKeys) {
  const entries = [];
  let checked = true;

  await Promise.all(
    availableKeys.map(async (nodeKey) => {
      try {
        const [rows] = await getPool(nodeKey).query(
          `SELECT ${PENDING.serviceId} AS service_id, ${PENDING.targetNode} AS target_node
           FROM ${PENDING.table}
           WHERE ${PENDING.status} = ?`,
          [PENDING.pendingValue]
        );
        entries.push(...rows);
      } catch (_err) {
        checked = false; // table missing, wrong column names, or query failed
      }
    })
  );

  // The same entry may be visible from more than one node, so dedupe
  const unique = new Map(entries.map((e) => [`${e.service_id}|${e.target_node}`, e]));
  const list = [...unique.values()];

  const targetsByService = new Map();
  for (const e of list) {
    if (!targetsByService.has(e.service_id)) targetsByService.set(e.service_id, new Set());
    targetsByService.get(e.service_id).add(e.target_node);
  }

  return { checked, count: list.length, targetsByService };
}

// Issue A: choose the authoritative copy of a record
function pickAuthoritative(copies) {
  if (copies.length === 1) return { chosen: copies[0], reason: 'single copy' };
  const owner = getFragmentNode(copies[0].row.service_date);
  const fromOwner = copies.find((c) => c.nodeKey === owner);
  if (fromOwner) return { chosen: fromOwner, reason: 'owning fragment' };
  return { chosen: copies[0], reason: 'first available copy' };
}

async function retrieveDataset() {
  const results = await Promise.all(NODE_KEYS.map(fetchNode));
  const byKey = Object.fromEntries(results.map((r) => [r.nodeKey, r]));
  const unavailableNodes = results.filter((r) => !r.ok).map((r) => r.nodeKey);
  const available = results.filter((r) => r.ok);

  if (available.length === 0) {
    const err = new Error('All database nodes are unreachable');
    err.code = 'ECONNREFUSED';
    throw err;
  }

  const pending = await getPendingReplication(available.map((r) => r.nodeKey));

  // Group every copy of each service_id
  const copiesById = new Map();
  for (const r of available) {
    for (const row of r.rows) {
      if (!copiesById.has(row.service_id)) copiesById.set(row.service_id, []);
      copiesById.get(row.service_id).push({ nodeKey: r.nodeKey, row });
    }
  }

  const [central] = NODE_KEYS;
  const rows = [];
  const conflicts = [];
  const unreplicated = [];

  for (const [serviceId, copies] of copiesById) {
    // A node that is the TARGET of a pending write for this record is stale.
    // The other node(s) already hold the newer version.
    const staleNodes = pending.targetsByService.get(serviceId) || new Set();
    const hasPending = staleNodes.size > 0;
    const fresh = copies.filter((c) => !staleNodes.has(c.nodeKey));

    // Every copy is stale (e.g. a pending DELETE): the record is logically gone
    if (hasPending && fresh.length === 0) continue;

    const candidates = hasPending ? fresh : copies;
    const { chosen, reason } = pickAuthoritative(candidates);
    rows.push(chosen.row);

    // Disagreement not explained by a pending write is a real conflict
    if (!hasPending && new Set(copies.map((c) => signature(c.row))).size > 1) {
      conflicts.push({
        serviceId,
        nodes: copies.map((c) => c.nodeKey),
        resolvedBy: reason,
        usedNode: chosen.nodeKey,
      });
    }

    // A row should exist on Central AND its owning fragment (check only if both are online)
    if (!hasPending) {
      const owner = getFragmentNode(chosen.row.service_date);
      const onCentral = copies.some((c) => c.nodeKey === central);
      const onOwner = copies.some((c) => c.nodeKey === owner);
      if (byKey[central].ok && byKey[owner] && byKey[owner].ok && onCentral !== onOwner) {
        unreplicated.push({
          serviceId,
          presentOn: onCentral ? central : owner,
          missingFrom: onCentral ? owner : central,
        });
      }
    }
  }

  // Coverage: Central alone, or every fragment together
  const fragments = NODE_KEYS.slice(1);
  const coverage = byKey[central].ok || fragments.every((k) => byKey[k] && byKey[k].ok);

  // Issue B: Central being online is not enough
  const complete =
    coverage &&
    conflicts.length === 0 &&
    unreplicated.length === 0 &&
    pending.checked &&
    pending.count === 0;

  return {
    rows,
    complete,
    unavailableNodes,
    nodesQueried: available.map((r) => r.nodeKey),
    conflicts,
    unreplicated,
    pending: { checked: pending.checked, count: pending.count },
  };
}

// ==========================================
// 3. OPERATIONAL OVERVIEW
// ==========================================
function buildOverview(rows) {
  const total = rows.length;
  const cancelled = rows.filter((r) => r.is_cancelled).length;
  const delayed = rows.filter((r) => !r.is_cancelled && r.max_delay > 0).length;
  const onTime = total - cancelled - delayed;

  // Average max delay is over non-cancelled services only
  const running = rows.filter((r) => !r.is_cancelled);
  const avgDelay = running.length
    ? running.reduce((s, r) => s + r.max_delay, 0) / running.length
    : 0;
  const cancellationRate = total ? (cancelled / total) * 100 : 0;

  const overview = {
    totalServices: total,
    delayedServices: delayed,
    cancelledServices: cancelled,
    onTimeServices: onTime,
    cancellationRate: round(cancellationRate),
    averageMaxDelay: round(avgDelay),
  };

  const pieChart = [
    { label: 'On time', value: onTime },
    { label: 'Delayed', value: delayed },
    { label: 'Cancelled', value: cancelled },
  ];

  const summary =
    `Out of ${total} train services, ${delayed} were delayed and ${cancelled} ` +
    `were cancelled (${overview.cancellationRate}% cancellation rate). ` +
    `Non-cancelled services had an average maximum delay of ${overview.averageMaxDelay} minutes.`;

  return { overview, pieChart, summary };
}

// ==========================================
// 4. BREAKDOWN BY TRAIN TYPE
// ==========================================
function groupBy(rows, key) {
  const map = new Map();
  for (const r of rows) {
    const k = r[key] || 'Unknown';
    if (!map.has(k)) map.set(k, { name: k, total: 0, delaySum: 0, delayCount: 0, cancelled: 0 });
    const g = map.get(k);
    g.total += 1;
    if (r.is_cancelled) {
      g.cancelled += 1;
    } else {
      g.delaySum += r.max_delay;
      g.delayCount += 1;
    }
  }
  return [...map.values()].map((g) => ({
    name: g.name,
    totalServices: g.total,
    averageMaxDelay: round(g.delayCount ? g.delaySum / g.delayCount : 0),
    cancelledServices: g.cancelled,
    delaySum: g.delaySum,
    delayCount: g.delayCount,
  }));
}

const maxBy = (arr, field) =>
  arr.reduce((best, cur) => (best === null || cur[field] > best[field] ? cur : best), null);

function buildTrainTypeBreakdown(rows) {
  const types = groupBy(rows, 'service_type')
    .sort((a, b) => b.totalServices - a.totalServices)
    .map(({ delaySum, delayCount, ...rest }) => rest);

  const barChart = types.map((t) => ({
    label: t.name,
    totalServices: t.totalServices,
    averageMaxDelay: t.averageMaxDelay,
    cancelledServices: t.cancelledServices,
  }));

  const busiest = maxBy(types, 'totalServices');
  const mostDelayed = maxBy(types, 'averageMaxDelay');
  const mostCancelled = maxBy(types, 'cancelledServices');

  const summaries = busiest
    ? [
        `${busiest.name} has the highest service volume with ${busiest.totalServices} services.`,
        `${mostDelayed.name} has the highest average maximum delay at ${mostDelayed.averageMaxDelay} minutes.`,
        `${mostCancelled.name} has the most cancellations with ${mostCancelled.cancelledServices} cancelled services.`,
      ]
    : ['No train type data available.'];

  return { types, barChart, summaries };
}

// ==========================================
// 5. TOP 10 ORIGIN STATIONS
// ==========================================
function buildTopStations(rows) {
  const top = groupBy(rows, 'origin_station')
    .sort((a, b) => b.totalServices - a.totalServices || a.name.localeCompare(b.name))
    .slice(0, 10);

  // Issue C: weighted average = total delay minutes / total non-cancelled services
  const totalDelay = top.reduce((s, x) => s + x.delaySum, 0);
  const totalRunning = top.reduce((s, x) => s + x.delayCount, 0);
  const weightedAvg = totalRunning ? totalDelay / totalRunning : 0;

  const stations = top.map(({ name, totalServices, averageMaxDelay }) => ({
    station: name,
    totalServices,
    averageMaxDelay,
  }));

  const barChart = stations.map((s) => ({
    label: s.station,
    totalServices: s.totalServices,
    averageMaxDelay: s.averageMaxDelay,
  }));

  let summaries = ['No origin station data available.'];
  if (stations.length) {
    const busiest = stations[0];
    const mostDelayed = maxBy(stations, 'averageMaxDelay');
    summaries = [
      `${busiest.station} is the busiest origin station with ${busiest.totalServices} services.`,
      `${mostDelayed.station} has the highest average delay among the top ${stations.length} at ${mostDelayed.averageMaxDelay} minutes.`,
      `Across all non-cancelled services from the top ${stations.length} stations, the average maximum delay is ${round(weightedAvg)} minutes.`,
    ];
  }

  return {
    stations,
    barChart,
    summaries,
    weightedAverageDelayTopStations: round(weightedAvg),
  };
}

// ==========================================
// 6 + 7. COMPLETENESS AND FORMAT RESPONSE
// ==========================================
async function generateReport() {
  const {
    rows, complete, unavailableNodes, nodesQueried, conflicts, unreplicated, pending,
  } = await retrieveDataset();

  const ov = buildOverview(rows);
  const types = buildTrainTypeBreakdown(rows);
  const stations = buildTopStations(rows);

  const reasons = [];
  if (unavailableNodes.length) reasons.push(`unavailable nodes: ${unavailableNodes.join(', ')}`);
  if (conflicts.length) reasons.push(`${conflicts.length} records differ between nodes`);
  if (unreplicated.length) reasons.push(`${unreplicated.length} records exist on only one of Central/fragment`);
  if (!pending.checked) reasons.push('pending replication could not be verified');
  else if (pending.count > 0) reasons.push(`${pending.count} replication transactions pending`);

  const completeness = {
    complete,
    nodesQueried,
    unavailableNodes,
    conflictCount: conflicts.length,
    unreplicatedCount: unreplicated.length,
    pendingReplication: pending,
    conflicts: conflicts.slice(0, 20),
    unreplicated: unreplicated.slice(0, 20),
    message: complete
      ? 'All required data was retrieved and is consistent across nodes.'
      : `Report is INCOMPLETE or may be stale: ${reasons.join('; ')}.`,
  };

  return {
    generatedAt: new Date().toISOString(),
    overview: ov.overview,
    trainTypeBreakdown: types.types,
    topOriginStations: stations.stations,
    weightedAverageDelayTopStations: stations.weightedAverageDelayTopStations,
    charts: {
      statusDistributionPie: ov.pieChart,
      trainTypeBar: types.barChart,
      topStationsBar: stations.barChart,
    },
    summaries: {
      operational: ov.summary,
      trainTypes: types.summaries,
      stations: stations.summaries,
    },
    completeness,
  };
}

// ==========================================
// 8. EXPORT
// ==========================================
module.exports = { generateReport };
