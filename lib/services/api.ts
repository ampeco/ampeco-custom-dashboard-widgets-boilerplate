/**
 * Generic API Service
 *
 * Provides a client for making authenticated requests to AMPECO API
 * with automatic JWT impersonation support.
 */

import { getAmpecoConfig, type AmpecoCredentials } from "@/lib/config/ampeco";
import { getJwtContext } from "@/lib/auth/get-jwt-context";
import { getApiBearerToken } from "@/lib/services/ampeco-token";
import {
  ApiRequestError,
  ApiUnreachableError,
  ImpersonationRequiredError,
  toFieldErrors,
} from "@/lib/utils/api-error";

/**
 * API Response wrapper
 *
 * A listing paged with a cursor carries `links` and the cursor half of `meta`.
 * It has no `total`: nothing counted the matching records. The page half of
 * `meta` is what a listing answers when it is paged with `page`, which the
 * Public API deprecated with a sunset date of 1 June 2026.
 */
export interface ApiResponse<T> {
  data: T;
  links?: {
    first?: string | null;
    last?: string | null;
    prev?: string | null;
    next?: string | null;
  };
  meta?: {
    path?: string;
    per_page?: number;
    /** Cursor pagination: the cursor for the next page, null on the last one */
    next_cursor?: string | null;
    /** Cursor pagination: the cursor for the previous page, null on the first one */
    prev_cursor?: string | null;
    /** @deprecated Page pagination, sunset 1 June 2026 */
    current_page?: number;
    /** @deprecated Page pagination, sunset 1 June 2026 */
    last_page?: number;
    /** @deprecated Page pagination, sunset 1 June 2026. Cursor answers have no total */
    total?: number;
  };
}

/**
 * API Error response
 */
export interface ApiError {
  message: string;
  errors?: Record<string, string[]>;
  status?: number;
}

/**
 * Request options for API calls
 */
export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  params?: Record<string, string | number | boolean>;
  jwtToken?: string; // Optional override for JWT token
}

/**
 * Generic API Client
 */
export class ApiService {
  private credentials: AmpecoCredentials;
  private apiBase: string;
  private tenantUrl: string;
  private tokenEndpoint: string;
  private requireImpersonation: boolean;

  constructor() {
    const config = getAmpecoConfig();
    this.credentials = config.credentials;
    this.apiBase = config.urls.apiBase;
    this.tenantUrl = config.urls.tenant;
    this.tokenEndpoint = config.urls.tokenEndpoint;
    this.requireImpersonation = config.requireImpersonation;
  }

  /**
   * Builds authorization header with JWT impersonation
   *
   * `apiToken` is the bearer token the Public API accepts: the legacy token
   * this deployment configured, or the one obtained by exchanging its client ID
   * and secret. The header keeps the same shape either way.
   * @param apiToken Bearer token for this deployment's API credential
   * @param jwtToken JWT token for impersonation (optional)
   * @returns Authorization header value
   */
  private buildAuthHeader(apiToken: string, jwtToken?: string | null): string {
    if (jwtToken) {
      // Impersonation format: Bearer {api_token}:{jwt_token}
      return `Bearer ${apiToken}:${jwtToken}`;
    }
    // Standard format: Bearer {api_token}
    return `Bearer ${apiToken}`;
  }

