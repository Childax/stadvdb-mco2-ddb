# STADVDB MCO2 — Distributed Database Transaction Management

Three-node homogeneous Distributed Database System (DDBMS) built with **Node.js (Express)**, **React (Vite + Tailwind CSS)**, and **MySQL** using the MCO1 dataset.

## Architecture Overview

- **Node 1 (Central Node):** Holds all rows in the main table.
- **Node 2 (Fragment 1):** Holds a non-overlapping horizontal partition of rows based on the chosen fragmentation criterion.
- **Node 3 (Fragment 2):** Holds the remaining non-overlapping partition of rows.
- **Web Application:** Deployed on each node to manage concurrent transactions, replication, and global crash recovery transparently across sites.

## Project Structure

```text
stadvdb-mco2-ddb/
├── backend/              # Express API & transaction/replication/recovery modules (deployed per node)
├── frontend/             # React + Vite + Tailwind UI
├── db/                   # Homogeneous schema + per-node fragmentation/seed scripts
├── scripts/              # Environment & node connectivity verification scripts
├── tests/                # Concurrency (3 cases) & failure/recovery (4 cases) simulation scripts
└── docs/                 # Technical report, slides, and required GenAI prompt log
```

## Quick Start (Environment Setup)

1. Copy `.env.example` to `.env` and fill in your 3-node MySQL and API host/port settings:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm run install:all
   ```
3. Verify connectivity and open ports across all 3 MySQL nodes:
   ```bash
   npm run check:nodes
   ```
4. Run the development servers:
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```

### Optional: Docker Setup

- **Local 3-node MySQL dev cluster** (ports `3306`, `3307`, `3308` with `db/schema.sql` auto-loaded):
  ```bash
  npm run docker:local:up
  ```
- **Cloud VM deployment** (run on each of the 3 separate CCS Cloud VMs after setting `.env`):
  ```bash
  npm run docker:node:up
  ```

## MCO2 Deliverables Checklist

- [ ] **Technical Report** (`STADVDB-MCO2-GroupN-Report.pdf` — ACM template, 4–10 pages excl. References & Appendix)
- [ ] **Presentation Slides** (`STADVDB-MCO2-GroupN-Slides.pdf` — 20 min live demo on CCS Cloud / 3rd-party cloud)
- [ ] **Source Code** (`STADVDB-MCO2-GroupN-Code.zip`)
- [ ] **Test Script & Results** (`STADVDB-MCO2-GroupN-Test.pdf` — each test case executed at least 3 times)
- [ ] **AI Prompts Declaration** (`STADVDB-MCO2-GroupN-AI.pdf` / see `docs/ai-declarations/ai_prompts_log.md`)

> **Academic Integrity Reminder:** Per the STADVDB MCO2 guidelines, GenAI is only permitted for environment/node setup, generating test scripts, and grammar/writing improvements. All DDB sharding, concurrency control, replication, and crash recovery code must be authored by the team and all GenAI usage must be explicitly declared.
