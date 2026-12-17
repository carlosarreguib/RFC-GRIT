import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/dal";
import { isQuoteOnly } from "@/lib/permissions";
import { exportGrid, exportView, fileResponse, type Params } from "@/lib/export/handlers";

export const runtime = "nodejs";
// big workbooks / PDFs: allow time on Vercel
export const maxDuration = 60;

const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const forbidden = () => NextResponse.json({ error: "forbidden" }, { status: 403 });

/** Screen exports: /api/export/<dashboard|rfc|purchase-forecast|sales-forecast|all>?format=xlsx|pdf&<filters> */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/export/[kind]">) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  if (isQuoteOnly(user.role)) return forbidden();
  const { kind } = await ctx.params;
  const params: Params = {};
  for (const [k, v] of request.nextUrl.searchParams) params[k] = v;
  const format = params.format === "pdf" ? "pdf" : "xlsx";
  const file = await exportView(kind, format, params, user);
  if (!file)
    return NextResponse.json({ error: "not_found" }, { status: kind === "all" ? 403 : 404 });
  return fileResponse(file);
}

const body = z.object({ ids: z.array(z.string().max(64)).max(50_000) });

/** Grid exports: POST /api/export/<purchases|sales> with {ids} = the rows the grid is showing. */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/export/[kind]">) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  if (isQuoteOnly(user.role)) return forbidden();
  const { kind } = await ctx.params;
  if (kind !== "purchases" && kind !== "sales")
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  return fileResponse(await exportGrid(kind, parsed.data.ids, user));
}
