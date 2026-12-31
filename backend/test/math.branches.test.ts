import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  average,
  clamp01,
  clampInt,
  clampNumber,
  clampPercent,
  formatPercent,
  lerp,
  mean,
  median,
  percentChange,
  percentOf,
  progressPercent,
  randInt,
  roundTo,
  safeDivide,
  sum,
  variance,
  weightedAverage,
} from "../src/utils/math";

const originalRandom = Math.random;

afterEach(() => {
  Math.random = originalRandom;
});

describe("Math helper uncovered branches", () => {
  it("clampNumber normalizes inverted bounds and collapses non-finite values", () => {
    assert.equal(clampNumber(Number.NaN, 3, 9), 3);
    assert.equal(clampNumber(Number.POSITIVE_INFINITY, 3, 9), 3);
    assert.equal(clampNumber(5, 10, 0), 5);
    assert.equal(clampNumber(-1, 10, 0), 0);
    assert.equal(clampNumber(11, 10, 0), 10);
    assert.equal(clampPercent(-0), 0);
    assert.equal(formatPercent(Number.POSITIVE_INFINITY), "0%");
  });

  it("clampInt guards non-finite bounds and rounds the clamped value", () => {
    assert.equal(clampInt(5, Number.NaN, 10), 5);
    assert.equal(clampInt(15, Number.NaN, 10), 10);
    assert.equal(clampInt(5, Number.NaN, Number.NaN), 0);
    assert.equal(clampInt(1.5, 1.8, 1.2), 2);
    assert.equal(clampInt(Number.NaN, 2, 6), 2);
    assert.equal(clamp01(Number.POSITIVE_INFINITY), 0);
  });

  it("lerp keeps finite starts and clamps interpolation inputs", () => {
    assert.equal(lerp(10, Number.NaN, 0.5), 10);
    assert.equal(lerp(10, 20, Number.POSITIVE_INFINITY), 10);
    assert.equal(lerp(0, 100, 0.25), 25);
    assert.equal(lerp(100, 0, 2), 0);
  });

  it("progressPercent guards non-finite bounds and clamps out-of-range values", () => {
    assert.equal(progressPercent(Number.NaN, 0, 100), 0);
    assert.equal(progressPercent(10, Number.NaN, 100), 0);
    assert.equal(progressPercent(10, 0, Number.POSITIVE_INFINITY), 0);
    assert.equal(progressPercent(150, 0, 100), 100);
    assert.equal(progressPercent(-5, 0, 100), 0);
  });

  it("randInt normalizes bounds, uses Math.random and handles non-finite inputs", () => {
    Math.random = () => 0;
    assert.equal(randInt(5, 15), 5);
    Math.random = () => 0.999999;
    assert.equal(randInt(5, 15), 15);
    Math.random = () => 0;
    assert.equal(randInt(10, 2), 2);
    assert.equal(randInt(7, 7), 7);
    Math.random = () => 0.5;
    assert.equal(randInt(Number.NaN, 10), 5);
    assert.equal(randInt(5, Number.NaN), 5);
    assert.equal(randInt(1.2, 3.8), 3);
  });

  it("percentOf and safeDivide guard non-finite operands", () => {
    assert.equal(percentOf(Number.NaN, 100), 0);
    assert.equal(percentOf(5, Number.NaN), 0);
    assert.equal(percentOf(5, Number.POSITIVE_INFINITY), 0);
    assert.equal(percentOf(-1, 4), -25);
    assert.equal(safeDivide(1, Number.NaN, 9), 9);
    assert.equal(safeDivide(Number.POSITIVE_INFINITY, 2, 9), 9);
    assert.equal(safeDivide(1, -0, 9), 9);
    assert.equal(safeDivide(0, 5, 9), 0);
  });

  it("roundTo passes through invalid values and extreme shifts", () => {
    assert.equal(roundTo(Number.POSITIVE_INFINITY, 2), Number.POSITIVE_INFINITY);
    assert.equal(roundTo(1.234, Number.NaN), 1.234);
    assert.equal(roundTo(1.234, Number.POSITIVE_INFINITY), 1.234);
    assert.equal(roundTo(1.234, -2), 1.234);
    assert.equal(roundTo(Number.MAX_VALUE, 2), Number.MAX_VALUE);
    assert.equal(Object.is(roundTo(-0, 0), -0), false);
    assert.equal(roundTo(-0.4, 0), 0);
    assert.equal(roundTo(1.005, 2), 1.01);
  });

  it("mean, average and sum handle custom fallbacks and invalid values", () => {
    assert.equal(mean([1, 2, Number.POSITIVE_INFINITY]), 1.5);
    assert.equal(mean([], -1), -1);
    assert.equal(average([2, 4], 9), 3);
    assert.equal(average([], 9), 9);
    assert.equal(sum([Number.NaN, Number.NEGATIVE_INFINITY]), 0);
  });

  it("percentChange uses absolute baselines and falls back on overflow", () => {
    assert.equal(percentChange(-100, -200), -100);
    assert.equal(percentChange(Number.MIN_VALUE, Number.MAX_VALUE, 7), 7);
    assert.equal(percentChange(10, Number.POSITIVE_INFINITY, 4), 4);
  });

  it("median selects odd middle values and custom fallbacks", () => {
    assert.equal(median([5, 1, 3]), 3);
    assert.equal(median([Number.NaN], 8), 8);
    assert.equal(median([10, 2, 4, 8]), 6);
  });

  it("weightedAverage ignores mismatched lengths, invalid pairs and non-positive weights", () => {
    assert.equal(weightedAverage([10, 20, 30], [1, 1], 99), 15);
    assert.equal(weightedAverage([10, 20, 30], [1, -1, 2], 99), 70 / 3);
    assert.equal(weightedAverage([Number.NaN, 4], [1, 0], 9), 9);
    assert.equal(weightedAverage([], [], 9), 9);
  });

  it("variance computes population variance and guards small samples", () => {
    assert.equal(variance([2, 4]), 1);
    assert.equal(variance([Number.NaN, 10]), 0);
    assert.equal(variance([1, Number.POSITIVE_INFINITY]), 0);
  });
});
