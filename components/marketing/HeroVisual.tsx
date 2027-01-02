import { Mail } from "lucide-react";

// The hero's product picture, built from HTML and CSS: a phone with a chat, the day's leads, and the email
// that announces one of them. An illustration, so it is exposed to assistive technology as one labelled image.

const CHAT: { from: "visitor" | "assistant"; text: string }[] = [
  { from: "visitor", text: "Hi, do you have the SUV from your ad?" },
  { from: "assistant", text: "Yes, we do. Are you thinking of trading in your current car?" },
  { from: "visitor", text: "Yes, a 2019 sedan." },
  { from: "assistant", text: "Great. When would you like to buy, and what number can we reach you on?" },
  { from: "visitor", text: "This month. +90 532 ••• ••18" },
];

const LEADS = [
  { name: "Sara", detail: "Clinic · Dental implants · in a month", hot: true },
  { name: "Omar", detail: "Real estate · Two-bedroom apartment", hot: true },
  { name: "Khaled", detail: "Car dealer · SUV with a trade-in", hot: false },
  { name: "Layla", detail: "Course · Design course · next month", hot: true },
];

function Phone() {
  return (
    <div className="mx-auto w-[260px] shrink-0 rounded-[34px] bg-mk-navy p-2.5 shadow-[0_24px_60px_-20px_rgba(22,36,58,0.45)]">
      <div className="overflow-hidden rounded-[26px] bg-white">
        <div className="border-b border-mk-line bg-mk-tint px-4 py-3">
          <p className="text-sm font-semibold text-mk-navy">Atlas Motors</p>
          <p className="text-xs text-mk-soft">Replies in seconds</p>
        </div>
        <ul className="flex flex-col gap-2 px-3 py-4">
          {CHAT.map((m) => (
            <li
              key={m.text}
              className={`max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-snug ${
                m.from === "visitor" ? "self-end rounded-br-md bg-mk-navy text-white" : "self-start rounded-bl-md bg-mk-tint text-mk-navy"
              }`}
            >
              {m.text}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function LeadsCard() {
  return (
    <div className="w-full max-w-[340px] rounded-[18px] lg:max-w-none border border-mk-line bg-white p-4 shadow-[0_16px_40px_-24px_rgba(22,36,58,0.35)]">
      <p className="mb-3 text-sm font-semibold text-mk-navy">New leads <span className="font-normal text-mk-soft">· Today</span></p>
      <ul className="flex flex-col divide-y divide-mk-line">
        {LEADS.map((lead) => (
          <li key={lead.name} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-mk-navy">{lead.name}</p>
              <p className="text-xs text-mk-soft">{lead.detail}</p>
            </div>
            <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${lead.hot ? "bg-mk-navy text-white" : "bg-mk-tint text-mk-navy"}`}>
              {lead.hot ? "Hot" : "Warm"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NoticeCard() {
  return (
    <div className="flex w-full max-w-[300px] items-start gap-3 rounded-[16px] border border-mk-line bg-white p-4 shadow-[0_16px_40px_-20px_rgba(22,36,58,0.4)]">
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-mk-navy text-white">
        <Mail className="h-4 w-4" strokeWidth={1.75} />
      </span>
      <div>
        <p className="text-xs text-mk-soft">New lead · just now</p>
        <p className="text-sm font-semibold text-mk-navy">Khaled, SUV with a trade-in</p>
        <p className="text-xs text-mk-soft">Buying this month · Source: Instagram ad</p>
      </div>
    </div>
  );
}

export function HeroVisual() {
  return (
    <div
      role="img"
      aria-label="Example: a visitor chats with an assistant on a phone, and the lead appears in the list and in an email alert."
      className="relative flex flex-col items-center gap-6 lg:block lg:h-[560px]"
    >
      <div className="lg:absolute lg:left-0 lg:top-0"><Phone /></div>
      <div className="lg:absolute lg:right-0 lg:top-12 lg:w-[296px]"><LeadsCard /></div>
      <div className="lg:absolute lg:bottom-6 lg:left-[170px] lg:z-10"><NoticeCard /></div>
    </div>
  );
}
