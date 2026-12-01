/**
 * The bearer token the Public API accepts
 *
 * A legacy API token is itself the bearer and is returned unchanged. A token
 * issued as a client ID and secret is not a bearer: it is exchanged for a
 * short-lived one at the tenant's OAuth token endpoint, and that bearer is what
 * every call carries.
 *
 * The exchanged bearer stays in this module's memory on the widget server. It
 * is never sent to the browser, never written to a page and never logged.
 */

import type { AmpecoCredentials } from "@/lib/config/ampeco";
import {
  ApiCredentialsRejectedError,
  ApiUnreachableError,
} from "@/lib/utils/api-error";

/**
 * How long before a bearer token expires it is exchanged again
 *
 * A token that is about to expire is replaced rather than sent, so a call does
 * not fail because the token died between this check and AMPECO reading it.
 */
const RENEWAL_MARGIN_SECONDS = 60;

/**
 * The shortest life a cached token is given
 *
 * It only matters if AMPECO ever answers with a lifetime at or below the
 * renewal margin, which would otherwise cache a token already due for renewal
 * and exchange on every call.
 */
const MINIMUM_CACHED_SECONDS = 30;

interface CachedBearerToken {
  /** The client ID the token was issued for, so a changed configuration never reuses it */
  clientId: string;
  token: string;
  /** Epoch milliseconds after which the token is exchanged again */
  renewAt: number;
}

let cachedToken: CachedBearerToken | null = null;

/**
 * The exchange currently in flight, if any
 *
 * Several requests can need the bearer token at the same moment. They wait on
 * one exchange instead of starting one each, which would spend the token
 * endpoint's rate limit on identical calls.
 */
let exchangeInFlight: Promise<string> | null = null;

/**
 * Forgets the cached bearer token
 *
 * The next call exchanges the client ID and secret again. Used by the tests,
 * and whenever the configured credentials change while the server is running.
 */
export function clearCachedBearerToken(): void {
  cachedToken = null;
  exchangeInFlight = null;
}

/**
 * The OAuth answer this module can use
 */
interface TokenEndpointResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

/**
 * Reads the token endpoint's answer, or says it was not usable
 */
function parseTokenResponse(data: unknown): TokenEndpointResponse {
  const body = (
    typeof data === "object" && data !== null ? data : {}
  ) as Record<string, unknown>;

  const accessToken = body.access_token;
  const tokenType = body.token_type;
  const expiresIn = body.expires_in;

  if (
    typeof accessToken !== "string" ||
    accessToken === "" ||
    typeof tokenType !== "string" ||
    tokenType.toLowerCase() !== "bearer" ||
    typeof expiresIn !== "number" ||
    !Number.isFinite(expiresIn) ||
    expiresIn <= 0
  ) {
    throw new ApiCredentialsRejectedError();
  }

  return {
    access_token: accessToken,
    token_type: tokenType,
    expires_in: expiresIn,
  };
}

/**
 * Exchanges a client ID and secret for a bearer token
 *
 * The credentials travel in the request body. The endpoint rejects a request
 * that carries them in HTTP Basic authentication as well, so no `Authorization`
 * header is sent.
 * @throws ApiUnreachableError if the token endpoint could not be reached
 * @throws ApiCredentialsRejectedError if AMPECO did not accept the credentials
 */
async function exchangeCredentials(
  tokenEndpoint: string,
  clientId: string,
  clientSecret: string
): Promise<TokenEndpointResponse> {
  const isDevelopment = process.env.NODE_ENV === "development";

  let response: Response;
  try {
    response = await fetch(tokenEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: clientId,
        client_secret: clientSecret,
      }).toString(),
    });
  } catch (error) {
    if (isDevelopment) {
      console.log("  ❌ The token endpoint could not be reached:", error);
    }
    throw new ApiUnreachableError(
      "AMPECO could not be reached. Please try again.",
      { cause: error }
    );
  }

  if (!response.ok) {
    // AMPECO answers 401 `invalid_client` for a credential it does not accept
    // and 400 for a malformed request. Both are the deployment's configuration,
    // not the admin's widget token, so neither is reported as an expired token.
    if (isDevelopment) {
      console.log(
        "  ❌ AMPECO did not accept the API credentials:",
        response.status
      );
    }
    throw new ApiCredentialsRejectedError();
  }

  const parsed = parseTokenResponse(await response.json());

  if (isDevelopment) {
    console.log(
      `  🔑 Exchanged the API credentials for a bearer token, valid for ${parsed.expires_in}s`
    );
  }

  return parsed;
}

/**
 * The bearer token to send to the Public API
 *
 * A legacy token is returned as it is. A client ID and secret are exchanged
 * once and the bearer token is reused until it is close to expiring, so a call
 * never exchanges credentials of its own: the token endpoint allows 60
 * exchanges a minute per client ID, which a per-request exchange would exhaust.
 * @param credentials The credential this deployment configured
 * @param tokenEndpoint The tenant's OAuth token endpoint
 * @returns The bearer token
 * @throws ApiUnreachableError if the token endpoint could not be reached
 * @throws ApiCredentialsRejectedError if AMPECO did not accept the credentials
 */
export async function getApiBearerToken(
  credentials: AmpecoCredentials,
  tokenEndpoint: string
): Promise<string> {
  if (credentials.kind === "legacy") {
    return credentials.apiToken;
  }

  const { clientId, clientSecret } = credentials;

  if (
    cachedToken &&
    cachedToken.clientId === clientId &&
    cachedToken.renewAt > Date.now()
  ) {
    return cachedToken.token;
  }

  if (exchangeInFlight) {
    return exchangeInFlight;
  }

  exchangeInFlight = exchangeCredentials(tokenEndpoint, clientId, clientSecret)
    .then((result) => {
      const lifetime = Math.max(
        result.expires_in - RENEWAL_MARGIN_SECONDS,
        MINIMUM_CACHED_SECONDS
      );
      cachedToken = {
        clientId,
        token: result.access_token,
        renewAt: Date.now() + lifetime * 1000,
      };
      return result.access_token;
    })
    .finally(() => {
      exchangeInFlight = null;
    });

  return exchangeInFlight;
}
