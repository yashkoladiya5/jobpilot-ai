import test, { describe, it } from "node:test";
import assert from "node:assert/strict";
import analyticsRoutes from "../src/routes/analytics.routes";

interface RouteLayer {
  name?: string;
  handle?: { name?: string };
  route?: {
    path: string;
    methods: Record<string, boolean>;
    stack: Array<{ name?: string }>;
  };
}

const router = analyticsRoutes as unknown as {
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
  "GET /pipeline",
  "GET /timeline",
  "GET /resume",
  "GET /weekly-summary",
  "GET /custom-range",
  "POST /login-duration",
  "GET /export",
  "GET /retention",
  "GET /productivity-score",
  "GET /health-scorecard",
  "GET /offers",
  "GET /offers/negotiation-insights",
  "GET /offers/leverage",
  "GET /offers/predictor",
  "GET /predict-offer",
  "GET /time-to-hire",
  "GET /interviews",
  "GET /interview-trends",
  "GET /interview-success-rate",
  "GET /interview-success-trend",
  "GET /skills-match",
  "GET /skills-gap",
  "GET /skills-forecast",
  "GET /career-growth",
  "GET /peer-comparison",
  "GET /keyword-match-trend",
  "GET /rejections",
  "GET /conversion-funnel",
  "GET /monthly-funnel-trend",
  "GET /pipeline-mix-shift",
  "GET /stage-velocity",
  "GET /velocity-trend",
  "GET /velocity-status",
  "GET /trend-direction",
  "GET /application-timeline",
  "GET /streak-report",
  "GET /response-time-benchmark",
  "GET /strategy",
  "GET /follow-up-due",
  "GET /job-sources",
  "GET /channel-effectiveness",
  "GET /channel-roi",
  "GET /effectiveness",
  "GET /search-duration",
  "GET /time-of-day-stats",
  "GET /day-of-week-heatmap",
  "GET /application-heatmap",
  "GET /visibility-score",
  "GET /profile-views",
  "GET /ghosting-predictor",
  "GET /networking-roi",
];

describe("analytics router wiring", () => {
  it("mounts every expected method and path exactly once", () => {
    const actual = routeLayers.map(routeKey).sort();
    assert.equal(routeLayers.length, expectedRoutes.length);
    assert.deepEqual(actual, [...expectedRoutes].sort());
  });

  it("authenticates and rate limits before any analytics route", () => {
    const nonRoute = router.stack.filter((layer) => !layer.route);
    assert.ok(nonRoute.length >= 2);
    assert.equal(nonRoute[0].handle?.name, "authenticate");

    const firstRouteIndex = router.stack.findIndex((layer) => Boolean(layer.route));
    const middlewareIndices = router.stack
      .map((layer, index) => ({ layer, index }))
      .filter(({ layer }) => !layer.route)
      .map(({ index }) => index);
    assert.ok(middlewareIndices.length >= 2);
    assert.ok(middlewareIndices[1] < firstRouteIndex);
  });

  it("validates the parameterized query and body routes", () => {
    const byKey = new Map(routeLayers.map((layer) => [routeKey(layer), layer]));
    for (const key of [
      "GET /custom-range",
      "POST /login-duration",
      "GET /monthly-funnel-trend",
      "GET /follow-up-due",
    ]) {
      const layer = byKey.get(key);
      assert.ok(layer, `missing route ${key}`);
      assert.ok(
        layer.route.stack.length >= 2,
        `${key} should validate before its handler`,
      );
    }

    for (const key of [
      "GET /pipeline",
      "GET /timeline",
      "GET /offers",
      "GET /follow-up-due",
    ]) {
      const layer = byKey.get(key);
      assert.ok(layer, `missing route ${key}`);
      assert.equal(layer.route.stack.length >= 1, true);
    }
  });
});
