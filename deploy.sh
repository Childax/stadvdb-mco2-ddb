#!/bin/bash
# ============================================================
# STADVDB MCO2 — deploy to 3 Proxmox VMs from your Mac
# Put this file in ~/Desktop/stadvdb-mco2-ddb and run:
#   ./deploy.sh setup        # one-time: install Docker + rsync on all 3 VMs
#   ./deploy.sh              # deploy all 3 nodes
#   ./deploy.sh node2        # deploy only one node
#   ./deploy.sh reset        # wipe all 3 Docker DBs, re-seed, redeploy
#   ./deploy.sh check        # run scripts/check_nodes.js from node1
#   ./deploy.sh status       # show containers on all 3 nodes
#   ./deploy.sh logs node1   # follow backend logs of one node
#   ./deploy.sh shell node1  # open a terminal on a node, in the project folder
# ============================================================
set -e
cd "$(dirname "$0")"

# ---------- SETTINGS ----------
PUBLIC_IP="103.231.240.136"     # shared public IP (SSH goes through here)
SSH_USER="root"

# role : SSH port : internal IP : seed folder
# Matches the team report / tests: node1=artemis, node2=athena, node3=hera
NODES=(
  "node1:20158:10.20.200.158:node1_central"    # server1 (artemis) - Central   - http://103.231.240.136:10158
  "node2:20159:10.20.200.159:node2_fragment"   # server2 (athena)  - H1 2025   - http://103.231.240.136:10159
  "node3:20157:10.20.200.157:node3_fragment"   # server0 (hera)    - H2 2025   - http://103.231.240.136:10157
)

# Password for the MySQL inside Docker (NOT the VM root password).
# Pick your own; it must be the same on all 3 nodes.
DB_PASSWORD="changeme"
# ------------------------------

REMOTE_DIR="stadvdb-mco2-ddb"
COMPOSE="docker compose -f docker-compose.node.yml"

NODE1_IP=$(echo "${NODES[0]}" | cut -d: -f3)
NODE2_IP=$(echo "${NODES[1]}" | cut -d: -f3)
NODE3_IP=$(echo "${NODES[2]}" | cut -d: -f3)

field() { echo "$1" | cut -d: -f"$2"; }
find_node() { for n in "${NODES[@]}"; do [ "$(field "$n" 1)" = "$1" ] && echo "$n"; done; }
remote() { local port=$1; shift; ssh -p "$port" "$SSH_USER@$PUBLIC_IP" "$@"; }

make_env() {
  local role=$1 seed=$2
  cat <<EOF
NODE_ROLE=$role
NODE_SEED_DIR=$seed
PORT=3001
FRONTEND_PORT=80
FRONTEND_ORIGIN=*

LOCAL_MYSQL_ROOT_PASSWORD=$DB_PASSWORD
LOCAL_MYSQL_DATABASE=stadvdb_mco2
LOCAL_MYSQL_PORT=3306

# Nodes reach each other over the internal 10.20.200.x network
NODE1_HOST=$NODE1_IP
NODE1_PORT=3306
NODE1_USER=root
NODE1_PASSWORD=$DB_PASSWORD
NODE1_DATABASE=stadvdb_mco2
NODE1_API_URL=http://$NODE1_IP:3001

NODE2_HOST=$NODE2_IP
NODE2_PORT=3306
NODE2_USER=root
NODE2_PASSWORD=$DB_PASSWORD
NODE2_DATABASE=stadvdb_mco2
NODE2_API_URL=http://$NODE2_IP:3001

NODE3_HOST=$NODE3_IP
NODE3_PORT=3306
NODE3_USER=root
NODE3_PASSWORD=$DB_PASSWORD
NODE3_DATABASE=stadvdb_mco2
NODE3_API_URL=http://$NODE3_IP:3001
EOF
}

setup_node() {
  local entry=$1 role port
  role=$(field "$entry" 1); port=$(field "$entry" 2)
  echo ""; echo "=================== Setting up $role (ssh port $port) ==================="
  remote "$port" '
    set -e
    command -v rsync >/dev/null || (apt-get update -y && apt-get install -y rsync)
    command -v docker >/dev/null || (curl -fsSL https://get.docker.com | sh)
    systemctl enable --now docker
    docker --version && docker compose version
    echo "--- anything already using ports 3306 / 3001 / 80? ---"
    ss -tlnp | grep -E ":(3306|3001|80) " || echo "(none - good)"
  '
}

deploy_node() {
  local entry=$1 role port seed
  role=$(field "$entry" 1); port=$(field "$entry" 2); seed=$(field "$entry" 4)
  echo ""; echo "=================== Deploying $role (ssh port $port) ==================="

  if [ ! -s "db/$seed/seed.sql" ]; then
    echo "ERROR: db/$seed/seed.sql is missing. Run: node scripts/generate_seeds.js"
    exit 1
  fi

  remote "$port" "mkdir -p ~/$REMOTE_DIR"
  rsync -az --delete -e "ssh -p $port" \
    --exclude node_modules --exclude dist --exclude .git \
    --exclude docs --exclude '*.csv' --exclude '.env*' --exclude .DS_Store \
    ./ "$SSH_USER@$PUBLIC_IP:~/$REMOTE_DIR/"

  make_env "$role" "$seed" | remote "$port" "cat > ~/$REMOTE_DIR/.env"
  remote "$port" "cd ~/$REMOTE_DIR && $COMPOSE up -d --build && $COMPOSE ps"
}

case "${1:-all}" in
  setup)  for n in "${NODES[@]}"; do setup_node "$n"; done ;;
  all)    for n in "${NODES[@]}"; do deploy_node "$n"; done ;;
  reset)
    # Wipes every node's Docker database so it re-seeds, then redeploys.
    read -r -p "This deletes the Docker DB data on ALL 3 nodes and re-seeds. Type yes: " ans
    [ "$ans" = "yes" ] || { echo "Cancelled."; exit 1; }
    for n in "${NODES[@]}"; do
      remote "$(field "$n" 2)" "cd ~/$REMOTE_DIR && $COMPOSE down -v"
    done
    for n in "${NODES[@]}"; do deploy_node "$n"; done ;;
  shell)
    # Opens a shell on a node, inside the project folder:  ./deploy.sh shell node1
    entry=$(find_node "${2:-node1}")
    ssh -t -p "$(field "$entry" 2)" "$SSH_USER@$PUBLIC_IP" "cd ~/$REMOTE_DIR && exec bash -l" ;;
  node1|node2|node3) deploy_node "$(find_node "$1")" ;;
  status)
    for n in "${NODES[@]}"; do
      echo ""; echo "== $(field "$n" 1) =="
      remote "$(field "$n" 2)" "cd ~/$REMOTE_DIR && $COMPOSE ps"
    done ;;
  logs)
    entry=$(find_node "${2:-node1}")
    remote "$(field "$entry" 2)" "cd ~/$REMOTE_DIR && $COMPOSE logs -f --tail=100 backend" ;;
  check)
    # Runs check_nodes.js on node1 inside a throwaway Node container
    remote "$(field "${NODES[0]}" 2)" \
      "cd ~/$REMOTE_DIR && docker run --rm --network host -v \"\$PWD\":/app -w /app node:20-alpine node scripts/check_nodes.js" ;;
  *) echo "Usage: ./deploy.sh [setup|all|reset|node1|node2|node3|status|logs <node>|shell <node>|check]"; exit 1 ;;
esac

echo ""; echo "Done."