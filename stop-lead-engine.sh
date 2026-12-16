#!/usr/bin/env bash
# Stops the containers to free memory. Don't click while a run is in progress.
cd "$(dirname "$(readlink -f "$0")")"
if docker info >/dev/null 2>&1; then docker compose stop; else sg docker -c "docker compose stop"; fi
command -v notify-send >/dev/null && notify-send "Lead Engine" "Stopped"
