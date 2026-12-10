import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { mountainBySlug } from "@/lib/mountains-data";
import { publish, type LogicalTopic } from "@/lib/pubsub";

const TYPE_TOPIC: Record<string, LogicalTopic> = {
  weather: "weather-refresh",
  nwac: "nwac-refresh",
  snotel: "snotel-refresh",
  satellite: "satellite-refresh",
};

function tokensMatch(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  const secret = process.env.ADMIN_TRIGGER_SECRET;
  if (!secret || secret.trim() === "") {
    return NextResponse.json({ error: "admin trigger is not configured" }, { status: 503 });
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (!match || !tokensMatch(match[1], secret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const mountainId = url.searchParams.get("mountainId");
  const type = url.searchParams.get("type") ?? "weather";
  if (!mountainId) return NextResponse.json({ error: "mountainId is required" }, { status: 400 });
  if (!mountainBySlug(mountainId)) {
    return NextResponse.json({ error: `unknown mountainId: ${mountainId}` }, { status: 400 });
  }
  const topic = Object.hasOwn(TYPE_TOPIC, type) ? TYPE_TOPIC[type] : undefined;
  if (!topic) return NextResponse.json({ error: `invalid type: ${type}` }, { status: 400 });
  await publish(topic, { mountainId });
  return NextResponse.json({ ok: true });
}
