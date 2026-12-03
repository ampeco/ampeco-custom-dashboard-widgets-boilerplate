/**
 * Tests for the window of sessions a dashboard figure covers
 */

import {
  SESSION_WINDOW_DAYS,
  SESSION_WINDOW_LABEL,
  sessionWindowStart,
} from "@/lib/utils/session-window";

describe("sessionWindowStart", () => {
  it("is the configured number of days before the instant given", () => {
    const now = new Date("2026-12-03T09:30:00Z");

    expect(sessionWindowStart(now)).toBe("2026-11-26T09:30:00Z");
  });

  it("asks in UTC whatever the machine's time zone", () => {
    // Built from local-time parts, so the instant depends on the machine's
    // zone. The value sent is that same instant seven days earlier, written
    // in UTC — not the local wall clock with a `Z` stuck on the end.
    const now = new Date(2026, 11, 3, 9, 30, 0);
    const expected = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    expect(sessionWindowStart(now)).toBe(
      expected.toISOString().replace(/\.\d{3}Z$/, "Z")
    );
    expect(Date.parse(sessionWindowStart(now))).toBe(expected.getTime());
  });

  it("drops the milliseconds, so the same instant gives the same value", () => {
    const now = new Date("2026-12-03T09:30:00.123Z");

    expect(sessionWindowStart(now)).toBe("2026-11-26T09:30:00Z");
    expect(sessionWindowStart(now)).toBe(sessionWindowStart(now));
  });

  it("crosses a month and a year boundary", () => {
    expect(sessionWindowStart(new Date("2027-01-03T00:00:00Z"))).toBe(
      "2026-12-27T00:00:00Z"
    );
  });

  it("defaults to now", () => {
    const before = Date.now() - SESSION_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    const start = Date.parse(sessionWindowStart());
    const after = Date.now() - SESSION_WINDOW_DAYS * 24 * 60 * 60 * 1000;

    expect(start).toBeGreaterThanOrEqual(before - 1000);
    expect(start).toBeLessThanOrEqual(after + 1000);
  });
});

describe("SESSION_WINDOW_LABEL", () => {
  it("says the same span the start is computed from", () => {
    expect(SESSION_WINDOW_LABEL).toBe(`last ${SESSION_WINDOW_DAYS} days`);
  });
});
