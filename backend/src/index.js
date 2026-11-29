const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const express = require('express');
const cors = require('cors');
const morgan = require('morgan');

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

// TODO (Team): Mount distributed transaction, query, replication, and recovery routes here.

app.listen(PORT, () => {
  console.log(`[${NODE_ROLE}] Backend listening on port ${PORT}`);
});
