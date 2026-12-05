
const { withTransaction, DEFAULT_ISOLATION_LEVEL } = require('./concurrency');

/**
 * Applies an INSERT, UPDATE, or DELETE operation
 * to a specific database node.
 */
async function applyOperationOnNode(
  nodeKey,
  { operation, record, serviceId, isolationLevel = DEFAULT_ISOLATION_LEVEL }
) {
  return withTransaction(
    nodeKey,
    async (conn) => {
      if (operation === 'INSERT') {
        await conn.query(
          `INSERT INTO train_services
           (service_id, service_date, service_type, origin_station, max_delay, is_cancelled)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             service_date = VALUES(service_date),
             service_type = VALUES(service_type),
             origin_station = VALUES(origin_station),
             max_delay = VALUES(max_delay),
             is_cancelled = VALUES(is_cancelled)`,
          [
            record.service_id,
            record.service_date,
            record.service_type,
            record.origin_station,
            record.max_delay,
            record.is_cancelled,
          ]
        );

        return { affectedRows: 1 };
      }

      if (operation === 'UPDATE') {
        const [result] = await conn.query(
          `UPDATE train_services
           SET service_date = ?, service_type = ?, origin_station = ?,
               max_delay = ?, is_cancelled = ?
           WHERE service_id = ?`,
          [
            record.service_date,
            record.service_type,
            record.origin_station,
            record.max_delay,
            record.is_cancelled,
            serviceId,
          ]
        );

        return { affectedRows: result.affectedRows };
      }

      if (operation === 'DELETE') {
        const [result] = await conn.query(
          'DELETE FROM train_services WHERE service_id = ?',
          [serviceId]
        );

        return { affectedRows: result.affectedRows };
      }

      throw new Error(`Unsupported operation: ${operation}`);
    },
    isolationLevel
  );
}

module.exports = { applyOperationOnNode };
