const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const express = require('express');
const cors = require('cors');
const morgan = require('morgan');

const { closeAllPools } = require('./config/db');
const clusterRoutes = require('./routes/cluster');
const servicesRoutes = require('./routes/services');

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

// TODO (Step 3 & Step 4 Teammates): Mount concurrency & crash-recovery simulation routes here.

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
