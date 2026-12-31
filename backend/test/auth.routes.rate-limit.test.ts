import { describe, it } from "node:test";
import assert from "node:assert/strict";
import authRoutes from "../src/routes/auth.routes";
import { authenticate } from "../src/middleware/auth";
import { authLimiter } from "../src/middleware/rateLimiter";

interface RouteLayer {
  route?: {
    path: string;
    methods: Record<string, boolean>;
    stack: Array<{ handle: unknown; name: string }>;
  };
}

const routerStack = (authRoutes as unknown as { stack: RouteLayer[] }).stack;

const handlersFor = (path: string, method: string): unknown[] => {
  const layer = routerStack.find(
    (candidate) =>
      candidate.route?.path === path &&
      candidate.route.methods[method.toLowerCase()] === true,
  );
  assert.ok(layer?.route, `expected a ${method.toUpperCase()} ${path} route`);
  return layer.route.stack.map((entry) => entry.handle);
};

describe("Auth route rate limiting wiring", () => {
  it("rate-limits public credential endpoints with authLimiter", () => {
    for (const [path, method] of [
      ["/login", "post"],
      ["/register", "post"],
      ["/verify-domain", "post"],
      ["/passwordless/initiate", "post"],
    ] as const) {
      const handlers = handlersFor(path, method);
      assert.ok(
        handlers.includes(authLimiter),
        `${method.toUpperCase()} ${path} must be rate limited`,
      );
    }
  });

  it("authenticates password changes before applying the per-user limiter", () => {
    const handlers = handlersFor("/password", "patch");
    const authIndex = handlers.indexOf(authenticate);
    const limiterIndex = handlers.indexOf(authLimiter);

    assert.ok(authIndex >= 0, "/password must authenticate");
    assert.ok(limiterIndex >= 0, "/password must be rate limited");
    assert.ok(
      authIndex < limiterIndex,
      "authenticate must run before authLimiter so the quota keys by user id",
    );
  });

  it("rate-limits MFA verification and SMS initiation after authentication", () => {
    for (const path of ["/mfa/verify", "/mfa/sms/initiate"]) {
      const handlers = handlersFor(path, "post");
      const authIndex = handlers.indexOf(authenticate);
      const limiterIndex = handlers.indexOf(authLimiter);

      assert.ok(authIndex >= 0, `${path} must authenticate`);
      assert.ok(
        limiterIndex >= 0,
        `${path} must be rate limited against brute force and SMS abuse`,
      );
      assert.ok(
        authIndex < limiterIndex,
        `${path} must authenticate before the limiter for per-user quotas`,
      );
    }
  });

  it("keeps the MFA verification route mounted with its schema validation", () => {
    const handlers = handlersFor("/mfa/verify", "post");
    assert.equal(handlers.length, 4);
    assert.equal(handlers[0], authenticate);
    assert.equal(handlers[1], authLimiter);
  });
});
