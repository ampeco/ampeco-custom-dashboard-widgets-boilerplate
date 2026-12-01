/**
 * Cursor pagination helpers
 *
 * Every Public API listing pages with a cursor. A page is asked for with the
 * `cursor` parameter: an empty value for the first page, and afterwards the
 * value carried by the previous answer's `links.next` or `links.prev`.
 *
 * A cursor is never built by hand. The answer's links are full AMPECO URLs, so
 * `cursorFromLink` reads the `cursor` parameter out of one and the widget sends
 * that value on to its own `/api` proxy.
 *
 * Cursor answers carry no total, so a count is the number of records the page
 * holds, with a `+` after it when a next page exists. See `formatCount`.
 */

/**
 * Asks a listing for its first page
 *
 * The parameter has to be sent even though it is empty: a listing that still
 * accepts `page` falls back to page pagination when neither is present.
 */
export const FIRST_PAGE_CURSOR = "";

/**
 * The URLs a cursor answer carries, in its `links` object
 */
export interface CursorLinks {
  first?: string | null;
  last?: string | null;
  prev?: string | null;
  next?: string | null;
}

/**
 * A listing answer paged with a cursor
 *
 * `meta.next_cursor` and `meta.prev_cursor` hold the same values as the links,
 * but AMPECO's own documentation says to take them from the links, so that is
 * what the helpers below read.
 */
export interface CursorResponse<T> {
  data: T[];
  links?: CursorLinks;
  meta?: {
    path?: string;
    per_page?: number;
    next_cursor?: string | null;
    prev_cursor?: string | null;
  };
}

/**
 * Reads the cursor out of a link from a cursor answer
 *
 * @param link A URL from `links.next` or `links.prev`
 * @returns The link's `cursor` value, or null when the link is absent or holds no cursor
 */
export function cursorFromLink(link?: string | null): string | null {
  if (!link) {
    return null;
  }

  try {
    // The base is only used for a relative link; an absolute one ignores it.
    return new URL(link, "https://ampeco.invalid").searchParams.get("cursor");
  } catch {
    return null;
  }
}

/**
 * The cursor that asks for the page after this one
 *
 * @returns The cursor, or null on the last page
 */
export function nextCursor(response: unknown): string | null {
  return cursorFromLink(asCursorResponse(response)?.links?.next);
}

/**
 * The cursor that asks for the page before this one
 *
 * @returns The cursor, or null on the first page
 */
export function prevCursor(response: unknown): string | null {
  return cursorFromLink(asCursorResponse(response)?.links?.prev);
}

/**
 * Whether more records follow the ones in this answer
 */
export function hasNextPage(response: unknown): boolean {
  return nextCursor(response) !== null;
}

/**
 * The records an answer holds
 */
export function pageRecords<T = Record<string, unknown>>(
  response: unknown
): T[] {
  const data = asCursorResponse(response)?.data;
  return Array.isArray(data) ? (data as T[]) : [];
}

/**
 * States a count that has no total behind it
 *
 * A cursor answer says how many records it holds and whether more follow, and
 * nothing about how many match altogether. So 37 records with no next page are
 * stated as `37`, and 100 records with a next page as `100+`.
 *
 * @param count The number of records the answer holds
 * @param hasNext Whether the answer has a next page
 */
export function formatCount(count: number, hasNext: boolean): string {
  return hasNext ? `${count}+` : `${count}`;
}

/**
 * States the count of the records an answer holds, with a `+` when more follow
 */
export function formatPageCount(response: unknown): string {
  return formatCount(pageRecords(response).length, hasNextPage(response));
}

/**
 * Reads an answer as a cursor answer, without trusting its shape
 */
function asCursorResponse(
  response: unknown
): CursorResponse<Record<string, unknown>> | null {
  if (typeof response !== "object" || response === null) {
    return null;
  }
  return response as CursorResponse<Record<string, unknown>>;
}
