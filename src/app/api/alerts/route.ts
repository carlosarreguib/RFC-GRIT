import { NextResponse } from "next/server";
import { stockAlerts, type StockAlert } from "@/engine";
import { getCurrentUser } from "@/lib/auth/dal";
import { getEngineResult } from "@/lib/data/engine-cache";
import { isQuoteOnly } from "@/lib/permissions";

export interface AlertsPayload {
  currentMonth: string;
  alerts: StockAlert[];
}

/** Stock-break alerts for the banner: computed by the engine on every call, nothing is stored. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (isQuoteOnly(user.role)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const r = await getEngineResult();
  const payload: AlertsPayload = { currentMonth: r.currentMonth, alerts: stockAlerts(r.rfc) };
  return NextResponse.json(payload, { headers: { "Cache-Control": "private, no-store" } });
}
