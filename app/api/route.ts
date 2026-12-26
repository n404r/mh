import { trafficEntry } from "../../traffic-policy";
import { updateTrafficPolicy } from "../../traffic-cloudflare";
import { isPreviewSite } from "../../preview-site";
import { adminAction } from "../../admin";
import { cents as parseUSD } from "../../payment";
import { rules, features } from "../../edge";
import { db, user, env, hash, nonce, bt } from "../../db";
import { cf, whm, login, config } from "../../provider";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { resolveTxt } from "node:dns/promises";
import argon from "argon2";
import mail from "nodemailer";
const origin = env.ORIGIN || "http://localhost:3000";
const deny = () => {
  throw Error();
};
export async function POST(r: Request) {
  if (r.headers.get("origin") !== origin)
    return new Response(
      "This request was blocked. Open the configured HTTPS hostname directly and retry.",
      { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );
  const go = (page: string, msg = "") =>
    NextResponse.redirect(
      origin +
        "/?page=" +
        encodeURIComponent(page) +
        (page === "Controls" ? "&id=" + encodeURIComponent(service) : "") +
        (page === "Admin" ? "&tab=" + encodeURIComponent(tab) : "") +
        "&msg=" +
        encodeURIComponent(msg),
      303,
    );
  let page = "Plans",
    tab = "",
    service = "";
  try {
    const f = await r.formData(),
      get = (n: string) => String(f.get(n) || "").slice(0, 2000);
    const op = get("op"),
      email = get("email").trim().toLowerCase(),
      password = get("password"),
      id = get("id"),
      key = get("key"),
      domain = get("domain").trim().toLowerCase();
    service = id;
    tab = get("tab");
    page = get("page") || page;
    const jar = await cookies(),
      token = jar.get("session")?.value;
    const u = await user(token);
    const [l] =
      await db`insert into limits values(${hash((r.headers.get("x-real-ip") || "local") + op + Math.floor(Date.now() / 600000))},1) on conflict(key) do update set n=limits.n+1 returning n`;
    if (l.n > 30)
      return go(page, "Too many requests. Try again in ten minutes.");
    const valid =
      /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(
        domain,
      );
    if (op === "lookup") {
      if (!valid) return go(page, "Enter a domain such as example.com.");
      const res = await fetch("https://rdap.org/domain/" + domain, {
        signal: AbortSignal.timeout(8000),
      });
      return go(
        page,
        domain +
          (res.ok
            ? " is registered. Choose a plan to connect it."
            : res.status === 404
              ? " has no RDAP record. Register it externally before checkout."
              : " could not be checked."),
      );
    }
    if (["login", "register", "verify"].includes(op) && get("plan"))
      jar.set("choice", get("plan"), {
        httpOnly: true,
        sameSite: "lax",
        maxAge: 3600,
      });
    if (["register", "forgot", "login"].includes(op)) {
      if (
        email.length > 254 ||
        !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)
      )
        deny();
      const [byEmail] =
        await db`insert into limits(key,n) values(${hash("account/" + email + "/" + op + "/" + Math.floor(Date.now() / 600000))},1) on conflict(key) do update set n=limits.n+1 returning n`;
      if (byEmail.n > 10)
        return go(page, "Too many attempts. Try again in ten minutes.");
      if (op === "register") {
        if (password.length < 12)
          return go(page, "Use at least 12 characters.");
        await db`insert into users(email,password) values(${email},${await argon.hash(password, { type: argon.argon2id })}) on conflict do nothing`;
      }
      const [a] = await db`select * from users where email=${email}`;
      if (op !== "login") {
        if (
          a &&
          !a.disabled &&
          ((op === "register" && !a.verified) || op === "forgot")
        ) {
          const code = nonce();
          await db`insert into tokens values(${hash(code)},${a.id},${op},now()+interval '30 minutes')`;
          await mail.createTransport(env.SMTP!).sendMail({
            from: env.FROM,
            to: email,
            subject: op === "forgot" ? "Reset password" : "Verify email",
            text:
              "Open " +
              origin +
              "/?page=Verify&code=" +
              code +
              "&plan=" +
              encodeURIComponent(get("plan")) +
              " within 30 minutes.",
          });
        }
        return go("Login", "Check your inbox for a link.");
      }
      if (
        a?.disabled ||
        !a?.verified ||
        !(await argon.verify(a.password, password))
      )
        return go(page, "Check your details and verify your email.");
      if (page === "AdminLogin" && !a.admin)
        return go(page, "Use an administrator account to sign in here.");
      const t = nonce();
      await db.begin(async (q) => {
        const [current] =
          await q`select * from users where id=${a.id} for update`;
        if (
          current.disabled ||
          current.password !== a.password ||
          current.admin !== a.admin
        )
          deny();
        await q`insert into tokens values(${hash(t)},${a.id},'session',now()+interval '12 hours')`;
      });
      jar.set("session", t, {
        httpOnly: true,
        sameSite: "lax",
        secure: origin.startsWith("https"),
        path: "/",
        maxAge: 43200,
      });
      await db`insert into audit(uid,action) values(${a.id},'Login')`;
      const choice = get("plan") || jar.get("choice")?.value;
      jar.delete("choice");
      if (a.admin) return go("Admin");
      return choice
        ? NextResponse.redirect(
            origin + "/?page=Checkout&plan=" + encodeURIComponent(choice),
            303,
          )
        : go(a.draft ? "Checkout" : "Overview");
    }
    if (op === "verify") {
      await db.begin(async (q) => {
        const [a] =
          await q`delete from tokens where key=${hash(key)} and kind in ('register','forgot') and expires>now() returning *`;
        if (!a) deny();
        await q`insert into audit(uid,action) values(${a.uid},${a.kind === "forgot" ? "Password reset" : "Email verified"})`;
        if (a.kind === "forgot") {
          if (password.length < 12) deny();
          await q`update users set password=${await argon.hash(password)} where id=${a.uid}`;
          await q`delete from tokens where uid=${a.uid}`;
        } else
          await q`update users set verified=coalesce(verified,now()) where id=${a.uid}`;
      });
      return go("Login", "Complete. Sign in to continue.");
    }
    if (!u) return go("Login");
    if (
      [
        "logout",
        "panel",
        "change",
        "renew",
        "buy",
        "deposit",
        "profile",
        "purge",
        "rule",
        "traffic",
        "bots",
        "index",
      ].includes(op)
    )
      await db`insert into audit(uid,action) values(${u.id},${"Requested " + op})`;
    if (op === "logout") {
      await db`delete from tokens where uid=${u.id} and kind='session'`;
      jar.delete("session");
      return go("Plans");
    }
    if (
      [
        "change",
        "prove",
        "renew",
        "panel",
        "purge",
        "rule",
        "traffic",
        "bots",
        "index",
      ].includes(op)
    ) {
      const [site] =
        await db`select domain,zone,vps,cf from services where id::text=${id} and uid=${u.id}`;
      if (site && isPreviewSite(site))
        return go(
          page,
          "Sample site. This action needs a live hosting provider.",
        );
    }
    if (op === "change") {
      if (!valid) deny();
      await db`insert into changes(sid,domain,proof) select id,${domain},${nonce()} from services where id=${id} and uid=${u.id} and status='active' and (plan->>'changes')::boolean on conflict(sid) do update set domain=excluded.domain,proof=excluded.proof where not changes.verified`;
      return go("Domains");
    }
    if (op === "prove") {
      const [change] =
        await db`select c.* from changes c join services s on s.id=c.sid where s.uid=${u.id} and s.id=${id}`;
      if (
        !(await resolveTxt("_hosting." + change.domain)).some(
          (x) => x.join("") === change.proof,
        )
      )
        deny();
      await db`select claim_change(${u.id},${id},${change.proof})`;
      return go("Domains", "Verified. Contact support to schedule the move.");
    }
    if (op === "save") {
      if (!valid) return go(page, "Enter a valid domain without https://.");
      if (!(await db`select 1 from plans where name=${get("plan")}`).length)
        deny();
      const draft = {
        domain,
        plan: get("plan"),
        trial: !!get("trial"),
        id: crypto.randomUUID(),
        proof: nonce(),
      };
      await db`update users set draft=${db.json(draft)} where id=${u.id}`;
      return go("Checkout", "Saved. Add the TXT record below.");
    }
    if (op === "buy") {
      const d = u.draft;
      if (!d || d.id !== id) return go("Orders");
      if (
        !(await resolveTxt("_hosting." + d.domain).catch(() => [])).some(
          (a) => a.join("") === d.proof,
        )
      )
        return go(page, "TXT record not found yet. Check DNS and retry.");
      await db.begin(async (q) => {
        const [live] =
          await q`select draft from users where id=${u.id} for update`;
        if (live.draft?.id !== id) deny();
        const [p] = await q`select * from plans where name=${d.plan} for share`;
        if (!d.trial && String(p.cents) !== get("quote")) deny();
        await q`select buy(${u.id},${id},${d.domain},${d.plan},${d.trial})`;
      });
      return go("Services", "Order confirmed. Setup is queued.");
    }
    if (op === "deposit") {
      const cents = parseUSD(get("amount"));
      if (!Number.isSafeInteger(cents) || cents < 100 || cents > 1000000)
        deny();
      const a = await bt("", {
        amount: (cents / 100).toFixed(2),
        currency: "USD",
        checkout: {
          paymentMethods: ["BTC-CHAIN", "LTC-CHAIN"],
          redirectURL: origin + "/?page=Wallet",
        },
      });
      if (new URL(a.checkoutLink).origin !== new URL(env.BTCPAY!).origin)
        deny();
      await db`insert into payments(id,uid,cents,paid,url) values(${a.id},${u.id},${cents},false,${a.checkoutLink})`;
      return NextResponse.redirect(a.checkoutLink, 303);
    }
    if (op === "profile") {
      await db`update users set display_name=${get("name").trim().slice(0, 80)} where id=${u.id}`;
    } else if (op === "ticket") {
      if (!get("subject").trim() || !get("body").trim()) deny();
      await db.begin(async (q) => {
        const [t] =
          await q`insert into tickets(uid,subject) values(${u.id},${get("subject").trim().slice(0, 120)}) returning id`;
        await q`insert into messages(uid,channel,body,staff,thread) values(${u.id},'Tickets',${get("body")},false,${t.id})`;
      });
    } else if (op === "message") {
      const staff = !!(u.admin && id),
        target = staff ? id : u.id,
        thread = get("thread");
      if (!get("body").trim() || (!staff && id)) deny();
      if (thread) {
        if (
          !(
            await db`insert into messages(uid,channel,body,staff,thread) select uid,'Tickets',${get("body")},${staff},id from tickets where id=${thread} and uid=${target} and not closed`
          ).count
        )
          deny();
      } else {
        if (get("channel") !== "Chat") deny();
        await db`insert into messages(uid,channel,body,staff) values(${target},'Chat',${get("body")},${staff})`;
      }
    } else if (op === "renew") {
      await db.begin(async (q) => {
        const [p] =
          await q`select p.cents from plans p join services s on p.name=s.plan->>'name' where s.id=${id} and s.uid=${u.id} for share of p`;
        if (String(p.cents) !== get("quote")) deny();
        await q`select renew(${u.id},${id},${key})`;
      });
    } else if (op === "traffic") {
      let entry;
      try {
        entry = trafficEntry(get("action"), get("kind"), get("value"));
      } catch {
        return go(
          "Controls",
          "Enter a valid IP address, CIDR range, two-letter country, or ASN.",
        );
      }
      try {
        await db.begin(async (tx) => {
          const [site] =
            await tx`select * from services where uid=${u.id} and id=${id} and status='active' for update`;
          if (!site || !site.cf || !site.zone || isPreviewSite(site)) deny();
          await updateTrafficPolicy(
            { id: site.id, zone: site.zone, cf: site.cf, domain: site.domain },
            entry,
            get("remove") === "yes",
          );
        });
      } catch (error) {
        return go(
          "Controls",
          error instanceof Error &&
            error.message === "Traffic policy is too large"
            ? "This policy is full. Remove or consolidate entries and retry."
            : "Could not confirm the update. Check the current list and the Cloudflare token’s zone and Rulesets permissions.",
        );
      }
      return go(
        "Controls",
        get("remove") === "yes"
          ? "Traffic rule removed."
          : "Traffic rule saved.",
      );
    } else if (["panel", "purge", "bots", "index", "rule"].includes(op)) {
      const [s] =
        await db`select * from services where uid=${u.id} and id=${id} and status='active'`;
      if (!s) deny();
      if (op === "panel") {
        const a = await whm(s.vps, "create_user_session", {
          user: login(id),
          service: "cpaneld",
        });
        const destination = new URL(a.url);
        const expected =
          config(s.vps).panelHost || new URL(config(s.vps).url).hostname;
        if (
          destination.protocol !== "https:" ||
          destination.hostname !== expected ||
          destination.username ||
          destination.password
        )
          deny();
        const redirect = NextResponse.redirect(destination, 303);
        redirect.headers.set("Cache-Control", "no-store");
        return redirect;
      }
      const path = "zones/" + s.zone + "/";
      if (
        op !== "purge" &&
        !(await features(s))[op as "rule" | "index" | "bots"]
      )
        return go(
          "Controls",
          "This feature is unavailable for this zone or token.",
        );
      if (op === "rule") await rules(s, get);
      else if (op === "purge")
        await cf(s.cf, path + "purge_cache", "POST", {
          purge_everything: true,
        });
      else {
        const bot = op === "bots",
          endpoint =
            path + (bot ? "bot_management" : "settings/ai_bots_protection");
        await cf(s.cf, endpoint);
        await cf(
          s.cf,
          endpoint,
          bot ? "PUT" : "PATCH",
          bot ? { fight_mode: get("value") === "on" } : { value: get("value") },
        );
      }
    } else if (u.admin) {
      return go("Admin", await adminAction(u.id, f));
    } else deny();
    return go(page, "Saved.");
  } catch (err: any) {
    const msg =
      err.message === "trial unavailable"
        ? "Trial expired or already claimed. Edit checkout to choose a paid plan."
        : err.message === "insufficient funds"
          ? "Add funds to your wallet and resume checkout."
          : err.code === "23505"
            ? "This record is already in use. Check your orders."
            : err.code === "P0002" && page === "Checkout"
              ? "No matching capacity. Your checkout is saved. Try again later."
              : "Could not complete this action. Check your details or contact support.";
    return go(page, msg);
  }
}
