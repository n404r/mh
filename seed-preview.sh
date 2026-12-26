#!/bin/sh
set -eu

preview() {
  docker compose -f compose.yaml -f compose.preview.yaml "$@"
}

container=$(preview ps -q db)
if [ -z "$container" ]; then
  echo 'Start the VPS preview first.' >&2
  exit 1
fi
volume=$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Name}}{{end}}{{end}}' "$container")
case "$volume" in
  *_preview_data) ;;
  *)
    echo 'Expected the isolated preview_data volume. No changes made.' >&2
    exit 1
    ;;
esac

preview exec -T -e HOSTING_PREVIEW_FIXTURES=isolated-preview web   node --import tsx preview-fixtures.mjs
