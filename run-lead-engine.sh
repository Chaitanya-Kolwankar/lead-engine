#!/usr/bin/env bash
# Click-to-run: starts Docker containers (if not running), waits for n8n, triggers today's lead run.
# The workflow's once-a-day guard skips the run if it already ran today; the phone gets an ntfy message when done.
cd "$(dirname "$(readlink -f "$0")")"
dk() { if docker info >/dev/null 2>&1; then docker "$@"; else sg docker -c "docker $*"; fi; }
note() { command -v notify-send >/dev/null && notify-send -i system-search "Lead Engine" "$1"; echo "$1"; }

note "Starting… (Docker + n8n + scraper)"
dk compose up -d >/dev/null 2>&1 || { note "Could not start Docker containers"; exit 1; }

for i in $(seq 1 60); do curl -sf http://localhost:5678/healthz >/dev/null && break; sleep 2; done
for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w '%{http_code}' -X POST http://localhost:5678/webhook/lead-engine)
  [ "$code" = 200 ] && { note "Lead run started. Your phone gets a notification when it's done (skipped if it already ran today)."; exit 0; }
  sleep 3
done
note "n8n did not respond — open http://localhost:5678 to check"; exit 1
