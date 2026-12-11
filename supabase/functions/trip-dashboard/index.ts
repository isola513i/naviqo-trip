// Naviqo smoke-test dashboard API. Only answers when the owner's DASHBOARD_PASSWORD is sent.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const ORIGINS = ["https://www.naviqotrip.com", "https://naviqotrip.com", "https://naviqo-trip.vercel.app"];

function cors(req: Request) {
  const o = req.headers.get("origin") ?? "";
  const allow = ORIGINS.includes(o) || /^https:\/\/naviqo-trip-[a-z0-9-]+\.vercel\.app$/.test(o) ? o : ORIGINS[0];
  return { "Access-Control-Allow-Origin": allow, "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin", "Content-Type": "application/json" };
}

async function same(a: string, b: string) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest("SHA-256", enc.encode(s))));
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let d = 0; for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i];
  return d === 0;
}

async function hash(s: string) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

function bump(m: Record<string, number>, k: unknown) { const key = String(k ?? "—") || "—"; m[key] = (m[key] ?? 0) + 1; }
function top(m: Record<string, number>, n = 10) { return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n); }
function bkkDay(iso: string) { return new Date(new Date(iso).getTime() + 7 * 3600000).toISOString().slice(0, 10); }

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: h });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "method" }), { status: 405, headers: h });
  const secret = Deno.env.get("DASHBOARD_PASSWORD");
  let body: Record<string, any> = {};
  const raw = await req.text();
  if (raw.length > 4000) return new Response(JSON.stringify({ error: "too large" }), { status: 413, headers: h });
  try { body = JSON.parse(raw); } catch { /* ignore */ }

  // Brute-force lockout: 5 failed tries in 15 minutes from one address locks it for 15 minutes.
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const ipHash = await hash(ip + "|naviqo-dash");
  const window = new Date(Date.now() - 15 * 60000).toISOString();
  const { count: fails } = await db.from("trip_dashboard_attempts").select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash).eq("ok", false).gte("created_at", window);
  if ((fails ?? 0) >= 5) {
    return new Response(JSON.stringify({ error: "locked", retryAfterMin: 15 }), { status: 429, headers: { ...h, "Retry-After": "900" } });
  }
  const pw = String(body.password ?? "").slice(0, 200);
  if (!secret || !(await same(pw, secret))) {
    await db.from("trip_dashboard_attempts").insert({ ip_hash: ipHash, ok: false });
    await new Promise((r) => setTimeout(r, 1200));
    return new Response(JSON.stringify({ error: secret ? "wrong password" : "dashboard password not set", left: Math.max(0, 4 - (fails ?? 0)) }), { status: 401, headers: h });
  }
  if (body.action === "login") await db.from("trip_dashboard_attempts").insert({ ip_hash: ipHash, ok: true });
  // Keep the attempts table small.
  if (Math.random() < 0.05) await db.from("trip_dashboard_attempts").delete().lt("created_at", new Date(Date.now() - 7 * 86400000).toISOString());

  if (body.action === "retry" && /^[0-9a-f-]{36}$/i.test(String(body.id ?? ""))) {
    const { data } = await db.from("trip_plan_requests").update({ status: "new", error: null })
      .eq("id", body.id).in("status", ["failed", "skipped"]).select("id");
    if (data?.length) {
      await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/trip-plan`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: body.id }),
      }).catch(() => {});
    }
    return new Response(JSON.stringify({ ok: !!data?.length }), { headers: h });
  }

  const since = new Date(Date.now() - 90 * 86400000).toISOString();
  const [{ data: reqs }, { data: views }, { data: prem }, { data: wait }, { data: evs }] = await Promise.all([
    db.from("trip_plan_requests").select("id,created_at,name,email,destination,start_date,days,people,travel_with,budget,style,needs,end_date,stay,transport,details,status,error,sent_at,lang")
      .gte("created_at", since).order("created_at", { ascending: false }).limit(5000),
    db.from("trip_page_views").select("created_at,lang,referrer,utm_source,visitor,path").gte("created_at", since).limit(50000),
    db.from("trip_premium_requests").select("id,created_at,tier,theme,name,email,destination,start_date,end_date,people,travel_with,lang,answers,status")
      .gte("created_at", since).order("created_at", { ascending: false }).limit(5000),
    db.from("trip_premium_waitlist").select("created_at,email,tier,lang").order("created_at", { ascending: false }).limit(5000),
    db.from("trip_events").select("created_at,event,visitor,step,tier").gte("created_at", since).order("created_at").limit(100000),
  ]);
  const R = reqs ?? [], V = views ?? [], P = prem ?? [], W = wait ?? [], E = evs ?? [];
  // Funnel: unique visitors per step, counted only since the first tracked event so older page views don't dilute it.
  const fSince = E[0]?.created_at ?? null;
  const uniq = (rows: Record<string, any>[]) => new Set(rows.map((x) => x.visitor).filter(Boolean)).size;
  const after = fSince ? V.filter((v) => v.created_at >= fSince) : [];
  const ev = (name: string, f: (x: Record<string, any>) => boolean = () => true) => uniq(E.filter((x) => x.event === name && f(x)));
  const sampleTiers: Record<string, number> = {};
  for (const t of ["free", "plus", "pro"]) sampleTiers[t] = ev("sample_trip_view", (x) => x.tier === t);
  const flow = {
    since: fSince,
    home: uniq(after.filter((v) => ["/", "/index", "/index.html"].includes(v.path))),
    sample: ev("sample_trip_view"), sampleTiers, cta: ev("free_cta_clicked"),
    started: ev("trip_form_started"), step1: ev("trip_step_completed", (x) => x.step === 1),
    step2: ev("trip_step_completed", (x) => x.step === 2), step3: ev("trip_step_completed", (x) => x.step === 3),
    submitted: ev("trip_submitted"),
    premium: uniq(after.filter((v) => ["/premium", "/premium.html"].includes(v.path))), waitlist: ev("premium_waitlist_joined"),
  };
  const tiers: Record<string, number> = {}, themes: Record<string, number> = {}, premDest: Record<string, number> = {};
  for (const p of P) { bump(tiers, p.tier); bump(themes, p.theme); bump(premDest, String(p.destination).trim().toLowerCase()); }
  const byDay: Record<string, { req: number; views: number; visitors: Set<string> }> = {};
  const day = (d: string) => (byDay[d] ??= { req: 0, views: 0, visitors: new Set() });
  const dest: Record<string, number> = {}, style: Record<string, number> = {}, withWho: Record<string, number> = {},
    budget: Record<string, number> = {}, lang: Record<string, number> = {}, status: Record<string, number> = {},
    days: Record<string, number> = {}, needs: Record<string, number> = {}, source: Record<string, number> = {};
  for (const r of R) {
    day(bkkDay(r.created_at)).req++;
    bump(dest, String(r.destination).trim().toLowerCase()); for (const st of String(r.style ?? "").split(",").map((x) => x.trim()).filter(Boolean)) bump(style, st); bump(withWho, r.travel_with);
    for (const nd of String(r.needs ?? "").split(",").map((x) => x.trim()).filter(Boolean)) bump(needs, nd);
    bump(budget, r.budget); bump(lang, r.lang); bump(status, r.status); bump(days, r.days);
  }
  const visitors = new Set<string>();
  for (const v of V) {
    const d = day(bkkDay(v.created_at)); d.views++; if (v.visitor) { d.visitors.add(v.visitor); visitors.add(v.visitor); }
    let src = v.utm_source || "";
    if (!src && v.referrer) { try { src = new URL(v.referrer).hostname.replace(/^www\./, ""); } catch { src = ""; } }
    bump(source, src || "direct");
  }
  const series = Object.entries(byDay).sort(([a], [b]) => a.localeCompare(b))
    .map(([d, x]) => ({ day: d, requests: x.req, views: x.views, visitors: x.visitors.size }));
  return new Response(JSON.stringify({
    totals: { requests: R.length, views: V.length, visitors: visitors.size,
      emails: new Set(R.map((r) => String(r.email).toLowerCase())).size,
      premium: P.length, plus: tiers.plus ?? 0, pro: tiers.pro ?? 0,
      premiumEmails: new Set(P.map((p) => String(p.email).toLowerCase())).size,
      paid: P.filter((p) => p.status === "paid").length },
    premium: { tiers: top(tiers), themes: top(themes), destinations: top(premDest, 10), recent: P.slice(0, 100) },
    flow,
    waitlist: { total: W.length, plus: W.filter((w) => w.tier === "plus").length, pro: W.filter((w) => w.tier === "pro").length,
      emails: new Set(W.map((w) => String(w.email).toLowerCase())).size, recent: W.slice(0, 100) },
    series, destinations: top(dest, 12), styles: top(style), travelWith: top(withWho), budgets: top(budget),
    lengths: top(days), needs: top(needs, 12), langs: top(lang), statuses: top(status), sources: top(source, 8),
    recent: R.slice(0, 100),
  }), { headers: h });
});
