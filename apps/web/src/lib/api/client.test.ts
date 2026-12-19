import { describe, expect, it, vi } from "vitest";

import { ApiError, buildUrl, createApiClient } from "./client";

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("createApiClient", () => {
  it("adds the bearer token and returns parsed JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { status: "ok" }));
    const api = createApiClient({ getToken: async () => "tok", fetch: fetchMock });

    await expect(api.request("get", "/api/health")).resolves.toEqual({ status: "ok" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/health");
    expect(init.headers.Authorization).toBe("Bearer tok");
    expect(init.body).toBeUndefined();
  });

  it("sends JSON bodies", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, {}));
    const api = createApiClient({ getToken: async () => null, fetch: fetchMock });

    await api.request("put", "/api/me", { body: { display_name: "Parth" } });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe("PUT");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(init.headers.Authorization).toBeUndefined();
    expect(JSON.parse(init.body)).toEqual({ display_name: "Parth" });
  });

  it("turns FastAPI validation errors into a readable message", async () => {
    const detail = [{ loc: ["body", "targets", "water"], msg: "Input should be >= 0" }];
    const api = createApiClient({ getToken: async () => null, fetch: vi.fn().mockResolvedValue(jsonResponse(422, { detail })) });

    const error = await api.request("put", "/api/me", { body: {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 422, message: "targets.water: Input should be >= 0" });
  });

  it("calls onUnauthorized on 401", async () => {
    const onUnauthorized = vi.fn();
    const api = createApiClient({
      getToken: async () => "expired",
      onUnauthorized,
      fetch: vi.fn().mockResolvedValue(jsonResponse(401, { detail: "Invalid or missing access token" })),
    });

    await expect(api.request("get", "/api/me")).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it("uses a generic message for non-JSON server errors", async () => {
    const api = createApiClient({ getToken: async () => null, fetch: vi.fn().mockResolvedValue(new Response("boom", { status: 502 })) });
    await expect(api.request("get", "/api/health")).rejects.toThrow("Something went wrong on our side");
  });

  it("fills path params and appends the query", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const api = createApiClient({ getToken: async () => null, fetch: fetchMock });

    await expect(api.request("delete", "/api/todos/{todo_id}", { params: { todo_id: "a b" } })).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/todos/a%20b");
  });
});

describe("buildUrl", () => {
  it("skips empty query values", () => {
    expect(buildUrl("/api/goals", { query: { start: "2026-12-01", end: null, x: "" } })).toBe("/api/goals?start=2026-12-01");
  });

  it("refuses a missing path param", () => {
    expect(() => buildUrl("/api/goals/{goal_id}")).toThrow('Missing path parameter "goal_id"');
  });
});
