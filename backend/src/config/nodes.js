const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });

/**
 * Environment configuration for all 3 distributed database nodes.
 * Populate values in the root .env file (see .env.example).
 */
const nodes = {
  node1: {
    name: 'Node 1 (Central)',
    host: process.env.NODE1_HOST || '127.0.0.1',
    port: Number(process.env.NODE1_PORT || 3306),
    user: process.env.NODE1_USER || 'root',
    password: process.env.NODE1_PASSWORD || '',
    database: process.env.NODE1_DATABASE || 'stadvdb_mco2',
    apiUrl: process.env.NODE1_API_URL || 'http://127.0.0.1:3001',
  },
  node2: {
    name: 'Node 2 (Fragment 1)',
    host: process.env.NODE2_HOST || '127.0.0.1',
    port: Number(process.env.NODE2_PORT || 3307),
    user: process.env.NODE2_USER || 'root',
    password: process.env.NODE2_PASSWORD || '',
    database: process.env.NODE2_DATABASE || 'stadvdb_mco2',
    apiUrl: process.env.NODE2_API_URL || 'http://127.0.0.1:3002',
  },
  node3: {
    name: 'Node 3 (Fragment 2)',
    host: process.env.NODE3_HOST || '127.0.0.1',
    port: Number(process.env.NODE3_PORT || 3308),
    user: process.env.NODE3_USER || 'root',
    password: process.env.NODE3_PASSWORD || '',
    database: process.env.NODE3_DATABASE || 'stadvdb_mco2',
    apiUrl: process.env.NODE3_API_URL || 'http://127.0.0.1:3003',
  },
};

module.exports = {
  currentNodeRole: process.env.NODE_ROLE || 'node1',
  nodes,
};
