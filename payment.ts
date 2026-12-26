import { db, bt } from "./db";
export function cents(value: string) {
  const m = /^(0|[1-9]\d{0,6})(?:\.(\d{1,2}))?$/.exec(value);
  if (!m) throw Error("Amount");
  return Number(m[1]) * 100 + Number((m[2] || "").padEnd(2, "0"));
}
export async function reconcile(id: string) {
  const [p] = await db`select * from payments where id=${id}`;
  if (!p) return false;
  const a = await bt("/" + encodeURIComponent(id));
  const settled =
    a.status === "Settled" &&
    a.id === p.id &&
    a.currency === "USD" &&
    cents(String(a.amount)) === p.cents &&
    ["None", "PaidOver", "PaidLate"].includes(a.additionalStatus);
  await db.begin(async (q) => {
    if (settled) await q`select post(${p.uid},${"payment/" + id},${p.cents})`;
    await q`update payments set paid=paid or ${settled},checked=now(),state=${settled ? "Settled" : ["New", "Processing", "Expired"].includes(a.status) ? a.status : "Review required"} where id=${id}`;
  });
  return settled;
}
