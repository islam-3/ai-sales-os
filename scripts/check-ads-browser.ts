// Manual browser check of the ads features on the REAL chat page. Free: no model call and no write.
// /api/chat is answered by a stub inside the browser (Playwright route), and Meta's script is stubbed,
// so nothing reaches OpenAI, the database, or Meta.
//
//   BASE_URL=http://localhost:3100 SLUG=test-clinic [EXPECT_PIXEL=123456789012345] npx tsx scripts/check-ads-browser.ts
//
// EXPECT_PIXEL set: the tenant must have that Pixel ID saved; the page must load the pixel, send PageView,
// send Lead once with event_id lead-<session>, and mention the pixel in the privacy line.
// EXPECT_PIXEL empty: the page must load nothing from Meta and mention no pixel.
// Both: the campaign parameters and referrer go to /api/chat as `source`, once per session.
import { TEST_TENANT_SLUG } from "../lib/test-tenant";
import { PIXEL_NOTICE } from "../lib/meta-pixel";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const SLUG = process.env.SLUG ?? TEST_TENANT_SLUG;
const EXPECT = (process.env.EXPECT_PIXEL ?? "").trim();
let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) bad++;
};

async function main() {
  if (SLUG !== TEST_TENANT_SLUG) throw new Error(`only ${TEST_TENANT_SLUG} (is_test): refusing ${SLUG}`);
  const { chromium } = require("playwright") as typeof import("playwright");
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 420, height: 800 } });
  const page = await ctx.newPage();
  const metaRequests: string[] = [];
  const bodies: Record<string, unknown>[] = [];
  await page.route("**/connect.facebook.net/**", (r) => { metaRequests.push(r.request().url()); return r.fulfill({ status: 200, contentType: "text/javascript", body: "/* stub */" }); });
  await page.route("**/api/chat", (r) => {
    if (r.request().method() !== "POST") return r.continue();
    bodies.push(JSON.parse(r.request().postData() ?? "{}"));
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ reply: "Thanks." }) });
  });
  const send = async (text: string) => {
    await page.fill("input[type=text], input:not([type])", text);
    await page.keyboard.press("Enter");
    await page.waitForSelector(`text=Thanks.`, { timeout: 8000 });
    await page.waitForTimeout(300);
  };
  const queue = () => page.evaluate(() => ((window as unknown as { fbq?: { queue?: unknown[] } }).fbq?.queue ?? []).map((a) => Array.from(a as ArrayLike<unknown>)));

  await page.goto(`${BASE}/chat/${SLUG}?utm_source=facebook&utm_medium=paid_social&utm_campaign=free-consultation&utm_content=video1&fbclid=IwAR123`, { waitUntil: "networkidle" });
  const legal = (await page.locator(".nx-legal").innerText()).trim();
  if (EXPECT) {
    await page.waitForFunction(() => Boolean((window as unknown as { fbq?: unknown }).fbq), null, { timeout: 8000 }).catch(() => undefined);
    const q1 = JSON.stringify(await queue());
    check("pixel: init with the tenant's id and PageView", q1.includes(`["init","${EXPECT}"]`) && q1.includes('["track","PageView"]'), q1);
    check("pixel: Meta's script was requested", metaRequests.length >= 1, String(metaRequests.length));
    check("pixel: the privacy line mentions it (in the page's language)", Object.values(PIXEL_NOTICE).some((n) => legal.includes(n)), legal);
  } else {
    check("no pixel: nothing was requested from Meta", metaRequests.length === 0, metaRequests.join(","));
    check("no pixel: no fbq on the page", !(await page.evaluate(() => "fbq" in window)));
    check("no pixel: the privacy line does not mention one", !Object.values(PIXEL_NOTICE).some((n) => legal.includes(n)), legal);
  }

  await send("I would like a consultation");
  const first = bodies[0] as { source?: Record<string, string>; sessionId?: string };
  check("source: sent with the first message", first.source?.utm_source === "facebook" && first.source?.utm_campaign === "free-consultation" && first.source?.fbclid === "IwAR123" && first.source?.utm_content === "video1", JSON.stringify(first.source));
  const leadsBefore = JSON.stringify(await queue()).includes('"Lead"');
  check("no Lead before a number is given", !leadsBefore);
  await send("+44 7911 123456");
  await send("+44 7911 654321");
  const q2 = JSON.stringify(await queue());
  const leadCount = (q2.match(/"Lead"/g) ?? []).length;
  if (EXPECT) {
    check("pixel: Lead sent exactly once, when the number first arrived", leadCount === 1, q2);
    check("pixel: the Lead carries event_id lead-<session>", q2.includes(`"eventID":"lead-${first.sessionId}"`), q2);
  } else {
    check("no pixel: no Lead event", leadCount === 0);
  }
  check("source: the same source goes with later messages", JSON.stringify((bodies[2] as { source?: unknown }).source) === JSON.stringify(first.source));
  await page.screenshot({ path: process.env.SHOT ?? "/tmp/ads-browser.png" });

  // Refresh: the conversation resumes (or restarts); either way the source is read again only for a new session.
  await ctx.close();
  await browser.close();
}
main()
  .catch((e) => { console.error(e); bad++; })
  .finally(() => {
    console.log(bad ? `\n${bad} FAILING` : "\nall ok");
    process.exitCode = bad ? 1 : 0;
  });
