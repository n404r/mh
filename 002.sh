psql -v ON_ERROR_STOP=1 -U postgres --set=app_password="$APP_PASSWORD" <<'SQL'
CREATE ROLE hosting LOGIN PASSWORD :'app_password';
GRANT USAGE ON SCHEMA public TO hosting;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO hosting;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO hosting;
REVOKE UPDATE,DELETE ON ledger,invoices,audit FROM hosting;
SQL
