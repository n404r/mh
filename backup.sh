set -eu -o pipefail
trap 'wget -qO- --post-data="backup failed" "$ALERT_URL" || true' EXIT
apk add --no-cache restic
while true; do
  pg_dump -Fc postgres | restic backup --stdin --stdin-filename hosting.dump
  restic check
  sleep 86400
done
