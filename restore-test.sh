set -eu
name="hosting-test-$$"
docker run --rm -d --name "$name" -e POSTGRES_PASSWORD=disposable -p 127.0.0.1::5432 postgres:17-alpine >/dev/null
trap 'docker stop "$name" >/dev/null' EXIT
until docker exec "$name" pg_isready -h 127.0.0.1 -U postgres >/dev/null; do sleep 1; done
export DATABASE_URL="postgres://postgres:disposable@$(docker port "$name" 5432/tcp)/postgres"
TEST_DATABASE=disposable npm test
docker exec "$name" sh -ec 'pg_dump -U postgres -Fc postgres >/tmp/check.dump
createdb -U postgres restored
pg_restore -U postgres -e -d restored /tmp/check.dump
for database in postgres restored; do
pg_dump -U postgres --data-only --no-owner "$database" | grep -v "^\\\\" >/tmp/$database.txt
done
cmp /tmp/postgres.txt /tmp/restored.txt'
echo 'PASS restore'
