"use client";

/**
 * Cursor Pagination Control
 *
 * A cursor answer says only whether a page comes before this one and whether
 * one comes after. It never says how many pages there are, so there are no
 * page numbers to offer and no last page to jump to: the control is Previous
 * and Next, each enabled only when the answer carried that link.
 *
 * The library's `Pagination` component cannot be used here. It takes
 * `totalItems` and `pageSize` and renders numbered pages from them, and a
 * cursor answer has no total to give it.
 */

import { Button } from "@ampeco/ampeco-ui";

interface CursorPaginationProps {
  /** The cursor for the previous page, or null on the first page */
  prevCursor: string | null;
  /** The cursor for the next page, or null on the last page */
  nextCursor: string | null;
  /** Asks for the page the given cursor points at */
  onNavigate: (cursor: string) => void;
}

export function CursorPagination({
  prevCursor,
  nextCursor,
  onNavigate,
}: CursorPaginationProps) {
  // One page of records in total: nothing to move between.
  if (!prevCursor && !nextCursor) {
    return null;
  }

  return (
    <div className="p-4 flex items-center justify-center gap-2">
      <Button
        type="button"
        variant="outline"
        disabled={!prevCursor}
        onClick={() => prevCursor && onNavigate(prevCursor)}
      >
        Previous
      </Button>
      <Button
        type="button"
        variant="outline"
        disabled={!nextCursor}
        onClick={() => nextCursor && onNavigate(nextCursor)}
      >
        Next
      </Button>
    </div>
  );
}
