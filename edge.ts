import { isIP } from "node:net";
import { cf } from "./provider";
export async function rules(s: any, get: (k: string) => string) {
  const kind = get("kind"),
    value = get("value").trim();
  const redirect = kind === "Redirect";
  let rule: any;
  if (kind === "Indexing")
    rule = {
      action: "rewrite",
      action_parameters: {
        headers: {
          "x-robots-tag": { operation: "set", value: "noindex, nofollow" },
        },
      },
      expression: '(http.host eq "' + s.domain + '")',
    };
  else if (redirect) {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.hostname === s.domain ||
      url.username ||
      url.password
    )
      throw Error();
    rule = {
      action: "redirect",
      action_parameters: {
        from_value: {
          status_code: 302,
          target_url: { value: url.href },
          preserve_query_string: false,
        },
      },
      expression: '(http.host eq "' + s.domain + '")',
    };
  } else if (kind === "Country" && /^[A-Z]{2}$/.test(value))
    rule = {
      action: "block",
      expression: '(ip.src.country eq "' + value + '")',
    };
  else if (kind === "IP" && isIP(value) && !value.includes("%"))
    rule = { action: "block", expression: "(ip.src eq " + value + ")" };
  else throw Error();
  const base = "zones/" + s.zone + "/rulesets";
  const phase =
    kind === "Indexing"
      ? "http_response_headers_transform"
      : redirect
        ? "http_request_dynamic_redirect"
        : "http_request_firewall_custom";
  const list = await cf(s.cf, base);
  const set = list.find((r: any) => r.phase === phase && r.kind === "zone");
  rule.description = "Managed " + s.id + " " + kind;
  if (!set) {
    if (get("remove")) return;
    return cf(s.cf, base, "POST", {
      phase,
      kind: "zone",
      name: "Managed " + phase,
      rules: [rule],
    });
  }
  const path = base + "/" + set.id;
  const current = (await cf(s.cf, path)).rules.find(
    (r: any) =>
      r.description === rule.description && r.expression === rule.expression,
  );
  if (get("remove")) {
    if (current) await cf(s.cf, path + "/rules/" + current.id, "DELETE");
  } else if (!current) await cf(s.cf, path + "/rules", "POST", rule);
  else if (redirect)
    await cf(s.cf, path + "/rules/" + current.id, "PATCH", rule);
}
export async function analytics(s: any) {
  const now = new Date();
  const query =
    'query Stats($zone: String!, $start: Time!, $end: Time!) { viewer { zones(filter:{zoneTag:$zone}) { httpRequestsAdaptiveGroups(limit:20,orderBy:[count_DESC],filter:{datetime_geq:$start,datetime_lt:$end,requestSource:"eyeball"}) { count dimensions { clientCountryName clientDeviceType } } } } }';
  const a = await cf(s.cf, "graphql", "POST", {
    query,
    variables: {
      zone: s.zone,
      start: new Date(+now - 86400000).toISOString(),
      end: now.toISOString(),
    },
  });
  return a.viewer.zones[0].httpRequestsAdaptiveGroups.map((g: any) => ({
    ...g.dimensions,
    requests: g.count,
  }));
}

export async function features(s: any) {
  const path = "zones/" + s.zone + "/";
  const [bots, ai, rules] = await Promise.allSettled(
    ["bot_management", "settings/ai_bots_protection", "rulesets"].map(
      (endpoint) => cf(s.cf, path + endpoint),
    ),
  );
  return {
    bots:
      bots.status === "fulfilled" &&
      typeof bots.value?.fight_mode === "boolean",
    index:
      ai.status === "fulfilled" &&
      ai.value?.editable !== false &&
      ["on", "off"].includes(ai.value?.value),
    botsEnabled: bots.status === "fulfilled" && bots.value?.fight_mode === true,
    aiEnabled: ai.status === "fulfilled" && ai.value?.value === "on",
    rule: rules.status === "fulfilled" && Array.isArray(rules.value),
  };
}
