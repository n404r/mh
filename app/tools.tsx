"use client";
import { useEffect, useState, useRef } from "react";
import { IconSearch } from "@pixilui/icons/react/search";
export function Finder({ links, tabs }: { links: string[]; tabs: string[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, set] = useState("");
  const url = (name: string) =>
    name.startsWith("Admin / ")
      ? "/?page=Admin&tab=" + name.slice(8)
      : "/?page=" + name;
  const results = [...links, ...tabs.map((x) => "Admin / " + x)].filter((x) =>
    x.toLowerCase().includes(q.toLowerCase().trim()),
  );
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        dialog.current?.showModal();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <>
      <button
        className="outline"
        aria-label="Find a page"
        onClick={() => dialog.current?.showModal()}
      >
        <IconSearch size={18} />
        <kbd>⌘ / Ctrl K</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label="Quick navigation"
        onClose={() => set("")}
      >
        <div className="row">
          <input
            autoFocus
            type="search"
            value={q}
            aria-label="Find a page"
            placeholder="Find a page"
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results.length)
                location.assign(url(results[0]));
            }}
          />
          <button className="outline" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </div>
        {results.map((x) => (
          <a key={x} href={url(x)}>
            {x} ↗
          </a>
        ))}
        {!results.length && <p>No matching pages</p>}
      </dialog>
    </>
  );
}
export function SearchRows({ sections = false }: { sections?: boolean }) {
  const [q, set] = useState("");
  const [count, total] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const parent = root.current!.parentElement!;
    const filter = () => {
      let n = 0;
      parent
        .querySelectorAll<HTMLElement>(
          sections
            ? ":scope > section:has(input[type=hidden][name=id]),:scope > section:has(table),:scope > section:has(article),:scope > section:has(input[name=thread])"
            : "tbody tr",
        )
        .forEach((el) => {
          el.hidden = !el.textContent
            ?.toLowerCase()
            .includes(q.trim().toLowerCase());
          if (!el.hidden) n++;
        });
      total(n);
    };
    filter();
    const observer = new MutationObserver(filter);
    observer.observe(parent, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [q, sections]);
  return (
    <div ref={root} className="filter">
      <IconSearch size={19} />
      <input
        type="search"
        value={q}
        onChange={(e) => set(e.target.value)}
        placeholder="Filter records"
        aria-label="Filter records"
      />
      {q && <small aria-live="polite">{count} matches</small>}
    </div>
  );
}
export function PlanCost({
  plans,
  initial,
  trial,
  balance,
}: {
  plans: { name: string; cents: number }[];
  initial: string;
  trial: boolean;
  balance: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [choice, select] = useState(initial),
    [free, set] = useState(trial);
  useEffect(() => {
    const form = el.current!.closest("form")!;
    function update() {
      const data = new FormData(form);
      select(String(data.get("plan")));
      set(data.has("trial"));
    }
    update();
    form.addEventListener("change", update);
    return () => form.removeEventListener("change", update);
  }, []);
  const price = plans.find((p) => p.name === choice)?.cents ?? 0;
  return (
    <div className="line" ref={el} aria-live="polite">
      <span>Wallet {balance}</span>
      <b key={choice + free}>
        Due at verification ${((free ? 0 : price) / 100).toFixed(2)}
      </b>
    </div>
  );
}
