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

const router = express.Router();

/**
 * GET /api/services
 * Transparently reads train_services across the distributed database.
 * Optional ?node=node1|node2|node3 inspects a specific node directly.
 */
router.get('/', async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 1000);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const explicitNode = req.query.node;

  try {
    if (explicitNode) {
      if (!NODE_KEYS.includes(explicitNode)) {
        return res.status(400).json({ error: `Invalid node "${explicitNode}"` });
      }
      const pool = getPool(explicitNode);
      const [rows] = await pool.query(
        'SELECT service_id, service_date, service_type, origin_station, max_delay, is_cancelled FROM train_services ORDER BY service_date ASC, service_id ASC LIMIT ? OFFSET ?',
        [limit, offset]
      );
      return res.json({ servedBy: [explicitNode], count: rows.length, rows });
    }

    const result = await readAllRowsTransparently({ limit, offset });
    return res.json({ count: result.rows.length, ...result });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch services', detail: err.message });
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
 * PUT /api/services/:id
 * Updates an existing train service across Central + its owning fragment.
 */
router.put('/:id', async (req, res) => {
  try {
    const found = await findRowAcrossNodes(req.params.id);
    if (!found) {
      return res.status(404).json({ error: `Service "${req.params.id}" not found` });
    }

    const existing = found.row;
    const body = req.body || {};

    const updatedRecord = {
      service_id: existing.service_id,
      service_date: body.service_date ? normalizeDate(body.service_date) : existing.service_date,
      service_type: body.service_type
        ? String(body.service_type).trim().slice(0, 50)
        : existing.service_type,
      origin_station: body.origin_station
        ? String(body.origin_station).trim().slice(0, 100)
        : existing.origin_station,
      max_delay:
        body.max_delay !== undefined ? Number.parseInt(body.max_delay, 10) : existing.max_delay,
      is_cancelled:
        body.is_cancelled !== undefined ? (body.is_cancelled ? 1 : 0) : existing.is_cancelled,
    };

    const result = await writeAndReplicate({
      operation: 'UPDATE',
      record: updatedRecord,
      oldRecord: existing,
      serviceId: existing.service_id,
      isolationLevel: body.isolationLevel || req.query.isolationLevel,
    });

    if (result.applied.length === 0) {
      return res.status(503).json({
        error: 'All target nodes are unreachable',
        ...result,
      });
    }

    return res.json({
      record: updatedRecord,
      ownerFragment: getFragmentNode(updatedRecord.service_date),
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

module.exports = router;
