/**
 * Tests for the dashboard's two session queries
 *
 * The sessions listing answers the oldest sessions first, so what the page
 * asks for is what decides whether its figures describe this week or the
 * tenant's first hundred sessions ever.
 */

import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { DashboardClient } from "@/app/dashboard/components/DashboardClient";
import {
  SESSION_WINDOW_LABEL,
  sessionWindowStart,
} from "@/lib/utils/session-window";

type Params = Record<string, string | number | boolean>;

const calls: { endpoint: string; params: Params }[] = [];
const answers = new Map<string, unknown>();

jest.mock("@/lib/hooks", () => ({
  useGet: (endpoint: string, params: Params) => {
    calls.push({ endpoint, params });
    const key = `${endpoint}|${params["filter[status]"] ?? ""}`;
    return {
      data: answers.get(key) ?? { data: [], links: {} },
      isLoading: false,
      error: null,
    };
  },
}));

jest.mock("@ampeco/ampeco-ui", () => ({
  Card: ({
    header,
    children,
  }: {
    header: string;
    children: React.ReactNode;
  }) => (
    <section>
      <h2>{header}</h2>
      {children}
    </section>
  ),
}));

jest.mock("@/app/dashboard/components/EnergyChart", () => ({
  EnergyChart: () => <div />,
}));
jest.mock("@/app/dashboard/components/SessionsStatusChart", () => ({
  SessionsStatusChart: () => <div />,
}));
jest.mock("@/app/dashboard/components/RevenueChart", () => ({
  RevenueChart: () => <div />,
}));
jest.mock("@/app/dashboard/components/DailySessionCountChart", () => ({
  DailySessionCountChart: () => <div />,
}));
jest.mock("@/app/dashboard/components/PowerConsumptionChart", () => ({
  PowerConsumptionChart: () => <div />,
}));

/** The call the page made for the sessions its figures and charts describe */
function windowQuery() {
  return calls.find(
    (call) =>
      call.endpoint === "/api/sessions/v1.0" && !call.params["filter[status]"]
  );
}

/** The call the page made for the sessions charging now */
function activeQuery() {
  return calls.find(
    (call) =>
      call.endpoint === "/api/sessions/v1.0" &&
      call.params["filter[status]"] === "active"
  );
}

beforeEach(() => {
  calls.length = 0;
  answers.clear();
});

describe("DashboardClient session queries", () => {
  it("asks for the sessions charging now, rather than counting a page of old ones", () => {
    render(<DashboardClient />);

    expect(activeQuery()).toBeDefined();
    expect(activeQuery()!.params).toMatchObject({
      "filter[status]": "active",
      per_page: 100,
      cursor: "",
    });
    // A session that started before the window can still be charging
    expect(activeQuery()!.params["filter[startedAfter]"]).toBeUndefined();
  });

  it("asks for exactly the window the helper defines, not merely a past date", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-03T09:30:00Z"));

    render(<DashboardClient />);

    // The value the helper gives for this instant, and nothing else: a
    // hardcoded or wider window has to fail here
    expect(windowQuery()!.params["filter[startedAfter]"]).toBe(
      sessionWindowStart(new Date("2026-12-03T09:30:00Z"))
    );
    expect(windowQuery()!.params["filter[startedAfter]"]).toBe(
      "2026-11-26T09:30:00Z"
    );

    jest.useRealTimers();
  });

  it("holds the window still while the page stays open, so it does not start a query a second", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-03T09:30:00Z"));
    const { rerender } = render(<DashboardClient />);
    const first = windowQuery()!.params["filter[startedAfter]"];

    // Far enough that a window recomputed per render would move
    jest.setSystemTime(new Date("2026-12-03T09:45:17Z"));
    rerender(<DashboardClient />);

    const asked = calls
      .filter((call) => call.endpoint === "/api/sessions/v1.0")
      .map((call) => call.params["filter[startedAfter]"])
      .filter(Boolean);

    expect(new Set(asked).size).toBe(1);
    expect(asked[0]).toBe(first);

    jest.useRealTimers();
  });

  it("counts the charging sessions by the page rule, not by filtering the window", () => {
    answers.set("/api/sessions/v1.0|active", {
      data: Array.from({ length: 100 }, (_, i) => ({
        id: i,
        status: "active",
      })),
      links: { next: "https://tenant.example/sessions?cursor=next-page" },
    });

    render(<DashboardClient />);

    expect(screen.getByText("100+")).toBeInTheDocument();
  });

  it("sums only the sessions in the window, and labels the cards with it", () => {
    answers.set("/api/sessions/v1.0|", {
      data: [
        { id: 1, energy: 10, totalAmount: { withTax: 4 } },
        { id: 2, energy: 5.5, totalAmount: { withTax: 1.25 } },
      ],
      links: {},
    });

    render(<DashboardClient />);

    expect(screen.getByText("15.50")).toBeInTheDocument();
    expect(screen.getByText("$5.25")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: `Energy Delivered, ${SESSION_WINDOW_LABEL}`,
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: `Revenue, ${SESSION_WINDOW_LABEL}` })
    ).toBeInTheDocument();
  });

  it("says when the window holds more sessions than the page it read", () => {
    answers.set("/api/sessions/v1.0|", {
      data: [{ id: 1, energy: 1 }],
      links: { next: "https://tenant.example/sessions?cursor=next-page" },
    });

    render(<DashboardClient />);

    expect(
      screen.getByText(
        `Energy, revenue and session counts cover the first 100 sessions started in the ${SESSION_WINDOW_LABEL}, earliest first. Active sessions is not limited to that window.`
      )
    ).toBeInTheDocument();
    // The charts sit far below that line, so they are told separately
    expect(
      screen.getByText(
        `The charts below plot the same first 100 sessions started in the ${SESSION_WINDOW_LABEL}.`
      )
    ).toBeInTheDocument();
  });

  it("does not claim a first 100 when the window fits in one page", () => {
    answers.set("/api/sessions/v1.0|", {
      data: [{ id: 1, energy: 1 }],
      links: {},
    });

    render(<DashboardClient />);

    expect(screen.queryByText(/first 100 sessions/)).toBeNull();
    expect(
      screen.getByText(
        `Energy, revenue and session counts cover the ${SESSION_WINDOW_LABEL}. Active sessions is not limited to that window.`
      )
    ).toBeInTheDocument();
  });

  it("says so when the window holds no sessions at all", () => {
    answers.set("/api/sessions/v1.0|", { data: [], links: {} });

    render(<DashboardClient />);

    expect(
      screen.getByText(`No sessions started in the ${SESSION_WINDOW_LABEL}.`)
    ).toBeInTheDocument();
  });

  it("no longer claims a total it cannot have", () => {
    render(<DashboardClient />);

    expect(screen.queryByText(/^Total /)).toBeNull();
  });
});
