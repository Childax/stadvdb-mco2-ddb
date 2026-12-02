/**
 * Generates homogeneous, horizontally fragmented SQL seed files from services-2025.csv.
 *
 * Fragmentation rule:
 *   - Node 1 (Central):  ALL rows (Node 2 U Node 3)
 *   - Node 2 (Fragment): service_date <  '2025-07-01' (H1 2025)
 *   - Node 3 (Fragment): service_date >= '2025-07-01' (H2 2025)
 *
 * Usage:
 *   node scripts/generate_seeds.js [csvPath] [perFragmentLimit]
 *   Default: services-2025.csv, 10000 rows per fragment (20000 rows total)
 */
const fs = require('fs');
const path = require('path');

const CUTOFF_DATE = '2025-07-01';
const CSV_PATH = path.resolve(process.cwd(), process.argv[2] || 'services-2025.csv');
const PER_FRAGMENT = Number(process.argv[3] || 10000);
const SAMPLE_SLICES = 24; // Sample across 24 evenly spaced byte offsets in the 2025 CSV
const CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB per slice (~96 MB sampled across full year)

function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

function escapeSql(val) {
  return String(val).replace(/\\/g, '\\\\').replace(/'/g, "''");
}

function formatSeedSql(title, rows) {
  const header = [
    '-- ============================================================',
    `-- ${title}`,
    `-- Rows: ${rows.length} | Cutoff: service_date < '${CUTOFF_DATE}' (Node 2) vs >= '${CUTOFF_DATE}' (Node 3)`,
    '-- ============================================================',
    '',
  ].join('\n');

  if (rows.length === 0) return header;

  const batchSize = 500;
  const statements = [];
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    const values = batch
      .map(
        (r) =>
          `('${escapeSql(r.service_id)}', '${escapeSql(r.service_date)}', '${escapeSql(
            r.service_type
          )}', '${escapeSql(r.origin_station)}', ${r.max_delay}, ${r.is_cancelled})`
      )
      .join(',\n  ');

    statements.push(
      `INSERT IGNORE INTO train_services (service_id, service_date, service_type, origin_station, max_delay, is_cancelled) VALUES\n  ${values};`
    );
  }

  return `${header}${statements.join('\n\n')}\n`;
}

function main() {
  if (!fs.existsSync(CSV_PATH)) {
    console.error(`CSV file not found: ${CSV_PATH}`);
    process.exit(1);
  }

  const fd = fs.openSync(CSV_PATH, 'r');
  const fileSize = fs.fstatSync(fd).size;

  const seenIds = new Set();
  const node2Rows = [];
  const node3Rows = [];
  const targetPerSlice = Math.ceil((PER_FRAGMENT * 2) / SAMPLE_SLICES) + 20;

  for (let s = 0; s < SAMPLE_SLICES; s += 1) {
    if (node2Rows.length >= PER_FRAGMENT && node3Rows.length >= PER_FRAGMENT) break;

    const offset = Math.floor((fileSize * s) / SAMPLE_SLICES);
    const readLen = Math.min(CHUNK_BYTES, fileSize - offset);
    if (readLen <= 0) continue;

    const buf = Buffer.alloc(readLen);
    fs.readSync(fd, buf, 0, readLen, offset);
    const lines = buf.toString('utf8').split(/\r?\n/);

    // Drop first line (header if offset=0, or partial line if offset>0) and last (possibly partial) line
    const usable = lines.slice(1, -1);
    let collectedThisSlice = 0;

    for (const line of usable) {
      if (collectedThisSlice >= targetPerSlice) break;
      if (node2Rows.length >= PER_FRAGMENT && node3Rows.length >= PER_FRAGMENT) break;
      if (!line.trim()) continue;

      const cols = parseCsvLine(line);
      if (cols.length < 11) continue;

      const serviceId = cols[0].trim();
      const serviceDate = cols[1].trim();
      const serviceType = cols[2].trim();
      const completelyCancelled = cols[5].trim().toLowerCase() === 'true' ? 1 : 0;
      const maxDelay = Number.parseInt(cols[7].trim(), 10);
      const originStation = cols[10].trim();

      if (!serviceId || !/^\d{4}-\d{2}-\d{2}$/.test(serviceDate) || !serviceType || !originStation) {
        continue;
      }
      if (seenIds.has(serviceId)) continue;

      const isNode2 = serviceDate < CUTOFF_DATE;
      if (isNode2 && node2Rows.length >= PER_FRAGMENT) continue;
      if (!isNode2 && node3Rows.length >= PER_FRAGMENT) continue;

      seenIds.add(serviceId);
      const record = {
        service_id: serviceId,
        service_date: serviceDate,
        service_type: serviceType.slice(0, 50),
        origin_station: originStation.slice(0, 100),
        max_delay: Number.isNaN(maxDelay) ? 0 : maxDelay,
        is_cancelled: completelyCancelled,
      };

      if (isNode2) {
        node2Rows.push(record);
      } else {
        node3Rows.push(record);
      }
      collectedThisSlice += 1;
    }
  }

  fs.closeSync(fd);

  const node1Rows = [...node2Rows, ...node3Rows].sort((a, b) =>
    a.service_date.localeCompare(b.service_date) || a.service_id.localeCompare(b.service_id)
  );
  node2Rows.sort((a, b) => a.service_date.localeCompare(b.service_date) || a.service_id.localeCompare(b.service_id));
  node3Rows.sort((a, b) => a.service_date.localeCompare(b.service_date) || a.service_id.localeCompare(b.service_id));

  const out1 = path.resolve(__dirname, '../db/node1_central/seed.sql');
  const out2 = path.resolve(__dirname, '../db/node2_fragment/seed.sql');
  const out3 = path.resolve(__dirname, '../db/node3_fragment/seed.sql');

  fs.writeFileSync(out1, formatSeedSql('Node 1 (Central) - Full Dataset', node1Rows), 'utf8');
  fs.writeFileSync(out2, formatSeedSql('Node 2 (Fragment 1) - H1 2025 (service_date < 2025-07-01)', node2Rows), 'utf8');
  fs.writeFileSync(out3, formatSeedSql('Node 3 (Fragment 2) - H2 2025 (service_date >= 2025-07-01)', node3Rows), 'utf8');

  console.log(`Generated seed files from ${path.basename(CSV_PATH)}:`);
  console.log(`  Node 1 (Central):  ${node1Rows.length} rows -> ${out1}`);
  console.log(`  Node 2 (Fragment): ${node2Rows.length} rows -> ${out2}`);
  console.log(`  Node 3 (Fragment): ${node3Rows.length} rows -> ${out3}`);

  // Verify disjointness & completeness
  const n2Set = new Set(node2Rows.map((r) => r.service_id));
  const overlap = node3Rows.filter((r) => n2Set.has(r.service_id));
  if (overlap.length > 0 || node1Rows.length !== node2Rows.length + node3Rows.length) {
    console.error('Fragmentation integrity check FAILED!');
    process.exit(1);
  }
  console.log('Fragmentation integrity check PASSED (disjoint & complete).');
}

main();
