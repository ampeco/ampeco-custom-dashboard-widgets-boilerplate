/**
 * Tests for the API client's error reporting
 *
 * @jest-environment node
 */

import { ApiService } from "@/lib/services/api";
import {
  ApiCredentialsRejectedError,
  ApiRequestError,
  ApiUnreachableError,
  ImpersonationRequiredError,
} from "@/lib/utils/api-error";
import { getJwtContext } from "@/lib/auth/get-jwt-context";
import type { AmpecoCredentials } from "@/lib/config/ampeco";
import { clearCachedBearerToken } from "@/lib/services/ampeco-token";

let requireImpersonation = false;
let credentials: AmpecoCredentials = { kind: "legacy", apiToken: "api-token" };

jest.mock("@/lib/config/ampeco", () => ({
  getAmpecoConfig: () => ({
    credentials,
    requireImpersonation,
    urls: {
      apiBase: "https://demo.charge.ampeco.tech/public-api/resources",
      tenant: "https://demo.charge.ampeco.tech",
      tokenEndpoint: "https://demo.charge.ampeco.tech/public-api/oauth/token",
    },
  }),
}));

jest.mock("@/lib/auth/get-jwt-context", () => ({
  getJwtContext: jest.fn(async () => ({
    adminId: 1,
    appId: 2,
    widgetId: 3,
    impersonate: true,
    jwtToken: "widget-jwt",
    tenantUrl: "https://demo.charge.ampeco.tech",
  })),
}));

const mockedGetJwtContext = getJwtContext as jest.Mock;

/**
 * The context the middleware puts in the request headers after it has verified
 * the widget token
 */
function jwtContext(impersonate: boolean) {
  return {
    adminId: 1,
    appId: 2,
    widgetId: 3,
    impersonate,
    jwtToken: "widget-jwt",
    tenantUrl: "https://demo.charge.ampeco.tech",
  };
}

function jsonResponse(body: unknown, status: number) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: "",
    headers: { get: () => "application/json" },
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

describe("ApiService.request", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    requireImpersonation = false;
    credentials = { kind: "legacy", apiToken: "api-token" };
    clearCachedBearerToken();
    mockedGetJwtContext.mockResolvedValue(jwtContext(true));
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("should keep the status AMPECO answered instead of losing it", async () => {
    global.fetch = jest.fn(async () =>
      jsonResponse({ message: "This action is unauthorized." }, 403)
    ) as unknown as typeof fetch;

    await expect(
      new ApiService().request("charge-points/v2.0")
    ).rejects.toMatchObject({
      status: 403,
      message: "This action is unauthorized.",
    });
  });

  it("should throw an error the catch cannot flatten to Unknown error", async () => {
    global.fetch = jest.fn(async () =>
      jsonResponse({ message: "Unauthenticated." }, 401)
    ) as unknown as typeof fetch;

    const error = await new ApiService()
      .request("charge-points/v2.0")
      .catch((thrown: unknown) => thrown);

    // The old client threw a plain object, so its own catch rethrew
    // "API request failed: Unknown error" and the status was gone.
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain("Unknown error");
  });

  it("should keep AMPECO's field validation errors for a form to show", async () => {
    global.fetch = jest.fn(async () =>
      jsonResponse(
        {
          message: "The given data was invalid.",
          errors: { name: ["The name field is required."] },
        },
        422
      )
    ) as unknown as typeof fetch;

    await expect(
      new ApiService().request("charge-points/v2.0", { method: "POST" })
    ).rejects.toMatchObject({
      status: 422,
      errors: { name: ["The name field is required."] },
    });
  });

  it("should drop field errors that do not have AMPECO's shape", async () => {
    global.fetch = jest.fn(async () =>
      jsonResponse({ message: "Invalid.", errors: "not-a-map" }, 422)
    ) as unknown as typeof fetch;

    const error = (await new ApiService()
      .request("charge-points/v2.0")
      .catch((thrown: unknown) => thrown)) as ApiRequestError;

    expect(error.status).toBe(422);
    expect(error.errors).toBeUndefined();
  });

  it("should report a call that never reached AMPECO separately", async () => {
    global.fetch = jest.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;

    const error = await new ApiService()
      .request("charge-points/v2.0")
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiUnreachableError);
    expect(error).not.toBeInstanceOf(ApiRequestError);
  });

  it("should carry the status of a non-JSON error answer", async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 502,
      statusText: "",
      headers: { get: () => "text/html" },
      text: async () => "<html>gateway</html>",
    })) as unknown as typeof fetch;

    const error = (await new ApiService()
      .request("charge-points/v2.0")
      .catch((thrown: unknown) => thrown)) as ApiRequestError;

    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error.status).toBe(502);
    // Over HTTP/2 there is no status text, so the message must not trail off.
    expect(error.message).toBe("API request failed: 502");
  });

  it("should still return the body of a successful call", async () => {
    global.fetch = jest.fn(async () =>
      jsonResponse({ data: [{ id: 1 }] }, 200)
    ) as unknown as typeof fetch;

    await expect(
      new ApiService().request("charge-points/v2.0")
    ).resolves.toEqual({ data: [{ id: 1 }] });
  });
});

