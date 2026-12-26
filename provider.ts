import { env, hash } from "./db";
export const login = (id: string) => "h" + hash(id).slice(0, 14);
export function config(k: string) {
  return JSON.parse(env.PROVIDERS || "{}")[k];
}
export async function whm(k: string, fn: string, args: any = {}) {
  const c = config(k);
  const { password, ...params } = args;
  if (new URL(c.url).protocol !== "https:") throw Error();
  const r = await fetch(
    c.url +
      "/json-api/" +
      fn +
      "?" +
      new URLSearchParams({ "api.version": "1", ...params }),
    {
      ...(password
        ? { method: "POST", body: new URLSearchParams({ password }) }
        : {}),
      headers: { Authorization: "whm " + c.user + ":" + c.token },
      signal: AbortSignal.timeout(18000),
      redirect: "error",
    },
  );
  const a = await r.json();
  if (!r.ok || +a.metadata.result !== 1) throw Error("WHM");
  return a.data;
}
export async function cf(k: string, path: string, method = "GET", body?: any) {
  const r = await fetch("https://api.cloudflare.com/client/v4/" + path, {
    method,
    headers: {
      Authorization: "Bearer " + config(k).token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const a = await r.json();
  if (path === "graphql" && r.ok && !a.errors) return a.data;
  if (!r.ok || !a.success) throw Error("Cloudflare unavailable");
  return a.result;
}
