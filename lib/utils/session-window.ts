/**
 * The window of sessions a page reports on
 *
 * The sessions listing takes no sort parameter. Unfiltered it is ordered by id
 * ascending, so its first page is the tenant's oldest sessions ever. Asking
 * with `filter[startedAfter]` orders it by `started_at` ascending instead, so
 * the first page is the earliest sessions inside the window.
 *
 * So a window does not deliver the most recent sessions, and one page still
 * holds at most 100 records. What it does is bound the span a figure covers to
 * something the page can state, instead of the whole life of the tenant.
 */

/** How far back a dashboard figure reaches */
export const SESSION_WINDOW_DAYS = 7;

/** How that span is written on a card, for example `Revenue, last 7 days` */
export const SESSION_WINDOW_LABEL = `last ${SESSION_WINDOW_DAYS} days`;

/**
 * The start of the window, as `filter[startedAfter]` expects it
 *
 * The Public API takes an ISO 8601 instant in UTC, as in
 * `2026-11-01T00:00:00Z`. Milliseconds are dropped: they say nothing here, and
 * they would make the value, and so the query key, differ on every call.
 *
 * @param now The instant the window ends, for tests
 * @returns The instant `SESSION_WINDOW_DAYS` before `now`
 */
export function sessionWindowStart(now: Date = new Date()): string {
  const start = new Date(
    now.getTime() - SESSION_WINDOW_DAYS * 24 * 60 * 60 * 1000
  );
  return start.toISOString().replace(/\.\d{3}Z$/, "Z");
}
