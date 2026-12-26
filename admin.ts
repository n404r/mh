import { db } from "./db";
import { reconcile } from "./payment";
export async function adminAction(actor: string, f: FormData) {
  const get = (n: string) => String(f.get(n) || "").trim();
  const op = get("op"),
    id = get("id");
  const audit = (outcome: string) =>
    [outcome, op, id]
      .join(" ")
      .replace(/[^a-zA-Z0-9 ._-]/g, "")
      .slice(0, 150);
  try {
    if (op === "settle") {
      const settled = await reconcile(id);
      await db`insert into audit(uid,action) values(${actor},${audit(settled ? "Settled" : "Unconfirmed")})`;
      return settled
        ? "Settlement verified."
        : "No verified settlement. Check payment status.";
    }
    await db.begin(async (q) => {
      let result;
      switch (op) {
        case "disable":
        case "enable":
        case "revoke":
          if (actor === id) throw Error();
          result =
            await q`update users set disabled=case when ${op}='revoke' then disabled else ${op === "disable"} end where id=${id} and not admin`;
          await q`delete from tokens where uid=${id}`;
          break;
        case "settings":
          result =
            await q`update settings set trials=${get("trials")},window_hours=${get("window_hours")},free_days=${get("free_days")},grace=${get("grace")} where id=1`;
          break;
        case "price":
          result =
            await q`update plans set cents=${get("cents")},days=${get("days")},disk=${get("disk")},transfer=${get("transfer")},subs=${get("subs")},dbs=${get("dbs")},changes=${!!get("changes")} where name=${id}`;
          break;
        case "resource": {
          if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) throw Error();
          const names = f.getAll("compatible").map(String);
          if (!names.length) throw Error();
          result =
            await q`insert into resources(id,kind,capacity,healthy,draining,compatible) values(${id},${get("kind")},${get("capacity")},${!!get("healthy")},${!!get("draining")},${names}) on conflict(id) do update set capacity=excluded.capacity,healthy=excluded.healthy,draining=excluded.draining,compatible=excluded.compatible,available=false,checked=null where resources.kind=excluded.kind`;
          break;
        }
        case "retry":
          result =
            await q`update jobs set tries=0,due=now(),alerted=false,error=null where sid=${id}`;
          break;
        case "refund":
          if (get("confirm") !== "CLEANED") throw Error();
          if (
            !(
              await q`select 1 from jobs where sid=${id} and tries>=8 for update`
            ).length
          )
            throw Error();
          result = await q`select fail_setup(${id})`;
          break;
        case "close":
        case "reopen":
          result =
            await q`update tickets set closed=${op === "close"} where id=${id}`;
          break;
        default:
          throw Error();
      }
      if (!result.count && !result.length) throw Error();
      await q`insert into audit(uid,action) values(${actor},${audit("Completed")})`;
    });
    return "Saved.";
  } catch {
    await db`insert into audit(uid,action) values(${actor},${audit("Rejected")})`;
    return "Action failed. Check the selected record and values before retrying.";
  }
}
