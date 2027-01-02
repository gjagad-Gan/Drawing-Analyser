#!/bin/bash
# Installs or updates Casting Defects on Ubuntu: sudo ./install.sh
# Safe to run again. Existing keys, cases and uploads are kept.
set -euo pipefail
cd "$(dirname "$0")"
stop() { echo; echo "STOPPED: $*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || stop "Run it with sudo: sudo ./install.sh"

if ! command -v docker >/dev/null; then
  echo "Installing Docker..."
  apt-get update -q && apt-get install -y -q docker.io docker-compose-v2 docker-buildx
fi
docker compose version >/dev/null 2>&1 || stop "Docker is here but its Compose plugin is not. Install docker-compose-v2 (or docker-compose-plugin if Docker came from docker.com), then run this again."
docker info >/dev/null 2>&1 || stop "Docker is not running. Try: sudo systemctl start docker"

if [ ! -f .env ]; then
  read -rsp "Claude API key (hidden as you paste): " claude; echo
  [ -n "$claude" ] || stop "A Claude API key is needed. Create one at https://platform.claude.com"
  read -rp "Access key for your team (Enter to create one): " access
  [ -n "$access" ] || access=$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')
  read -rp "Port (Enter for 8090): " port
  port=${port:-8090}
  [[ $port =~ ^[0-9]+$ ]] || stop "The port must be a number."
  [[ $claude$access != *[\'\\]* ]] || stop "Keys cannot contain a quote or a backslash."
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then stop "Port $port is already in use. Run this again and choose another."; fi
  (umask 077; printf "APP_API_KEY='%s'\nANTHROPIC_API_KEY='%s'\nPORT=%s\n" "$access" "$claude" "$port" > .env)
  new=1
elif [ -n "$(docker ps -q -f name='^casting-defects$')" ]; then
  ./backup.sh
fi
port=$(sed -n 's/^PORT=//p' .env); port=${port:-8090}

echo "Building and starting. The first time takes a few minutes..."
docker compose up -d --build

for _ in $(seq 60); do
  if docker exec casting-defects python -c "import urllib.request as u; u.urlopen('http://localhost:8000/health')" 2>/dev/null; then ok=1; break; fi
  sleep 1
done
[ -n "${ok:-}" ] || { docker compose logs --tail 30; stop "The app did not start. The messages above say why."; }

if [ -d /etc/cron.d ]; then
  echo "0 1 * * * root '$PWD/backup.sh' >/dev/null" > /etc/cron.d/casting-defects
fi

echo
echo "Casting Defects is running: http://$(hostname -I | awk '{print $1}'):$port"
[ -z "${new:-}" ] || echo "Team access key: $access"
echo "A backup runs every night at 1:00 into $PWD/backups"
