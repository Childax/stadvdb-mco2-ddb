const crypto = require('crypto');
const express = require('express');
const { NODE_KEYS, getPool } = require('../config/db');
const {
  normalizeDate,
  getFragmentNode,
  findRowAcrossNodes,
  readAllRowsTransparently,
} = require('../utils/sharding');
const { 
  writeAndReplicate, 
  updateWithLock 
} = require('../services/replication');
const { generateReport } = require('../services/reports');

const router = express.Router();

/**
 * GET /api/services
 * Transparently reads train_services across the distributed database.
 * Optional ?node=node1|node2|node3 inspects a specific node directly.
 */
router.get('/', async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 1000);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const search = String(req.query.search || '').trim();
  const explicitNode = req.query.node;

  try {
    if (explicitNode) {
      if (!NODE_KEYS.includes(explicitNode)) {
        return res.status(400).json({ error: `Invalid node "${explicitNode}"` });
      }
      const pool = getPool(explicitNode);
      const hasSearch = search.length > 0;
      const likePattern = `%${search}%`;
      const whereClause = hasSearch
        ? 'WHERE service_id LIKE ? OR origin_station LIKE ? OR service_type LIKE ?'
        : '';
      const filterParams = hasSearch ? [likePattern, likePattern, likePattern] : [];

      const [[{ total }]] = await pool.query(
        `SELECT COUNT(*) AS total FROM train_services ${whereClause}`,
        filterParams
      );
      const [rows] = await pool.query(
        `SELECT service_id, service_date, service_type, origin_station, max_delay, is_cancelled
         FROM train_services ${whereClause}
         ORDER BY service_date ASC, service_id ASC
         LIMIT ? OFFSET ?`,
        [...filterParams, limit, offset]
      );
      return res.json({
        servedBy: [explicitNode],
        total: Number(total),
        limit,
        offset,
        count: rows.length,
        rows,
      });
    }

    const result = await readAllRowsTransparently({ limit, offset, search });
    return res.json({ count: result.rows.length, ...result });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch services', detail: err.message });
  }
});

// ==========================================
// REPORTS API ROUTE
// ==========================================

/**
 * GET /api/services/reports
 * Returns operational overview, train type breakdown, top 10 origin stations,
 * chart-ready datasets, written summaries, and data completeness status.
 * Must stay registered BEFORE GET /:id.
 */
router.get('/reports', async (req, res) => {
  try {
    const report = await generateReport();

    if (!report) {
      return res.status(500).json({ error: 'Report service returned no data' });
    }

    const {
      overview,
      trainTypeBreakdown,
      topOriginStations,
      charts,
      summaries,
      completeness,
    } = report;

    // Incomplete data: some nodes were unreachable or sections are missing
    const isIncomplete =
      !overview ||
      !trainTypeBreakdown ||
      !topOriginStations ||
      !charts ||
      !summaries ||
      (completeness && completeness.complete === false);

    const body = {
      generatedAt: report.generatedAt,
      weightedAverageDelayTopStations: report.weightedAverageDelayTopStations,
      overview,
      trainTypeBreakdown,
      topOriginStations: (topOriginStations || []).slice(0, 10),
      charts,
      summaries,
      completeness: completeness || { complete: !isIncomplete },
    };

    // 206 signals a partial report; 200 means everything is present
    return res.status(isIncomplete ? 206 : 200).json(body);
  } catch (err) {
    // Database connection errors
    const connectionCodes = [
      'ECONNREFUSED',
      'ETIMEDOUT',
      'PROTOCOL_CONNECTION_LOST',
      'ER_ACCESS_DENIED_ERROR',
      'ENOTFOUND',
    ];
    if (connectionCodes.includes(err.code)) {
      return res.status(503).json({
        error: 'Database connection error while generating report',
        detail: err.message,
      });
    }

    // Unexpected report generation errors
    return res.status(500).json({
      error: 'Failed to generate report',
      detail: err.message,
    });
  }
});


/**
 * GET /api/services/:id
 * Transparently fetches a single service by service_id from any available node.
 */
