# Deployment checklist

The archive contains production source only. Demo credentials, test balances and simulated provider handlers are excluded. Use a fresh staging host with Docker Engine, Docker Compose 2.24 or newer and OpenSSL. Keep port 80 and 443 behind a staging allowlist until acceptance. Allow certificate validation as required by Caddy.

## Prepare

Extract the archive, enter the hosting directory and run the following once.

    sh install.sh

Edit the generated .env using the provider instructions in README.md. Do not reuse demo secrets. Set up SMTP, a dedicated BTC/LTC BTCPay store, separate worker and web provider tokens, an alert endpoint, and an initialized encrypted restic repository. Use a reserved staging domain you control. The portal hostname should resolve to this server. Configure Caddy for a direct client connection. If an additional proxy sits in front, review trusted client-IP handling for rate limits.

## Upgrade an existing database

Apply `004.sql` as the database owner before starting the new web image. Use the
same Compose files you used to start the database.

    docker compose exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 < 004.sql

The migration clears retired authenticator secrets. Accounts with an enrolled
authenticator must sign in again using their existing password.

## Start

    docker compose config -q
    docker compose up -d --build
    docker compose ps -a
    docker compose logs --tail 50 preflight

The preflight container runs without network access and must exit successfully. It checks configuration shape only. Check every persistent service. If a fresh install fails during migration, inspect the database logs before retrying. Existing volumes need the explicit upgrade steps in README.md. Never remove a live volume to retry initialization.

Register with your own email at the portal, complete verification, then enroll the first administrator in a private terminal.

    docker compose exec web node promote.mjs

Sign in again with your account password. Go to Admin, enter the configured VPS and Cloudflare keys, assign capacities, and verify the health checks. Keep production resources disabled until staging passes.

## Test on staging

    docker compose exec web node_modules/.bin/tsx verify-providers.ts web
    docker compose exec worker node_modules/.bin/tsx verify-providers.ts worker

These commands check read access and SMTP connectivity. They cannot prove write permissions, payment finality or email delivery.

1. Verify registration, password reset, password-only admin sign-in, session revocation and support replies with separate test identities.
2. Configure BTCPay to post to /payment. Test both chains with a staging store, including underpaid, settled and duplicate events. Match wallet ledger entries to provider invoices.
3. Confirm plan compatibility and capacity with disposable infrastructure. Create a real staging site. Validate package limits, TXT verification, pre-cutover DNS inventory, mail and DNSSEC continuity, HTTPS and the first billing timestamp. Use the cutover procedure in README.md.
4. Check the active site using the command below, replacing SERVICE_UUID with its ID. Exercise external cPanel SSO, analytics, purge, security controls and feature denials.

       docker compose exec worker node_modules/.bin/tsx verify-providers.ts worker SERVICE_UUID

5. Exercise failure cleanup, single refunds, expiry, renewal during suspension, reactivation, and deletion after grace on disposable sites. Test the move and rollback procedure with real backups.
6. Check alert delivery. Restore the latest offsite database snapshot into an isolated database. Restore WHM files and databases independently. Check data integrity before any switch.
7. Approve legal terms and privacy disclosures, rotate staging secrets and use a fresh production database. Keep the domain inventory and offsite backup keys outside the application archive.
