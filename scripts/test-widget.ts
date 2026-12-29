// The website chat button (public/widget.js), in a real browser against a stub server. Free.
//
// A tiny local server plays three roles: the host website (with hostile CSS and a UTM address),
// the chat app (widget.js, /api/widget/config, /chat/<slug>), and nothing else. Checks: the button
// is drawn in the brand colour; no host CSS reaches it; no cookie or storage is written; desktop
// opens a panel with the chat and the UTM parameters passed on; a phone opens the full chat page;
// a failing config draws nothing; a second load does not add a second button.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let bad = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) bad++;
};
const widgetJs = readFileSync(join(__dirname, "../public/widget.js"), "utf8");
const static_ = readFileSync(join(__dirname, "../public/widget.js"), "utf8");

// Static facts first, so a missing browser does not hide them.
check("it is one IIFE that never throws into the page", /^\s*\/\*[\s\S]*?\*\/\s*\(function \(\) \{/.test(static_) && /catch \(e\) \{\s*\/\* never throw/.test(static_));
check("plain ASCII, so the host page's charset cannot garble it", !/[^\x00-\x7f]/.test(widgetJs));
check("no cookie, no storage of its own", !/document\.cookie|localStorage|sessionStorage|indexedDB/.test(widgetJs.replace(/\/\*[\s\S]*?\*\//, "")));
check("everything is in a Shadow DOM", /attachShadow\(\{ mode: "open" \}\)/.test(static_));
check("the seven languages are there", ["en", "ar", "ru", "tr", "es", "zh", "ja"].every((l) => new RegExp(`\\b${l}: \\[`).test(static_)));
check("it sends no credentials to the config endpoint", /credentials: "omit"/.test(static_));

async function main() {
  let chromium: typeof import("playwright").chromium;
  try {
    chromium = (require("playwright") as typeof import("playwright")).chromium;
  } catch {
    check("a browser is available to run the widget in (playwright)", false, "playwright is not installed; install it to run this test");
    return;
  }
  const hits: string[] = [];
  let configMode: "ok" | "fail" = "ok";
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    hits.push(url.pathname + url.search);
    if (url.pathname === "/widget.js") { res.writeHead(200, { "content-type": "text/javascript" }); res.end(widgetJs); return; }
    if (url.pathname === "/api/widget/config") {
      res.setHeader("access-control-allow-origin", "*");
      if (configMode === "fail") { res.writeHead(503); res.end("{}"); return; }
      res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ name: "Test Co", color: "#0a7a3c", language: "ar" })); return;
    }
    if (url.pathname.startsWith("/chat/")) { res.writeHead(200, { "content-type": "text/html" }); res.end("<html><body>chat page</body></html>"); return; }
    if (url.pathname === "/host") {
      res.writeHead(200, { "content-type": "text/html" });
      // Hostile host CSS: hides buttons, recolours everything, resets fonts and sizes, styles iframes.
      res.end(`<html><head><style>button{display:none!important;background:red!important}*{color:red!important;font-size:3px!important;box-sizing:content-box!important}iframe{display:none!important;width:1px!important}div{position:static!important}</style></head><body><h1>Host site</h1><script src="http://127.0.0.1:${(server.address() as { port: number }).port}/widget.js" data-business="test-co" async></script></body></html>`);
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const browser = await chromium.launch();
  try {
    // Desktop.
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`${base}/host?utm_source=facebook&utm_medium=paid_social&utm_campaign=free-consultation&fbclid=IwAR1&secret=nope`);
    await page.waitForSelector("[data-naroxe-widget]", { state: "attached", timeout: 5000 }).catch(() => undefined);
    const info = await page.evaluate(() => {
      const host = document.querySelector("[data-naroxe-widget]") as HTMLElement | null;
      const btn = host?.shadowRoot?.querySelector(".btn") as HTMLElement | null;
      if (!btn) return null;
      const cs = getComputedStyle(btn); const r = btn.getBoundingClientRect();
      return { bg: cs.backgroundColor, display: cs.display, w: r.width, h: r.height, label: btn.getAttribute("aria-label"), cookie: document.cookie, ls: window.localStorage.length };
    });
    check("the button is drawn", !!info, "no button found");
    if (info) {
      check("in the tenant's brand colour, whatever the host CSS says", info.bg === "rgb(10, 122, 60)", info.bg);
      check("visible, 58px, not hidden by the host's `button{display:none}`", info.display !== "none" && Math.round(info.w) === 58 && Math.round(info.h) === 58, JSON.stringify(info));
      check("labelled in the tenant's chat language (Arabic)", info.label === "\u062a\u062d\u062f\u062b \u0645\u0639\u0646\u0627", String(info.label));
      check("no cookie and no storage written", info.cookie === "" && info.ls === 0, `cookie=${info.cookie} ls=${info.ls}`);
    }
    check("the host page's own heading is untouched (nothing leaked out)", await page.evaluate(() => getComputedStyle(document.querySelector("h1")!).display) === "block");
    // Open the panel.
    await page.evaluate(() => (document.querySelector("[data-naroxe-widget]")!.shadowRoot!.querySelector(".btn") as HTMLElement).click());
    await page.waitForTimeout(400);
    const panel = await page.evaluate(() => {
      const root = document.querySelector("[data-naroxe-widget]")!.shadowRoot!;
      const p = root.querySelector(".panel") as HTMLElement; const f = root.querySelector("iframe") as HTMLIFrameElement | null;
      const r = p.getBoundingClientRect();
      return { open: p.classList.contains("open"), w: Math.round(r.width), h: Math.round(r.height), src: f?.src ?? "", expanded: root.querySelector(".btn")!.getAttribute("aria-expanded") };
    });
    check("desktop: the chat opens in a panel on the page", panel.open && panel.w === 380 && panel.h > 400 && panel.expanded === "true", JSON.stringify(panel));
    const iframeUrl = new URL(panel.src || "http://none/");
    check("the panel loads the business's chat page", iframeUrl.pathname === "/chat/test-co" && iframeUrl.searchParams.get("embed") === "1", panel.src);
    check("UTM parameters and click id from the host page are passed on, other parameters are not", iframeUrl.searchParams.get("utm_source") === "facebook" && iframeUrl.searchParams.get("utm_campaign") === "free-consultation" && iframeUrl.searchParams.get("fbclid") === "IwAR1" && !iframeUrl.searchParams.has("secret"), panel.src);
    check("the host's hostname goes along as the referrer", iframeUrl.searchParams.get("ref") === "127.0.0.1", panel.src);
    await page.keyboard.press("Escape");
    await page.evaluate(() => (document.querySelector("[data-naroxe-widget]")!.shadowRoot!.querySelector(".x") as HTMLElement).click());
    check("the close button shuts the panel", await page.evaluate(() => !document.querySelector("[data-naroxe-widget]")!.shadowRoot!.querySelector(".panel")!.classList.contains("open")));
    // A second copy of the script does not add a second button.
    await page.evaluate((b) => { const s = document.createElement("script"); s.src = `${b}/widget.js`; s.setAttribute("data-business", "test-co"); document.body.appendChild(s); }, base);
    await page.waitForTimeout(500);
    check("loading the script twice still gives one button", (await page.locator("[data-naroxe-widget]").count()) === 1);
    check("no error reached the host page", errors.length === 0, errors.join(" | "));
    await ctx.close();

    // A phone: the full chat page, in a new tab, without the embed flag.
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
    const pp = await phone.newPage();
    await pp.goto(`${base}/host?utm_source=instagram&utm_campaign=spring`);
    await pp.waitForSelector("[data-naroxe-widget]", { state: "attached", timeout: 5000 }).catch(() => undefined);
    const [popup] = await Promise.all([
      phone.waitForEvent("page", { timeout: 5000 }).catch(() => null),
      pp.locator("[data-naroxe-widget] .btn").click(),
    ]);
    check("phone: the full chat page opens", !!popup && new URL(popup.url()).pathname === "/chat/test-co", popup ? popup.url() : "no tab opened");
    if (popup) {
      const u = new URL(popup.url());
      check("phone: not the embed layout, UTM passed on", !u.searchParams.has("embed") && u.searchParams.get("utm_source") === "instagram" && u.searchParams.get("utm_campaign") === "spring", popup.url());
    }
    check("phone: no panel was opened on the page", await pp.evaluate(() => !document.querySelector("[data-naroxe-widget]")!.shadowRoot!.querySelector(".panel")!.classList.contains("open")));
    await phone.close();

    // The config fails: nothing is drawn, nothing breaks.
    configMode = "fail";
    const c3 = await browser.newContext();
    const p3 = await c3.newPage();
    const e3: string[] = [];
    p3.on("pageerror", (e) => e3.push(String(e)));
    await p3.goto(`${base}/host`);
    await p3.waitForTimeout(800);
    check("config unavailable: no button, no error on the host page", (await p3.locator("[data-naroxe-widget]").count()) === 0 && e3.length === 0, e3.join(" | "));
    await c3.close();
  } finally {
    await browser.close();
    server.close();
  }
}

main()
  .catch((e) => { console.error(e); bad++; })
  .finally(() => {
    console.log(bad ? `\n${bad} FAILING` : "\nall ok");
    process.exitCode = bad ? 1 : 0;
  });
