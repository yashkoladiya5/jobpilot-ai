import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import dashboardRoutes from "../src/routes/dashboard.routes";

interface RouteLayer {
  name?: string;
  handle?: { name?: string };
  route?: {
    path: string;
    methods: Record<string, boolean>;
    stack: Array<{ name?: string }>;
  };
}

const router = dashboardRoutes as unknown as {
  stack: RouteLayer[];
  params: Record<string, unknown>;
};

const routeLayers = router.stack.filter(
  (layer): layer is RouteLayer & { route: NonNullable<RouteLayer["route"]> } =>
    Boolean(layer.route),
);

const routeKey = (layer: RouteLayer & { route: NonNullable<RouteLayer["route"]> }) =>
  `${Object.keys(layer.route.methods)[0].toUpperCase()} ${layer.route.path}`;

const expectedRoutes = [
  "GET /stats",
  "GET /activity",
  "GET /action-items",
  "GET /summary",
  "GET /alerts",
  "GET /upcoming-events",
  "GET /upcoming-deadlines",
  "GET /flow-funnel",
  "GET /daily-goals",
  "GET /weekly-snapshot",
  "GET /weekly-performance",
  "GET /weekly-report",
  "GET /career-milestones",
  "PATCH /action-items/clear",
  "PATCH /notifications/preferences",
  "POST /notifications/snooze",
  "POST /alerts/:alertId/dismiss",
  "PATCH /alerts/dismiss-all",
  "PATCH /alerts/:alertId/pin",
  "PATCH /widget/preferences",
  "GET /recommended-jobs",
  "GET /trending-skills",
  "GET /gamification-score",
  "GET /skill-gaps",
  "GET /application-suggestions",
  "GET /goal-streaks",
  "GET /burnout-predictor",
  "GET /morning-briefing",
  "GET /consistency-tracker",
  "GET /interview-prep-guide",
  "GET /mental-health",
  "GET /interview-confidence",
  "GET /suggest-next-action",
  "GET /health-score",
  "GET /suggest-networking",
  "GET /suggest-upskilling",
  "GET /suggest-resume-update",
  "GET /suggest-urgent-action",
  "GET /suggest-motivation",
  "GET /suggest-rest",
  "GET /suggest-portfolio-update",
  "GET /daily-focus",
  "GET /weekly-goal-progress",
  "GET /streak-guardian",
  "GET /cadence-profile",
  "GET /executive-briefing",
  "GET /velocity-benchmark",
];

describe("dashboard router wiring", () => {
  it("mounts every expected method and path exactly once", () => {
    const actual = routeLayers.map(routeKey).sort();
    assert.equal(routeLayers.length, expectedRoutes.length);
    assert.deepEqual(actual, [...expectedRoutes].sort());
  });

  it("requires authentication before every dashboard route", () => {
    const authIndex = router.stack.findIndex(
      (layer) => layer.handle?.name === "authenticate",
    );
    const firstRouteIndex = router.stack.findIndex((layer) => Boolean(layer.route));
    assert.ok(authIndex >= 0);
    assert.ok(firstRouteIndex > authIndex);
  });

  it("registers validation middleware on every parameterized query body and path", () => {
    const byKey = new Map(routeLayers.map((layer) => [routeKey(layer), layer]));
    for (const key of [
      "GET /activity",
      "PATCH /notifications/preferences",
      "POST /notifications/snooze",
      "PATCH /widget/preferences",
      "GET /weekly-goal-progress",
    ]) {
      const layer = byKey.get(key);
      assert.ok(layer, `missing route ${key}`);
      assert.ok(
        layer.route.stack.length >= 2,
        `${key} should validate before its handler`,
      );
    }

    // The dynamic alert id is validated through router.param for dismiss/pin.
    const alertParamHandlers = router.params.alertId;
    assert.ok(Array.isArray(alertParamHandlers));
    assert.ok(alertParamHandlers.length > 0);
    assert.ok(alertParamHandlers.every((handler) => typeof handler === "function"));
  });

  it("registers the static dismiss-all PATCH before the dynamic pin PATCH", () => {
    const dismissAll = routeLayers.findIndex(
      (layer) => routeKey(layer) === "PATCH /alerts/dismiss-all",
    );
    const dynamicPin = routeLayers.findIndex(
      (layer) => routeKey(layer) === "PATCH /alerts/:alertId/pin",
    );
    assert.ok(dismissAll >= 0 && dynamicPin >= 0);
    assert.ok(dismissAll < dynamicPin);
  });
});
