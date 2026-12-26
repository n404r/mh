# Release audit

The source and Cloud demonstration are separate. The demonstration has simulated provider actions, fake data and its own database. The release archive contains the source under hosting only.

| Step | Implementation and evidence | External check |
| --- | --- | --- |
| 1. Public site | Domain lookup, plan selector, billing summary, legal and contact pages. Browser checked the homepage and sign-in at phone widths, the diagram input and keyboard selection. | Confirm contact address, real RDAP response, legal and privacy disclosures. |
| 2. Identity | Argon2id, expiring hashed session and email tokens, exact-origin POST checks, session revocation, IP and email limits. HTTP tests verify admin sign-in, promotion revocation, role separation and disabled login. | Confirm SMTP delivery and password recovery, proxy client IP and cookies on deployed HTTPS. |
| 3. Billing | Signed BTCPay webhook and authoritative invoice lookup. Tests verify invalid signatures, duplicate signed events, locked balances, concurrent last slot, idempotent checkout, immutable ledger, trial limits and one refund. | Test real BTC and LTC settings, redelivery and underpayment handling. |
| 4. Setup | TXT proof, independent health-gated capacity, persisted job steps, package creation, DNS inventory, strict TLS, delegation and HTTPS checks. Simulated tests cover partial WHM creation, unsafe mail proxying, wrong origin and TLS mode. | Exercise real quotas, reseller prefixes, SSO, DNSSEC and feature permissions. DNS export and cutover approval are manual. |
| 5. Ongoing services | Expiry, grace, suspension and deletion use database locks. Tests race suspension against renewal. Migration rollback restores VPS and Cloudflare bindings, zone and nameservers. | Migrations require manual data transfer and DNS rollback. Confirm live termination, offboarding and recovery. |
| 6. Customer and admin UI | Customer dashboard, wallet, saved checkout, domains, service operations, order history, invoices, transactions, support and profile. The HTTP suite loads all nine admin tabs, tests replies and ticket closure, settings changes, capacity registration and user disabling. | Test on physical devices and with representative data volumes. |
| 7. Operations | SQL migrations, Compose, health checks, notifications and restic backup scripts. A local PostgreSQL 17 custom-format dump was restored into a second database and its exported data compared. | Verify alerts, offsite repository restoration, secrets management and independent WHM account backups. |

## Scope of validation

Run the commands in LAUNCH.md and README.md. Local tests do not certify real integrations. Failed setup jobs require provider reconciliation and confirmation of cleanup before a wallet refund. A deleted site keeps the Cloudflare reservation for safe DNS offboarding. No offsite backup, hosting account or payment was created during these checks.

## Deployment test boundary

The Next.js production build, TypeScript, Compose configuration and Caddy validation passed. End-to-end Compose startup and the additional encrypted restic rehearsal could not finish on this Cloud machine because its Docker storage filled. The isolated web preview is running separately. Re-run the launch checks on the deployment host before enabling live accounts.
