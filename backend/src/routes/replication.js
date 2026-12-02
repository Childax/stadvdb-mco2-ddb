const express = require('express');
const router = express.Router();

// POST /api/write       body: { op, id, newValues, delayMs? }
//   TODO: validate -> writeLocal -> replicateToPeers -> respond with the result

// POST /api/replicate   body: a log entry
//   TODO: validate -> applyReplicated -> respond

// GET /api/read/:id
//   TODO: begin transaction -> SELECT the row -> commit -> respond with the row

module.exports = router;