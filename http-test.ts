import assert from "node:assert/strict";
import { db, env } from "./db";
import argon from "argon2";
if (
  env.TEST_DATABASE !== "disposable" ||
  !env.ORIGIN?.startsWith("http://127.0.0.1:")
)
  throw Error("Local fixture only");
const base = env.ORIGIN;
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
    await db`insert into users(email,password,verified) values(${email},${digest},now()),(${customer},${digest},now()) returning id`;
  const login = { op: "login", email, password };
  assert.equal((await post(login, "", "https://other.invalid")).status, 403);
  assert.doesNotMatch(await page("", "Login"), /Authenticator code/);
  assert.equal(cookie(await post({ ...login, password: "incorrect" })), "");
  const prePromotion = cookie(await post(login));
  assert.ok(prePromotion);
  await db`update users set admin=true where id=${admin.id}`;
  assert.doesNotMatch(
    await page(prePromotion, "Profile"),
    /owner@example.test/,
  );
  const adminLogin = await post({
    ...login,
    page: "AdminLogin",
    plan: "Monthly",
  });
  const staff = cookie(adminLogin);
  assert.ok(staff);
  assert.equal(
    new URL(adminLogin.headers.get("location")!).searchParams.get("page"),
    "Admin",
  );
  const adminHome = await page(staff, "");
  assert.match(adminHome, /Hosting Admin/);
  assert.match(adminHome, /Pricing &amp; quotas/);
  assert.match(adminHome, /Register a WHM VPS/);
  assert.match(adminHome, /Register a Cloudflare account/);
  assert.match(adminHome, /Work queues/);
  assert.doesNotMatch(
    adminHome,
    /href="\/\?page=(Wallet|Overview|Checkout|Services)"/,
  );
  const customerRoute = await fetch(base + "/?page=Wallet", {
    headers: { cookie: staff },
    redirect: "manual",
  });
  assert.equal(customerRoute.status, 307);
  assert.equal(customerRoute.headers.get("location"), "/?page=Admin");
  const customerLogin = { ...login, email: customer };
  assert.equal(
    cookie(await post({ ...customerLogin, page: "AdminLogin" })),
    "",
  );
  const session = cookie(await post(customerLogin));
  assert.ok(session);
  assert.ok(!(await page(session, "Admin&tab=Users")).includes(email));
  await post({ op: "settings", trials: "100", grace: "100" }, session);
  assert.equal((await db`select grace from settings`)[0].grace, 48);
  await post({ op: "save", domain: "demo.example", plan: "Monthly" }, session);
  assert.match(await page(session, "Checkout"), /_hosting\.demo.example/);
  assert.match(await page(session, "Overview"), /Resume checkout/);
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
  const [sample] = await db`
    insert into services (id, uid, domain, plan, status, zone)
    select gen_random_uuid(), ${buyer.id}, 'sample-site.test', to_jsonb(plans), 'active', 'preview-fixture'
    from plans where name='Monthly' returning id
  `;
  const security = await page(session, "Controls&id=" + sample.id);
  assert.match(security, /Bot protection/);
  assert.match(security, /IP address or CIDR range/);
  assert.match(security, /ISP \/ ASN/);
  assert.match(security, /Save traffic rule/);
  const previewRule = await post(
    {
      op: "traffic",
      page: "Controls",
      id: sample.id,
      action: "Allow",
      kind: "ASN",
      value: "AS64500",
    },
    session,
  );
  assert.match(
    decodeURIComponent(previewRule.headers.get("location")!),
    /needs a live hosting provider/,
  );
  await post({ op: "disable", id: buyer.id }, staff);
  assert.equal(cookie(await post({ ...login, email: customer })), "");
  assert.ok(!(await page(session, "Profile")).includes(customer));
  assert.ok(
    (
      await db`select 1 from audit where uid=${admin.id} and action like 'Completed disable%'`
    ).length,
  );
  console.log(
    "PASS HTTP admin password login, promotion revocation, CSRF, role denial, checkout draft, ticket reply and closure, settings, capacity, account disable, session revocation, customer and admin pages",
  );
} finally {
  await db.end();
}
