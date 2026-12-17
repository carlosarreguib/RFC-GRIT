import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth/dal";
import { isQuoteOnly } from "@/lib/permissions";
import { purchasesPayload } from "@/lib/data/grid-payload";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (isQuoteOnly(user.role)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const range = request.nextUrl.searchParams.get("range") === "all" ? "all" : "current";
  return NextResponse.json(await purchasesPayload(range, user.role), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
