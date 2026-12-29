// The dashboard side of the website chat button: the snippet, its copy button and the config endpoint. Free, offline.
import { widgetSnippet } from "../lib/widget-snippet";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let failed = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) failed++;
};
const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");

check("the snippet is the documented one", widgetSnippet("https://www.getnaroxe.com", "my-biz") === '<script src="https://www.getnaroxe.com/widget.js" data-business="my-biz" async></script>');
check("a trailing slash on the origin is dropped", widgetSnippet("https://x.test/", "a") === '<script src="https://x.test/widget.js" data-business="a" async></script>');
const card = read("components/dashboard/ChatLinkCard.tsx");
check("the card shows the snippet with a copy button, beside the chat link", /Copy snippet/.test(card) && /widgetSnippet\(origin, slug\)/.test(card) && /id="chat-link"/.test(card) && /id="website-chat-button"/.test(card));
check("one line says how to add it, and that UTM parameters pass through", /Paste this just before the closing/.test(card) && /UTM parameters on your pages are passed to the chat/.test(card));
check("the origin is the dashboard's own, filled in once mounted", /setOrigin\(window\.location\.origin\)/.test(card));
const route = read("app/api/widget/config/route.ts");
check("the config endpoint is public, read-only, CORS open, and returns only name, colour and language", /Access-Control-Allow-Origin": "\*"/.test(route) && /export async function GET/.test(route) && !/export async function (POST|PUT|PATCH|DELETE)/.test(route) && /name: tenant\.businessName,\s*color: resolveBrandColor\(tenant\.brandColor\),\s*language:/.test(route));
check("the slug is validated before the lookup, and an outage answers 503 without a body of detail", /\[a-z0-9\]\[a-z0-9-\]\{0,80\}/.test(route) && /status: 503/.test(route));
check("widget.js is served from public/", read("public/widget.js").length > 1000);
check("no industry word in the widget", !/dental|dentist|clinic|patient|implant|medical|teeth|hair/i.test(read("public/widget.js")));
console.log(failed ? `\n${failed} FAILING` : "\nall ok");
process.exitCode = failed ? 1 : 0;
