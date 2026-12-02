/**
 * Widget Page
 *
 * Single metric widget with auto-refresh (for 1/3 or 2/3 width display)
 */

"use client";

import { useEffect } from "react";
import { useGet } from "@/lib/hooks";
import { WidgetLayout } from "@/components/layout/WidgetLayout";
import { Card, Loader, Message } from "@ampeco/ampeco-ui";
import { autoAdjustHeight } from "@/lib/utils/iframe-communication";
import { getAmpecoBaseDomain } from "@/lib/config/ampeco";
import { FIRST_PAGE_CURSOR, formatPageCount } from "@/lib/utils/cursor";

export default function WidgetPage() {
  // Fetch active sessions using generic hook with auto-refresh.
  //
  // The sessions listing takes its filters as `filter[...]`, with the field
  // name in camelCase. A plain `status` parameter is not a filter and is
  // ignored, which is what used to make this card count every session.
  //
  // `cursor` asks for the first page. It has to be sent even though it is
  // empty: without it the listing falls back to page pagination.
  const {
    data: sessionsResponse,
    isLoading,
    error,
  } = useGet(
    "/api/sessions/v1.0",
    {
      "filter[status]": "active",
      per_page: 100,
      cursor: FIRST_PAGE_CURSOR,
    },
    {
      refetchInterval: 30 * 1000, // Auto-refresh every 30 seconds
    }
  );

  // A cursor answer has no total, so the card states how many sessions the
  // first page holds, and adds a `+` when a next page follows: `100+`.
  const activeSessions = formatPageCount(sessionsResponse);

  useEffect(() => {
    // Auto-adjust iframe height
    const baseDomain = getAmpecoBaseDomain();
    if (baseDomain) {
      autoAdjustHeight(`https://${baseDomain}`);
    }
  }, []);

  return (
    <WidgetLayout>
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader size="sm" />
        </div>
      ) : error ? (
        <Message
          text={
            "Error loading sessions: " +
            (error instanceof Error ? error.message : "Unknown error")
          }
        />
      ) : (
        <Card header="Active sessions" showHeader showFooter={false}>
          <div className="text-4xl font-bold">{activeSessions}</div>
        </Card>
      )}
    </WidgetLayout>
  );
}
