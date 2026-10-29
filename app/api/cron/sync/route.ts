import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { configured } from "@/lib/session";
import { storage } from "@/lib/store";
import { recentMonths, syncMonth } from "@/lib/sync";
export const runtime = "nodejs";
export const maxDuration = 120;
export function authorized(value: string | null) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32 || !value) return false;
  const a = Buffer.from(value);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!authorized(request.headers.get("authorization")))
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  if (!configured())
    return NextResponse.json({ status: "not-configured" }, { headers });
  try {
    const owners = await storage.activeOwners();
    const statuses: string[] = [];
    // Single-owner app: sequential, bounded work. No paid queue or always-on worker.
    for (const owner of owners.slice(0, 1))
      for (const month of recentMonths())
        statuses.push((await syncMonth(owner, month)).status);
    return NextResponse.json(
      {
        status: statuses.some((s) =>
          ["failed", "partial", "reconnect"].includes(s),
        )
          ? "incomplete"
          : "ok",
        months: statuses.length,
      },
      {
        headers,
        status: statuses.some((s) => ["failed", "reconnect"].includes(s))
          ? 502
          : 200,
      },
    );
  } catch {
    return NextResponse.json(
      { error: "Scheduled sync could not finish." },
      { status: 503, headers },
    );
  }
}
