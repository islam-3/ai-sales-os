// "Start a new chat" and ?new=1. Free, offline: pure helpers plus wiring checks on the sources.
import { NEW_CHAT_LABELS, wantsNewChat, withoutNewParam } from "../lib/new-chat";
import { readFileSync } from "node:fs";
import { join } from "node:path";

let failed = 0;
const check = (name: string, pass: boolean, detail?: string) => {
  console.log(`${pass ? "  ok " : "FAIL "} ${name}${!pass && detail ? `\n       ${detail}` : ""}`);
  if (!pass) failed++;
};
const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");

check("?new=1 asks for a new chat", wantsNewChat("?new=1") && wantsNewChat("?a=b&new=1") && wantsNewChat("?new=true"));
check("no parameter, new=0 or other values do not", !wantsNewChat("") && !wantsNewChat("?new=0") && !wantsNewChat("?newer=1") && !wantsNewChat("?x=1"));
check("the parameter is removed, the rest kept", withoutNewParam("/chat/test", "?new=1") === "/chat/test" && withoutNewParam("/chat/test", "?a=b&new=1", "#x") === "/chat/test?a=b#x");
const langs = ["en", "ar", "ru", "tr", "es", "zh", "ja"] as const;
check("a label in each of the seven languages", langs.every((l) => NEW_CHAT_LABELS[l].length > 3) && new Set(Object.values(NEW_CHAT_LABELS)).size === 7);
check("no industry word in the labels", !/clinic|dental|patient|doctor|hospital|store|shop/i.test(Object.values(NEW_CHAT_LABELS).join(" ")));

const client = read("components/chat/ChatClient.tsx");
check("client: ?new=1 clears the stored session, writes a fresh one and cleans the address", /wantsNewChat\(window\.location\.search\)[\s\S]{0,300}clearStoredSession\(slug\)[\s\S]{0,200}writeStoredSession\(slug, \{ id: sessionId/.test(client) && /replaceState/.test(client));
check("client: the new-chat action resets session, messages, greeting, input, file and consent", /const startNewChat[\s\S]{0,700}setSessionId\(id\)[\s\S]{0,300}setMessages\(\[\]\)[\s\S]{0,100}setRestoredGreeting\(null\)[\s\S]{0,200}setSelectedFile\(null\)[\s\S]{0,200}setPhotoConsentGiven\(false\)/.test(client));
check("client: the new id is stored so a refresh resumes the new chat", /startNewChat[\s\S]{0,900}writeStoredSession\(slug, \{ id,/.test(client));
check("client: the button is shown once there are messages, with the language label", /messages\.length > 0 && \([\s\S]{0,200}nx-newchat[\s\S]{0,200}NEW_CHAT_LABELS\[uiLanguage\]/.test(client));
check("page: passes the language the page greets in", /uiLanguage=\{fallbackLanguage\(\[intro\.greeting\]/.test(read("app/chat/[slug]/page.tsx")));
check("css: the button is styled", /\.nx-newchat\s*\{/.test(read("app/chat/[slug]/chat.css")));
console.log(failed ? `\n${failed} FAILING` : "\nall ok");
process.exitCode = failed ? 1 : 0;
