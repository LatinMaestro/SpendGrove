import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/src/server/auth/current-user";
import { getEverydayInsights, getRecentHomeTransactions } from "@/src/server/everyday-insights";

export const dynamic = "force-dynamic";

function safeInsightError(error: unknown) {
  if (error instanceof Error && (error.name === "CurrentUserAuthenticationError" || error.name === "AuthenticationRequiredError")) {
    return "Sign in to view everyday insights.";
  }
  return "Everyday insights could not be loaded safely. Refresh and try again.";
}

export async function GET(request: Request) {
  try {
    const context = await getCurrentUserContext();
    if (new URL(request.url).searchParams.get("view") === "home") {
      const [insights, recentTransactions] = await Promise.all([
        getEverydayInsights(context),
        getRecentHomeTransactions(context),
      ]);
      return NextResponse.json({ ok: true, insights: { ...insights, recentTransactions } }, { headers: { "Cache-Control": "private, no-store" } });
    }
    const insights = await getEverydayInsights(context);
    return NextResponse.json({ ok: true, insights });
  } catch (error) {
    return NextResponse.json({ ok: false, error: safeInsightError(error) }, { status: 401 });
  }
}
