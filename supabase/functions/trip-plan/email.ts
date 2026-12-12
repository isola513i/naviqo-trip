// Naviqo: the free-plan email. Light by default, its own dark palette where the mail app supports
// prefers-color-scheme (Apple Mail, iOS Mail, Outlook), and safe under Gmail's automatic dark mode.
// Every link goes through `link(action)`, which the caller points at the click logger (/go on the site).

type Row = Record<string, any>;

export function esc(s: unknown) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

// Thai has no spaces between words, and some mail apps (Gmail on iPhone) break a Thai line in the
// middle of a word. We find the word boundaries ourselves (ICU word segmenter plus a short list of
// loanwords ICU splits wrongly, e.g. "ทริป"), put a zero-width space at each one so apps break only
// there, and in headings and short labels also keep each Thai word in a no-wrap span.
const ZW = "&#8203;"; // zero-width space, as an entity so it is visible in the source
const THAI = /[฀-๿]/;
const NO_START = /^[ะ-ฺๅ-๎]/; // vowels, tone marks and ๆ that cannot start a line
const NO_END = /[เ-ไ]$/; // เ แ โ ใ ไ are written before their consonant
const KEEP = ["ทริป", "แพลน", "เช็ก", "เช็ค", "แชร์", "ลิงก์", "คาเฟ่", "อีเมล", "เว็บ", "สแปม", "ทิป", "คลิก", "ช้อปปิ้ง", "ช้อป", "ทัวร์", "รีสอร์ท", "โฮสเทล", "แกร็บ", "ฟีดแบ็ก", "โปรโมชั่น", "ไลฟ์", "ไนท์", "มาร์เก็ต", "สตรีท", "ฟู้ด", "อาร์ต", "แลนด์มาร์ก", "ซีฟู้ด", "บุฟเฟ่ต์", "เดย์ทริป", "สนามบิน", "ระหว่าง", "ไอเดีย", "ฮอปปิ้ง", "ช็อปปิ้ง", "นิมมานเหมินท์", "เมนู", "สไตล์", "วิว", "แกลเลอรี", "บาซาร์", "แท็กซี่", "ไกด์", "โฮมสเตย์", "แพ็กเกจ", "เช็กอิน", "เช็กเอาต์", "เช็คอิน", "เช็คเอาท์", "ไฮไลต์", "ซันเซ็ต", "ซันไรส์", "แคมปิ้ง", "ฟาร์ม", "พาร์ค", "โลเคชั่น", "มิวเซียม", "ทิปส์", "สตูดิโอ", "ไอศกรีม", "เบเกอรี่", "บาร์", "ร็อก", "แจ๊ส",
  // common compounds that read as one word, so a line never splits them
  "เดินทาง", "สถานที่", "เครื่องบิน", "รายละเอียด", "ที่พัก", "กลางวัน", "ร้านอาหาร", "ของฝาก", "เครื่องดื่ม", "รับประทาน", "ตัวเมือง", "ใกล้เคียง", "เริ่มต้น", "แม่น้ำ", "งบประมาณ", "ประมาณการ", "ค่าใช้จ่าย", "ช่วงเวลา", "ตลาดนัด", "พื้นเมือง", "สถานีขนส่ง", "อาหารเช้า", "อาหารเย็น", "แค่ไหน", "จดหมาย", "แต่ละ", "เวลาเดินทาง", "พยากรณ์อากาศ", "บรรยากาศ", "ธรรมชาติ", "มอเตอร์ไซค์", "รถยนต์", "รถเช่า", "มือถือ", "เส้นทาง", "ตรวจสอบ", "รายวัน", "ส่วนตัว", "ต่อไป", "รายชื่อ", "เปิดปิด", "เพิ่มเติม", "เร่งด่วน", "ส่วนหนึ่ง", "ปรับเปลี่ยน", "สะดวกสบาย", "ตรงใจ"];
const SEG = (Intl as any).Segmenter ? new (Intl as any).Segmenter("th", { granularity: "word" }) : null;
const WORDCH = /[\p{L}\p{M}\p{N}]/u;

