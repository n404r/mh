import { resolve4, resolveNs } from "node:dns/promises";
import { BlockList, isIPv4 } from "node:net";
import { request } from "node:https";
import { isDeepStrictEqual } from "node:util";
import { cf, config, login, whm } from "./provider";

export function inventory(domain: string, records: any[], origin: string) {
  if (!isIPv4(origin) || !Array.isArray(records)) throw Error("Inventory");
  const dnsName = (name: string) => name.toLowerCase().replace(/\.$/, "");
  const mail = new Set(
    records.filter((r) => r.type === "MX").map((r) => dnsName(r.content)),
  );
  if (mail.has(domain)) throw Error("Apex mail conflict");
  for (const r of records) {
    if (
      !r.type ||
      !r.name ||
      !(r.name === domain || r.name.endsWith("." + domain)) ||
      ["SOA", "DS", "DNSKEY"].includes(r.type)
    )
      throw Error("Unsafe DNS import");
    if (r.name === domain && ["A", "AAAA", "CNAME", "NS"].includes(r.type))
      throw Error("Apex conflict");
    if (
      r.proxied &&
      (mail.has(dnsName(r.name)) || !["A", "AAAA", "CNAME"].includes(r.type))
    )
      throw Error("Mail conflict");
  }
  return [
    ...records,
    { type: "A", name: domain, content: origin, proxied: true },
  ];
}
export function sameRecord(a: any, b: any) {
  return Object.entries(b).every(([k, v]) => isDeepStrictEqual(a[k], v));
}
export async function dnsList(key: string, zone: string) {
  const list = await cf(key, "zones/" + zone + "/dns_records?per_page=5000");
  if (!Array.isArray(list) || list.length >= 5000) throw Error();
  return list;
}
export async function verifyZone(s: any, expected: any[]) {
  const base = "zones/" + s.zone;
  const [z, ssl, records] = await Promise.all([
    cf(s.cf, base),
    cf(s.cf, base + "/settings/ssl"),
    dnsList(s.cf, s.zone),
  ]);
  if (
    z.account.id !== config(s.cf).account ||
    z.name !== s.domain ||
    ssl.value !== "strict" ||
    !z.name_servers?.length
  )
    throw Error("Zone mismatch");
  for (const record of expected)
    if (!records.some((x) => sameRecord(x, record)))
      throw Error("Missing record");
  if (
    records.some(
      (r) =>
        r.name === s.domain &&
        ["A", "AAAA", "CNAME"].includes(r.type) &&
        !expected.some((x) => sameRecord(r, x)),
    )
  )
    throw Error("Origin mismatch");
  return z;
}
export async function delegated(domain: string, z: any) {
  if (z.status !== "active") return false;
  const normalize = (a: string[]) =>
    a
      .map((n) => n.toLowerCase().replace(/\.$/, ""))
      .sort()
      .join();
  return normalize(await resolveNs(domain)) === normalize(z.name_servers);
}
// Pin the connection to a Cloudflare address. Never follow redirects or resolve twice.
export async function httpsProbe(domain: string) {
  const ranges = await fetch("https://api.cloudflare.com/client/v4/ips", {
    signal: AbortSignal.timeout(8000),
  }).then((r) => r.json());
  const allowed = new BlockList();
  for (const range of ranges.result.ipv4_cidrs) {
    const [address, bits] = range.split("/");
    allowed.addSubnet(address, Number(bits));
  }
  const ips = await resolve4(domain);
  if (!ips.length || ips.some((ip) => !allowed.check(ip)))
    throw Error("Unproxied address");
  await new Promise<void>((resolve, reject) => {
    const req = request(
      {
        hostname: ips[0],
        servername: domain,
        headers: { Host: domain },
        agent: false,
        signal: AbortSignal.timeout(10000),
      },
      (res) => {
        res.resume();
        if (
          res.statusCode >= 200 &&
          res.statusCode < 400 &&
          res.headers["cf-ray"]
        )
          resolve();
        else reject(Error("HTTPS failed"));
      },
    );
    req.on("error", reject);
    req.end();
  });
}
export async function checkTarget(s: any) {
  const user = login(s.id);
  const data = await whm(s.vps, "listaccts", {
    search: user,
    searchtype: "user",
    searchmethod: "exact",
  });
  const a = data.acct?.[0];
  if (
    !a ||
    a.user !== user ||
    a.domain !== s.domain ||
    Number(a.suspended) !== 0
  )
    throw Error();
  const origin = s.origin || config(s.vps).origin;
  const z = await verifyZone(s, inventory(s.domain, s.reviewed || [], origin));
  if (!(await delegated(s.domain, z))) throw Error();
  await httpsProbe(s.domain);
  return { origin, ns: z.name_servers };
}
