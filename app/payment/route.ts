import { reconcile } from "../../payment";
import { env } from "../../db";
import { createHmac, timingSafeEqual } from "node:crypto";
export async function POST(r: Request) {
  const raw = await r.text();
  if (!env.WEBHOOK_SECRET) return new Response(null, { status: 503 });
  const sig = Buffer.from(
    "sha256=" +
      createHmac("sha256", env.WEBHOOK_SECRET).update(raw).digest("hex"),
  );
  const got = Buffer.from(r.headers.get("btcpay-sig") || "");
  if (sig.length !== got.length || !timingSafeEqual(sig, got))
    return new Response(null, { status: 403 });
  try {
    const e = JSON.parse(raw);
    if (
      e.type === "InvoiceSettled" &&
      e.storeId === env.STORE &&
      !(await reconcile(e.invoiceId))
    )
      return new Response(null, { status: 409 });
    return new Response("ok");
  } catch {
    return new Response(null, { status: 503 });
  }
}
