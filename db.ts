import postgres from "postgres";
import { createHash, randomBytes } from "node:crypto";
export const env = process.env;
export const db = postgres(env.DATABASE_URL!, {
  max: 8,
  ...(env.PG_SOCKET
    ? {
        host: env.PG_SOCKET,
        port: 55432,
        user: "postgres",
        database: env.PGDATABASE || "postgres",
      }
    : {}),
});
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const nonce = () => randomBytes(32).toString("hex");
export async function user(token = "") {
  const [u] =
    await db`select u.id,display_name,email,verified,admin,draft,balance,claimed from users u join tokens t on t.uid=u.id where t.key=${hash(token)} and not u.disabled and t.kind='session' and expires>now()`;
  return u;
}
export async function bt(path: string, body?: object) {
  const r = await fetch(
    env.BTCPAY + "/api/v1/stores/" + env.STORE + "/invoices" + path,
    {
      headers: {
        Authorization: "token " + env.BT_KEY,
        "Content-Type": "application/json",
      },
      method: body ? "POST" : "GET",
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    },
  );
  if (!r.ok) throw Error();
  return r.json();
}
