set -eu
name="hosting-test-$$"
docker run --rm -d --name "$name" -e POSTGRES_PASSWORD=disposable -p 127.0.0.1::5432 postgres:17-alpine >/dev/null
trap 'docker stop "$name" >/dev/null' EXIT
until docker exec "$name" pg_isready -h 127.0.0.1 -U postgres >/dev/null; do sleep 1; done
export DATABASE_URL="postgres://postgres:disposable@$(docker port "$name" 5432/tcp)/postgres"
docker exec -i "$name" psql -v ON_ERROR_STOP=1 -U postgres <001.sql >/dev/null
docker exec -i -e APP_PASSWORD=appsecret "$name" sh <002.sh >/dev/null
docker exec -i "$name" psql -v ON_ERROR_STOP=1 -U postgres <003.sql >/dev/null
docker exec -i "$name" psql -v ON_ERROR_STOP=1 -U postgres <004.sql >/dev/null
export DATABASE_URL="postgres://hosting:appsecret@$(docker port "$name" 5432/tcp)/postgres"
export ORIGIN=http://127.0.0.1:39417
node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 39417 >/tmp/hosting-http.log 2>&1 &
pid=$!
trap 'kill "$pid" || true; docker stop "$name" >/dev/null' EXIT
for i in $(seq 1 60);do if curl -fsS "$ORIGIN/health" >/dev/null 2>&1;then break;fi;sleep 1;done
TEST_DATABASE=disposable node_modules/.bin/tsx http-test.ts
if [ "${REVIEW_SECONDS:-0}" -gt 0 ];then sleep "$REVIEW_SECONDS";fi
