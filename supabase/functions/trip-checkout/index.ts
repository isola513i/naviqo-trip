// Naviqo Plus / Pro checkout. Creates a Stripe Checkout Session server-side; the price is fixed here,
// never taken from the browser. Off (answers enabled:false) until STRIPE_SECRET_KEY is set.
// Only a test key is accepted unless STRIPE_LIVE_ENABLED is "yes".
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const SITE = "https://www.naviqotrip.com";
const SITES = [SITE, "https://naviqotrip.com", "https://naviqo-trip.vercel.app"];
const PRICES: Record<string, { thb: number; th: string; en: string }> = {
  plus: { thb: 99, th: "Naviqo Plus · แพลนเที่ยวไฟล์ PDF (1 ทริป)", en: "Naviqo Plus · PDF trip plan (1 trip)" },
  pro: { thb: 129, th: "Naviqo Pro · เว็บแพลนส่วนตัว (1 ทริป)", en: "Naviqo Pro · Private interactive plan site (1 trip)" },
};
const THEMES = ["pdf-minimal", "pdf-ocean", "pdf-vintage", "web-sky", "web-night", "web-pastel"];

function cors(req: Request) {
  const o = req.headers.get("origin") ?? "";
  const allow = SITES.includes(o) || /^https:\/\/naviqo-trip-[a-z0-9-]+\.vercel\.app$/.test(o) ? o : SITE;
  return { "Access-Control-Allow-Origin": allow, "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Vary": "Origin", "Content-Type": "application/json" };
}

function mode() {
  const key = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
  const test = /^(sk|rk)_test_/.test(key);
  const live = /^(sk|rk)_live_/.test(key) && Deno.env.get("STRIPE_LIVE_ENABLED") === "yes";
  return { key, enabled: test || live, test };
}

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const date = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);

async function stripe(path: string, key: string, form: Record<string, string>, idem: string) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": idem },
    body: new URLSearchParams(form),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message ?? `stripe ${r.status}`);
  return j;
}

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: h });
  const m = mode();
  if (req.method === "GET") return new Response(JSON.stringify({ enabled: m.enabled, test: m.test }), { headers: h });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "method" }), { status: 405, headers: h });
  if (!m.enabled) return new Response(JSON.stringify({ enabled: false }), { status: 503, headers: h });

  const raw = await req.text();
  if (raw.length > 20000) return new Response(JSON.stringify({ error: "too large" }), { status: 413, headers: h });
  let b: Record<string, any>;
  try { b = JSON.parse(raw); } catch { return new Response(JSON.stringify({ error: "bad json" }), { status: 400, headers: h }); }

  const tier = b.tier === "plus" || b.tier === "pro" ? b.tier : null;
  const email = str(b.email, 200);
  const name = str(b.name, 120);
  const destination = str(b.destination, 200);
  const lang = b.lang === "en" ? "en" : "th";
  if (!tier || !name || !destination || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return new Response(JSON.stringify({ error: "invalid" }), { status: 400, headers: h });
  }
  const answers = b.answers && typeof b.answers === "object" && !Array.isArray(b.answers) ? b.answers : {};
  if (JSON.stringify(answers).length > 12000) return new Response(JSON.stringify({ error: "too large" }), { status: 413, headers: h });

  const { data: pr, error: e1 } = await db.from("trip_premium_requests").insert({
    tier, theme: THEMES.includes(b.theme) ? b.theme : null, name, email, destination,
    start_date: date(b.start_date), end_date: date(b.end_date), people: str(b.people, 60), travel_with: str(b.travel_with, 60),
    lang, answers, status: "checkout",
    utm_source: str(b.utm_source, 100) || null, utm_medium: str(b.utm_medium, 100) || null,
    utm_campaign: str(b.utm_campaign, 100) || null, utm_content: str(b.utm_content, 100) || null, referrer: str(b.referrer, 300) || null,
  }).select("id").single();
  if (e1 || !pr) {
    const limited = /rate limit/.test(e1?.message ?? "");
    return new Response(JSON.stringify({ error: limited ? "rate_limited" : "save_failed" }), { status: limited ? 429 : 400, headers: h });
  }

  const price = PRICES[tier];
  const origin = req.headers.get("origin") ?? "";
  const base = SITES.includes(origin) ? origin : SITE;
  const { data: order, error: e2 } = await db.from("trip_orders").insert({
    premium_request_id: pr.id, tier, amount_thb: price.thb, email,
  }).select("id").single();
  if (e2 || !order) return new Response(JSON.stringify({ error: "save_failed" }), { status: 500, headers: h });

  try {
    const s = await stripe("checkout/sessions", m.key, {
      mode: "payment",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "thb",
      "line_items[0][price_data][unit_amount]": String(price.thb * 100),
      "line_items[0][price_data][product_data][name]": lang === "en" ? price.en : price.th,
      "payment_method_types[0]": "card",
      "payment_method_types[1]": "promptpay",
      "adaptive_pricing[enabled]": "false",
      customer_email: email,
      client_reference_id: order.id,
      "metadata[order_id]": order.id,
      "metadata[premium_request_id]": pr.id,
      "metadata[tier]": tier,
      "payment_intent_data[metadata][order_id]": order.id,
      locale: lang === "en" ? "en" : "th",
      success_url: `${base}/paid?tier=${tier}&session_id={CHECKOUT_SESSION_ID}${lang === "en" ? "&lang=en" : ""}`,
      cancel_url: `${base}/premium?tier=${tier}&canceled=1${lang === "en" ? "&lang=en" : ""}`,
      expires_at: String(Math.floor(Date.now() / 1000) + 60 * 60),
    }, `naviqo-order-${order.id}`);
    await db.from("trip_orders").update({ stripe_checkout_session_id: s.id, updated_at: new Date().toISOString() }).eq("id", order.id);
    return new Response(JSON.stringify({ url: s.url, test: m.test }), { headers: h });
  } catch (err) {
    console.error("trip-checkout", String(err).slice(0, 300));
    await db.from("trip_orders").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", order.id);
    return new Response(JSON.stringify({ error: "stripe_failed" }), { status: 502, headers: h });
  }
});
