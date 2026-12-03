/**
 * Tests for the route that says which page the widget is shown on
 *
 * @jest-environment node
 */

import { GET } from "@/app/api/widget-context/route";
import { getJwtContext } from "@/lib/auth/get-jwt-context";

jest.mock("@/lib/auth/get-jwt-context", () => ({
  getJwtContext: jest.fn(),
}));

const mockedGetJwtContext = getJwtContext as jest.Mock;

function context(overrides: Record<string, unknown> = {}) {
  return {
    adminId: 21,
    appId: 7,
    widgetId: 50,
    impersonate: true,
    jwtToken: "the-token",
    tenantUrl: "https://demo.charge.ampeco.tech",
    resource: "charge_point",
    resourceId: "12",
    ...overrides,
  };
}

describe("/api/widget-context", () => {
  beforeEach(() => {
    mockedGetJwtContext.mockReset();
  });

  it("should answer with the page and record the token names", async () => {
    mockedGetJwtContext.mockResolvedValue(context());

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      resource: "charge_point",
      resourceId: "12",
    });
  });

  it("should answer with no record on a dashboard", async () => {
    mockedGetJwtContext.mockResolvedValue(
      context({ resource: "dashboards", resourceId: null })
    );

    const response = await GET();

    await expect(response.json()).resolves.toEqual({
      resource: "dashboards",
      resourceId: null,
    });
  });

  it("should never hand the token back to the browser", async () => {
    mockedGetJwtContext.mockResolvedValue(context());

    const body: unknown = await (await GET()).json();

    expect(JSON.stringify(body)).not.toContain("the-token");
    expect(Object.keys(body as object)).toEqual(["resource", "resourceId"]);
  });

  it("should answer 401 when the request carried no validated token", async () => {
    mockedGetJwtContext.mockResolvedValue(null);

    const response = await GET();

    expect(response.status).toBe(401);
  });
});
