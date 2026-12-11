// Naviqo Stripe webhook. It stays off and answers 503 until the owner sets
// STRIPE_WEBHOOK_SECRET in Supabase. It verifies Stripe's signature, ignores replays and duplicate
// events, and only touches the Naviqo trip_orders / trip_stripe_events tables.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const TOLERANCE_SEC = 300;
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function verify(payload: string, header: string, secret: string) {
  const parts = header.split(",").map((p) => p.split("=", 2));
  const t = parts.find(([k]) => k === "t")?.[1];
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !sigs.length || !/^\d+$/.test(t)) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > TOLERANCE_SEC) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${payload}`)));
  const hex = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
  return sigs.some((s) => safeEqual(s, hex));
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!secret) return json({ error: "payments not enabled" }, 503);
  const payload = await req.text();
  if (payload.length > 256_000) return json({ error: "too large" }, 413);
  const sig = req.headers.get("stripe-signature") ?? "";
  if (!(await verify(payload, sig, secret))) return json({ error: "bad signature" }, 400);

  let ev: any;
  try { ev = JSON.parse(payload); } catch { return json({ error: "bad json" }, 400); }
  if (typeof ev?.id !== "string" || typeof ev?.type !== "string") return json({ error: "bad event" }, 400);

  // Idempotency: the first insert of an event id wins; repeats are acknowledged and skipped.
  const { error: dup } = await db.from("trip_stripe_events").insert({ id: ev.id, type: ev.type });
  if (dup) return json({ received: true, duplicate: true });

  try {
    const o = ev.data?.object ?? {};
    if ((ev.type === "checkout.session.completed" && o.payment_status === "paid") || ev.type === "checkout.session.async_payment_succeeded") {
      const { data: rows } = await db.from("trip_orders").select("id,amount_thb,premium_request_id")
        .eq("stripe_checkout_session_id", o.id).eq("status", "pending");
      for (const row of rows ?? []) {
        const cc = o.currency_conversion;
        const cur = cc?.source_currency ?? o.currency;
        const amt = cc?.amount_total ?? o.amount_total;
        if (cur !== "thb" || amt !== row.amount_thb * 100) {
          console.error("stripe-webhook amount mismatch", row.id);
          continue;
        }
        await db.from("trip_orders").update({ status: "paid", paid_at: new Date().toISOString(),
          stripe_payment_intent_id: o.payment_intent ?? null, updated_at: new Date().toISOString() }).eq("id", row.id).eq("status", "pending");
        if (row.premium_request_id) await db.from("trip_premium_requests").update({ status: "paid" }).eq("id", row.premium_request_id);
      }
    } else if (ev.type === "checkout.session.expired" || ev.type === "checkout.session.async_payment_failed") {
      await db.from("trip_orders").update({ status: ev.type.endsWith("expired") ? "canceled" : "failed", updated_at: new Date().toISOString() })
        .eq("stripe_checkout_session_id", o.id).eq("status", "pending");
    } else if (ev.type === "charge.refunded" && o.payment_intent) {
      await db.from("trip_orders").update({ status: "refunded", refunded_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("stripe_payment_intent_id", o.payment_intent);
    }
    await db.from("trip_stripe_events").update({ processed_at: new Date().toISOString() }).eq("id", ev.id);
    return json({ received: true });
  } catch (e) {
    // Forget the event so Stripe's automatic retry gets processed again.
    await db.from("trip_stripe_events").delete().eq("id", ev.id);
    console.error("stripe-webhook", ev.type, String(e).slice(0, 300));
    return json({ error: "processing failed" }, 500);
  }
});
