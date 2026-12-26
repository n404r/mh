import { randomBytes, randomUUID } from "node:crypto";
import argon2 from "argon2";
import { Secret } from "otpauth";
import postgres from "postgres";
import { isPreviewSite, previewDomain, previewZone } from "./preview-site.ts";

if (process.env.HOSTING_PREVIEW_FIXTURES !== "isolated-preview") {
  throw new Error("Run this with sh seed-preview.sh from the VPS.");
}

const db = postgres(process.env.DATABASE_URL);
const adminEmail = "admin@hosting.test";
const adminPassword = randomBytes(18).toString("base64url");
const secret = new Secret({ size: 20 }).base32;
try {
  const digest = await argon2.hash(adminPassword);
  const site = await db.begin(async (tx) => {
    const [customer] =
      await tx`select id from users where email = 'customer@hosting.test' and not admin and not disabled`;
    if (!customer) {
      throw new Error("The preview customer account is missing.");
    }
    const [plan] =
      await tx`select * from plans where changes order by days desc limit 1`;
    if (!plan)
      throw new Error(
        "Enable domain changes on a plan before seeding the sample.",
      );
    const snapshot = JSON.stringify(plan);
    await tx`
      insert into services(id, uid, domain, plan, status, zone, expires)
      values (${randomUUID()}, ${customer.id}, ${previewDomain},
              ${snapshot}::jsonb, 'active', ${previewZone}, now() + interval '30 days')
      on conflict do nothing
    `;
    const [site] =
      await tx`select * from services where uid = ${customer.id} and domain = ${previewDomain} and status = 'active'`;
    if (!site || !isPreviewSite(site)) {
      throw new Error(
        "The sample domain is already assigned to another record.",
      );
    }
    const [admin] = await tx`
      insert into users(email, password, verified, admin, mfa)
      values (${adminEmail}, ${digest}, now(), true, ${secret})
      on conflict (email) do update set
        password = excluded.password, mfa = excluded.mfa, admin = true,
        verified = now(), disabled = false, lastotp = null
      where users.admin
      returning id
    `;
    if (!admin)
      throw new Error("The preview admin email belongs to a customer.");
    await tx`delete from tokens where uid = ${admin.id} and kind = 'session'`;
    return site;
  });

  const login = new URL("/", process.env.ORIGIN);
  login.searchParams.set("page", "Login");
  const controls = new URL("/", process.env.ORIGIN);
  controls.searchParams.set("page", "Controls");
  controls.searchParams.set("id", site.id);
  console.log(`Sample site: ${previewDomain}
Customer controls: ${controls}
Admin login: ${login}
Admin email: ${adminEmail}
Admin password: ${adminPassword}
Authenticator setup key (time-based): ${secret}
Server clock (UTC): ${new Date().toISOString()}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
