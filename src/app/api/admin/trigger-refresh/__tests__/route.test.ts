import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { makePublish } from "@/app/api/__tests__/test-helpers";

const { publish, calls } = makePublish();
vi.mock("@/lib/pubsub", () => ({ publish }));

const TEST_SECRET = "test-admin-trigger-secret";
const ORIG_SECRET = process.env.ADMIN_TRIGGER_SECRET;

function makeReq(query = "", authHeader?: string) {
  const headers: Record<string, string> = {};
  if (authHeader !== undefined) headers.authorization = authHeader;
  return new Request(`http://t/api/admin/trigger-refresh${query}`, { method: "POST", headers });
}

beforeEach(() => {
  calls.length = 0;
  publish.mockClear();
  process.env.ADMIN_TRIGGER_SECRET = TEST_SECRET;
});

afterEach(() => {
  if (ORIG_SECRET === undefined) delete process.env.ADMIN_TRIGGER_SECRET;
  else process.env.ADMIN_TRIGGER_SECRET = ORIG_SECRET;
});

describe("POST /api/admin/trigger-refresh", () => {
  it("fails closed with 503 when ADMIN_TRIGGER_SECRET is unset", async () => {
    delete process.env.ADMIN_TRIGGER_SECRET;
    const { POST } = await import("@/app/api/admin/trigger-refresh/route");
    const res = await POST(makeReq("?mountainId=mt-rainier", `Bearer ${TEST_SECRET}`));
    expect(res.status).toBe(503);
    expect(calls).toHaveLength(0);
  });

  it("fails closed with 503 when ADMIN_TRIGGER_SECRET is empty or whitespace", async () => {
    process.env.ADMIN_TRIGGER_SECRET = "   ";
    const { POST } = await import("@/app/api/admin/trigger-refresh/route");
    const res = await POST(makeReq("?mountainId=mt-rainier", `Bearer ${TEST_SECRET}`));
    expect(res.status).toBe(503);
    expect(calls).toHaveLength(0);
  });

  it("returns 401 when Authorization header is missing", async () => {
    const { POST } = await import("@/app/api/admin/trigger-refresh/route");
    const res = await POST(makeReq("?mountainId=mt-rainier"));
    expect(res.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("returns 401 when Authorization scheme is not Bearer", async () => {
    const { POST } = await import("@/app/api/admin/trigger-refresh/route");
    const res = await POST(makeReq("?mountainId=mt-rainier", `Basic ${TEST_SECRET}`));
    expect(res.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("returns 401 when Bearer token does not match (different or same length)", async () => {
    const { POST } = await import("@/app/api/admin/trigger-refresh/route");
    const resShort = await POST(makeReq("?mountainId=mt-rainier", "Bearer wrong"));
    expect(resShort.status).toBe(401);
    const resSameLen = await POST(makeReq("?mountainId=mt-rainier", `Bearer ${"x".repeat(TEST_SECRET.length)}`));
    expect(resSameLen.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("defaults to weather-refresh for a valid mountainId with valid Bearer token", async () => {
    const { POST } = await import("@/app/api/admin/trigger-refresh/route");
    const res = await POST(makeReq("?mountainId=mt-rainier", `Bearer ${TEST_SECRET}`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(calls).toEqual([{ topic: "weather-refresh", message: { mountainId: "mt-rainier" } }]);
  });

  it("routes to the topic for the given type", async () => {
    const { POST } = await import("@/app/api/admin/trigger-refresh/route");
    const res = await POST(makeReq("?mountainId=mt-baker&type=satellite", `Bearer ${TEST_SECRET}`));
    expect(res.status).toBe(200);
    expect(calls).toEqual([{ topic: "satellite-refresh", message: { mountainId: "mt-baker" } }]);
  });

  it("returns 400 for an unknown mountainId before publishing", async () => {
    const { POST } = await import("@/app/api/admin/trigger-refresh/route");
    const res = await POST(makeReq("?mountainId=not-a-real-mountain", `Bearer ${TEST_SECRET}`));
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("returns 400 for an invalid type", async () => {
    const { POST } = await import("@/app/api/admin/trigger-refresh/route");
    const res = await POST(makeReq("?mountainId=mt-baker&type=bogus", `Bearer ${TEST_SECRET}`));
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("returns 400 when mountainId is missing", async () => {
    const { POST } = await import("@/app/api/admin/trigger-refresh/route");
    const res = await POST(makeReq("", `Bearer ${TEST_SECRET}`));
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});
