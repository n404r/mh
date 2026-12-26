import assert from "node:assert/strict";
import {
  parseTrafficExpression,
  trafficEntry,
  trafficExpression,
} from "./traffic-policy";
import { readTrafficPolicy, updateTrafficPolicy } from "./traffic-cloudflare";

const site = {
  id: "site-1",
  domain: "sample.test",
  zone: "test-zone",
  cf: "test",
};
const block = trafficEntry("Block", "IP", "192.0.2.28/24");
const allow = trafficEntry("Allow", "IP", "192.0.2.28");
const isp = trafficEntry("Block", "ASN", "AS64500");
assert.equal(block.value, "192.0.2.0/24");
assert.equal(
  trafficEntry("Block", "IP", "2001:DB8:abcd::12/32").value,
  "2001:db8::/32",
);
assert.equal(
  trafficEntry("Block", "IP", "::ffff:192.0.2.15/120").value,
  "::ffff:c000:200/120",
);
assert.equal(trafficEntry("Allow", "Country", "us").value, "US");
for (const invalid of [
  "1.2.3.4/33",
  "2001:db8::/129",
  "fe80::1%eth0",
  "1.2.3.4/24/1",
  "any",
]) {
  assert.throws(() => trafficEntry("Block", "IP", invalid), invalid);
}
assert.throws(() => trafficEntry("Allow", "ASN", "AS4294967296"));
const expression = trafficExpression(site.domain, [block, isp, allow]);
assert.equal(
  expression,
  '(http.host eq "sample.test") and (ip.src in {192.0.2.0/24} or ip.src.asnum in {64500}) and not (ip.src in {192.0.2.28})',
);
assert.deepEqual(parseTrafficExpression(site.domain, expression), [
  block,
  isp,
  allow,
]);
assert.throws(() => parseTrafficExpression("other.test", expression));
assert.deepEqual(
  parseTrafficExpression(site.domain, trafficExpression(site.domain, [allow])),
  [allow],
);

process.env.PROVIDERS = '{"test":{"token":"fixture"}}';
const realFetch = globalThis.fetch;
const rules: any[] = [];
let writes = 0;
let configured = false;
globalThis.fetch = async (input, options) => {
  const url = new URL(String(input));
  assert.equal(url.origin, "https://api.cloudflare.com");
  const base = "/client/v4/zones/test-zone/rulesets";
  const method = options?.method;
  const body = options?.body ? JSON.parse(String(options.body)) : null;
  let result;
  if (url.pathname === base && method === "GET") {
    result = configured
      ? [{ id: "set", phase: "http_request_firewall_custom", kind: "zone" }]
      : [];
  } else if (url.pathname === base && method === "POST") {
    writes++;
    configured = true;
    rules.push({ id: "portal", ...body.rules[0] });
    result = { rules };
  } else if (url.pathname === base + "/set" && method === "GET") {
    result = { rules };
  } else if (
    url.pathname === base + "/set/rules/portal" &&
    method === "PATCH"
  ) {
    writes++;
    Object.assign(
      rules.find((rule) => rule.id === "portal"),
      body,
    );
    result = { rules };
  } else if (
    url.pathname === base + "/set/rules/portal" &&
    method === "DELETE"
  ) {
    writes++;
    rules.splice(
      rules.findIndex((rule) => rule.id === "portal"),
      1,
    );
    result = { rules };
  } else
    throw new Error("Unexpected API request " + method + " " + url.pathname);
  return Response.json({ success: true, result });
};

try {
  assert.deepEqual((await readTrafficPolicy(site)).entries, []);
  await updateTrafficPolicy(site, block, false);
  await updateTrafficPolicy(site, block, false);
  assert.equal(writes, 1);
  rules.push({ id: "external", action: "block", description: "Unrelated" });
  rules.push({
    id: "legacy",
    action: "block",
    description: "Managed site-1 Country",
  });
  await updateTrafficPolicy(site, isp, false);
  await updateTrafficPolicy(site, allow, false);
  assert.deepEqual(await readTrafficPolicy(site), {
    entries: [block, isp, allow],
    legacy: true,
    enabled: true,
  });
  assert.equal(rules[0].expression, expression);
  await updateTrafficPolicy(site, block, true);
  await updateTrafficPolicy(site, isp, true);
  assert.deepEqual((await readTrafficPolicy(site)).entries, [allow]);
  await updateTrafficPolicy(site, allow, true);
  assert.deepEqual(
    rules.map((rule) => rule.id),
    ["external", "legacy"],
  );
} finally {
  globalThis.fetch = realFetch;
}
console.log(
  "PASS traffic entry validation, allow exceptions, idempotency and managed-rule scope",
);