export function splitWords(raw: string): string[] {
  raw = raw.replace(/ (?=ๆ)/g, "\u00A0"); // never start a line with ๆ
  if (!SEG || !THAI.test(raw)) return [raw];
  const cuts = new Set<number>();
  let pos = 0;
  for (const g of SEG.segment(raw) as Iterable<{ segment: string }>) { pos += g.segment.length; cuts.add(pos); }
  cuts.delete(raw.length);
  for (const w of KEEP) for (let i = raw.indexOf(w); i >= 0; i = raw.indexOf(w, i + 1)) for (let k = i + 1; k < i + w.length; k++) cuts.delete(k);
  const words: string[] = [];
  let start = 0;
  for (const c of [...cuts].sort((a, b) => a - b)) {
    const prev = raw[c - 1], next = raw[c];
    if (!WORDCH.test(prev) || !WORDCH.test(next)) continue; // spaces already allow a break; punctuation stays attached
    if (!THAI.test(prev) && !THAI.test(next)) continue;
    if (NO_START.test(next) || NO_END.test(prev)) continue;
    words.push(raw.slice(start, c)); start = c;
  }
  words.push(raw.slice(start));
  // A lone consonant (with only marks, no vowel) is never a word on its own, e.g. "ชิ|ค": join it to the word before.
  for (let i = words.length - 1; i > 0; i--) if (/^[\u0E01-\u0E2E][\u0E47-\u0E4E]*$/.test(words[i])) words.splice(i - 1, 2, words[i - 1] + words[i]);
  return words;
}
// Each Thai word of 4+ characters is wrapped in a no-wrap span: mail apps break Thai lines with their
// own dictionary (and Gmail on iPhone sometimes mid-word), so the spans and zero-width spaces are what
// make the break points ours on every app.
const NW = (w: string) => `<span style="white-space:nowrap">${esc(w).replace("\u0000", "")}</span>`;
function joinWords(words: string[]) {
  return words
    .map((w) => w.split(/(\s+)/).map((x) => (!x || /\s/.test(x) || !THAI.test(x) || x.length < 4 ? esc(x) : NW(x))).join(""))
    .join(ZW)
    .replace(/\u00A0/g, "&nbsp;");
}
/** Body text: escaped, Thai words kept whole, line breaks only between words. */
export function tt(s: unknown) { return joinWords(splitWords(String(s ?? ""))); }
/** Headings and short labels: as tt(), and the last two Thai words stay together, so a heading
 *  never ends with one short word on its own line. */
