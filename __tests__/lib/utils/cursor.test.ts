/**
 * Tests for the cursor pagination helpers
 */

import {
  FIRST_PAGE_CURSOR,
  cursorFromLink,
  formatCount,
  formatPageCount,
  hasNextPage,
  nextCursor,
  pageRecords,
  prevCursor,
} from "@/lib/utils/cursor";

// A real Laravel cursor: base64url of the JSON that names the last row seen.
const NEXT = "eyJpZCI6MTAwLCJfcG9pbnRzVG9OZXh0SXRlbXMiOnRydWV9";
const PREV = "eyJpZCI6MSwiX3BvaW50c1RvTmV4dEl0ZW1zIjpmYWxzZX0";

const BASE =
  "https://demo.charge.ampeco.tech/public-api/resources/sessions/v1.0";

function answer(options: {
  records?: number;
  next?: string | null;
  prev?: string | null;
}) {
  const { records = 0, next = null, prev = null } = options;
  return {
    data: Array.from({ length: records }, (_, index) => ({ id: index + 1 })),
    links: {
      first: `${BASE}?cursor=`,
      last: null,
      prev: prev ? `${BASE}?cursor=${prev}&per_page=100` : null,
      next: next ? `${BASE}?cursor=${next}&per_page=100` : null,
    },
    meta: {
      path: BASE,
      per_page: 100,
      next_cursor: next,
      prev_cursor: prev,
    },
  };
}

describe("FIRST_PAGE_CURSOR", () => {
  it("should be empty, which is what asks for the first page", () => {
    expect(FIRST_PAGE_CURSOR).toBe("");
  });
});

describe("cursorFromLink", () => {
  it("should read the cursor out of a link", () => {
    expect(cursorFromLink(`${BASE}?cursor=${NEXT}&per_page=100`)).toBe(NEXT);
  });

  it("should read an empty cursor as the empty string, not as absent", () => {
    expect(cursorFromLink(`${BASE}?cursor=`)).toBe("");
  });

  it("should read a cursor out of a relative link", () => {
    expect(cursorFromLink(`/public-api/resources/x?cursor=${NEXT}`)).toBe(NEXT);
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["an empty string", ""],
  ])("should return null for %s", (_label, link) => {
    expect(cursorFromLink(link)).toBeNull();
  });

  it("should return null for a link that carries no cursor", () => {
    expect(cursorFromLink(`${BASE}?per_page=100`)).toBeNull();
  });

  it("should return null rather than throw on a value that is not a URL", () => {
    expect(cursorFromLink("not a url")).toBeNull();
  });
});

describe("nextCursor and prevCursor", () => {
  it("should take the cursors from the answer's own links", () => {
    const response = answer({ records: 100, next: NEXT, prev: PREV });

    expect(nextCursor(response)).toBe(NEXT);
    expect(prevCursor(response)).toBe(PREV);
  });

  it("should give null for the previous page on the first page", () => {
    const response = answer({ records: 100, next: NEXT });

    expect(prevCursor(response)).toBeNull();
    expect(nextCursor(response)).toBe(NEXT);
  });

  it("should give null for the next page on the last page", () => {
    const response = answer({ records: 37, prev: PREV });

    expect(nextCursor(response)).toBeNull();
    expect(prevCursor(response)).toBe(PREV);
  });

  it.each([
    ["undefined, while the query is loading", undefined],
    ["null", null],
    ["a string", "not an answer"],
    ["an answer with no links", { data: [] }],
  ])("should give null for %s", (_label, response) => {
    expect(nextCursor(response)).toBeNull();
    expect(prevCursor(response)).toBeNull();
    expect(hasNextPage(response)).toBe(false);
  });
});

describe("pageRecords", () => {
  it("should give the records the answer holds", () => {
    expect(pageRecords(answer({ records: 3 }))).toHaveLength(3);
  });

  it.each([
    ["undefined", undefined],
    ["an answer with no data", { links: {} }],
    ["an answer whose data is not an array", { data: { id: 1 } }],
  ])("should give an empty array for %s", (_label, response) => {
    expect(pageRecords(response)).toEqual([]);
  });
});

describe("formatCount", () => {
  it.each([
    ["37 records and no next page", 37, false, "37"],
    ["100 records and no next page", 100, false, "100"],
    ["100 records and a next page", 100, true, "100+"],
    ["no records at all", 0, false, "0"],
    ["a listing page of 10 with more to come", 10, true, "10+"],
  ])("should state %s as %s", (_label, count, hasNext, expected) => {
    expect(formatCount(count as number, hasNext as boolean)).toBe(expected);
  });
});

describe("formatPageCount", () => {
  // The table in the story: 100 is the largest per_page the API allows, so a
  // count never states more than that, and says `100+` when more follow.
  it("should state 37 matching records as 37", () => {
    expect(formatPageCount(answer({ records: 37 }))).toBe("37");
  });

  it("should state 100 records with no next page as 100", () => {
    expect(formatPageCount(answer({ records: 100 }))).toBe("100");
  });

  it("should state 240 matching records as 100+", () => {
    expect(formatPageCount(answer({ records: 100, next: NEXT }))).toBe("100+");
  });

  it("should state an empty answer as 0", () => {
    expect(formatPageCount(answer({ records: 0 }))).toBe("0");
  });

  it("should state 0 while the query is still loading", () => {
    expect(formatPageCount(undefined)).toBe("0");
  });
});
