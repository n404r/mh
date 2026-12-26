import { readTrafficPolicy } from "../traffic-cloudflare";
import { redirect } from "next/navigation";
import { isPreviewSite } from "../preview-site";
import { IconDashboard as LayoutDashboard } from "@pixilui/icons/react/dashboard";
import { IconWallet as Wallet } from "@pixilui/icons/react/wallet";
import { IconServer as Server } from "@pixilui/icons/react/server";
import { IconCart as ShoppingCart } from "@pixilui/icons/react/cart";
import { IconPackage as Box } from "@pixilui/icons/react/package";
import { IconReceipt as Receipt } from "@pixilui/icons/react/receipt";
import { IconChat as MessagesSquare } from "@pixilui/icons/react/chat";
import { IconHeadphones as LifeBuoy } from "@pixilui/icons/react/headphones";
import { IconUser as User } from "@pixilui/icons/react/user";
import { IconLock as Lock } from "@pixilui/icons/react/lock";
import { IconSettings as Settings } from "@pixilui/icons/react/settings";
import { IconMenu as Menu } from "@pixilui/icons/react/menu";
import { IconSearch as Search } from "@pixilui/icons/react/search";
import { IconSwap as ArrowLeftRight } from "@pixilui/icons/react/swap";
import { Motion } from "./motion";
import { Finder, SearchRows, PlanCost } from "./tools";
import Live from "./live";
import { analytics, features } from "../edge";
import { cookies } from "next/headers";
import { db, user, env } from "../db";
import Selector, { CopyRecord } from "./selector";
import { Globe2, ShieldCheck, FileText } from "lucide-react";
const usd = (n: any) => "$" + (Number(n) / 100).toFixed(2);
const date = (n: any) =>
  n?.toISOString().slice(0, 16).replace("T", " ") + " UTC";
