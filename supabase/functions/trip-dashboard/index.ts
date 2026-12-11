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
function addDays(k: string, n: number) { const d = new Date(k + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

// ---- Destinations: the customer's own words stay in the row; here they are grouped into one city and one country.
// [country (Thai), country (English), [[city (Thai), city (English)], ...]] — the same list as the form's autocomplete.
const PLACES: [string, string, [string, string][]][] = [["ไทย", "Thailand", [["กรุงเทพฯ", "Bangkok"], ["เชียงใหม่", "Chiang Mai"], ["ภูเก็ต", "Phuket"], ["กระบี่", "Krabi"], ["พัทยา", "Pattaya"], ["หัวหิน", "Hua Hin"], ["เชียงราย", "Chiang Rai"], ["เกาะสมุย", "Koh Samui"], ["น่าน", "Nan"], ["เขาใหญ่", "Khao Yai"]]], ["ญี่ปุ่น", "Japan", [["โตเกียว", "Tokyo"], ["โอซาก้า", "Osaka"], ["เกียวโต", "Kyoto"], ["ฮอกไกโด", "Hokkaido"], ["ฟุกุโอกะ", "Fukuoka"], ["โอกินาวา", "Okinawa"], ["นาโกย่า", "Nagoya"]]], ["เกาหลีใต้", "South Korea", [["โซล", "Seoul"], ["ปูซาน", "Busan"], ["เชจู", "Jeju"]]], ["ไต้หวัน", "Taiwan", [["ไทเป", "Taipei"], ["ไถจง", "Taichung"], ["เกาสง", "Kaohsiung"]]], ["จีน", "China", [["เซี่ยงไฮ้", "Shanghai"], ["ปักกิ่ง", "Beijing"], ["ฉงชิ่ง", "Chongqing"], ["เฉิงตู", "Chengdu"], ["คุนหมิง", "Kunming"]]], ["ฮ่องกง", "Hong Kong", [["ฮ่องกง", "Hong Kong"], ["มาเก๊า", "Macau"]]], ["เวียดนาม", "Vietnam", [["ดานัง", "Da Nang"], ["ฮอยอัน", "Hoi An"], ["ฮานอย", "Hanoi"], ["ซาปา", "Sa Pa"], ["โฮจิมินห์", "Ho Chi Minh City"], ["ฟู้โกว๊ก", "Phu Quoc"]]], ["สิงคโปร์", "Singapore", [["สิงคโปร์", "Singapore"]]], ["มาเลเซีย", "Malaysia", [["กัวลาลัมเปอร์", "Kuala Lumpur"], ["ปีนัง", "Penang"], ["ลังกาวี", "Langkawi"]]], ["อินโดนีเซีย", "Indonesia", [["บาหลี", "Bali"], ["จาการ์ตา", "Jakarta"]]], ["ลาว", "Laos", [["หลวงพระบาง", "Luang Prabang"], ["วังเวียง", "Vang Vieng"], ["เวียงจันทน์", "Vientiane"]]], ["ฝรั่งเศส", "France", [["ปารีส", "Paris"], ["นีซ", "Nice"]]], ["อิตาลี", "Italy", [["โรม", "Rome"], ["มิลาน", "Milan"], ["เวนิส", "Venice"], ["ฟลอเรนซ์", "Florence"]]], ["สวิตเซอร์แลนด์", "Switzerland", [["ซูริก", "Zurich"], ["อินเทอร์ลาเคน", "Interlaken"], ["ลูเซิร์น", "Lucerne"]]], ["อังกฤษ", "United Kingdom", [["ลอนดอน", "London"], ["เอดินบะระ", "Edinburgh"]]], ["ออสเตรเลีย", "Australia", [["ซิดนีย์", "Sydney"], ["เมลเบิร์น", "Melbourne"]]], ["สหรัฐอเมริกา", "United States", [["นิวยอร์ก", "New York"], ["ลอสแอนเจลิส", "Los Angeles"], ["ซานฟรานซิสโก", "San Francisco"]]]];
const EXTRA: Record<string, string> = { // more spellings -> Thai name in PLACES
  "bkk": "กรุงเทพฯ", "กรุงเทพ": "กรุงเทพฯ", "กรุงเทพมหานคร": "กรุงเทพฯ", "กทม": "กรุงเทพฯ", "chiangmai": "เชียงใหม่",
  "samui": "เกาะสมุย", "kohsamui": "เกาะสมุย", "สมุย": "เกาะสมุย", "huahin": "หัวหิน", "khaoyai": "เขาใหญ่",
  "korea": "เกาหลีใต้", "เกาหลี": "เกาหลีใต้", "southkorea": "เกาหลีใต้", "jeju": "เชจู", "jejuisland": "เชจู", "เกาะเชจู": "เชจู",
  "hongkong": "ฮ่องกง", "hk": "ฮ่องกง", "macao": "มาเก๊า", "danang": "ดานัง", "hoian": "ฮอยอัน", "sapa": "ซาปา",
  "hochiminh": "โฮจิมินห์", "hochiminhcity": "โฮจิมินห์", "hcmc": "โฮจิมินห์", "saigon": "โฮจิมินห์", "ไซ่ง่อน": "โฮจิมินห์",
  "phuquoc": "ฟู้โกว๊ก", "kl": "กัวลาลัมเปอร์", "kualalumpur": "กัวลาลัมเปอร์", "luangprabang": "หลวงพระบาง", "vangvieng": "วังเวียง",
  "usa": "สหรัฐอเมริกา", "us": "สหรัฐอเมริกา", "america": "สหรัฐอเมริกา", "อเมริกา": "สหรัฐอเมริกา", "unitedstates": "สหรัฐอเมริกา",
  "uk": "อังกฤษ", "england": "อังกฤษ", "unitedkingdom": "อังกฤษ", "สหราชอาณาจักร": "อังกฤษ", "newyork": "นิวยอร์ก", "nyc": "นิวยอร์ก",
  "la": "ลอสแอนเจลิส", "losangeles": "ลอสแอนเจลิส", "sanfrancisco": "ซานฟรานซิสโก", "sf": "ซานฟรานซิสโก",
  "โอซากะ": "โอซาก้า", "ฮอกไกโด": "ฮอกไกโด", "sapporo": "ฮอกไกโด", "ซัปโปโร": "ฮอกไกโด",
  "ไทเปย์": "ไทเป", "chiangrai": "เชียงราย",
};
const norm = (s: string) => s.toLowerCase().normalize("NFC").replace(/[\s.,'’\-_/()]+/g, "").replace(/ฯ/g, "");
const CITY: Record<string, [string, string]> = {}, COUNTRY: Record<string, string> = {};
for (const [cTh, cEn, cities] of PLACES) {
  COUNTRY[norm(cTh)] = cTh; COUNTRY[norm(cEn)] = cTh;
  for (const [th, en] of cities) { CITY[norm(th)] = [th, cTh]; CITY[norm(en)] = [th, cTh]; }
}
for (const [k, th] of Object.entries(EXTRA)) {
  const n = norm(k), c = Object.values(CITY).find((x) => x[0] === th);
  if (c) CITY[n] = c; else if (Object.values(COUNTRY).includes(th)) COUNTRY[n] = th;
}
const CITY_KEYS = Object.keys(CITY).filter((k) => k.length >= 3).sort((a, b) => b.length - a.length);
const COUNTRY_KEYS = Object.keys(COUNTRY).filter((k) => k.length >= 3).sort((a, b) => b.length - a.length);
const UNKNOWN = "ไม่ระบุประเทศ";
function place(raw: unknown): { city: string; country: string } {
  const text = String(raw ?? "").trim();
  if (!text) return { city: "—", country: UNKNOWN };
  const parts = text.split(/[,/|·]+/).map(norm).filter(Boolean);
  let city: [string, string] | undefined, country: string | undefined;
  for (const p of parts) { city ??= CITY[p]; if (COUNTRY[p]) country ??= COUNTRY[p]; }
  const all = norm(text);
  if (!city && !country) {
    const ck = CITY_KEYS.find((k) => all.includes(k)); if (ck) city = CITY[ck];
    const kk = COUNTRY_KEYS.find((k) => all.includes(k)); if (kk) country = COUNTRY[kk];
  }
  if (city) return { city: city[0], country: city[1] };
  if (country) return { city: country + " (ไม่ระบุเมือง)", country };
  const own = text.split(",")[0].trim().slice(0, 60);
  return { city: /^[a-z]/i.test(own) ? own.charAt(0).toUpperCase() + own.slice(1).toLowerCase() : own, country: UNKNOWN };
}
function groupPlaces(list: { destination?: unknown }[]) {
  const city: Record<string, number> = {}, country: Record<string, number> = {}, raw: Record<string, Set<string>> = {};
  for (const r of list) {
    const p = place(r.destination); bump(city, p.city); bump(country, p.country);
    (raw[p.city] ??= new Set()).add(String(r.destination ?? "").trim());
  }
  return {
    cities: top(city, 12).map(([k, n]) => [k, n, [...raw[k]].filter(Boolean).slice(0, 6)]),
    countries: top(country, 12),
  };
}

// ---- Where a visit or request came from: utm_source, else the site that linked to us, else "direct".
function host(ref: unknown) {
  if (!ref) return "";
  try { const h = new URL(String(ref)).hostname.replace(/^www\./, "").replace(/^(l|lm|m)\.facebook\.com$/, "facebook.com"); return /(^|\.)naviqotrip\.com$|vercel\.app$/.test(h) ? "" : h; } catch { return ""; }
}
const srcOf = (r: { utm_source?: string | null; referrer?: string | null }) => (r.utm_source || host(r.referrer) || "direct").toLowerCase();
const campOf = (r: { utm_source?: string | null; utm_medium?: string | null; utm_campaign?: string | null; utm_content?: string | null }) =>
  r.utm_campaign ? [r.utm_source || "?", r.utm_medium || "?", r.utm_campaign, r.utm_content || ""].join(" / ").replace(/ \/ $/, "") : "";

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

  const uuid = /^[0-9a-f-]{36}$/i;
  if (body.action === "retry" && uuid.test(String(body.id ?? ""))) {
    const { data } = await db.from("trip_plan_requests").update({ status: "new", error: null })
      .eq("id", body.id).in("status", ["failed", "skipped"]).select("id");
    if (data?.length) {
      await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/trip-plan`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: body.id }),
      }).catch(() => {});
    }
    return new Response(JSON.stringify({ ok: !!data?.length }), { headers: h });
  }
  // The owner marks a row as a test (or back to real). Only the flag changes; nothing is deleted.
  if (body.action === "mark" && uuid.test(String(body.id ?? "")) && (body.kind === "plan" || body.kind === "premium")) {
    const { data } = await db.from(body.kind === "plan" ? "trip_plan_requests" : "trip_premium_requests")
      .update({ is_test: body.test === true }).eq("id", body.id).select("id");
    return new Response(JSON.stringify({ ok: !!data?.length }), { headers: h });
  }

  const withTest = body.includeTest === true;
  const since = new Date(Date.now() - 90 * 86400000).toISOString();
  const [{ data: reqs }, { data: views }, { data: prem }, { data: wait }, { data: flow }] = await Promise.all([
    db.from("trip_plan_requests").select("id,created_at,name,email,destination,start_date,days,people,travel_with,budget,style,needs,end_date,stay,transport,details,status,error,sent_at,lang,is_test,utm_source,utm_medium,utm_campaign,utm_content,referrer")
      .gte("created_at", since).order("created_at", { ascending: false }).limit(5000),
    db.from("trip_page_views").select("created_at,lang,referrer,utm_source,utm_medium,utm_campaign,utm_content,visitor").gte("created_at", since).limit(50000),
    db.from("trip_premium_requests").select("id,created_at,tier,theme,name,email,destination,start_date,end_date,people,travel_with,lang,answers,status,is_test,utm_source,utm_campaign,referrer")
      .gte("created_at", since).order("created_at", { ascending: false }).limit(5000),
    db.from("trip_premium_waitlist").select("created_at,email,tier,lang").order("created_at", { ascending: false }).limit(5000),
    db.rpc("trip_funnel"), // counted in SQL so the API row cap can't truncate events
  ]);
  const allR = reqs ?? [], allP = prem ?? [];
  const R = withTest ? allR : allR.filter((r) => !r.is_test), V = views ?? [], P = withTest ? allP : allP.filter((p) => !p.is_test), W = wait ?? [];
  const tiers: Record<string, number> = {}, themes: Record<string, number> = {};
  for (const p of P) { bump(tiers, p.tier); bump(themes, p.theme); }
  const byDay: Record<string, { req: number; views: number; visitors: Set<string> }> = {};
  const day = (d: string) => (byDay[d] ??= { req: 0, views: 0, visitors: new Set() });
  const style: Record<string, number> = {}, withWho: Record<string, number> = {},
    budget: Record<string, number> = {}, lang: Record<string, number> = {}, status: Record<string, number> = {},
    days: Record<string, number> = {}, needs: Record<string, number> = {};
  // Per source: unique visitors, page views and requests; per campaign the same.
  const src: Record<string, { visitors: Set<string>; views: number; requests: number }> = {};
  const camp: Record<string, { visitors: Set<string>; views: number; requests: number }> = {};
  const S = (m: typeof src, k: string) => (m[k] ??= { visitors: new Set(), views: 0, requests: 0 });
  for (const r of R) {
    day(bkkDay(r.created_at)).req++;
    for (const st of String(r.style ?? "").split(",").map((x) => x.trim()).filter(Boolean)) bump(style, st); bump(withWho, r.travel_with);
    for (const nd of String(r.needs ?? "").split(",").map((x) => x.trim()).filter(Boolean)) bump(needs, nd);
    bump(budget, r.budget); bump(lang, r.lang); bump(status, r.status); bump(days, r.days);
    S(src, srcOf(r)).requests++; const c = campOf(r); if (c) S(camp, c).requests++;
  }
  // Unique visitors in the last 7 days and the 7 before, counted once each (not summed day by day).
  const today = bkkDay(new Date().toISOString()), from7 = addDays(today, -6), from14 = addDays(today, -13);
  const visitors = new Set<string>(), v7 = new Set<string>(), v7p = new Set<string>();
  for (const v of V) {
    const k = bkkDay(v.created_at), d = day(k); d.views++;
    if (v.visitor) {
      d.visitors.add(v.visitor); visitors.add(v.visitor);
      if (k >= from7) v7.add(v.visitor); else if (k >= from14) v7p.add(v.visitor);
    }
    const s = S(src, srcOf(v)); s.views++; if (v.visitor) s.visitors.add(v.visitor);
    const c = campOf(v); if (c) { const x = S(camp, c); x.views++; if (v.visitor) x.visitors.add(v.visitor); }
  }
  const table = (m: typeof src, n: number) => Object.entries(m)
    .map(([k, x]) => ({ key: k, visitors: x.visitors.size, views: x.views, requests: x.requests }))
    .sort((a, b) => b.visitors - a.visitors || b.requests - a.requests).slice(0, n);
  const series = Object.entries(byDay).sort(([a], [b]) => a.localeCompare(b))
    .map(([d, x]) => ({ day: d, requests: x.req, views: x.views, visitors: x.visitors.size }));
  const places = groupPlaces(R), premPlaces = groupPlaces(P);
  const tagged = R.filter((r) => r.utm_source || r.referrer).length;
  return new Response(JSON.stringify({
    includeTest: withTest,
    testCounts: { requests: allR.filter((r) => r.is_test).length, premium: allP.filter((p) => p.is_test).length },
    totals: { requests: R.length, views: V.length, visitors: visitors.size, visitors7: v7.size, visitors7prev: v7p.size,
      emails: new Set(R.map((r) => String(r.email).toLowerCase())).size,
      premium: P.length, plus: tiers.plus ?? 0, pro: tiers.pro ?? 0,
      premiumEmails: new Set(P.map((p) => String(p.email).toLowerCase())).size,
      paid: P.filter((p) => p.status === "paid").length },
    premium: { tiers: top(tiers), themes: top(themes), destinations: premPlaces.cities, countries: premPlaces.countries, recent: P.slice(0, 100) },
    flow,
    waitlist: { total: W.length, plus: W.filter((w) => w.tier === "plus").length, pro: W.filter((w) => w.tier === "pro").length,
      emails: new Set(W.map((w) => String(w.email).toLowerCase())).size, recent: W.slice(0, 100) },
    series, destinations: places.cities, countries: places.countries, styles: top(style), travelWith: top(withWho), budgets: top(budget),
    lengths: top(days), needs: top(needs, 12), langs: top(lang), statuses: top(status),
    sources: table(src, 12), campaigns: table(camp, 12), requestsWithSource: tagged,
    recent: R.slice(0, 100),
  }), { headers: h });
});
