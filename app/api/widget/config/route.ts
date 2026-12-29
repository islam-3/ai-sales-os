import { NextRequest, NextResponse } from "next/server";
import { resolveTenantBySlug } from "@/lib/resolve-tenant";
import { resolveBrandColor } from "@/lib/branding";
import { resolveLanguageCode } from "@/lib/languages";

// What public/widget.js needs to draw its button: the business name, its brand colour and the
// language of its chat. Public, read-only, nothing private: the same facts the chat page shows.
// CORS is open on purpose: the script runs on the owner's own website, whatever its origin.
export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "public, max-age=300",
};

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("business")?.trim() ?? "";
  if (!/^[a-z0-9][a-z0-9-]{0,80}$/i.test(slug)) {
    return NextResponse.json({ error: "business is required" }, { status: 400, headers: CORS });
  }
  try {
    const tenant = await resolveTenantBySlug(slug);
    if (!tenant) return NextResponse.json({ error: "Unknown business" }, { status: 404, headers: CORS });
    const chatLanguage = tenant.settings.chat_language;
    return NextResponse.json(
      {
        name: tenant.businessName,
        color: resolveBrandColor(tenant.brandColor),
        language: (chatLanguage && resolveLanguageCode(chatLanguage)) || null,
      },
      { headers: CORS }
    );
  } catch {
    // A database outage: the script draws nothing, the host site is unaffected.
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: { ...CORS, "Cache-Control": "no-store" } });
  }
}