  /**
   * Builds URL with query parameters
   */
  private buildUrl(
    endpoint: string,
    params?: Record<string, string | number | boolean>
  ): string {
    const url = new URL(`${this.apiBase}/${endpoint}`, this.tenantUrl);

    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        url.searchParams.append(key, String(value));
      });
    }

    return url.toString();
  }

  /**
   * Makes an authenticated API request
   */
  async request<T>(
    endpoint: string,
    options: ApiRequestOptions = {}
  ): Promise<T> {
    const { method = "GET", body, headers = {}, params, jwtToken } = options;

    // The JWT context holds the token the middleware verified for this request
    // and its impersonate claim. It is read whenever it is needed: to find the
    // token, or to decide a call when this deployment requires impersonation.
    const context =
      jwtToken && !this.requireImpersonation ? null : await getJwtContext();
    const token = jwtToken || context?.jwtToken || null;

    // Without a validated JWT there is no admin to act for. Pages can be
    // requested without a token (postMessage delivery), so never fall back to
    // the API token alone: that would return unfiltered data to anyone.
    if (!token) {
      throw new Error(
        "Authentication required: this request has no validated JWT token"
      );
    }

    // With impersonation off, AMPECO acts as the admin who owns the API token
    // rather than as the admin viewing the widget. This deployment has asked
    // not to make that call at all, so AMPECO is never reached.
    //
    // Only the token the middleware verified for this request carries a claim
    // the widget can rely on, so a token handed in through `jwtToken` passes
    // only when it is that same token.
    if (
      this.requireImpersonation &&
      !(context?.jwtToken === token && context.impersonate)
    ) {
      throw new ImpersonationRequiredError();
    }

    // Build URL
    const url = this.buildUrl(endpoint, params);

    // The bearer token the Public API accepts. A legacy token is sent as it is;
    // a client ID and secret are exchanged once and the bearer reused, so this
    // does not call the token endpoint on every request.
    const apiToken = await getApiBearerToken(
      this.credentials,
      this.tokenEndpoint
    );

    // Build headers
    const authHeader = this.buildAuthHeader(apiToken, token);
    const requestHeaders: HeadersInit = {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: authHeader,
      ...headers,
    };

    // Debug logging
    const isDevelopment = process.env.NODE_ENV === "development";
    if (isDevelopment) {
      console.log("[API Request]");
      console.log("  Method:", method);
      console.log("  URL:", url);
      console.log("  Endpoint:", endpoint);
      console.log("  Params:", params || "none");
      console.log("  JWT Token Present:", token ? "yes" : "no");
      console.log(
        "  Auth Header Format:",
        token
          ? "impersonation (api_token:jwt_token)"
          : "standard (api_token only)"
      );
      console.log(
        "  API Credential:",
        this.credentials.kind === "legacy"
          ? // Log first/last few chars of the token for debugging (mask middle)
            this.credentials.apiToken.substring(0, 8) +
              "..." +
              this.credentials.apiToken.substring(
                this.credentials.apiToken.length - 4
              )
          : // A bearer token obtained by exchanging a client ID and secret is
            // never printed, masked or not: it is a live credential for the
            // whole tenant, and the development log is the easiest place to
            // leak one from.
            `client ID ${this.credentials.clientId}, exchanged bearer token`
      );
      if (token) {
        const jwtTokenPreview =
          token.substring(0, 20) + "..." + token.substring(token.length - 10);
        console.log("  JWT Token Preview:", jwtTokenPreview);
      } else {
        console.log("  ⚠️  WARNING: No JWT token found!");
      }
    }

    // Build request options
    const requestOptions: RequestInit = {
      method,
      headers: requestHeaders,
    };

    if (body && method !== "GET") {
      requestOptions.body = JSON.stringify(body);
      if (isDevelopment) {
        console.log("  Request Body:", JSON.stringify(body, null, 2));
      }
    }

    // Only the call itself is guarded here. A failure to reach AMPECO is not
    // the same as AMPECO rejecting the request, and the two used to arrive at
    // the proxy as the same opaque error.
    let response: Response;
    try {
      response = await fetch(url, requestOptions);
    } catch (error) {
      if (isDevelopment) {
        console.log("  ❌ AMPECO could not be reached:", error);
      }
      throw new ApiUnreachableError(
        "AMPECO could not be reached. Please try again.",
        { cause: error }
      );
    }

    if (isDevelopment) {
      console.log("[API Response]");
      console.log("  Status:", response.status, response.statusText);
      console.log("  OK:", response.ok);
    }

    // Handle non-JSON responses
    const contentType = response.headers.get("content-type");
    if (!contentType?.includes("application/json")) {
      if (!response.ok) {
        const errorText = await response.text();
        if (isDevelopment) {
          console.log("  Error Response (non-JSON):", errorText);
        }
        // Over HTTP/2 there is no status text, so the status carries the
        // message on its own rather than leaving a sentence that stops short.
        throw new ApiRequestError(
          `API request failed: ${response.status}${
            response.statusText ? ` ${response.statusText}` : ""
          }`,
          response.status
        );
      }
      return {} as T;
    }

    const data: unknown = await response.json();

    if (!response.ok) {
      if (isDevelopment) {
        console.log("  Error Response:", JSON.stringify(data, null, 2));
      }
      const body = (
        typeof data === "object" && data !== null ? data : {}
      ) as Record<string, unknown>;
      const message =
        typeof body.message === "string" && body.message
          ? body.message
          : `API request failed: ${response.status}`;
      // The status AMPECO answered travels with the error, so the proxy can
      // answer with it instead of flattening everything to 500.
      throw new ApiRequestError(
        message,
        response.status,
        toFieldErrors(body.errors)
      );
    }

    if (isDevelopment) {
      console.log("  ✅ Success");
    }

    return data as T;
  }
}

/**
 * Singleton instance of API service
 */
let apiServiceInstance: ApiService | null = null;

/**
 * Gets the API service instance
 */
export function getApiService(): ApiService {
  if (!apiServiceInstance) {
    apiServiceInstance = new ApiService();
  }
  return apiServiceInstance;
}
