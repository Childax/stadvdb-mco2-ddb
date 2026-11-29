#!/bin/sh
# Runs any .sql seed files mounted into /seed for this specific node
# (node1_central, node2_fragment, or node3_fragment) after 01_schema.sql.
set -eu

SEED_DIR="/seed"
if [ -d "$SEED_DIR" ]; then
  for f in "$SEED_DIR"/*.sql; do
    if [ -f "$f" ]; then
      echo "[init_node] Applying seed file: $f"
      mysql -u root -p"${MYSQL_ROOT_PASSWORD}" "${MYSQL_DATABASE}" < "$f"
    fi
  done
fi