const siteStatus: Record<string, string> = {
  queued: "Queued for setup",
  configuring: "Setting up",
  "DNS review": "DNS review",
  delegate: "Nameservers needed",
  active: "Active",
  suspended: "Suspended",
  terminating: "Deletion pending",
  deleted: "Deleted",
  failed: "Setup failed",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const a = await searchParams,
    u = await user((await cookies()).get("session")?.value),
    uid = u?.id;
  const requested = typeof a.page === "string" ? a.page : "";
  const managing = !!u?.admin;
  if (managing && requested && requested !== "Admin") redirect("/?page=Admin");
  const page = requested || (managing ? "Admin" : u ? "Overview" : "Plans");
  const plans = await db`select * from plans order by days`;
  const [cfg] =
    await db`select *,trials-(select count(*) from users where claimed) left_count from settings`;
  const d = u?.draft,
    chosen = plans.find((p) => p.name === (a.plan || d?.plan)) || plans[0];
  const adminGroups = [
    ["Workspace", "Dashboard"],
    ["Infrastructure", "Capacity", "VPSs", "Cloudflare", "Jobs"],
    ["Business", "Users", "Plans", "Payments"],
    ["Operations", "Support", "Audit"],
  ];
  const tabs = adminGroups.flatMap((group) => group.slice(1));
  const tab = tabs.includes(a.tab) ? a.tab : "Dashboard";
  const nav = managing
    ? []
    : u
      ? [
          "Overview",
          "Plans",
          "Checkout",
          "Wallet",
          "Services",
          "Domains",
          "Orders",
          "Invoices",
          "Transactions",
          "Tickets",
          "Chat",
          "Profile",
          "Security",
        ]
      : ["Plans", "Domains", "Contact"];
  const link = (v: string) => (
    <a key={v} className={page === v ? "current" : ""} href={"/?page=" + v}>
      {v}
    </a>
  );
  const form = (
    op: string,
    label: string,
    fields?: React.ReactNode,
    id = "",
  ) => (
    <form method="post" action="/api">
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="page" value={page} />
      {page === "Admin" && <input type="hidden" name="tab" value={tab} />}
      {id && <input type="hidden" name="id" value={id} />}
      {fields}
      <button>{label}</button>
    </form>
  );
  const field = (
    name: string,
    label: string,
    type = "text",
    value = "",
    required = true,
  ) => (
    <label>
      {label}
      <input
        autoComplete={
          type === "password"
            ? ["Login", "AdminLogin", "Checkout"].includes(page)
              ? "current-password"
              : "new-password"
            : type === "email"
              ? "email"
              : undefined
        }
        name={name}
        type={type}
        defaultValue={value}
        required={required}
      />
    </label>
  );
  const hidden = (name: string, value: string) => (
    <input type="hidden" name={name} value={value} />
  );
  const lookup = (
    <section className="lookup">
      <div className="icon">
        <Globe2 />
      </div>
      <div>
        <h3>Check a domain</h3>
        <small>Look up registration details with RDAP.</small>
      </div>
      {form(
        "lookup",
        "Look up",
        <div className="search">
          <Search size={18} />
          <input
            name="domain"
            placeholder="example.com"
            aria-label="Domain name"
            required
          />
        </div>,
      )}
    </section>
  );
  const services =
    u && !managing
      ? await db`select services.*,(select tries from jobs where sid=services.id) tries from services where uid=${uid} order by created desc`
      : [];
  const changes =
    u && page === "Domains"
      ? await db`select c.* from changes c join services s on s.id=c.sid where s.uid=${uid}`
      : [];
  const rows = (list: any[], empty = "No records yet.") => {
    if (!list.length) return <p className="empty">{empty}</p>;
    const names: Record<string, string> = {
      uid: "User",
      sid: "Site",
      cf: "Cloudflare",
      vps: "VPS",
      ns: "Nameservers",
      id: "ID",
      cents: "Amount",
      ref: "Reference",
      created: "Date",
      checked: "Last check",
      dbs: "Databases",
    };
    const keys = Object.keys(list[0]);
    return (
      <div className="table">
        {list.length > 4 && <SearchRows />}
        <table>
          <thead>
            <tr>
              {keys.map((k) => (
                <th key={k}>{names[k] || k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((r, i) => (
              <tr key={i}>
                {keys.map((k) => {
                  const v = r[k];
                  return (
                    <td key={k} data-title={names[k] || k}>
                      {k === "manage" ? (
                        v
                      ) : k === "status" ? (
                        <span className="status" data-value={v}>
                          {v}
                        </span>
                      ) : k === "used" && r.capacity ? (
                        <>
                          {v} <meter min={0} max={r.capacity} value={v} />
                        </>
                      ) : v instanceof Date ? (
                        date(v)
                      ) : ["cents", "balance"].includes(k) ? (
                        usd(v)
                      ) : typeof v === "boolean" ? (
                        v ? (
                          "Yes"
                        ) : (
                          "No"
                        )
                      ) : Array.isArray(v) ? (
                        v.join(", ")
                      ) : (
                        String(v ?? "—")
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };
  const message = (channel: string, id = "", thread = "") =>
    form(
      "message",
      "Send",
      <>
        {hidden("channel", channel)}
        {hidden("thread", thread)}
        <label>
          Message
          <textarea name="body" required maxLength={2000} />
        </label>
      </>,
      id,
    );
  async function conversation(target: string) {
    return (
      <div aria-live="polite">
        {(
          await db`select id,created,staff,body from messages where uid=${target} and channel='Chat' order by id desc`
        )
          .reverse()
          .map((m) => (
            <article
              key={m.id}
              className={m.staff === (page === "Admin") ? "mine" : ""}
            >
              <small>
                {m.staff ? "Support" : "Customer"} · {date(m.created)}
              </small>
              {m.body}
            </article>
          ))}
      </div>
    );
  }
  async function awaitableChat(target: string) {
    return (
      <>
        {await conversation(target)}
        {message("Chat", target)}
      </>
    );
  }
  async function threads(admin: boolean) {
    const list =
      await db`select t.*,u.email from tickets t join users u on u.id=t.uid where t.uid=${uid} or ${admin && u.admin} order by closed,t.created desc`;
    return Promise.all(
      list.map(async (t) => (
        <section key={t.id}>
          <h3>
            {t.subject} · {t.closed ? "Closed" : "Open"}
          </h3>
          <small>{t.email}</small>
          {rows(
            await db`select created,case when staff then 'Support' else 'Customer' end sender,body from messages where thread=${t.id} and uid=${t.uid} order by id`,
          )}
          {!t.closed && message("Tickets", admin ? t.uid : "", t.id)}
          {admin &&
            form(
              t.closed ? "reopen" : "close",
              t.closed ? "Reopen ticket" : "Close ticket",
              null,
              t.id,
            )}
        </section>
      )),
    );
  }
  async function content() {
    if (page === "Plans")
      return (
        <Selector
          customer={!!u}
          plans={plans as any}
          trial={
            cfg.left_count > 0 &&
            !u?.claimed &&
            (!u || Date.now() - +u.verified < cfg.window_hours * 3600000)
              ? {
                  days: cfg.free_days,
                  limit: cfg.trials,
                  hours: cfg.window_hours,
                  href: u
                    ? "/?page=Checkout&plan=Weekly&trial=1"
                    : "/?page=Register&plan=Weekly",
                }
              : undefined
          }
        />
      );
    if (page === "Domains" && !u)
      return (
        <>
          {lookup}
          <p>
            Bring a domain you already own. You’ll verify ownership with a DNS
            TXT record in checkout.
          </p>
          <a className="button" href="/#plans">
            Choose a plan
          </a>
        </>
      );
    if (page === "Contact")
      return (
        <p>
          Email{" "}
          <a href={"mailto:" + env.FROM}>
            {env.FROM || "support (not configured)"}
          </a>{" "}
          or sign in to open a ticket.
        </p>
      );
    if (page === "Legal")
      return (
        <p>
          Prices are prepaid in USD. Terms begin after setup. Renew manually
          before expiry to prevent suspension. Hosting data may be deleted after{" "}
          {cfg.grace} hours of grace. You retain responsibility for your domain.
          Account, billing and support data are stored to provide hosting.
        </p>
      );
    if (page === "Verify")
      return form(
        "verify",
        "Confirm",
        <>
          {hidden("plan", a.plan || "")}
          {hidden("key", a.code)}
          {field(
            "password",
            "New password for resets only · 12+ characters",
            "password",
            "",
            false,
          )}
        </>,
      );
    if (!u) {
      const reg = page === "Register",
        forgot = page === "Forgot";
      return (
        <section className="box">
          {page === "Checkout" && (
            <p>
              {chosen.name} · {usd(chosen.cents)} for {chosen.days} days. Sign
              in to connect your domain.
            </p>
          )}
          {form(
            reg ? "register" : forgot ? "forgot" : "login",
            reg ? "Create account" : forgot ? "Send reset link" : "Sign in",
            <>
              {hidden("plan", a.plan || "")}
              {field("email", "Email", "email")}
              {!forgot &&
                field("password", "Password · 12+ characters", "password")}
            </>,
          )}
          <p>
            {reg || forgot ? (
              <a href={"/?page=Login&plan=" + encodeURIComponent(a.plan || "")}>
                Back to sign in
              </a>
            ) : (
              <>
                <a
                  href={
                    "/?page=Register&plan=" + encodeURIComponent(a.plan || "")
                  }
                >
                  Create account
                </a>{" "}
                · <a href="/?page=Forgot">Forgot password?</a>
              </>
            )}
          </p>
        </section>
      );
    }
    switch (page) {
      case "Overview": {
        const currentSites = services.filter(
          (s) => !["failed", "deleted"].includes(s.status),
        );
        return (
          <>
            {d && (
              <section className="resume">
                <div>
                  <h3>Continue setting up {d.domain}</h3>
                  <p>
                    Verify the DNS record and confirm your order when ready.
                  </p>
                </div>
                <a className="button" href="/?page=Checkout">
                  Resume checkout
                </a>
              </section>
            )}
            <section className="overview" aria-label="Account summary">
              <div>
                <Wallet />
                <small>Wallet balance</small>
                <h2>{usd(u.balance)}</h2>
                <a href="/?page=Wallet">Add funds</a>
              </div>
              <div>
                <Server />
                <small>Active sites</small>
                <h2>
                  {currentSites.filter((s) => s.status === "active").length}
                </h2>
                <a href="/?page=Plans">Add a site</a>
              </div>
            </section>
            {currentSites.length ? (
              <section>
                <h2>Your sites</h2>
                <ul className="workspace-list">
                  {currentSites.map((site) => (
                    <li key={site.id}>
                      <div>
                        <strong>{site.domain}</strong>
                        <small>
                          {site.tries >= 8
                            ? "Action required"
                            : siteStatus[site.status] || site.status}
                          {site.expires && " · Expires " + date(site.expires)}
                        </small>
                      </div>
                      <a
                        href={
                          site.status === "active" && site.tries < 8
                            ? "/?page=Controls&id=" + site.id
                            : "/?page=Services#site-" + site.id
                        }
                      >
                        {site.status === "active" && site.tries < 8
                          ? "Site settings"
                          : "View next step"}
                      </a>
                    </li>
                  ))}
                </ul>
                <a href="/?page=Services">View all services</a>
              </section>
            ) : (
              !d && (
                <section className="onboard">
                  <Globe2 size={36} />
                  <h2>Connect your first domain</h2>
                  <p>
                    Choose a term, then verify that you own the domain. Your
                    hosting starts when HTTPS is ready.
                  </p>
                  <a className="button" href="/?page=Plans">
                    Choose a plan
                  </a>
                </section>
              )
            )}
          </>
        );
      }
      case "Checkout":
        return (
          <section className="box">
            <div className="progress">
              <b aria-current={d && !a.plan ? undefined : "step"}>1 · Domain</b>
              <span />
              <b aria-current={d && !a.plan ? "step" : undefined}>
                2 · Verify & pay
              </b>
            </div>
            {d && !a.plan ? (
              <>
                <h2>{d.domain}</h2>
                <p>
                  {d.plan} · {d.trial ? cfg.free_days : chosen.days} days · Due
                  now {usd(d.trial ? 0 : chosen.cents)} · Balance{" "}
                  {usd(u.balance)}
                </p>
                <p>
                  Add this TXT record at your DNS provider. Keep existing DNS
                  and mail records in place. Your term starts after HTTPS
                  verification.
                </p>
                <CopyRecord label="TXT name" value={"_hosting." + d.domain} />
                <CopyRecord label="TXT value" value={d.proof} />
                {!d.trial && +u.balance < chosen.cents ? (
                  <a href="/?page=Wallet" className="button">
                    Add {usd(chosen.cents - Number(u.balance))} to continue
                  </a>
                ) : (
                  form(
                    "buy",
                    "Verify and order",
                    hidden("quote", chosen.cents),
                    d.id,
                  )
                )}
                <p>
                  <a href={"/?page=Checkout&plan=" + d.plan}>Edit checkout</a>
                </p>
              </>
            ) : (
              form(
                "save",
                "Save and continue",
                <>
                  <label>
                    Plan
                    <select name="plan" defaultValue={chosen.name}>
                      {plans.map((p) => (
                        <option key={p.name} value={p.name}>
                          {p.name} · {usd(p.cents)} / {p.days} days
                        </option>
                      ))}
                    </select>
                  </label>
                  {field("domain", "Your domain", "text", d?.domain)}
                  <PlanCost
                    plans={plans.map((p) => ({ name: p.name, cents: p.cents }))}
                    initial={chosen.name}
                    trial={
                      a.trial === "1" &&
                      !u.claimed &&
                      cfg.left_count > 0 &&
                      Date.now() - +u.verified < cfg.window_hours * 3600000
                    }
                    balance={usd(u.balance)}
                  />
                  {!u.claimed &&
                    cfg.left_count > 0 &&
                    Date.now() - +u.verified < cfg.window_hours * 3600000 && (
                      <label>
                        <input
                          type="checkbox"
                          name="trial"
                          defaultChecked={a.trial === "1"}
                        />{" "}
                        Claim {cfg.free_days} free days · subject to
                        availability
                      </label>
                    )}
                </>,
              )
            )}
          </section>
        );
      case "Controls": {
        const s = services.find((r) => r.id === a.id && r.status === "active");
        if (!s) return link("Services");
        const preview = isPreviewSite(s);
        const [stats, available, traffic] = preview
          ? [
              [
                { country: "United States", device: "Mobile", requests: 124 },
                { country: "Germany", device: "Desktop", requests: 58 },
              ],
              {
                rule: true,
                bots: true,
                index: true,
                botsEnabled: true,
                aiEnabled: false,
              },
              { entries: [], legacy: false, enabled: true },
            ]
          : await Promise.all([
              analytics(s).catch(() => null),
              features(s),
              readTrafficPolicy({
                id: s.id,
                zone: s.zone,
                cf: s.cf,
                domain: s.domain,
              }).catch(() => null),
            ]);
        return (
          <section>
            <a href={"/?page=Services#site-" + s.id}>Back to service</a>
            <h2>{s.domain}</h2>
            <div className="row site-links">
              <a href={"/?page=Domains#site-" + s.id}>Domain settings</a>
              {form("purge", "Purge cache", null, s.id)}
            </div>
            {preview && (
              <aside>
                Sample site. The traffic figures are illustrative, and provider
                changes are disabled.
              </aside>
            )}
            <h3>Bot protection</h3>
            <p>
              Use Cloudflare Bot Fight Mode and AI crawler blocking when your
              zone supports them.
            </p>
            {(["bots", "index"] as const).map((op) =>
              !available[op] ? (
                <p key={op}>
                  {op === "bots" ? "Bot fight mode" : "AI crawler controls"}{" "}
                  unavailable.
                </p>
              ) : (
                <div key={op}>
                  {form(
                    op,
                    op === "bots"
                      ? "Update bot fight mode"
                      : "Update AI crawler blocking",
                    <select
                      name="value"
                      aria-label="Mode"
                      defaultValue={
                        (
                          op === "bots"
                            ? available.botsEnabled
                            : available.aiEnabled
                        )
                          ? "on"
                          : "off"
                      }
                    >
                      <option value="on">On</option>
                      <option value="off">Off</option>
                    </select>,
                    s.id,
                  )}
                </div>
              ),
            )}
            <h3>Allow and block traffic</h3>
            <p>
              Match visitors by IP address, IP range, country, or ISP network
              number (ASN). Allow entries are exceptions to the block rules in
              this list. Cloudflare bot protection and other firewall rules
              still apply.
            </p>
            {traffic ? (
              <>
                {!traffic.enabled && (
                  <p>
                    This policy is paused in Cloudflare. Enable it there to
                    apply your entries.
                  </p>
                )}
                {traffic.entries.length ? (
                  <ul className="workspace-list" aria-label="Traffic rules">
                    {traffic.entries.map((entry) => (
                      <li key={JSON.stringify(entry)}>
                        <div>
                          <strong>
                            {entry.action} {entry.value}
                          </strong>
                          <small>
                            {entry.kind === "ASN" ? "ISP / ASN" : entry.kind}
                          </small>
                        </div>
                        {form(
                          "traffic",
                          "Remove",
                          <>
                            {hidden("action", entry.action)}
                            {hidden("kind", entry.kind)}
                            {hidden("value", entry.value)}
                            {hidden("remove", "yes")}
                          </>,
                          s.id,
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No traffic rules in this list.</p>
                )}
                {form(
                  "traffic",
                  "Save traffic rule",
                  <>
                    <label>
                      Action{" "}
                      <select name="action">
                        <option>Block</option>
                        <option>Allow</option>
                      </select>
                    </label>
                    <label>
                      Match{" "}
                      <select name="kind">
                        <option value="IP">IP address or CIDR range</option>
                        <option value="ASN">ISP / ASN</option>
                        <option>Country</option>
                      </select>
                    </label>
                    {field(
                      "value",
                      "IP or range, ASN (AS64500), or country (US)",
                    )}
                  </>,
                  s.id,
                )}
                {traffic.legacy && (
                  <details>
                    <summary>Earlier block rules</summary>
                    <p>
                      Earlier blocks are separate Cloudflare rules. Copy the
                      same entries into this list before removing them here if
                      you want the new allow exceptions to apply.
                    </p>
                    {form(
                      "rule",
                      "Remove earlier block",
                      <>
                        {hidden("remove", "yes")}
                        <label>
                          Match{" "}
                          <select name="kind">
                            <option>IP</option>
                            <option>Country</option>
                          </select>
                        </label>
                        {field("value", "Original IP or country code")}
                      </>,
                      s.id,
                    )}
                  </details>
                )}
              </>
            ) : (
              <p>
                Unable to read Cloudflare custom rules. Check the zone and API
                token access before editing traffic rules.
              </p>
            )}
            {available.rule ? (
              <>
                <h3>Redirects</h3>
                {form(
                  "rule",
                  "Update redirect",
                  <>
                    {hidden("kind", "Redirect")}
                    {field("value", "HTTPS destination", "url")}
                    <label>
                      <input name="remove" type="checkbox" /> Remove matching
                      redirect
                    </label>
                  </>,
                  s.id,
                )}
                <h3>Search indexing</h3>
                {form(
                  "rule",
                  "Update search indexing",
                  <>
                    {hidden("kind", "Indexing")}
                    <select name="remove" aria-label="Indexing">
                      <option value="">Send noindex header</option>
                      <option value="yes">Remove managed noindex</option>
                    </select>
                  </>,
                  s.id,
                )}
              </>
            ) : (
              <p>Rules and search indexing are unavailable on this zone.</p>
            )}
            <p>
              Cloudflare may restrict individual actions by plan or token
              permissions.
            </p>
            <h3>Visitor analytics</h3>
            <p>Top country and device combinations · requests over 24 hours</p>
            {stats
              ? rows(stats)
              : "Analytics unavailable for this zone or token."}
          </section>
        );
      }
      case "Wallet":
        return (
          <section>
            <h2>{usd(u.balance)} available</h2>
            {d && link("Checkout")}
            {form(
              "deposit",
              "Deposit BTC or LTC",
              <label>
                Amount in USD
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  max="10000"
                  name="amount"
                  required
                  defaultValue={
                    d && !d.trial
                      ? Math.max(100, chosen.cents - Number(u.balance)) / 100
                      : 25
                  }
                />
              </label>,
            )}
            {(await db`select * from payments where uid=${uid}`).map((p) => (
              <p key={p.id}>
                {usd(p.cents)}{" "}
                {p.paid ? (
                  "Settled"
                ) : (
                  <a href={p.url}>{p.state} · Check payment</a>
                )}
              </p>
            ))}
          </section>
        );
      case "Orders":
        return rows(
          await db`select created,id,original_domain as domain,plan->>'name' as plan,(plan->>'days')::integer as days,(plan->>'cents')::integer as cents,status from services where uid=${uid} order by created desc`,
        );
      case "Services":
      case "Domains":
        return services.length ? (
          services.map((s) => (
            <section id={"site-" + s.id} key={s.id}>
              <h2>
                {s.domain}{" "}
                <span data-value={s.tries >= 8 ? "paused" : s.status}>
                  {s.tries >= 8
                    ? "Action required"
                    : siteStatus[s.status] || s.status}
                </span>
              </h2>
              <p>
                {s.plan.name} · {usd(s.plan.cents)} ·{" "}
                {s.expires
                  ? "Expires " + date(s.expires)
                  : "Ordered " + date(s.created)}
              </p>
              {isPreviewSite(s) && (
                <p>Sample site with no live hosting or DNS.</p>
              )}
              {s.tries >= 8 && (
                <p>
                  Setup or maintenance paused. {link("Tickets")} can help you
                  resolve it.
                </p>
              )}
              {s.status === "suspended" && (
                <p>
                  Renew before{" "}
                  {date(new Date(+s.expires + cfg.grace * 3600000))} to avoid
                  deletion.
                </p>
              )}
              {s.status === "failed" && (
                <p>Setup failed. Your payment was returned to your wallet.</p>
              )}
              {page === "Domains" &&
                s.status === "active" &&
                s.plan.changes && (
                  <>
                    {form(
                      "change",
                      "Request primary-domain change",
                      field("domain", "New domain"),
                      s.id,
                    )}
                    {changes
                      .filter((c) => c.sid === s.id)
                      .map((c) => (
                        <div key={c.sid}>
                          {c.verified ? (
                            "Pending migration to " + c.domain
                          ) : (
                            <>
                              <code>
                                TXT _hosting.{c.domain} = {c.proof}
                              </code>
                              {form("prove", "Verify new domain", null, s.id)}
                            </>
                          )}
                        </div>
                      ))}
                  </>
                )}
              {s.status === "delegate" && (
                <>
                  <p>
                    Confirm DNSSEC with support, then set these nameservers at
                    your registrar. We’ll check delegation and HTTPS before your
                    prepaid term starts.
                  </p>
                  {s.ns?.map((ns: string, index: number) => (
                    <CopyRecord
                      key={ns}
                      label={"Nameserver " + (index + 1)}
                      value={ns}
                    />
                  ))}
                </>
              )}
              {s.status === "DNS review" && (
                <p>
                  Send your DNS export and DNSSEC details to support before
                  changing nameservers.
                </p>
              )}
              {["active", "suspended"].includes(s.status) &&
                form(
                  "renew",
                  "Renew · " +
                    usd(plans.find((p) => p.name === s.plan.name)?.cents),
                  <>
                    {hidden("key", crypto.randomUUID())}
                    {hidden(
                      "quote",
                      plans.find((p) => p.name === s.plan.name)?.cents,
                    )}
                  </>,
                  s.id,
                )}
              {s.status === "active" && (
                <div className="row">
                  {!isPreviewSite(s) &&
                    form("panel", "Open cPanel", null, s.id)}
                  {form("purge", "Purge cache", null, s.id)}
                  <a className="button" href={"/?page=Controls&id=" + s.id}>
                    Site settings
                  </a>
                </div>
              )}
            </section>
          ))
        ) : (
          <section className="onboard">
            <h2>No sites yet</h2>
            <p>
              {d
                ? "Pick up your saved checkout to connect your domain."
                : "Choose a hosting plan to connect your first domain."}
            </p>
            <a className="button" href={d ? "/?page=Checkout" : "/?page=Plans"}>
              {d ? "Resume checkout" : "Choose a plan"}
            </a>
          </section>
        );
      case "Transactions":
        return rows(
          await db`select created,ref,cents from ledger where uid=${uid} order by created desc`,
        );
      case "Invoices":
        return rows(
          await db`select i.created,i.id,original_domain as domain,i.cents,case when status='failed' then 'Refunded' else 'Paid' end status from invoices i join services on sid=services.id where i.uid=${uid}`,
        );
      case "Security":
        return rows(
          await db`select created,action from audit where uid=${uid} order by created desc limit 100`,
        );
      case "Profile":
        return (
          <section>
            {form(
              "profile",
              "Save profile",
              field("name", "Display name", "text", u.display_name || ""),
            )}
            {u.email} · Verified {date(u.verified)}
            <p>
              <a href="/?page=Forgot">Reset password</a>
            </p>
            {form("logout", "Sign out everywhere")}
          </section>
        );
      case "Tickets":
        return (
          <>
            <section>
              <h2>Open a ticket</h2>
              {form(
                "ticket",
                "Submit ticket",
                <>
                  {field("subject", "Subject")}
                  <label>
                    Describe the issue
                    <textarea name="body" maxLength={2000} required />
                  </label>
                </>,
              )}
            </section>
            {await threads(false)}
          </>
        );
      case "Chat":
        return (
          <section>
            <Live />
            {await conversation(uid)}
            {message("Chat")}
          </section>
        );
      case "Admin": {
        if (!u.admin) return <p>Administrator access required.</p>;
        const checkbox = (
          k: string,
          label: string,
          on: boolean,
          value = "yes",
        ) => (
          <label key={label}>
            <input type="checkbox" name={k} value={value} defaultChecked={on} />{" "}
            {label}
          </label>
        );
        const nums = (r: any, names: Record<string, string>) =>
          Object.entries(names).map(([key, title]) => (
            <div key={key}>{field(key, title, "number", r[key])}</div>
          ));
        const resource = (kind: string, r?: any) =>
          form(
            "resource",
            r ? "Update resource" : "Register resource",
            <>
              {hidden("kind", kind)}
              {r ? (
                <h3>
                  {r.id} · {r.used} in use
                </h3>
              ) : (
                field("id", "Provider configuration key")
              )}
              {field("capacity", "Site capacity", "number", r?.capacity)}
              {checkbox(
                "healthy",
                "Enable after health check",
                r?.healthy || false,
              )}
              {checkbox(
                "draining",
                "Drain existing sites",
                r?.draining || false,
              )}
              <fieldset>
                <legend>Compatible plans</legend>
                {plans.map((p) =>
                  checkbox(
                    "compatible",
                    p.name,
                    !r || r.compatible.includes(p.name),
                    p.name,
                  ),
                )}
              </fieldset>
            </>,
            r?.id,
          );
        async function panel() {
          switch (tab) {
            case "Users":
              return (
                await db`select id,email,balance,verified,disabled,admin from users order by email`
              ).map((r) => (
                <section key={r.id}>
                  {rows([r])}
                  {!r.admin && (
                    <div className="row">
                      {form(
                        r.disabled ? "enable" : "disable",
                        r.disabled ? "Enable login" : "Disable login",
                        null,
                        r.id,
                      )}
                      {form("revoke", "Revoke all sessions", null, r.id)}
                    </div>
                  )}
                </section>
              ));
            case "Plans":
              return (
                <>
                  <section>
                    <h3>Trial and retention</h3>
                    {form(
                      "settings",
                      "Save defaults",
                      nums(cfg, {
                        trials: "Trial claims",
                        window_hours: "Claim window in hours",
                        free_days: "Free days",
                        grace: "Deletion grace in hours",
                      }),
                    )}
                  </section>
                  {plans.map((p) => (
                    <section key={p.name}>
                      <h3>{p.name}</h3>
                      {form(
                        "price",
                        "Update plan",
                        <>
                          {nums(p, {
                            cents: "Price in USD cents",
                            days: "Term in days",
                            subs: "Subdomains",
                            disk: "Disk in MB",
                            transfer: "Monthly transfer in MB",
                            dbs: "Databases",
                          })}
                          {checkbox(
                            "changes",
                            "Allow primary-domain changes",
                            p.changes,
                          )}
                        </>,
                        p.name,
                      )}
                    </section>
                  ))}
                </>
              );
            case "VPSs":
            case "Cloudflare": {
              const kind = tab === "VPSs" ? "whm" : "cf";
              return (
                <>
                  <section>
                    <h3>
                      New {kind === "cf" ? "Cloudflare account" : "WHM VPS"}
                    </h3>
                    <p>
                      Use a configured server key. Keep credentials outside this
                      form.
                    </p>
                    {resource(kind)}
                  </section>
                  {(
                    await db`select * from resources where kind=${kind} order by id`
                  ).map((r) => (
                    <section key={r.id}>{resource(kind, r)}</section>
                  ))}
                </>
              );
            }
            case "Dashboard": {
              const [counts] = await db`
                select
                  (select count(*)::int from jobs where tries >= 8 or step = 'dns') as attention,
                  (select count(*)::int from tickets where not closed) as tickets,
                  (select count(*)::int from payments where not paid) as unsettled,
                  (select count(*)::int from resources where kind = 'whm') as vps,
                  (select count(*)::int from resources where kind = 'cf') as cloudflare
              `;
              const readiness = await db`
                select p.name,
                       exists(select 1 from resources r where r.kind='whm' and r.healthy and r.available
                         and r.checked>now()-interval '10 minutes' and not r.draining and r.used<r.capacity and p.name=any(r.compatible)) as whm,
                       exists(select 1 from resources r where r.kind='cf' and r.healthy and r.available
                         and r.checked>now()-interval '10 minutes' and not r.draining and r.used<r.capacity and p.name=any(r.compatible)) as cloudflare
                from plans p order by p.days
              `;
              return (
                <>
                  <section className="workspace-section">
                    <h2>Hosting capacity</h2>
                    <p>
                      Each plan needs a healthy WHM VPS and Cloudflare account
                      with room for another site.
                    </p>
                    {(!counts.vps || !counts.cloudflare) && (
                      <aside>
                        <strong>Register your infrastructure</strong>
                        <p>
                          Add API credentials on the server first, then register
                          the provider keys here.
                        </p>
                        <div className="row">
                          {!counts.vps && (
                            <a href="/?page=Admin&tab=VPSs">
                              Register a WHM VPS
                            </a>
                          )}
                          {!counts.cloudflare && (
                            <a href="/?page=Admin&tab=Cloudflare">
                              Register a Cloudflare account
                            </a>
                          )}
                        </div>
                      </aside>
                    )}
                    <ul className="workspace-list">
                      {readiness.map((plan) => (
                        <li key={plan.name}>
                          <strong>{plan.name}</strong>
                          <span
                            className="status"
                            data-value={
                              plan.whm && plan.cloudflare
                                ? "Ready"
                                : "Needs capacity"
                            }
                          >
                            {plan.whm && plan.cloudflare
                              ? "Capacity available"
                              : !plan.whm && !plan.cloudflare
                                ? "Needs WHM and Cloudflare"
                                : !plan.whm
                                  ? "Needs WHM capacity"
                                  : "Needs Cloudflare capacity"}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <a href="/?page=Admin&tab=Capacity">
                      View capacity and migrations
                    </a>
                  </section>
                  <section className="workspace-section">
                    <h2>Work queues</h2>
                    <ul className="workspace-list">
                      <li>
                        <strong>
                          Jobs requiring action{" "}
                          <small>
                            {counts.attention} stopped or awaiting DNS review
                          </small>
                        </strong>
                        <a href="/?page=Admin&tab=Jobs">Review jobs</a>
                      </li>
                      <li>
                        <strong>
                          Open tickets <small>{counts.tickets} open</small>
                        </strong>
                        <a href="/?page=Admin&tab=Support">Go to support</a>
                      </li>
                      <li>
                        <strong>
                          Unsettled payments{" "}
                          <small>{counts.unsettled} awaiting settlement</small>
                        </strong>
                        <a href="/?page=Admin&tab=Payments">Review payments</a>
                      </li>
                    </ul>
                  </section>
                </>
              );
            }
            case "Capacity":
              return (
                <>
                  {rows(
                    await db`select kind,id,used,capacity,capacity-used remaining,compatible,checked,case when draining then 'Draining' when not healthy then 'Disabled' when used>=capacity then 'Full' when checked is null then 'Pending check' when checked<now()-interval '10 minutes' then 'Stale' when not available then 'Offline' else 'Ready' end status from resources order by kind,id`,
                  )}
                  <h3>In-progress migrations</h3>
                  {rows(
                    await db`select sid,old_vps,new_vps,old_cf,new_cf,stage from moves where stage in ('reserved','switched')`,
                  )}
                  <h3>Verified domain changes</h3>
                  {rows(
                    await db`select sid,domain from changes where verified`,
                  )}
                </>
              );
            case "Payments":
              return (
                await db`select id,uid,cents,paid,state,checked from payments order by paid,checked nulls first`
              ).map((p) => (
                <section key={p.id}>
                  {rows([p])}
                  {form("settle", "Recheck settlement", null, p.id)}
                </section>
              ));
            case "Jobs":
              return (
                await db`select jobs.*,domain,zone,vps,cf,status,expires from jobs join services on sid=services.id where tries>0 or step='dns' or error is not null order by tries desc`
              ).map((j) => (
                <section key={j.sid}>
                  <h3>
                    {j.tries >= 8
                      ? "Stopped"
                      : j.tries
                        ? "Retry pending"
                        : "Operator action"}
                  </h3>
                  {rows([j])}
                  {form("retry", "Retry", null, j.sid)}
                  {j.tries >= 8 &&
                    !j.expires &&
                    form(
                      "refund",
                      "Confirm definitive failure and refund",
                      field("confirm", "Type CLEANED after provider cleanup"),
                      j.sid,
                    )}
                </section>
              ));
            case "Support":
              return (
                <>
                  <Live />
                  <h3>Tickets</h3>
                  {await threads(true)}
                  <h3>Chats</h3>
                  {(
                    await db`select distinct uid,email from messages join users on users.id=messages.uid where channel='Chat'`
                  ).map((r) => (
                    <section key={r.uid}>
                      <h3>{r.email}</h3>
                      {awaitableChat(r.uid)}
                    </section>
                  ))}
                </>
              );
            case "Audit":
              return rows(
                await db`select created,uid,action from audit order by id desc limit 500`,
              );
          }
        }
        return (
          <>
            {[
              "Users",
              "Jobs",
              "VPSs",
              "Cloudflare",
              "Support",
              "Payments",
            ].includes(tab) && <SearchRows sections />}
            {await panel()}
            {tab === "Jobs" && (
              <p className="noJobs">No jobs require attention.</p>
            )}
            {tab === "Payments" && <p className="noJobs">No payments yet.</p>}
          </>
        );
      }
    }
    return link("Overview");
  }
  const icons: any = {
    Overview: LayoutDashboard,
    Plans: Box,
    Checkout: ShoppingCart,
    Services: Server,
    Domains: Globe2,
    Wallet,
    Orders: Receipt,
    Invoices: FileText,
    Transactions: ArrowLeftRight,
    Tickets: LifeBuoy,
    Chat: MessagesSquare,
    Profile: User,
    Security: Lock,
    Admin: Settings,
    Dashboard: LayoutDashboard,
    Capacity: Server,
    VPSs: Server,
    Cloudflare: Globe2,
    Jobs: Settings,
    Users: User,
    Payments: Wallet,
    Support: LifeBuoy,
    Audit: FileText,
  };
  const side = (
    <nav className="side" aria-label={managing ? "Administration" : "Account"}>
      {(managing
        ? adminGroups
        : [
            ["Hosting", "Overview", "Services", "Domains", "Plans", "Checkout"],
            ["Billing", "Wallet", "Orders", "Invoices", "Transactions"],
            ["Support", "Tickets", "Chat"],
            ["Account", "Profile", "Security"],
          ]
      ).map(([group, ...links]) => (
        <div key={group}>
          <small>{group}</small>
          {links.map((x) => {
            const Icon = icons[x];
            const current = managing ? tab === x : page === x;
            return (
              <a
                key={x}
                className={current ? "current" : ""}
                aria-current={current ? "page" : undefined}
                href={managing ? "/?page=Admin&tab=" + x : "/?page=" + x}
              >
                <Icon size={21} />
                {managing && x === "Plans" ? "Pricing & quotas" : x}
              </a>
            );
          })}
        </div>
      ))}
    </nav>
  );
  return (
    <div className={u ? "console" : "public"}>
      <Motion />
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header>
        <div>
          <a className="logo" href="/">
            <svg
              width="39"
              height="34"
              viewBox="0 0 40 34"
              fill="currentColor"
              aria-hidden="true"
            >
              {[0, 1, 2].map((i) => (
                <path
                  key={i}
                  transform={"translate(0 " + i * 10 + ")"}
                  d="M1 10L11 2H39L29 10Z"
                />
              ))}
            </svg>{" "}
            {managing ? "Hosting Admin" : "Hosting"}
          </a>
          {!u && page !== "AdminLogin" && (
            <nav>
              {nav.map((x) =>
                x === "Plans" ? (
                  <a
                    href={page === "Plans" ? "#plans" : "/?page=Plans#plans"}
                    key={x}
                  >
                    Plans
                  </a>
                ) : (
                  link(x)
                ),
              )}
              <a href="/#security">Security</a>
              <a href="/#setup">Setup</a>
            </nav>
          )}
          <div className="actions">
            {u ? (
              <>
                <Finder links={nav} tabs={u.admin ? tabs : []} />
                {!managing && (
                  <a href="/?page=Wallet">
                    <Wallet size={18} />
                    {usd(u.balance)}
                  </a>
                )}
                {form("logout", "Sign out")}
              </>
            ) : page === "AdminLogin" ? (
              <a href="/?page=Login">Customer sign in</a>
            ) : (
              <>
                <a href="/?page=Login">Sign in</a>
                <a className="button" href="/?page=Register">
                  Create account
                </a>
              </>
            )}
          </div>
        </div>
      </header>
      <div className="layout">
        {u && (
          <>
            <div className="desktop">{side}</div>
            <details className="mobile">
              <summary>
                <Menu size={17} />
                {managing ? "Admin menu" : "Account menu"}
              </summary>
              {side}
            </details>
          </>
        )}
        <main
          data-page={page}
          id="main"
          className={page === "Plans" ? "plans" : ""}
        >
          {managing && (
            <small className="eyebrow">
              <span />
              Administration
            </small>
          )}
          {page !== "Plans" && (
            <h1>
              {{
                Login: "Sign in",
                AdminLogin: "Admin sign in",
                Forgot: "Reset password",
                Register: "Create account",
                Admin: managing
                  ? tab === "Plans"
                    ? "Pricing & quotas"
                    : tab
                  : "Administration",
                Verify: "Verify your account",
              }[page] || page}
            </h1>
          )}
          {a.msg && <aside role="status">{a.msg}</aside>}
          {await content()}
        </main>
      </div>
      {!managing && page !== "AdminLogin" && (
        <footer>
          <ShieldCheck size={17} /> Prepaid in USD · No automatic charges{" "}
          <div />
          {link("Contact")}
          {link("Legal")}
        </footer>
      )}
    </div>
  );
}
