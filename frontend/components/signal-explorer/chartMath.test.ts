// Lightweight pure-function tests for chartMath.ts, using Node's
// built-in test runner (`node:test` / `node:assert`) rather than
// adding a new test framework dependency — this repo has no existing
// frontend test infrastructure (confirmed during discovery), and
// Node 24's native TypeScript support lets these run directly:
//
//   node --test components/signal-explorer/chartMath.test.ts
//
// Scope is deliberately narrow: only the pure geometry/formatting
// helpers that back drag-to-zoom and hover lookups, which is where a
// silent regression would be hardest to catch via manual/Playwright
// testing alone. Everything else in this feature continues to be
// verified live (see the Phase 3 completion report).

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  computeYDomain,
  findNearestPointIndex,
  formatRelativeTime,
  isDragMeaningful,
  normalizeDragRange,
  timestampToX,
  xToTimestamp,
} from "./chartMath.ts";

test("timestampToX maps the domain start/end to the plot's left/right edges", () => {
  const start = 1000;
  const end = 2000;
  assert.equal(timestampToX(start, start, end, 100, 0), 0);
  assert.equal(timestampToX(end, start, end, 100, 0), 100);
  assert.equal(timestampToX(1500, start, end, 100, 0), 50);
});

test("timestampToX respects padX and falls back to center on a collapsed domain", () => {
  assert.equal(timestampToX(1500, 1000, 2000, 100, 10), 60);
  assert.equal(timestampToX(1500, 1000, 1000, 100, 10), 10 + 50); // collapsed domain -> horizontal center
});

test("xToTimestamp is the inverse of timestampToX", () => {
  const start = 1_700_000_000_000;
  const end = start + 3_600_000; // +1h
  for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
    const x = 8 + frac * (640 - 16);
    const ts = xToTimestamp(x, start, end, 640 - 16, 8);
    const roundTripX = timestampToX(ts, start, end, 640 - 16, 8);
    assert.ok(Math.abs(roundTripX - x) < 1e-6, `round trip failed at frac=${frac}`);
  }
});

test("normalizeDragRange orders left < right regardless of drag direction", () => {
  assert.deepEqual(normalizeDragRange(10, 50), { left: 10, right: 50 });
  assert.deepEqual(normalizeDragRange(50, 10), { left: 10, right: 50 }); // right-to-left drag
  assert.deepEqual(normalizeDragRange(30, 30), { left: 30, right: 30 });
});

test("isDragMeaningful rejects drags under the minimum pixel threshold", () => {
  const { left, right } = normalizeDragRange(100, 104); // 4px, right-to-left irrelevant here
  assert.equal(isDragMeaningful(left, right, 8), false);
});

test("isDragMeaningful accepts drags at or above the minimum pixel threshold", () => {
  const a = normalizeDragRange(100, 108); // exactly 8px
  assert.equal(isDragMeaningful(a.left, a.right, 8), true);
  const b = normalizeDragRange(300, 120); // right-to-left, 180px
  assert.equal(isDragMeaningful(b.left, b.right, 8), true);
});

test("findNearestPointIndex returns the closest point by timestamp", () => {
  const points = [{ t: 0 }, { t: 100 }, { t: 250 }, { t: 400 }];
  const getT = (p: { t: number }) => p.t;
  assert.equal(findNearestPointIndex(points, getT, 10), 0);
  assert.equal(findNearestPointIndex(points, getT, 90), 1);
  assert.equal(findNearestPointIndex(points, getT, 176), 2); // closer to 250 than 100
  assert.equal(findNearestPointIndex(points, getT, 1000), 3); // clamps to the last point
});

test("findNearestPointIndex returns null for an empty array", () => {
  assert.equal(findNearestPointIndex([], (p: { t: number }) => p.t, 50), null);
});

test("formatRelativeTime labels the anchor itself as T=0", () => {
  const anchor = 1_700_000_000_000;
  assert.equal(formatRelativeTime(anchor, anchor), "T=0");
  assert.equal(formatRelativeTime(anchor + 30_000, anchor), "T=0"); // within 60s tolerance
});

test("formatRelativeTime uses a true minus glyph for times before the anchor", () => {
  const anchor = 1_700_000_000_000;
  const sixHoursBefore = anchor - 6 * 3_600_000;
  const label = formatRelativeTime(sixHoursBefore, anchor);
  assert.equal(label, "T−6h");
  assert.ok(!label.includes("-"), "should use U+2212 minus, not a hyphen-minus");
});

test("formatRelativeTime uses a plus sign for times after the anchor", () => {
  const anchor = 1_700_000_000_000;
  const twelveHoursAfter = anchor + 12 * 3_600_000;
  assert.equal(formatRelativeTime(twelveHoursAfter, anchor), "T+12h");
});

test("computeYDomain pads a normal value range without collapsing it", () => {
  const domain = computeYDomain([10, 20, 30], 0.1);
  assert.ok(domain.min < 10);
  assert.ok(domain.max > 30);
});

test("computeYDomain invents a visible span for constant-value series instead of collapsing to zero height", () => {
  const domain = computeYDomain([5, 5, 5, 5]);
  assert.ok(domain.max > domain.min, "constant series must still have a nonzero domain span");
  assert.ok(domain.min < 5 && domain.max > 5);
});

test("computeYDomain handles a constant series of exactly zero", () => {
  const domain = computeYDomain([0, 0, 0]);
  assert.ok(domain.max > domain.min, "zero-constant series must still have a nonzero domain span");
});

test("computeYDomain returns a default domain for no values", () => {
  assert.deepEqual(computeYDomain([]), { min: 0, max: 1 });
});
