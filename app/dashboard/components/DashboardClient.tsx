"use client";

import { useMemo } from "react";
import { useGet } from "@/lib/hooks";
import { Card } from "@ampeco/ampeco-ui";
import { EnergyChart } from "./EnergyChart";
import { SessionsStatusChart } from "./SessionsStatusChart";
import { RevenueChart } from "./RevenueChart";
import { DailySessionCountChart } from "./DailySessionCountChart";
import { PowerConsumptionChart } from "./PowerConsumptionChart";
import {
  FIRST_PAGE_CURSOR,
  formatPageCount,
  hasNextPage,
  pageRecords,
} from "@/lib/utils/cursor";
import {
  SESSION_WINDOW_LABEL,
  sessionWindowStart,
} from "@/lib/utils/session-window";

export function DashboardClient() {
  // Fetch data using generic hooks
  const {
    data: chargePointsResponse,
    isLoading: isLoadingChargePoints,
    error: chargePointsError,
  } = useGet("/api/charge-points/v2.0", {
    per_page: 100,
    cursor: FIRST_PAGE_CURSOR,
  });

  // Held for the life of the page: the value is part of the query key, so
  // recomputing it on each render would ask for a slightly different window
  // and start a new query every second.
  const windowStart = useMemo(() => sessionWindowStart(), []);

  // The sessions these cards and charts describe.
  //
  // Unfiltered, the listing is ordered by id ascending, so its first page is
  // the tenant's oldest sessions ever. Asking with `startedAfter` orders it by
  // `started_at` ascending instead, so this page holds the earliest sessions
  // inside the window. The window bounds the span these figures cover; it does
  // not make them the most recent sessions, and on a tenant with more than 100
  // sessions a week they are the first 100 of that week. The note under the
  // cards says so.
  const {
    data: sessionsResponse,
    isLoading: isLoadingSessions,
    error: sessionsError,
  } = useGet("/api/sessions/v1.0", {
    "filter[startedAfter]": windowStart,
    per_page: 100,
    cursor: FIRST_PAGE_CURSOR,
  });

  // Asked for separately, and without a window: a session that started before
  // it can still be charging now.
  const {
    data: activeSessionsResponse,
    isLoading: isLoadingActiveSessions,
    error: activeSessionsError,
  } = useGet("/api/sessions/v1.0", {
    "filter[status]": "active",
    per_page: 100,
    cursor: FIRST_PAGE_CURSOR,
  });

  // Show loading state
  if (isLoadingChargePoints || isLoadingSessions || isLoadingActiveSessions) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-500">Loading dashboard data...</div>
      </div>
    );
  }

  // Show error state
  if (chargePointsError || sessionsError || activeSessionsError) {
    const errorMessage =
      chargePointsError?.message ||
      sessionsError?.message ||
      activeSessionsError?.message ||
      "Unknown error";
    return (
      <div className="bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-900 rounded-lg p-4">
        <h2 className="text-lg font-semibold text-red-800 dark:text-red-200 mb-2">
          Error Loading Dashboard
        </h2>
        <p className="text-red-700 dark:text-red-300">{errorMessage}</p>
      </div>
    );
  }

  // Both listings are paged with a cursor, so an answer holds at most the
  // first 100 records and says nothing about how many match altogether.
  const chargePoints = pageRecords(chargePointsResponse);
  const sessions = pageRecords(sessionsResponse);

  // Stated as `100+` when a next page follows, because there is no total.
  const sessionCount = formatPageCount(sessionsResponse);

  // The same rule for the sessions charging now. An operator rarely has 100 at
  // once, so in practice this card is exact.
  const activeSessions = formatPageCount(activeSessionsResponse);

  // The figures below the card rest on one page of the window, so they say so
  // when the window holds more sessions than one page.
  const moreSessions = hasNextPage(sessionsResponse);

  // An empty window is worth saying out loud: without it the page shows zeros
  // and five empty charts with nothing to explain them.
  const sessionsInWindow = sessions.length;

  // `charge-points/v2.0` has no filter for the status, so the counts below are
  // taken from the charge points this one answer holds rather than asked for
  // one status at a time. The note under the cards says so when more follow.
  const moreChargePoints = hasNextPage(chargePointsResponse);

  // The denominator is a count of a cursor page, so it carries the same `+` as
  // any other: `100+` while a next page follows.
  const chargePointsSeen = formatPageCount(chargePointsResponse);

  // Calculate KPIs for charge points by status. `charge-points/v2.0` states a
  // charge point that is fully operative as `enabled`; `active` is a v1.0
  // value and matches nothing here.
  const enabledChargePoints = chargePoints.filter(
    (cp) =>
      cp && typeof cp === "object" && "status" in cp && cp.status === "enabled"
  ).length;
  const disabledChargePoints = chargePoints.filter(
    (cp) =>
      cp && typeof cp === "object" && "status" in cp && cp.status === "disabled"
  ).length;
  const outOfOrderChargePoints = chargePoints.filter(
    (cp) =>
      cp &&
      typeof cp === "object" &&
      "status" in cp &&
      cp.status === "out of order"
  ).length;
  const demoChargePoints = chargePoints.filter(
    (cp) =>
      cp && typeof cp === "object" && "status" in cp && cp.status === "demo"
  ).length;
  const energyDelivered = sessions.reduce((sum: number, s) => {
    // Try 'energy' first, then 'energy_delivered' as fallback
    let energy = 0;
    if (s && typeof s === "object") {
      if ("energy" in s) {
        energy = Number(s.energy) || 0;
      } else if ("energy_delivered" in s) {
        energy = Number(s.energy_delivered) || 0;
      }
    }
    return sum + (isNaN(energy) ? 0 : energy);
  }, 0);
  const revenue = sessions.reduce((sum: number, s) => {
    // Try 'totalAmount.withTax' first, then 'amount', then 'cost' as fallback
    let revenue = 0;
    if (s && typeof s === "object") {
      if (
        "totalAmount" in s &&
        s.totalAmount &&
        typeof s.totalAmount === "object" &&
        "withTax" in s.totalAmount
      ) {
        revenue = Number(s.totalAmount.withTax) || 0;
      } else if ("amount" in s) {
        revenue = Number(s.amount) || 0;
      } else if ("cost" in s) {
        revenue = Number(s.cost) || 0;
      }
    }
    return sum + (isNaN(revenue) ? 0 : revenue);
  }, 0);

  return (
    <div className="grid md:grid-cols-12 gap-4">
      {/* 2/3 width */}
      <Card
        header="Active Sessions"
        showFooter={false}
        className="md:col-span-8"
      >
        <div className="flex items-baseline">
          <span className="text-3xl font-bold">{activeSessions}</span>
          <span className="ml-2 text-sm text-gray-500">currently charging</span>
        </div>
      </Card>

      {/* 1/3 width */}
      <Card
        header={`Energy Delivered, ${SESSION_WINDOW_LABEL}`}
        showFooter={false}
        className="md:col-span-4"
      >
        <div className="flex items-baseline">
          <span className="text-3xl font-bold">
            {energyDelivered.toFixed(2)}
          </span>
          <span className="ml-2 text-sm text-gray-500">kWh</span>
        </div>
      </Card>

      {/* 1/3 width */}
      <Card
        header={`Revenue, ${SESSION_WINDOW_LABEL}`}
        showFooter={false}
        className="md:col-span-4"
      >
        <div className="flex items-baseline">
          <span className="text-3xl font-bold">${revenue.toFixed(2)}</span>
        </div>
      </Card>

      {/* 2/3 width */}
      <Card
        header={`Sessions, ${SESSION_WINDOW_LABEL}`}
        showFooter={false}
        className="md:col-span-8"
      >
        <div className="flex items-baseline">
          <span className="text-3xl font-bold">{sessionCount}</span>
          <span className="ml-2 text-sm text-gray-500">
            session{sessionCount === "1" ? "" : "s"}
          </span>
        </div>
      </Card>

      {/* What the window covers, and what it leaves out */}
      <p className="md:col-span-12 text-sm text-gray-500">
        {sessionsInWindow === 0
          ? `No sessions started in the ${SESSION_WINDOW_LABEL}.`
          : moreSessions
            ? `Energy, revenue and session counts cover the first 100 sessions started in the ${SESSION_WINDOW_LABEL}, earliest first. Active sessions is not limited to that window.`
            : `Energy, revenue and session counts cover the ${SESSION_WINDOW_LABEL}. Active sessions is not limited to that window.`}
      </p>

      {/* 1/4 width */}
      <Card
        header="Enabled Charge Points"
        showFooter={false}
        className="md:col-span-3"
      >
        <div className="flex items-baseline">
          <span className="text-3xl font-bold">{enabledChargePoints}</span>
          <span className="ml-2 text-sm text-gray-500">
            of {chargePointsSeen}
          </span>
        </div>
      </Card>

      {/* 1/4 width */}
      <Card
        header="Disabled Charge Points"
        showFooter={false}
        className="md:col-span-3"
      >
        <div className="flex items-baseline">
          <span className="text-3xl font-bold">{disabledChargePoints}</span>
          <span className="ml-2 text-sm text-gray-500">
            of {chargePointsSeen}
          </span>
        </div>
      </Card>

      {/* 1/4 width */}
      <Card header="Out of Order" showFooter={false} className="md:col-span-3">
        <div className="flex items-baseline">
          <span className="text-3xl font-bold">{outOfOrderChargePoints}</span>
          <span className="ml-2 text-sm text-gray-500">
            of {chargePointsSeen}
          </span>
        </div>
      </Card>

      {/* 1/4 width */}
      <Card
        header="Demo Charge Points"
        showFooter={false}
        className="md:col-span-3"
      >
        <div className="flex items-baseline">
          <span className="text-3xl font-bold">{demoChargePoints}</span>
          <span className="ml-2 text-sm text-gray-500">
            of {chargePointsSeen}
          </span>
        </div>
      </Card>

      {/* The four counts above come from one page of charge points */}
      {moreChargePoints && (
        <p className="md:col-span-12 text-sm text-gray-500">
          Based on the first 100 charge points.
        </p>
      )}

      {/* The charts are far below the note above, and rest on the same page */}
      {moreSessions && (
        <p className="md:col-span-12 text-sm text-gray-500">
          The charts below plot the same first 100 sessions started in the{" "}
          {SESSION_WINDOW_LABEL}.
        </p>
      )}

      {/* Full width */}
      <Card
        header={`Power Consumption, ${SESSION_WINDOW_LABEL}`}
        className="md:col-span-12"
      >
        <PowerConsumptionChart sessions={sessions} />
      </Card>

      {/* 1/2 width */}
      <Card
        header={`Sessions by Status, ${SESSION_WINDOW_LABEL}`}
        className="md:col-span-6"
      >
        <SessionsStatusChart sessions={sessions} />
      </Card>

      {/* 1/2 width */}
      <Card
        header={`Energy Delivered Over Time, ${SESSION_WINDOW_LABEL}`}
        className="md:col-span-6"
      >
        <EnergyChart sessions={sessions} />
      </Card>

      {/* 1/2 width */}
      <Card
        header={`Revenue Over Time, ${SESSION_WINDOW_LABEL}`}
        className="md:col-span-6"
      >
        <RevenueChart sessions={sessions} />
      </Card>

      {/* 1/2 width */}
      <Card
        header={`Daily Session Count, ${SESSION_WINDOW_LABEL}`}
        className="md:col-span-6"
      >
        <DailySessionCountChart sessions={sessions} />
      </Card>
    </div>
  );
}
