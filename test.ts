import { inventory, verifyZone } from "./cutover";
import { POST } from "./app/payment/route";
import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import { tick } from "./jobs";
import { db } from "./db";
const uuid = () => crypto.randomUUID();
const a = uuid(),
  b = uuid(),
  i = uuid(),
  j = uuid(),
  v = "v" + uuid(),
  c = "c" + uuid();
if (process.env.TEST_DATABASE !== "disposable")
  throw Error("Requires disposable database");
try {
  await db.file("001.sql");
  await db.file("003.sql");
  await db.file("004.sql");
  await db`insert into users(id,verified) values(${a},now()),(${b},now())`;
  process.env.WEBHOOK_SECRET = "test";
  process.env.STORE = "test";
  process.env.BTCPAY = "https://payments.invalid";
  await db`insert into payments(id,uid,cents) values('pay1',${a},10000)`;
  const oldFetch = global.fetch;
  global.fetch = async () =>
    Response.json({
      status: "Settled",
      additionalStatus: "None",
      amount: "100.00",
      currency: "USD",
      id: "pay1",
    });
  const body = JSON.stringify({
    type: "InvoiceSettled",
    storeId: "test",
    invoiceId: "pay1",
  });
  const signature =
    "sha256=" + createHmac("sha256", "test").update(body).digest("hex");
  const event = (sig: string) =>
    POST(
      new Request("https://example.test/payment", {
        method: "POST",
        body,
        headers: { "btcpay-sig": sig },
      }),
    );
  assert.equal((await event("invalid")).status, 403);
  assert.deepEqual(
    (await Promise.all([event(signature), event(signature)])).map(
      (r) => r.status,
    ),
    [200, 200],
  );
  global.fetch = oldFetch;
  await db`select post(${b},${b},10000)`;
  const balance = async (u: string) =>
    Number((await db`select balance from users where id=${u}`)[0].balance);
  assert.equal(await balance(a), 10000);
  await db`insert into resources(id,kind,capacity,healthy) values(${v},'whm',1,true),(${c},'cf',1,true)`;
  await db`update resources set available=true,checked=now()`;
  const buy = (u: string, k: string) =>
    db`select buy(${u},${k},${k + ".test"},'Weekly',false)`;
  const results = await Promise.allSettled([buy(a, i), buy(b, j)]);
  assert.equal(
    results.filter((r) => r.status === "fulfilled").length,
    1,
    JSON.stringify(results),
  );
  const [u, o, other] =
    results[0].status === "fulfilled" ? [a, i, b] : [b, j, a];
  await buy(u, o);
  assert.equal(await balance(u), 7500);
  assert.equal(await balance(other), 10000);
  process.env.PROVIDERS = JSON.stringify({
    [v]: { url: "https://example.invalid" },
  });
  let acct: any,
    creates = 0,
    pkg = "";
  const original = global.fetch;
  global.fetch = async (input) => {
    const url = new URL(String(input));
    const fn = url.pathname.split("/").pop();
    if (fn === "addpkg") pkg = url.searchParams.get("name")!;
    if (fn === "createacct") {
      creates++;
      acct = {
        user: url.searchParams.get("username"),
        domain: url.searchParams.get("domain"),
        plan: pkg,
      };
      throw Error("timeout after creation");
    }
    return Response.json({
      metadata: { result: 1 },
      data: { acct: acct ? [acct] : [], pkg: pkg ? [{ name: pkg }] : [] },
    });
  };
  await tick();
  await db`update jobs set due=now()`;
  await tick();
  global.fetch = original;
  assert.equal(creates, 1);
  assert.equal((await db`select step from jobs`)[0].step, "zone");
  await db`update services set status='active',expires=now() where id=${o}`;
  const dest = "dest" + uuid();
  await db`insert into resources(id,kind,capacity,healthy) values(${dest},'whm',1,true)`;
  await db`update services set expires=now()+interval '1 hour' where id=${o}`;
  await db`update resources set available=true,checked=now()`;
  for (const op of ["reserve", "switch", "rollback"])
    await db`select move_site(${o},${dest},${c},${op})`;
  assert.equal((await db`select vps from services`)[0].vps, v);
  assert.equal(
    (await db`select used from resources where id=${dest}`)[0].used,
    0,
  );
  console.log("PASS timeout reconciliation and migration rollback");
  const k = uuid();
  const renew = (user: string) => db`select renew(${user},${o},${k})`;
  await assert.rejects(renew(other));
  await Promise.all([renew(u), renew(u)]);
  assert.equal(await balance(u), 5000);
  // Exercise suspension under a real row lock. The renewal must wait and enqueue reactivation.
  let started: () => void, release: () => void;
  const reached = new Promise<void>((r) => (started = r));
  const resume = new Promise<void>((r) => (release = r));
  let suspended = 0;
  global.fetch = async (input) => {
    const fn = new URL(String(input)).pathname.split("/").pop();
    if (fn === "suspendacct") {
      started();
      await resume;
      suspended = 1;
    }
    if (fn === "unsuspendacct") suspended = 0;
    return Response.json({
      metadata: { result: 1 },
      data: { acct: [{ ...acct, suspended }] },
    });
  };
  await db`update jobs set step='lifecycle',due=now()`;
  await db`update services set expires=now()-interval '2 hours' where id=${o}`;
  const pending = tick();
  await Promise.race([
    reached,
    pending.then(() => {
      throw Error("Not suspended");
    }),
  ]);
  const renewal = db`select renew(${u},${o},${uuid()})`.execute();
  release!();
  await Promise.all([pending, renewal]);
  await tick();
  assert.equal(suspended, 0);
  assert.equal(
    (await db`select status from services where id=${o}`)[0].status,
    "active",
  );
  assert.equal(await balance(u), 2500);
  global.fetch = original;
  console.log("PASS worker suspension vs renewal and reactivation");
  // Check that a different Cloudflare account and its zone roll back together.
  const second = uuid();
  await db`insert into resources(id,kind,capacity,healthy,available,checked) values(${second},'cf',4,true,true,now())`;
  await db`update services set zone='source',ns='{a,b}' where id=${o}`;
  await db`select move_site(${o},${v},${second},'reserve')`;
  await assert.rejects(db`select move_site(${o},${v},${second},'switch')`);
  await db.begin(async (q) => {
    await q`select set_config('hosting.zone','target',true),set_config('hosting.ns','{c,d}',true)`;
    await q`select move_site(${o},${v},${second},'switch')`;
  });
  assert.equal((await db`select zone from services`)[0].zone, "target");
  await db`select move_site(${o},${v},${second},'rollback')`;
  const [restored] = await db`select zone,ns,cf from services`;
  assert.deepEqual({ ...restored }, { zone: "source", ns: ["a", "b"], cf: c });
  console.log("PASS account, zone and nameserver rollback");
  const paid = uuid();
  await buy(other, paid);
  await Promise.all([
    db`select fail_setup(${paid})`,
    db`select fail_setup(${paid})`,
  ]);
  assert.equal(await balance(other), 10000);
  assert.equal(
    (await db`select * from ledger where ref=${"refund/" + paid}`).length,
    1,
  );
  await db`update settings set trials=1`;
  const free = uuid();
  await db`select buy(${other},${free},'free.test','Monthly',true)`;
  await db`select fail_setup(${free})`;
  for (const id of [other, u])
    await assert.rejects(
      db`select buy(${id},${uuid()},'again.test','Monthly',true)`,
    );
  assert.equal(await balance(other), 10000);
  await db`update settings set trials=16`;
  await db`update users set verified=now()-interval '49 hours' where id=${u}`;
  await assert.rejects(
    db`select buy(${u},${uuid()},'late.test','Monthly',true)`,
  );
  console.log("PASS refund once, trial cap, repeat claim and claim deadline");
  const records = inventory(
    "site.test",
    [
      {
        type: "MX",
        name: "site.test",
        content: "mail.site.test",
        priority: 10,
      },
    ],
    "192.0.2.1",
  );
  assert.throws(() =>
    inventory(
      "site.test",
      [
        ...records.slice(0, 1),
        { type: "A", name: "mail.site.test", proxied: true },
      ],
      "192.0.2.1",
    ),
  );
  process.env.PROVIDERS = JSON.stringify({ edge: { account: "owner" } });
  const zone = {
    id: "edge",
    account: { id: "owner" },
    name: "site.test",
    name_servers: ["a", "b"],
  };
  let strict = true;
  global.fetch = async (input) =>
    Response.json({
      success: true,
      result: String(input).includes("dns_records")
        ? records
        : String(input).endsWith("ssl")
          ? { value: strict ? "strict" : "flexible" }
          : zone,
    });
  const site = { cf: "edge", zone: "edge", domain: "site.test" };
  await verifyZone(site, records);
  await assert.rejects(
    verifyZone(site, [{ name: "site.test", type: "A", content: "192.0.2.2" }]),
  );
  strict = false;
  await assert.rejects(verifyZone(site, records));
  global.fetch = original;
  console.log("PASS mail safeguards, strict TLS and origin mismatch");
  await db`update services set status='terminating' where id=${o}`;
  await assert.rejects(renew(u));
  await assert.rejects(db`delete from ledger where uid=${u}`);
  console.log(
    "PASS duplicate credit, last slot, duplicate checkout, tenant denial, renewal race, termination barrier, immutable ledger",
  );
} finally {
  await db.end();
}
