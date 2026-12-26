import { db, env } from "./db";
import { cf, whm, config } from "./provider";
export async function maintain() {
  await db`delete from limits where expires<now()`;
  await db`delete from tokens where expires<now()`;
  for (const r of await db`select id,kind from resources where healthy order by checked nulls first limit 5`) {
    let ok = false;
    try {
      const provider = config(r.id);
      if (r.kind === "whm") {
        const data = await whm(r.id, "listpkgs");
        ok = !!provider.origin && Array.isArray(data.pkg);
      } else {
        const list = await cf(
          r.id,
          "zones?account.id=" +
            encodeURIComponent(provider.account) +
            "&per_page=5",
        );
        ok =
          !!provider.account &&
          Array.isArray(list) &&
          list.every((z) => z.account.id === provider.account);
      }
    } catch {}
    await db`update resources set available=${ok},checked=now() where id=${r.id}`;
  }
  if (env.ALERT_URL) {
    const failures =
      await db`select sid,step from jobs where tries>=8 and not alerted`;
    const unhealthy =
      await db`select id from resources where healthy and available=false and not alerted`;
    if (failures.length || unhealthy.length) {
      const r = await fetch(env.ALERT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ failures, unhealthy }),
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok) {
        for (const j of failures)
          await db`update jobs set alerted=true where sid=${j.sid} and tries>=8`;
        for (const x of unhealthy)
          await db`update resources set alerted=true where id=${x.id} and not available`;
      }
    }
  }
  await db`update resources set alerted=false where available and alerted`;
}