router.get('/:id', async (req, res) => {
  try {
    const found = await findRowAcrossNodes(req.params.id);
    if (!found) {
      return res.status(404).json({ error: `Service "${req.params.id}" not found` });
    }
    return res.json(found);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch service', detail: err.message });
  }
});

/**
 * POST /api/services
 * Inserts a new train service and routes it to Node 1 (Central) + its owning fragment.
 */
router.post('/', async (req, res) => {
  try {
    const {
      service_id,
      service_date,
      service_type,
      origin_station,
      max_delay = 0,
      is_cancelled = 0,
      isolationLevel,
    } = req.body || {};

    if (!service_date || !service_type || !origin_station) {
      return res.status(400).json({
        error: 'service_date, service_type, and origin_station are required',
      });
    }

    const record = {
      service_id: service_id ? String(service_id).trim() : crypto.randomUUID(),
      service_date: normalizeDate(service_date),
      service_type: String(service_type).trim().slice(0, 50),
      origin_station: String(origin_station).trim().slice(0, 100),
      max_delay: Number.parseInt(max_delay, 10) || 0,
      is_cancelled: is_cancelled ? 1 : 0,
    };

    const result = await writeAndReplicate({
      operation: 'INSERT',
      record,
      serviceId: record.service_id,
      isolationLevel,
    });

    if (result.applied.length === 0) {
      return res.status(503).json({
        error: 'All target nodes are unreachable',
        ...result,
      });
    }

    return res.status(201).json({
      record,
      ownerFragment: getFragmentNode(record.service_date),
      ...result,
    });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

/**
 * DELETE /api/services/:id
 * Deletes a train service from Central + its owning fragment.
 */
router.delete('/:id', async (req, res) => {
  try {
    const found = await findRowAcrossNodes(req.params.id);
    if (!found) {
      return res.status(404).json({ error: `Service "${req.params.id}" not found` });
    }

    const result = await writeAndReplicate({
      operation: 'DELETE',
      oldRecord: found.row,
      serviceId: found.row.service_id,
      isolationLevel: req.query.isolationLevel,
    });

    if (result.applied.length === 0) {
      return res.status(503).json({
        error: 'All target nodes are unreachable',
        ...result,
      });
    }

    return res.json({
      deletedServiceId: found.row.service_id,
      ...result,
    });
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const body = req.body || {};
    const patch = {};

    if (body.service_date !== undefined) {
      const d = normalizeDate(body.service_date);
      if (!d) {
        return res.status(400).json({ error: 'Invalid service_date' });
      }
      patch.service_date = d;
    }

    if (body.service_type !== undefined) {
      patch.service_type = String(body.service_type).trim().slice(0, 50);
    }

    if (body.origin_station !== undefined) {
      patch.origin_station = String(body.origin_station).trim().slice(0, 100);
    }

    if (body.max_delay !== undefined) {
      const n = Number.parseInt(body.max_delay, 10);
      if (Number.isNaN(n)) {
        return res.status(400).json({ error: 'max_delay must be an integer' });
      }
      patch.max_delay = n;
    }

    if (body.is_cancelled !== undefined) {
      patch.is_cancelled = body.is_cancelled ? 1 : 0;
    }

    if (Object.keys(patch).length === 0) {
      return res.status(400).json({ error: 'Nothing to update' });
    }

    const result = await updateWithLock({
      serviceId: req.params.id,
      patch,
      isolationLevel: body.isolationLevel || req.query.isolationLevel,
    });

    if (result.applied.length === 0) {
      //existing 503 body here if it differs
      return res.status(503).json({
        error: 'Update could not be applied on any node',
        ...result,
      });
    }

    return res.json({
      record: result.record,
      ownerFragment: result.targetNodes.fragment,
      ...result,
    });
  } catch (err) {
    if (err.code === 'NOT_FOUND') {
      return res.status(400).json({ error: err.message, code: err.code });
    }
    if (err.code === 'INVALID_PATCH') {
      return res.status(400).json({ error: err.message, code: err.code });
    }
    return res.status(400).json({ error: err.message, code: err.code });
  }
});

module.exports = router;