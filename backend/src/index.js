const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const express = require('express');
const cors = require('cors');
const morgan = require('morgan');

const { closeAllPools } = require('./config/db');
const clusterRoutes = require('./routes/cluster');
const servicesRoutes = require('./routes/services');
const reportsRoutes = require('./routes/reports');
const { recoverNode, getPendingLogs } = require('./services/recovery');

const app = express();
const PORT = process.env.PORT || 3001;
const NODE_ROLE = process.env.NODE_ROLE || 'node1';

app.use(cors({ origin: process.env.FRONTEND_ORIGIN || '*' }));
app.use(express.json());
app.use(morgan('dev'));

// Environment health check endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    nodeRole: NODE_ROLE,
    timestamp: new Date().toISOString(),
  });
});

// Step 2: Cluster status & distributed CRUD routes with horizontal sharding
app.use('/api/cluster', clusterRoutes);
app.use('/api/services', servicesRoutes);

// Text-based reports (served by Node 1, or Node 2 + Node 3 when Node 1 is down)
app.use('/api/reports', reportsRoutes);

// Step 4: view pending logs stored on this node
app.get('/api/recovery/pending', async (_req, res) => {
  try {
    res.json(await getPendingLogs());
  } catch (err) {
    res.status(500).json({ error: err.code || err.message });
  }
});

// Step 4: replay missed writes into a recovered node
app.post('/api/recovery/:node', async (req, res) => {
  const { node } = req.params;
  if (!['node1', 'node2', 'node3'].includes(node)) {
    return res.status(400).json({ error: 'Invalid node' });
  }
  try {
    res.json(await recoverNode(node));
  } catch (err) {
    res.status(500).json({ error: err.code || err.message });
  }
});

const server = app.listen(PORT, () => {
  console.log(`[${NODE_ROLE}] Backend listening on port ${PORT}`);
});

async function shutdown() {
  console.log(`[${NODE_ROLE}] Shutting down gracefully...`);
  server.close(async () => {
    await closeAllPools();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);