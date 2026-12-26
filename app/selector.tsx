"use client";
import { useState } from "react";
import { Machine } from "./motion";
import { IconArrowRight as ArrowRight } from "@pixilui/icons/react/arrow-right";
import { IconServerRack as Server } from "@pixilui/icons/react/server-rack";
import { IconShield as ShieldCheck } from "@pixilui/icons/react/shield";
import { IconDatabase as Database } from "@pixilui/icons/react/database";

import { IconCopyCheck } from "@pixilui/icons/react/copy-check";
import { HardDrive, ArrowLeftRight, Globe2, Gift } from "lucide-react";
type Plan = {
  name: string;
  days: number;
  cents: number;
  disk: number;
  transfer: number;
  subs: number;
  changes: boolean;
  dbs: number;
};
const money = (n: number) => "$" + (n / 100).toFixed(2).replace(/\.00$/, "");
export function CopyRecord({ value, label }: { value: string; label: string }) {
  const [state, set] = useState("Copy");
  return (
    <div className="record">
      <div>
        <small>{label}</small>
        <code>{value}</code>
      </div>
      <button
        type="button"
        className="outline"
        data-state={state === "Copied" ? "copied" : undefined}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            set("Copied");
          } catch {
            set("Select manually");
          }
          setTimeout(() => set("Copy"), 2200);
        }}
      >
        <IconCopyCheck size={18} aria-hidden="true" />
        <span aria-live="polite">{state}</span>
      </button>
    </div>
  );
}
export default function Selector({
  plans,
  trial,
  customer,
}: {
  customer: boolean;
  plans: Plan[];
  trial?: { days: number; limit: number; hours: number; href: string };
}) {
  const [index, set] = useState(plans.length - 1);
  const p = plans[index];
  const items = [
    [HardDrive, p.disk / 1024 + " GB disk space"],
    [ArrowLeftRight, p.transfer / 1024 + " GB monthly transfer"],
    [Database, p.dbs + " database" + (p.dbs === 1 ? "" : "s")],
    [Globe2, p.subs + " subdomain" + (p.subs === 1 ? "" : "s")],
  ];
  return (
    <>
      {!customer && (
        <>
          <section className="hero">
            <div className="copy">
              <div className="eyebrow">
                <span />
                Cloudflare-protected web hosting
              </div>
              <h1 aria-label="Secure hosting.">
                {["Secure", "hosting."].map((w) => (
                  <span key={w} className="word" aria-hidden="true">
                    {[...w].map((c, i) => (
                      <i key={i}>{c}</i>
                    ))}
                  </span>
                ))}
              </h1>
              <p>
                Managed cPanel hosting with Cloudflare bot protection and
                traffic rules. Bring your domain and pay for the term you
                choose.
              </p>
              <div className="hero-actions">
                <a href="#plans" className="button">
                  View plans <ArrowRight size={22} />
                </a>
                <span>
                  From <b>{money(plans[0].cents)}</b> / {plans[0].days} days
                </span>
              </div>
            </div>
            <Machine />
          </section>
          <ul className="specs">
            {[
              [Server, "Managed cPanel"],
              [ShieldCheck, "Bot protection"],
              [Globe2, "Your own domain"],
              [ArrowLeftRight, "BTC & LTC payments"],
            ].map(([Icon, label]: any) => (
              <li data-pxi="" key={label}>
                <Icon />
                {label}
              </li>
            ))}
          </ul>
        </>
      )}
      {!customer && (
        <section className="steps" id="security">
          <div>
            <div className="eyebrow">
              <span />
              Cloudflare security
            </div>
            <h2>Control who reaches your site.</h2>
            <a href="#plans">See prepaid plans ↗</a>
          </div>
          <ul className="workspace-list">
            <li>
              <div>
                <h3>Bot and AI crawler controls</h3>
                <p>
                  Manage Bot Fight Mode and AI crawler blocking where your
                  Cloudflare zone supports them.
                </p>
              </div>
            </li>
            <li>
              <div>
                <h3>Block traffic and add exceptions</h3>
                <p>
                  Match visitors by IP, CIDR range, country, or ISP network
                  number. Allow exceptions to your hosting panel’s block rules.
                </p>
              </div>
            </li>
            <li>
              <div>
                <h3>See where visitors come from</h3>
                <p>
                  Review traffic by country and device, manage redirects, and
                  purge cached content from your site controls.
                </p>
              </div>
            </li>
          </ul>
        </section>
      )}
      <div id="plans" className="pricing">
        <div className="terms">
          {customer ? (
            <h1>Hosting plans</h1>
          ) : (
            <h2 className="heading">Choose your term.</h2>
          )}
          <p>One managed site. Choose how long you need it.</p>
          <fieldset>
            <legend>Billing period</legend>
            {plans.map((plan, i) => {
              const saving = Math.floor(
                100 *
                  (1 -
                    (plan.cents * plans[0].days) /
                      (plan.days * plans[0].cents)),
              );
              return (
                <label key={plan.name} className="term">
                  <input
                    type="radio"
                    name="period"
                    checked={index === i}
                    onChange={() => set(i)}
                  />
                  <div>
                    <b>{plan.name}</b>
                    {saving > 0 && <em>Save {saving}% per day</em>}
                    <small>{plan.days} days of hosting</small>
                  </div>
                  <strong>{money(plan.cents)}</strong>
                </label>
              );
            })}
          </fieldset>
          <h3>Included with {p.name.toLowerCase()} hosting</h3>
          <ul>
            {items.map(([Icon, label]: any) => (
              <li key={label}>
                <Icon size={18} />
                {label}
              </li>
            ))}
          </ul>
        </div>
        <div className="summary">
          <div className="bill" aria-live="polite">
            <Server size={36} />
            <h2>{p.name} plan</h2>
            <div className="line">
              <span>Hosting for {p.days} days</span>
              {money(p.cents)}
            </div>
            <div className="line">
              <span>Primary domain</span>
              {p.changes ? "Can be changed" : "Fixed"}
            </div>
            <div className="total">
              Due today
              <strong key={p.name}>
                {money(p.cents)} <small>USD</small>
              </strong>
            </div>
            <a className="button" href={"/?page=Checkout&plan=" + p.name}>
              Continue with {p.name.toLowerCase()} <ArrowRight size={18} />
            </a>
            <small>
              <ShieldCheck size={16} />
              One payment. No automatic renewal.
            </small>
          </div>
        </div>
        {trial && (
          <div className="trial">
            <Gift size={22} />
            <div>
              <b>Try hosting free for {trial.days} days</b>
              <small>
                For the first {trial.limit} eligible users. Claim within{" "}
                {trial.hours} hours of verifying your email.
              </small>
            </div>
            <a href={trial.href}>Start free trial</a>
          </div>
        )}
      </div>
      {!customer && (
        <section className="steps" id="setup">
          <div>
            <div className="eyebrow">
              <span />
              Setup
            </div>
            <h2>
              Going live<span className="orbit">✳</span>
            </h2>
            <a href="/?page=Domains">Look up a domain ↗</a>
          </div>
          <ol>
            {[
              [
                "Verify your domain",
                "Add a TXT record to prove ownership. You can save checkout and return anytime.",
              ],
              [
                "Review your DNS",
                "Keep your mail records and DNSSEC in place until we confirm the switch.",
              ],
              [
                "Publish in cPanel",
                "Your prepaid term starts once we verify delegation and HTTPS.",
              ],
            ].map(([title, text], i) => (
              <li key={title}>
                <b>0{i + 1}</b>
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="faq">
        <h2>Before you order</h2>
        <details>
          <summary>Can I keep my current domain and email?</summary>
          <p>
            Yes. Leave your records in place. We review the existing DNS, email
            and DNSSEC settings with you before you change nameservers.
          </p>
        </details>
        <details>
          <summary>When does hosting start?</summary>
          <p>
            Your term begins once we verify delegation and HTTPS. Track setup
            under Services.
          </p>
        </details>
        <details>
          <summary>How do I renew?</summary>
          <p>
            Fund your wallet with Bitcoin or Litecoin. Choose Renew under
            Services before expiry to avoid suspension. We never charge
            automatically.
          </p>
        </details>
      </div>
    </>
  );
}
