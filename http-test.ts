import assert from "node:assert/strict";
import { db, env } from "./db";
import { TOTP, Secret } from "otpauth";
import argon from "argon2";
if (
  env.TEST_DATABASE !== "disposable" ||
  !env.ORIGIN?.startsWith("http://127.0.0.1:")
)
  throw Error("Local fixture only");
const base = env.ORIGIN;
const otp = new TOTP({ secret: new Secret() });
const password = crypto.randomUUID();
const email = "owner@example.test";
const customer = "customer@example.test";
async function post(
  values: Record<string, string>,
  cookie = "",
  origin = base,
) {
  return fetch(base + "/api", {
    method: "POST",
    headers: { origin, cookie },
    redirect: "manual",
    body: new URLSearchParams(values),
  });
}
async function page(cookie: string, path: string) {
  const res = await fetch(base + "/?page=" + path, { headers: { cookie } });
  assert.equal(res.status, 200, path);
  const body = await res.text();
  assert.ok(
    !body.includes("NEXT_HTTP_ERROR_FALLBACK") && !body.includes("data-dgst="),
    path,
  );
  return body.replaceAll("<!-- -->", "");
}
const cookie = (r: Response) =>
  r.headers
    .getSetCookie()
    .find((h) => h.startsWith("session="))
    ?.split(";")[0] || "";
try {
  const digest = await argon.hash(password);
  const [admin, buyer] =
    await db`insert into users(email,password,verified,mfa,admin) values(${email},${digest},now(),${otp.secret.base32},true),(${customer},${digest},now(),null,false) returning id`;
  const login = { op: "login", email, password };
  assert.equal((await post(login, "", "https://other.invalid")).status, 403);
  assert.equal(cookie(await post(login)), "");
  if(Date.now()%30000>26000)await new Promise(r=>setTimeout(r,4100));const proof = otp.generate();
  const reply = await post({ ...login, otp: proof });
  const staff = cookie(reply);
  if (!staff)
    console.log(
      reply.status,
      reply.headers.get("location"),
      await db`select count(*) from tokens`,
      await db`select count(*) from limits`,
      await db`select lastotp is not null as validated from users where admin`,
    );
  assert.ok(staff);
  assert.equal(cookie(await post({ ...login, otp: proof })), "");
  const session = cookie(await post({ ...login, email: customer }));
  assert.ok(session);
  assert.ok(!(await page(session, "Admin&tab=Users")).includes(email));
  await post({ op: "settings", trials: "100", grace: "100" }, session);
  assert.equal((await db`select grace from settings`)[0].grace, 48);
  await post({ op: "save", domain: "demo.example", plan: "Monthly" }, session);
  assert.match(await page(session, "Checkout"), /_hosting\.demo.example/);
  await post(
    { op: "ticket", subject: "Account question", body: "Need a hand" },
    session,
  );
  const [t] = await db`select * from tickets where uid=${buyer.id}`;
  assert.ok(t);
  await post(
    {
      op: "message",
      id: buyer.id,
      thread: t.id,
      channel: "Tickets",
      body: "Thanks for asking",
    },
    staff,
  );
  assert.match(await page(session, "Tickets"), /Thanks for asking/);
  await post({ op: "close", id: t.id }, staff);
  assert.equal(
    (await db`select closed from tickets where id=${t.id}`)[0].closed,
    true,
  );
  await post(
    {
      op: "resource",
      kind: "whm",
      id: "test-vps",
      capacity: "20",
      healthy: "yes",
      compatible: "Monthly",
    },
    staff,
  );
  assert.equal(
    (await db`select capacity from resources where id='test-vps'`)[0].capacity,
    20,
  );
  await post(
    {
      op: "settings",
      trials: "12",
      grace: "36",
      free_days: "7",
      window_hours: "48",
    },
    staff,
  );
  assert.equal((await db`select grace from settings`)[0].grace, 36);
  for (const tab of [
    "Users",
    "Plans",
    "VPSs",
    "Cloudflare",
    "Capacity",
    "Payments",
    "Jobs",
    "Support",
    "Audit",
  ]) {
    const html = await page(staff, "Admin&tab=" + tab);
    assert.ok(html.includes('aria-current="page"'), tab);
    assert.ok(!html.includes(otp.secret.base32));
  }
  for (const p of [
    "Plans",
    "Domains",
    "Contact",
    "Legal",
    "Overview",
    "Wallet",
    "Checkout",
    "Services",
    "Orders",
    "Invoices",
    "Transactions",
    "Tickets",
    "Chat",
    "Profile",
    "Security",
  ])
    await page(session, p);
  await post({ op: "disable", id: buyer.id }, staff);
  assert.equal(cookie(await post({ ...login, email: customer })), "");
  assert.ok(!(await page(session, "Profile")).includes(customer));
  assert.ok(
    (
      await db`select 1 from audit where uid=${admin.id} and action like 'Completed disable%'`
    ).length,
  );
  console.log(
    "PASS HTTP admin MFA, replay, CSRF, role denial, checkout draft, ticket reply and closure, settings, capacity, account disable, session revocation, customer and admin pages",
  );
} finally {
  await db.end();
}
