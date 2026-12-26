// Run inside the worker container after taking backups and freezing writes.
import { db } from "./db";
import { checkTarget } from "./cutover";
import { config } from "./provider";
const [sid, op, vps, cf, zone, domain] = process.argv.slice(2);
try {
  await db.begin(async (q) => {
    await q`select 1 from jobs where sid=${sid} for update`;
    const [s] = await q`select * from services where id=${sid} for update`;
    const [m] =
      await q`select * from moves where sid=${sid} and stage in ('reserved','switched') for update`;
    if (!s || !["reserve", "switch", "rollback", "finish"].includes(op))
      throw Error();
    if (op === "reserve") {
      if (!vps || !cf || !config(vps)?.origin || !config(cf)?.account)
        throw Error();
    } else if (!m) throw Error();
    if (op === "switch") {
      if (
        !zone ||
        !/^[a-f0-9]{32}$/.test(zone) ||
        m.new_vps !== vps ||
        m.new_cf !== cf
      )
        throw Error();
      const target = domain || s.domain;
      if (
        target !== s.domain &&
        !(
          await q`select 1 from changes where sid=${sid} and verified and domain=${target}`
        ).length
      )
        throw Error();
      const { origin, ns } = await checkTarget({
        ...s,
        domain: target,
        zone,
        vps,
        cf,
        origin: config(vps).origin,
        reviewed: target === s.domain ? s.reviewed : [],
      });
      await q`select set_config('hosting.zone',${zone},true),set_config('hosting.origin',${origin},true),set_config('hosting.ns',${ns}::text[]::text,true),set_config('hosting.domain',${target},true)`;
      if (target !== s.domain)
        await q`update services set reviewed='[]' where id=${sid}`;
    }
    if (op === "rollback" && m.stage === "switched")
      await checkTarget({
        ...s,
        domain: m.old_domain,
        vps: m.old_vps,
        cf: m.old_cf,
        zone: m.old_zone,
        origin: m.old_origin,
        reviewed: m.old_review,
      });
    if (op === "finish") await checkTarget(s);
    await q`select move_site(${sid},${vps || s.vps},${cf || s.cf},${op})`;
    await q`insert into audit(uid,action) values(${s.uid},${"Migration " + op + " " + sid})`;
    await q`update jobs set due=now(),error=null where sid=${sid}`;
  });
  console.log("Migration transition recorded");
} catch {
  console.error(
    "Transition rejected. Verify backups, target, DNS, HTTPS, and migration stage.",
  );
  process.exitCode = 1;
} finally {
  await db.end();
}
