/**
 * Tests for the bearer token the Public API accepts
 *
 * @jest-environment node
 */

import {
  clearCachedBearerToken,
  getApiBearerToken,
} from "@/lib/services/ampeco-token";
import {
  ApiCredentialsRejectedError,
  ApiUnreachableError,
} from "@/lib/utils/api-error";
import type { AmpecoCredentials } from "@/lib/config/ampeco";

const TOKEN_ENDPOINT = "https://demo.charge.ampeco.tech/public-api/oauth/token";

const clientCredentials: AmpecoCredentials = {
  kind: "clientCredentials",
  clientId: "42",
  clientSecret: "a-client-secret",
};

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

/** The answer the token endpoint gives for a credential it accepts */
function tokenResponse(accessToken: string, expiresIn = 3600) {
  return jsonResponse(
    {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: expiresIn,
    },
    200
  );
}

describe("getApiBearerToken", () => {
  const originalFetch = global.fetch;
  let now = 1_700_000_000_000;

  beforeEach(() => {
    now = 1_700_000_000_000;
    jest.spyOn(Date, "now").mockImplementation(() => now);
    clearCachedBearerToken();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    clearCachedBearerToken();
    jest.restoreAllMocks();
  });

  it("should send a legacy token as it is, without an exchange", async () => {
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      getApiBearerToken(
        { kind: "legacy", apiToken: "a-legacy-token" },
        TOKEN_ENDPOINT
      )
    ).resolves.toBe("a-legacy-token");

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("should exchange a client ID and secret in the request body", async () => {
    const fetchMock = jest.fn(async () => tokenResponse("exchanged-bearer"));
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      getApiBearerToken(clientCredentials, TOKEN_ENDPOINT)
    ).resolves.toBe("exchanged-bearer");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(TOKEN_ENDPOINT);
    expect(init.method).toBe("POST");

    const headers = init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    // The endpoint rejects a request carrying the credentials in HTTP Basic
    // authentication as well as in the body, so only the body is used.
    expect(headers.Authorization).toBeUndefined();

    const body = new URLSearchParams(init.body as string);
    expect(body.get("grant_type")).toBe("client_credentials");
    expect(body.get("client_id")).toBe("42");
    expect(body.get("client_secret")).toBe("a-client-secret");
  });

  it("should reuse the bearer token instead of exchanging per call", async () => {
    const fetchMock = jest.fn(async () => tokenResponse("exchanged-bearer"));
    global.fetch = fetchMock as unknown as typeof fetch;

    await getApiBearerToken(clientCredentials, TOKEN_ENDPOINT);
    now += 60_000;
    await getApiBearerToken(clientCredentials, TOKEN_ENDPOINT);
    now += 60_000;

    await expect(
      getApiBearerToken(clientCredentials, TOKEN_ENDPOINT)
    ).resolves.toBe("exchanged-bearer");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("should renew the bearer token before it expires", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(tokenResponse("first-bearer"))
      .mockResolvedValueOnce(tokenResponse("second-bearer"));
    global.fetch = fetchMock as unknown as typeof fetch;

    await getApiBearerToken(clientCredentials, TOKEN_ENDPOINT);

    // A second before the renewal margin opens, the first token still stands.
    now += (3600 - 60) * 1000 - 1000;
    await expect(
      getApiBearerToken(clientCredentials, TOKEN_ENDPOINT)
    ).resolves.toBe("first-bearer");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Inside the last minute of its life it is replaced, so no call carries a
    // token that dies between this check and AMPECO reading it.
    now += 2000;
    await expect(
      getApiBearerToken(clientCredentials, TOKEN_ENDPOINT)
    ).resolves.toBe("second-bearer");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("should let callers that arrive together share one exchange", async () => {
    let release: (response: Response) => void = () => {};
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const fetchMock = jest.fn(() => pending);
    global.fetch = fetchMock as unknown as typeof fetch;

    const calls = [
      getApiBearerToken(clientCredentials, TOKEN_ENDPOINT),
      getApiBearerToken(clientCredentials, TOKEN_ENDPOINT),
      getApiBearerToken(clientCredentials, TOKEN_ENDPOINT),
    ];
    release(tokenResponse("exchanged-bearer"));

    await expect(Promise.all(calls)).resolves.toEqual([
      "exchanged-bearer",
      "exchanged-bearer",
      "exchanged-bearer",
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("should exchange again when the configured client ID changes", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(tokenResponse("bearer-for-42"))
      .mockResolvedValueOnce(tokenResponse("bearer-for-43"));
    global.fetch = fetchMock as unknown as typeof fetch;

    await getApiBearerToken(clientCredentials, TOKEN_ENDPOINT);

    await expect(
      getApiBearerToken(
        { ...clientCredentials, clientId: "43" },
        TOKEN_ENDPOINT
      )
    ).resolves.toBe("bearer-for-43");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("should report credentials AMPECO refuses as a deployment problem", async () => {
    global.fetch = jest.fn(async () =>
      jsonResponse(
        {
          error: "invalid_client",
          error_description: "Client authentication failed.",
        },
        401
      )
    ) as unknown as typeof fetch;

    const error = await getApiBearerToken(
      clientCredentials,
      TOKEN_ENDPOINT
    ).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiCredentialsRejectedError);
    expect((error as Error).message).toBe(
      "The widget's API credentials were not accepted by AMPECO. Ask your administrator to check them."
    );
  });

  it("should not cache a refusal", async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "invalid_client" }, 401))
      .mockResolvedValueOnce(tokenResponse("exchanged-bearer"));
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(
      getApiBearerToken(clientCredentials, TOKEN_ENDPOINT)
    ).rejects.toBeInstanceOf(ApiCredentialsRejectedError);

    // A credential that is accepted after the token was regenerated works
    // without restarting the widget server.
    await expect(
      getApiBearerToken(clientCredentials, TOKEN_ENDPOINT)
    ).resolves.toBe("exchanged-bearer");
  });

  it("should refuse an answer that carries no usable bearer token", async () => {
    global.fetch = jest.fn(async () =>
      jsonResponse({ token_type: "Bearer", expires_in: 3600 }, 200)
    ) as unknown as typeof fetch;

    await expect(
      getApiBearerToken(clientCredentials, TOKEN_ENDPOINT)
    ).rejects.toBeInstanceOf(ApiCredentialsRejectedError);
  });

  it("should report a token endpoint it cannot reach as unreachable", async () => {
    global.fetch = jest.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;

    const error = await getApiBearerToken(
      clientCredentials,
      TOKEN_ENDPOINT
    ).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiUnreachableError);
    expect(error).not.toBeInstanceOf(ApiCredentialsRejectedError);
  });
});
