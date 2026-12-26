import { db, env, nonce, hash } from "./db";
import { cf, config, whm, login } from "./provider";
import {
  inventory,
  sameRecord,
  dnsList,
  verifyZone,
  delegated,
  httpsProbe,
} from "./cutover";
import { readFile } from "node:fs/promises";

export async function tick() {
  return db.begin(async (q) => {
    const [j] =
      await q`select * from jobs where due<=now() and tries<8 order by due limit 1 for update skip locked`;
    if (!j) return false;
    const [s] = await q`select * from services where id=${j.sid} for update`;
    const user = login(s.id),
      p = s.plan;
    async function next(step: string, status: string, delay = 0) {
      await q`update services set status=${status} where id=${s.id}`;
      await q`update jobs set step=${step},tries=0,error=null,due=now()+make_interval(secs=>${delay}) where sid=${s.id}`;
    }
    const api = (fn: string, args?: any) => whm(s.vps, fn, args);
    const zone = (path: string, m?: string, b?: any) =>
      cf(s.cf, "zones/" + s.zone + "/" + path, m, b);
    async function account() {
      const accounts = (
        await api("listaccts", {
          search: user,
          searchtype: "user",
          searchmethod: "exact",
        })
      ).acct;
      if (
        !Array.isArray(accounts) ||
        accounts.some((a: any) => a.user !== user || a.domain !== s.domain)
      )
        throw Error();
      return accounts[0];
    }
    try {
      if (
        s.expires &&
        (
          await q`select 1 from moves where sid=${s.id} and stage in ('reserved','switched')`
        ).length
      ) {
        await q`update jobs set due=now()+interval '1 minute',error='Resolve migration before lifecycle' where sid=${s.id}`;
        return true;
      }
      if (j.step === "whm") {
        const pkg = "managed" + hash(JSON.stringify(p)).slice(0, 10);
        if (!(await api("listpkgs")).pkg.some((a: any) => a.name === pkg))
          await api("addpkg", {
            name: pkg,
            quota: p.disk,
            bwlimit: p.transfer,
            maxsql: p.dbs,
            maxsub: p.subs,
            maxaddon: 0,
          });
        if (!(await account()))
          await api("createacct", {
            username: user,
            domain: s.domain,
            plan: pkg,
            password: nonce() + "Q!",
          });
        if ((await account())?.plan !== pkg) throw Error();
        await next("zone", "configuring");
      } else if (j.step === "zone") {
        const id = config(s.cf).account;
        const existing = await cf(
          s.cf,
          "zones?name=" + s.domain + "&account.id=" + id,
        );
        const z =
          existing[0] ||
          (await cf(s.cf, "zones", "POST", {
            name: s.domain,
            account: { id },
            jump_start: false,
          }));
        if (z.account.id !== id || z.name !== s.domain) throw Error();
        await q`update services set zone=${z.id},ns=${z.name_servers} where id=${s.id}`;
        await next("dns", "DNS review");
      } else if (j.step === "dns") {
        const review = JSON.parse(
          await readFile("/reviews/" + s.id + ".json", "utf8").catch(
            () => "{}",
          ),
        );
        if (
          review.domain !== s.domain ||
          review.zone !== s.zone ||
          !review.dnssecApproved ||
          !review.mailApproved ||
          !Array.isArray(review.records)
        ) {
          await next("dns", "DNS review", 60);
          return true;
        }
        const origin = config(s.vps).origin;
        const expected = inventory(s.domain, review.records, origin);
        const records = await dnsList(s.cf, s.zone);
        for (const r of expected) {
          if (records.some((x) => sameRecord(x, r))) continue;
          if (
            r.name === s.domain &&
            r.type === "A" &&
            records.some(
              (x) =>
                x.name === s.domain && ["A", "AAAA", "CNAME"].includes(x.type),
            )
          )
            throw Error();
          records.push(await zone("dns_records", "POST", r));
        }
        if ((await zone("settings/ssl")).value !== "strict")
          await zone("settings/ssl", "PATCH", { value: "strict" });
        const z = await verifyZone(s, expected);
        await q`update services set origin=${origin},reviewed=${q.json(review.records)},ns=${z.name_servers} where id=${s.id}`;
        await next("verify", "delegate");
      } else if (j.step === "verify") {
        const z = await verifyZone(
          s,
          inventory(s.domain, s.reviewed, s.origin),
        );
        if (!(await delegated(s.domain, z))) {
          await next("verify", "delegate", 90);
          return true;
        }
        await httpsProbe(s.domain);
        await q`update services set expires=clock_timestamp()+make_interval(days=>${p.days}) where id=${s.id}`;
        await next("lifecycle", "active");
      } else if (j.step === "lifecycle") {
        const [a] =
          await q`select expires<=now() expired,expires+make_interval(hours=>grace)<=now() terminate from services,settings where services.id=${s.id}`;
        if (a.terminate && s.status === "suspended")
          await next("remove", "terminating");
        else {
          if (a.expired || s.status === "suspended" || j.tries) {
            const acct = await account();
            if (!acct) throw Error();
            if (![0, 1].includes(+acct.suspended)) throw Error();
            if (Boolean(+acct.suspended) !== a.expired)
              await api(a.expired ? "suspendacct" : "unsuspendacct", { user });
          }
          await next("lifecycle", a.expired ? "suspended" : "active", 60);
        }
      } else if (j.step === "remove") {
        const [ok] =
          await q`select 1 from services,settings where services.id=${s.id} and status='terminating' and expires+make_interval(hours=>grace)<=now()`;
        if (!ok) throw Error();
        const current = await account();
        if (current) {
          if (Number(current.suspended) !== 1) throw Error();
          await api("removeacct", { user, keepdns: 1 });
          if (await account()) throw Error();
        }
        await q`delete from changes where sid=${s.id}`;
        await q`update services set status='deleted' where id=${s.id}`;
        await q`update resources set used=used-1 where id=${s.vps}`;
        await q`delete from jobs where sid=${s.id}`;
      }
    } catch {
      await q`update jobs set tries=tries+1,error='Provider check required',due=now()+make_interval(secs=>30*(2^tries)) where sid=${s.id}`;
    }
    return true;
  });
}
