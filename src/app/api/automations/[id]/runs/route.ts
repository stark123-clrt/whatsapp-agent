import type { NextRequest } from "next/server";
import { listRuns } from "@/lib/automations";

export async function GET(req: NextRequest, ctx: RouteContext<"/api/automations/[id]/runs">) {
  const status = req.nextUrl.searchParams.get("status") || undefined;
  return Response.json({ runs: listRuns(Number((await ctx.params).id), status) });
}
