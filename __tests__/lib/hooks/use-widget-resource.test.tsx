/**
 * Tests for the hook that reads the record a widget is shown on
 *
 * The claims come back from the widget's own route rather than from the token
 * in the browser, so that a page gets them with either delivery channel and
 * reads only what the middleware verified.
 */

import { ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  useWidgetResource,
  WIDGET_CONTEXT_ENDPOINT,
} from "@/lib/hooks/use-widget-resource";
import { getWidgetToken } from "@/lib/auth/token-store";

jest.mock("@/lib/auth/token-store", () => ({
  getWidgetToken: jest.fn(),
}));

const mockedGetWidgetToken = getWidgetToken as jest.Mock;

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function answer(body: unknown, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    statusText: "",
    json: async () => body,
  } as unknown as Response);
}

describe("useWidgetResource", () => {
  beforeEach(() => {
    mockedGetWidgetToken.mockReturnValue("the-token");
    global.fetch = jest.fn(() =>
      answer({ resource: "charge_point", resourceId: "12" })
    ) as unknown as typeof fetch;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("should report the page and record the route answered with", async () => {
    const { result } = renderHook(() => useWidgetResource(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.resource).toBe("charge_point");
    expect(result.current.resourceId).toBe("12");
  });

  it("should ask the widget's own route, not AMPECO", async () => {
    renderHook(() => useWidgetResource(), { wrapper });

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const [url] = (global.fetch as jest.Mock).mock.calls[0] as [string];
    expect(url).toBe(WIDGET_CONTEXT_ENDPOINT);
  });

  it("should send the token, because the route answers from it", async () => {
    renderHook(() => useWidgetResource(), { wrapper });

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());

    const [, init] = (global.fetch as jest.Mock).mock.calls[0] as [
      string,
      { headers: Record<string, string> },
    ];
    expect(init.headers.Authorization).toBe("Bearer the-token");
  });

  it("should report no record before the answer arrives", () => {
    const { result } = renderHook(() => useWidgetResource(), { wrapper });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.resource).toBe("");
    expect(result.current.resourceId).toBeNull();
  });

  it("should report no record on a dashboard", async () => {
    global.fetch = jest.fn(() =>
      answer({ resource: "dashboards", resourceId: null })
    ) as unknown as typeof fetch;

    const { result } = renderHook(() => useWidgetResource(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.resource).toBe("dashboards");
    expect(result.current.resourceId).toBeNull();
  });

  it("should report the failure rather than an empty record", async () => {
    global.fetch = jest.fn(() =>
      answer({ error: "Missing JWT token" }, 401)
    ) as unknown as typeof fetch;

    const { result } = renderHook(() => useWidgetResource(), { wrapper });

    await waitFor(() => expect(result.current.error).not.toBeNull());

    expect(result.current.resourceId).toBeNull();
  });
});