export function h(s: unknown) {
  const words = splitWords(String(s ?? ""));
  if (words.length > 2 && THAI.test(words[words.length - 1]) && !/\s/.test(words[words.length - 1]) && !/\s$/.test(words[words.length - 2])) {
    const tail = words.pop()!;
    const m = words.pop()!.match(/^([\s\S]*\s)?(\S+)$/)!;
    if (m[1]) words.push(m[1].trimEnd() + " ");
    words.push(m[2] + "\u0000" + tail);
  }
  return joinWords(words).replace(/\u0000/g, "").replace(/&#8203;(?= )|(?<= )&#8203;/g, "");
}

const F = "-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans Thai','Sukhumvit Set',Tahoma,sans-serif";

// Light palette (inline) and dark palette (in <style>, applied by class).
const L = { bg: "#eef3f9", card: "#ffffff", ink: "#0f2240", body: "#33445c", mute: "#66788f", line: "#e3ebf5", soft: "#f3f7fc", acc: "#1f6fe0", accSoft: "#e8f1ff", accLine: "#bcd5fb" };

export const STYLE = `
:root{color-scheme:light dark;supported-color-schemes:light dark}
body,table,td,div,span,a{font-family:${F};word-break:keep-all}
a{text-decoration:none}
@media (max-width:520px){.px{padding-left:18px!important;padding-right:18px!important}.h1{font-size:22px!important}}
@media (prefers-color-scheme:dark){
 .bg{background:#0b1220!important}
 .card{background:#111a2c!important}
 .ink{color:#eef3fb!important}
 .tx{color:#c9d5e6!important}
 .mute{color:#93a4bc!important}
 .soft{background:#17233a!important}
 .line{border-color:#22304a!important}
 .acc{color:#6fb1ff!important}
 .accbg{background:#2b7cf0!important}
 .accsoft{background:#132743!important;border-color:#24406b!important}
 .chip{background:#1b2a44!important;color:#c9d5e6!important}
 .obtn{border-color:#2f4466!important;color:#c9d5e6!important}
 .logo-l{display:none!important}
 .logo-d{display:block!important}
}
[data-ogsc] .logo-l{display:none!important}
[data-ogsc] .logo-d{display:block!important}
[data-ogsc] .ink{color:#eef3fb!important}
[data-ogsc] .tx{color:#c9d5e6!important}
[data-ogsc] .mute{color:#93a4bc!important}
[data-ogsc] .acc{color:#6fb1ff!important}
u + .body .gm-s{background:#000;mix-blend-mode:screen;display:inline-block}
u + .body .gm-d{background:#000;mix-blend-mode:difference;display:inline-block}
`;

// White text that stays white in Gmail's dark mode (Gmail otherwise darkens it on our blue buttons).
const keepWhite = (s: string) => `<span class="gm-s"><span class="gm-d">${s}</span></span>`;

function btn(href: string, label: string) {
  return `<a href="${href}" class="accbg" style="display:inline-block;background:${L.acc};color:#ffffff;font-weight:700;font-size:16px;line-height:1.2;padding:14px 26px;border-radius:12px;text-decoration:none">${keepWhite(h(label))}</a>`;
}
function obtn(href: string, label: string, cls = "") {
  return `<a href="${href}" class="obtn ${cls}" style="display:inline-block;border:1.5px solid ${L.line};color:${L.body};font-weight:600;font-size:14px;line-height:1.2;padding:10px 14px;border-radius:999px;text-decoration:none;margin:0 6px 8px 0">${h(label)}</a>`;
}

const TXT = {
  th: {
    sub: (d: string) => `แพลนเที่ยว${d}ของคุณพร้อมแล้ว`,
    pre: (days: string) => `แพลนรายวัน${days ? " " + days : ""} พร้อมงบต่อคนและทิปก่อนเดินทาง`,
    badge: "แพลนฟรี",
    hi: (n: string) => `สวัสดีคุณ${n}`,
    ready: "แพลนเที่ยวของคุณพร้อมแล้ว จัดตามรายละเอียดที่คุณส่งมา",
    people: (p: string) => `${p} คน`,
    budgetChip: (b: string) => `งบ ~${b}/คน`,
    day: (i: number) => `วันที่ ${i}`,
    budget: "งบประมาณต่อคน", budgetNote: "ประมาณการ ไม่รวมตั๋วเครื่องบิน", total: "รวมต่อคน",
    tips: "ทิปก่อนเดินทาง",
    note: "ราคาและเวลาเปิดปิดเป็นการประมาณ ควรเช็กกับสถานที่อีกครั้งก่อนเดินทาง",
    fbQ: "แพลนนี้ตรงใจแค่ไหน", fbSub: "กดตอบได้ในคลิกเดียว ช่วยให้แพลนครั้งต่อไปดีขึ้น",
    fbGreat: "ตรงใจมาก", fbOk: "พอใช้ได้", fbBad: "ยังไม่ตรง",
    reply: "อยากให้ปรับตรงไหน ตอบกลับอีเมลนี้ได้เลย ทีมเราอ่านทุกฉบับ",
    proKicker: "Naviqo Pro · เร็ว ๆ นี้",
    proHead: "อยากให้ทริปนี้ใช้ง่ายขึ้นระหว่างเที่ยวไหม",
    proBody: "Pro เปลี่ยนแพลนนี้เป็นเว็บแพลนส่วนตัวที่เปิดบนมือถือได้ระหว่างทริป",
    proItems: ["แผนที่รายวัน พร้อมเวลาเดินทางระหว่างจุด", "พยากรณ์อากาศช่วงที่คุณไป", "แชร์ลิงก์ให้คนที่ไปด้วยดูแพลนเดียวกัน"],
    proPrice: "฿129 ต่อทริป จ่ายครั้งเดียว ไม่มีรายเดือน",
    proBtn: "ดูตัวอย่าง Pro",
    proSoft: "ยังไม่เปิดขาย ลงชื่อรอได้โดยไม่มีการเก็บเงิน ส่วนแพลนฟรีก็ขอใหม่ได้เรื่อย ๆ",
    another: "ขอแพลนทริปอื่นฟรี",
    follow: "ติดตามไอเดียเที่ยวจาก Naviqo",
    sig: "ทีม Naviqo",
    spam: "ถ้าอีเมลนี้อยู่ในจดหมายขยะ กด \"ไม่ใช่สแปม\" แพลนครั้งต่อไปจะได้เข้ากล่องจดหมายปกติ",
    why: "คุณได้รับอีเมลนี้เพราะขอแพลนเที่ยวที่ Naviqo เราส่งครั้งเดียวต่อคำขอ ไม่มีรายชื่อส่งข่าว",
  },
  en: {
    sub: (d: string) => `Your ${d} trip plan is ready`,
    pre: (days: string) => `Your day-by-day plan${days ? " for " + days : ""}, with a per-person budget and tips`,
    badge: "Free plan",
    hi: (n: string) => `Hi ${n}`,
    ready: "Your trip plan is ready, built from the details you sent.",
    people: (p: string) => `${p} ${p === "1" ? "person" : "people"}`,
    budgetChip: (b: string) => `~${b} per person`,
    day: (i: number) => `Day ${i}`,
    budget: "Budget per person", budgetNote: "Estimate, excluding flights", total: "Total per person",
    tips: "Tips before you go",
    note: "Prices and opening hours are estimates. Please double-check before you travel.",
    fbQ: "How well does this plan fit?", fbSub: "One click is enough, and it helps us make your next plan better.",
    fbGreat: "Spot on", fbOk: "It's okay", fbBad: "Not quite",
    reply: "Want anything changed? Just reply to this email. We read every reply.",
    proKicker: "Naviqo Pro · Coming soon",
    proHead: "Want this trip easier to use on the road?",
    proBody: "Pro turns this plan into your own web plan that works on your phone during the trip.",
    proItems: ["A map for each day, with travel time between stops", "Weather for your travel dates", "A link to share the same plan with your travel mates"],
    proPrice: "฿129 per trip, paid once, no subscription",
    proBtn: "See a Pro sample",
    proSoft: "Not on sale yet. You can join the list with no charge, and free plans stay free.",
    another: "Plan another trip for free",
    follow: "Follow Naviqo for trip ideas",
    sig: "The Naviqo team",
    spam: "If this landed in spam, mark it \"Not spam\" so your next plan arrives in your inbox.",
    why: "You got this email because you asked Naviqo for a trip plan. We send one email per request and keep no mailing list.",
  },
};

export type Action = "pro" | "another" | "fb_great" | "fb_ok" | "fb_bad" | "follow_fb" | "follow_ig" | "follow_tt";

/** Header: navy banner with the white logo in light mode; in dark mode (where the app tells the email)
 *  only the white logo on the dark card. Gmail never tells the email, so it keeps the banner. */
export const LOGO = "https://www.naviqotrip.com/assets/email-header.png";
export const LOGO_DARK = "https://www.naviqotrip.com/assets/email-logo-dark.png";

export function renderEmail(r: Row, p: Row, link: (a: Action) => string, opts: { logo?: string; logoDark?: string } = {}) {
  const th = r.lang !== "en";
  const T = th ? TXT.th : TXT.en;
  const badge = `<span class="accsoft acc" style="display:inline-block;background:${L.accSoft};border:1px solid ${L.accLine};color:${L.acc};font-weight:700;font-size:13px;line-height:1;padding:7px 11px;border-radius:999px;margin:0 6px 6px 0;white-space:nowrap">${h(T.badge)}</span>`;
  const chips = badge + [r.days, r.people ? T.people(String(r.people)) : "", p.budget_total ? T.budgetChip(String(p.budget_total)) : ""]
    .filter(Boolean)
    .map((c) => `<span class="chip" style="display:inline-block;background:${L.soft};color:${L.body};font-weight:600;font-size:13px;line-height:1;padding:8px 12px;border-radius:999px;margin:0 6px 6px 0;white-space:nowrap">${tt(c)}</span>`)
    .join("");

  const days = (p.days as Row[]).map((d, i) => `
<tr><td style="padding:26px 0 8px">
  <span class="accsoft acc" style="display:inline-block;background:${L.accSoft};border:1px solid ${L.accLine};color:${L.acc};font-weight:700;font-size:12px;line-height:1;padding:6px 10px;border-radius:999px">${h(T.day(i + 1))}</span>
  <div class="ink" style="font-weight:700;font-size:18px;line-height:1.4;color:${L.ink};margin-top:8px">${h(d.title || T.day(i + 1))}</div>
</td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${(d.items as Row[] || []).map((it) => `
  <tr>
    <td class="acc line" valign="top" width="58" style="width:58px;padding:11px 0;border-top:1px solid ${L.line};font-weight:700;font-size:15px;line-height:1.55;color:${L.acc};white-space:nowrap">${tt(it.time)}</td>
    <td class="tx line" valign="top" style="padding:11px 0;border-top:1px solid ${L.line};font-size:15px;line-height:1.6;color:${L.body}">${tt(it.text)}</td>
  </tr>`).join("")}
</table></td></tr>`).join("");

  const budgetRows = (p.budget as Row[] || []).map((b) => `
  <tr>
    <td class="tx" style="padding:6px 12px 6px 0;font-size:15px;line-height:1.5;color:${L.body}">${h(b.label)}</td>
    <td class="ink" align="right" valign="top" style="padding:6px 0;font-weight:600;font-size:15px;line-height:1.5;color:${L.ink};white-space:nowrap">${tt(b.amount)}</td>
  </tr>`).join("");
  const budget = budgetRows ? `
<tr><td style="padding-top:28px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="soft" style="background:${L.soft};border-radius:16px"><tr><td style="padding:18px 20px">
    <div class="ink" style="font-weight:700;font-size:17px;line-height:1.3;color:${L.ink}">${h(T.budget)}</div>
    <div class="mute" style="font-size:13px;line-height:1.5;color:${L.mute};margin:2px 0 8px">${tt(T.budgetNote)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${budgetRows}
      <tr>
        <td class="ink line" style="padding-top:12px;border-top:1px solid ${L.line};font-weight:700;font-size:16px;line-height:1.4;color:${L.ink}">${h(T.total)}</td>
        <td class="acc line" align="right" style="padding-top:12px;border-top:1px solid ${L.line};font-weight:800;font-size:20px;line-height:1.3;color:${L.acc};white-space:nowrap">${tt(p.budget_total)}</td>
      </tr>
    </table>
  </td></tr></table>
</td></tr>` : "";

  const tipsList = (p.tips as string[] || []).map((t) => `
  <tr>
    <td class="acc" valign="top" width="22" style="width:22px;padding:6px 0;font-weight:700;font-size:15px;line-height:1.6;color:${L.acc}">✓</td>
    <td class="tx" valign="top" style="padding:6px 0;font-size:15px;line-height:1.6;color:${L.body}">${tt(t)}</td>
  </tr>`).join("");
  const tips = tipsList ? `
<tr><td style="padding-top:28px">
  <div class="ink" style="font-weight:700;font-size:17px;line-height:1.3;color:${L.ink};margin-bottom:6px">${h(T.tips)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${tipsList}</table>
  <div class="mute" style="font-size:13px;line-height:1.5;color:${L.mute};margin-top:10px">${tt(T.note)}</div>
</td></tr>` : "";

  const pro = `
<tr><td style="padding-top:32px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="accsoft" style="background:${L.accSoft};border:1px solid ${L.accLine};border-radius:18px"><tr><td style="padding:22px 22px 20px">
    <div class="acc" style="font-weight:700;font-size:12px;line-height:1;color:${L.acc};letter-spacing:.02em">${h(T.proKicker)}</div>
    <div class="ink" style="font-weight:700;font-size:19px;line-height:1.4;color:${L.ink};margin-top:10px">${h(T.proHead)}</div>
    <div class="tx" style="font-size:15px;line-height:1.6;color:${L.body};margin-top:6px">${tt(T.proBody)}</div>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:10px">${T.proItems.map((x) => `
      <tr><td class="acc" valign="top" width="22" style="width:22px;padding:4px 0;font-weight:700;font-size:15px;line-height:1.55;color:${L.acc}">✓</td><td class="tx" style="padding:4px 0;font-size:15px;line-height:1.55;color:${L.body}">${h(x)}</td></tr>`).join("")}
    </table>
    <div class="ink" style="font-weight:600;font-size:14px;line-height:1.5;color:${L.ink};margin-top:12px">${h(T.proPrice)}</div>
    <div style="margin-top:16px">${btn(link("pro"), T.proBtn)}</div>
    <div class="mute" style="font-size:13px;line-height:1.5;color:${L.mute};margin-top:12px">${tt(T.proSoft)}</div>
  </td></tr></table>
</td></tr>`;

  const feedback = `
<tr><td style="padding-top:30px">
  <div class="ink" style="font-weight:700;font-size:17px;line-height:1.3;color:${L.ink}">${h(T.fbQ)}</div>
  <div class="mute" style="font-size:13px;line-height:1.5;color:${L.mute};margin:4px 0 12px">${tt(T.fbSub)}</div>
  <div>${obtn(link("fb_great"), "😍 " + T.fbGreat, "fbtn")}${obtn(link("fb_ok"), "🙂 " + T.fbOk, "fbtn")}${obtn(link("fb_bad"), "🤔 " + T.fbBad, "fbtn")}</div>
  <div class="tx" style="font-size:15px;line-height:1.6;color:${L.body};margin-top:10px">${tt(T.reply)}</div>
  <div class="tx" style="font-size:15px;line-height:1.6;color:${L.body};margin-top:14px">${h(T.sig)}</div>
</td></tr>`;

  const footer = `
<tr><td style="padding-top:26px"><div class="line" style="border-top:1px solid ${L.line};padding-top:22px">
  <a href="${link("another")}" class="acc" style="font-weight:700;font-size:15px;line-height:1.5;color:${L.acc};text-decoration:none">${h(T.another)} →</a>
  <div class="mute" style="font-size:13px;line-height:1.5;color:${L.mute};margin-top:14px">${h(T.follow)}:
    <a href="${link("follow_fb")}" class="acc" style="color:${L.acc};text-decoration:none;font-weight:600">Facebook</a> ·
    <a href="${link("follow_ig")}" class="acc" style="color:${L.acc};text-decoration:none;font-weight:600">Instagram</a> ·
    <a href="${link("follow_tt")}" class="acc" style="color:${L.acc};text-decoration:none;font-weight:600">TikTok</a></div>
  <div class="mute" style="font-size:12px;line-height:1.6;color:${L.mute};margin-top:14px">${tt(T.spam)}<br>${tt(T.why)}</div>
</div></td></tr>`;

  const html = `<!doctype html>
<html lang="${th ? "th" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<title>${esc(T.sub(r.destination))}</title><style>${STYLE}</style></head>
<body class="body bg" style="margin:0;padding:0;background:${L.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(T.pre(r.days || ""))}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="bg" style="background:${L.bg}"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="card" style="max-width:600px;background:${L.card};border-radius:22px">
<tr><td class="px" style="padding:24px 26px 30px;font-family:${F};word-break:keep-all">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td><img class="logo-l" src="${opts.logo ?? LOGO}" width="540" alt="Naviqo" style="display:block;width:100%;max-width:540px;height:auto;border:0;outline:none;text-decoration:none;border-radius:14px;color:#102444;font-weight:800;font-size:22px"><!--[if !mso]><!--><div class="logo-d" style="display:none;mso-hide:all"><img src="${opts.logoDark ?? LOGO_DARK}" width="125" height="45" alt="Naviqo" style="display:block;width:125px;height:45px;margin:4px 0 2px;border:0;outline:none;text-decoration:none;color:#ffffff;font-weight:800;font-size:22px"></div><!--<![endif]--></td></tr>
<tr><td class="tx" style="padding-top:26px;font-size:15px;line-height:1.6;color:${L.body}">${tt(T.hi(r.name))}<br>${tt(T.ready)}</td></tr>
<tr><td class="ink h1" style="padding-top:14px;font-weight:800;font-size:25px;line-height:1.35;color:${L.ink}">${h(p.title)}</td></tr>
<tr><td style="padding-top:12px">${chips}</td></tr>
<tr><td class="tx" style="padding-top:8px;font-size:15px;line-height:1.65;color:${L.body}">${tt(p.summary)}</td></tr>
${days}
${budget}
${tips}
${pro}
${feedback}
${footer}
</table>
</td></tr></table>
</td></tr></table>
</body></html>`;

  const text = [
    T.hi(r.name), T.ready, "", p.title, [r.days, r.people ? T.people(String(r.people)) : "", p.budget_total ? T.budgetChip(String(p.budget_total)) : ""].filter(Boolean).join(" · "), "", p.summary, "",
    ...(p.days as Row[]).flatMap((d, i) => [`${T.day(i + 1)}: ${d.title}`, ...(d.items || []).map((it: Row) => `  ${it.time}  ${it.text}`), ""]),
    `${T.budget} (${T.budgetNote})`, ...(p.budget || []).map((b: Row) => `  ${b.label}: ${b.amount}`), `  ${T.total}: ${p.budget_total}`, "",
    T.tips, ...(p.tips || []).map((t: string) => `- ${t}`), "", T.note, "",
    `${T.proKicker}: ${T.proHead}`, T.proBody, ...T.proItems.map((x) => `- ${x}`), T.proPrice, `${T.proBtn}: ${link("pro")}`, T.proSoft, "",
    `${T.fbQ}`, `  ${T.fbGreat}: ${link("fb_great")}`, `  ${T.fbOk}: ${link("fb_ok")}`, `  ${T.fbBad}: ${link("fb_bad")}`, T.reply, "", T.sig, "",
    `${T.another}: ${link("another")}`, "", T.spam, T.why,
  ].join("\n");

  return { subject: T.sub(r.destination), html, text };
}