describe("ApiService.request with REQUIRE_IMPERSONATION", () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn(async () => jsonResponse({ data: [] }, 200));

  beforeEach(() => {
    requireImpersonation = true;
    fetchMock.mockClear();
    global.fetch = fetchMock as unknown as typeof fetch;
    mockedGetJwtContext.mockResolvedValue(jwtContext(true));
  });

  afterEach(() => {
    global.fetch = originalFetch;
    requireImpersonation = false;
    jest.restoreAllMocks();
  });

  it("should not call AMPECO when the widget token has impersonation off", async () => {
    mockedGetJwtContext.mockResolvedValue(jwtContext(false));

    const error = await new ApiService()
      .request("charge-points/v2.0")
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ImpersonationRequiredError);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect((error as ApiRequestError).status).toBe(403);
    expect((error as Error).message).toBe(
      'Turn on "Enable admin user impersonation" in this widget\'s settings.'
    );
    // The point of the setting: the API token owner's data is never read.
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("should call AMPECO when the widget token has impersonation on", async () => {
    await expect(
      new ApiService().request("charge-points/v2.0")
    ).resolves.toEqual({ data: [] });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("should refuse a token handed in that is not the one verified for this request", async () => {
    const error = await new ApiService()
      .request("charge-points/v2.0", { jwtToken: "another-widget-jwt" })
      .catch((thrown: unknown) => thrown);

    // The widget has no verified impersonate claim for that token, so it has
    // nothing to decide the call on.
    expect(error).toBeInstanceOf(ImpersonationRequiredError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("should call AMPECO for the request's own token handed in explicitly", async () => {
    await expect(
      new ApiService().request("charge-points/v2.0", {
        jwtToken: "widget-jwt",
      })
    ).resolves.toEqual({ data: [] });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("ApiService.request without REQUIRE_IMPERSONATION", () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn(async () => jsonResponse({ data: [] }, 200));

  beforeEach(() => {
    requireImpersonation = false;
    fetchMock.mockClear();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it("should keep calling AMPECO when the widget token has impersonation off", async () => {
    mockedGetJwtContext.mockResolvedValue(jwtContext(false));

    await expect(
      new ApiService().request("charge-points/v2.0")
    ).resolves.toEqual({ data: [] });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("should still refuse a request that has no widget token at all", async () => {
    mockedGetJwtContext.mockResolvedValue(null);

    await expect(
      new ApiService().request("charge-points/v2.0")
    ).rejects.toThrow("Authentication required");

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("ApiService.request with each credential shape", () => {
  const originalFetch = global.fetch;

  /** Reads the Authorization header the client sent on a call */
  function authHeaderOf(fetchMock: jest.Mock): string {
    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    return (init.headers as Record<string, string>).Authorization;
  }

  beforeEach(() => {
    requireImpersonation = false;
    clearCachedBearerToken();
    mockedGetJwtContext.mockResolvedValue(jwtContext(true));
  });

  afterEach(() => {
    global.fetch = originalFetch;
    credentials = { kind: "legacy", apiToken: "api-token" };
    clearCachedBearerToken();
    jest.restoreAllMocks();
  });

  it("should send a legacy token as the bearer, unchanged", async () => {
    credentials = { kind: "legacy", apiToken: "api-token" };
    const fetchMock = jest.fn(async () => jsonResponse({ data: [] }, 200));
    global.fetch = fetchMock as unknown as typeof fetch;

    await new ApiService().request("charge-points/v2.0");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(authHeaderOf(fetchMock)).toBe("Bearer api-token:widget-jwt");
  });

  it("should send the exchanged bearer token in place of the legacy one", async () => {
    credentials = {
      kind: "clientCredentials",
      clientId: "42",
      clientSecret: "a-client-secret",
    };
    const fetchMock = jest.fn(async (url: string) =>
      url.endsWith("/public-api/oauth/token")
        ? jsonResponse(
            {
              access_token: "exchanged-bearer",
              token_type: "Bearer",
              expires_in: 3600,
            },
            200
          )
        : jsonResponse({ data: [] }, 200)
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    await new ApiService().request("charge-points/v2.0");

    // The impersonation header keeps its shape; only the token changes.
    const [, resourceCall] = fetchMock.mock.calls as unknown as [
      string,
      RequestInit,
    ][];
    expect(resourceCall[1].headers as Record<string, string>).toMatchObject({
      Authorization: "Bearer exchanged-bearer:widget-jwt",
    });
  });

  it("should exchange once and reuse the bearer across calls", async () => {
    credentials = {
      kind: "clientCredentials",
      clientId: "42",
      clientSecret: "a-client-secret",
    };
    const fetchMock = jest.fn(async (url: string) =>
      url.endsWith("/public-api/oauth/token")
        ? jsonResponse(
            {
              access_token: "exchanged-bearer",
              token_type: "Bearer",
              expires_in: 3600,
            },
            200
          )
        : jsonResponse({ data: [] }, 200)
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const client = new ApiService();
    await client.request("charge-points/v2.0");
    await client.request("charge-points/v2.0");
    await client.request("sessions/v1.0");

    const exchanges = fetchMock.mock.calls.filter(([url]) =>
      (url as string).endsWith("/public-api/oauth/token")
    );
    // The token endpoint allows 60 exchanges a minute per client ID, which a
    // per-request exchange would exhaust.
    expect(exchanges).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("should report credentials AMPECO refuses as a deployment problem", async () => {
    credentials = {
      kind: "clientCredentials",
      clientId: "42",
      clientSecret: "the-wrong-secret",
    };
    const fetchMock = jest.fn(async () =>
      jsonResponse(
        {
          error: "invalid_client",
          error_description: "Client authentication failed.",
        },
        401
      )
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const error = (await new ApiService()
      .request("charge-points/v2.0")
      .catch((thrown: unknown) => thrown)) as ApiRequestError;

    expect(error).toBeInstanceOf(ApiCredentialsRejectedError);
    // Not 401: that says the admin's widget token expired and reloading helps.
    expect(error.status).toBe(500);
    expect(error.message).toBe(
      "The widget's API credentials were not accepted by AMPECO. Ask your administrator to check them."
    );
    // The resource was never called with a credential AMPECO refused.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("should report a token endpoint it cannot reach as unreachable", async () => {
    credentials = {
      kind: "clientCredentials",
      clientId: "42",
      clientSecret: "a-client-secret",
    };
    global.fetch = jest.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;

    const error = await new ApiService()
      .request("charge-points/v2.0")
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiUnreachableError);
    expect(error).not.toBeInstanceOf(ApiRequestError);
  });

  it("should not exchange credentials for a call it refuses anyway", async () => {
    requireImpersonation = true;
    credentials = {
      kind: "clientCredentials",
      clientId: "42",
      clientSecret: "a-client-secret",
    };
    mockedGetJwtContext.mockResolvedValue(jwtContext(false));
    const fetchMock = jest.fn(async () => jsonResponse({ data: [] }, 200));
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      new ApiService().request("charge-points/v2.0")
    ).rejects.toBeInstanceOf(ImpersonationRequiredError);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
