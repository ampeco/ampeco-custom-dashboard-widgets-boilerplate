"use client";

/**
 * Listings Client Component
 *
 * Client-side component for displaying charge points and sessions tables,
 * paged with a cursor
 */

import { useState } from "react";
import { useGet } from "@/lib/hooks";
import { SmartTableWrapper } from "./SmartTableWrapper";
import { SessionsTableWrapper } from "./SessionsTableWrapper";
import { CursorPagination } from "./CursorPagination";
import { Loader, Message } from "@ampeco/ampeco-ui";
import {
  FIRST_PAGE_CURSOR,
  formatPageCount,
  nextCursor,
  pageRecords,
  prevCursor,
} from "@/lib/utils/cursor";

export function ListingsClient() {
  // Each table holds the cursor of the page it is showing. An empty cursor is
  // the first page; every other value came out of a `links.next` or
  // `links.prev` the API returned, never built here.
  const [chargePointsCursor, setChargePointsCursor] =
    useState(FIRST_PAGE_CURSOR);
  const [sessionsCursor, setSessionsCursor] = useState(FIRST_PAGE_CURSOR);
  const perPage = 10;

  // Fetch charge points
  const {
    data: chargePointsResponse,
    isLoading: isLoadingChargePoints,
    error: chargePointsError,
  } = useGet("/api/charge-points/v2.0", {
    per_page: perPage,
    cursor: chargePointsCursor,
  });

  // Fetch sessions
  const {
    data: sessionsResponse,
    isLoading: isLoadingSessions,
    error: sessionsError,
  } = useGet("/api/sessions/v1.0", {
    per_page: perPage,
    cursor: sessionsCursor,
  });

  // Extract data arrays from response
  const chargePoints = pageRecords(chargePointsResponse);
  const sessions = pageRecords(sessionsResponse);

  // A cursor answer carries no total, so each table states how many records it
  // is showing and adds a `+` when a next page follows.
  const chargePointsCount = formatPageCount(chargePointsResponse);
  const sessionsCount = formatPageCount(sessionsResponse);

  return (
    <>
      {/* Charge Points Section */}
      <div className="mb-12">
        <h2>Charge Points</h2>

        {isLoadingChargePoints ? (
          <div className="flex items-center justify-center py-12">
            <Loader size="sm" />
          </div>
        ) : chargePointsError ? (
          <div className="flex items-center justify-center py-12">
            <Message
              text={
                "Error loading charge points: " +
                (chargePointsError instanceof Error
                  ? chargePointsError.message
                  : "Unknown error")
              }
            />
          </div>
        ) : (
          <>
            <p>Showing {chargePointsCount} charge point(s)</p>

            {chargePoints.length === 0 ? (
              <div className="py-8 text-center text-lg">
                No charge points found
              </div>
            ) : (
              <SmartTableWrapper data={chargePoints} />
            )}

            <CursorPagination
              prevCursor={prevCursor(chargePointsResponse)}
              nextCursor={nextCursor(chargePointsResponse)}
              onNavigate={setChargePointsCursor}
            />
          </>
        )}
      </div>

      {/* Sessions Section */}
      <div className="mb-12">
        <h2>Sessions</h2>

        {isLoadingSessions ? (
          <div className="flex items-center justify-center py-12">
            <Loader size="sm" />
          </div>
        ) : sessionsError ? (
          <div className="flex items-center justify-center py-12">
            <Message
              text={
                "Error loading sessions: " +
                (sessionsError instanceof Error
                  ? sessionsError.message
                  : "Unknown error")
              }
            />
          </div>
        ) : (
          <>
            <p>Showing {sessionsCount} session(s)</p>

            {sessions.length === 0 ? (
              <div className="py-8 text-center text-lg">No sessions found</div>
            ) : (
              <SessionsTableWrapper data={sessions} />
            )}

            <CursorPagination
              prevCursor={prevCursor(sessionsResponse)}
              nextCursor={nextCursor(sessionsResponse)}
              onNavigate={setSessionsCursor}
            />
          </>
        )}
      </div>
    </>
  );
}
