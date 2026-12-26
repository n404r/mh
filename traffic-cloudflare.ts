import { cf } from "./provider";
import {
  parseTrafficExpression,
  trafficExpression,
  type TrafficEntry,
} from "./traffic-policy";

export type TrafficSite = {
  id: string;
  zone: string;
  cf: string;
  domain: string;
};
const phase = "http_request_firewall_custom";

async function trafficRuleset(site: TrafficSite) {
  const base = "zones/" + site.zone + "/rulesets";
  const ref = "hosting_traffic_" + site.id.replaceAll("-", "_");
  const sets = await cf(site.cf, base);
  const ruleset = sets.find(
    (set: { phase: string; kind: string }) =>
      set.kind === "zone" && set.phase === phase,
  );
  const path = ruleset ? base + "/" + ruleset.id : null;
  const rules = path ? ((await cf(site.cf, path)).rules ?? []) : [];
  const current = rules.find((rule: { ref?: string }) => rule.ref === ref);
  if (current && current.action !== "block")
    throw new Error("Unexpected traffic rule");
  const entries = current
    ? parseTrafficExpression(site.domain, current.expression)
    : [];
  const legacyRules = rules.filter(
    (rule: { description?: string }) =>
      rule.description === "Managed " + site.id + " Country" ||
      rule.description === "Managed " + site.id + " IP",
  );
  return { base, ref, path, current, entries, legacyRules };
}

export async function readTrafficPolicy(site: TrafficSite) {
  const { current, entries, legacyRules } = await trafficRuleset(site);
  return {
    entries,
    legacy: legacyRules.length > 0,
    enabled: current?.enabled !== false,
  };
}

export async function updateTrafficPolicy(
  site: TrafficSite,
  entry: TrafficEntry,
  remove: boolean,
) {
  const { base, ref, path, current, entries } = await trafficRuleset(site);
  const rest = entries.filter(
    (rule) =>
      rule.action !== entry.action ||
      rule.kind !== entry.kind ||
      rule.value !== entry.value,
  );
  if (remove ? rest.length === entries.length : rest.length !== entries.length)
    return;
  if (!remove) rest.push(entry);
  if (!rest.length) {
    if (current) await cf(site.cf, path + "/rules/" + current.id, "DELETE");
    return;
  }
  const expression = trafficExpression(site.domain, rest);
  if (expression.length > 4000) throw new Error("Traffic policy is too large");
  const rule = {
    ref,
    action: "block",
    enabled: current?.enabled !== false,
    expression,
    description: "Hosting traffic policy for " + site.domain,
  };
  if (!path) {
    await cf(site.cf, base, "POST", {
      phase,
      kind: "zone",
      name: "Hosting custom rules",
      rules: [rule],
    });
  } else if (current) {
    await cf(site.cf, path + "/rules/" + current.id, "PATCH", rule);
  } else {
    await cf(site.cf, path + "/rules", "POST", rule);
  }
}
