import { isIP } from "node:net";

const fields = {
  IP: "ip.src",
  Country: "ip.src.country",
  ASN: "ip.src.asnum",
} as const;
const matches = Object.keys(fields) as (keyof typeof fields)[];

export type TrafficEntry = {
  action: "Block" | "Allow";
  kind: keyof typeof fields;
  value: string;
};

function networkAddress(ip: string, version: number, prefix: number) {
  if (version === 4) {
    return ip
      .split(".")
      .map(Number)
      .map((octet, i) => {
        const bits = Math.max(0, Math.min(8, prefix - i * 8));
        const shift = 8 - bits;
        return (octet >> shift) << shift;
      })
      .join(".");
  }

  const [head, tail] = ip.split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const groups =
    tail === undefined
      ? start
      : [...start, ...Array(8 - start.length - end.length).fill("0"), ...end];
  const expanded = groups
    .map((group, i) => {
      const bits = Math.max(0, Math.min(16, prefix - i * 16));
      const shift = 16 - bits;
      return ((parseInt(group, 16) >> shift) << shift).toString(16);
    })
    .join(":");
  return new URL("http://[" + expanded + "]/").hostname.slice(1, -1);
}

export function trafficEntry(
  action: string,
  kind: string,
  input: string,
): TrafficEntry {
  if (action !== "Block" && action !== "Allow")
    throw new Error("Invalid action");
  const value = input.trim();
  if (kind === "IP") {
    const [ip, prefix, extra] = value.split("/");
    const version = isIP(ip);
    if (
      !version ||
      ip.includes("%") ||
      extra !== undefined ||
      (prefix !== undefined &&
        (!/^\d{1,3}$/.test(prefix) || +prefix > (version === 4 ? 32 : 128)))
    ) {
      throw new Error("Invalid IP or CIDR");
    }
    const address =
      version === 6
        ? new URL("http://[" + ip + "]/").hostname.slice(1, -1)
        : ip;
    return {
      action,
      kind,
      value:
        prefix === undefined
          ? address
          : networkAddress(address, version, +prefix) + "/" + Number(prefix),
    };
  }
  if (kind === "Country" && /^[A-Z]{2}$/i.test(value))
    return { action, kind, value: value.toUpperCase() };
  if (kind === "ASN" && /^(?:AS)?[1-9]\d{0,9}$/i.test(value)) {
    const number = Number(value.replace(/^AS/i, ""));
    if (number <= 4294967295) return { action, kind, value: String(number) };
  }
  throw new Error("Invalid country or ASN");
}

function matchExpression(
  entries: TrafficEntry[],
  action: TrafficEntry["action"],
) {
  return matches
    .flatMap((kind) => {
      const values = [
        ...new Set(
          entries
            .filter((entry) => entry.action === action && entry.kind === kind)
            .map((entry) =>
              kind === "Country" ? JSON.stringify(entry.value) : entry.value,
            ),
        ),
      ].sort();
      return values.length
        ? [fields[kind] + " in {" + values.join(" ") + "}"]
        : [];
    })
    .join(" or ");
}

export function trafficExpression(domain: string, entries: TrafficEntry[]) {
  const host = JSON.stringify(domain);
  const block = matchExpression(entries, "Block") || "http.host ne " + host;
  const allow = matchExpression(entries, "Allow");
  return (
    "(http.host eq " +
    host +
    ") and (" +
    block +
    ")" +
    (allow ? " and not (" + allow + ")" : "")
  );
}

export function parseTrafficExpression(
  domain: string,
  expression: string,
): TrafficEntry[] {
  const host = JSON.stringify(domain);
  const prefix = "(http.host eq " + host + ") and (";
  if (!expression.startsWith(prefix) || !expression.endsWith(")"))
    throw new Error("Unexpected traffic rule");
  const [block, allow, extra] = expression
    .slice(prefix.length, -1)
    .split(") and not (");
  if (extra !== undefined) throw new Error("Unexpected traffic rule");

  function parse(part: string, action: TrafficEntry["action"]) {
    if (!part || (action === "Block" && part === "http.host ne " + host))
      return [];
    return part.split(" or ").flatMap((match) => {
      const kind = matches.find((key) =>
        match.startsWith(fields[key] + " in {"),
      );
      if (!kind || !match.endsWith("}"))
        throw new Error("Unexpected traffic rule");
      return match
        .slice(fields[kind].length + 5, -1)
        .split(" ")
        .map((raw) =>
          trafficEntry(
            action,
            kind,
            kind === "Country" ? JSON.parse(raw) : raw,
          ),
        );
    });
  }

  const entries = [...parse(block, "Block"), ...parse(allow, "Allow")];
  if (trafficExpression(domain, entries) !== expression)
    throw new Error("Unexpected traffic rule");
  return entries;
}
