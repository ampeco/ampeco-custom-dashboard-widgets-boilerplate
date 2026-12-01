/**
 * AMPECO Configuration Helper
 *
 * Provides configuration utilities for AMPECO API integration,
 * including URL construction and JWT settings.
 */

/**
 * The API credential a deployment configures
 *
 * A tenant issues an API token in one of two shapes, and which one it issues
 * depends on its **API token security** setting. A legacy token is a single
 * value the Public API accepts as the bearer. A token issued as a client ID and
 * secret is not a bearer: it is exchanged for a short-lived bearer token at the
 * tenant's OAuth token endpoint (see lib/services/ampeco-token.ts).
 */
export type AmpecoCredentials =
  | { kind: "legacy"; apiToken: string }
  | { kind: "clientCredentials"; clientId: string; clientSecret: string };

interface AmpecoConfig {
  baseDomain: string;
  /** The API credential this deployment configured, in whichever shape it is */
  credentials: AmpecoCredentials;
  /** Widget's own public origin (from WIDGET_ORIGIN), or null when not set */
  widgetOrigin: string | null;
  /** Refuse API calls when the widget token's impersonate claim is false (from REQUIRE_IMPERSONATION) */
  requireImpersonation: boolean;
  urls: {
    publicKey: string;
    apiBase: string;
    /** OAuth token endpoint, where a client ID and secret are exchanged for a bearer token */
    tokenEndpoint: string;
    tenant: string;
  };
  jwt: {
    algorithm: "ES256";
    clockTolerance: number;
  };
}

/**
 * Validates required environment variables
 */
function validateEnv(): void {
  const required = ["AMPECO_BASE_DOMAIN"];
  const missing = required.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}`
    );
  }
}

/**
 * Normalizes domain by removing protocol if present
 * @param domain Domain string (with or without protocol)
 * @returns Domain without protocol
 */
function normalizeDomain(domain: string): string {
  // Remove https:// or http:// if present
  return domain.replace(/^https?:\/\//, "").trim();
}

/**
 * Gets the widget's own public origin from WIDGET_ORIGIN
 *
 * The value is reduced to its origin (scheme, host and port), which is what
 * AMPECO puts in the JWT audience claim. When it is set, the audience check is
 * strict. When it is not set, the legacy check is used (see verifyJwt).
 * @returns Origin string, or null when WIDGET_ORIGIN is not set
 * @throws Error if WIDGET_ORIGIN is set but is not a valid http(s) URL
 */
export function getWidgetOrigin(): string | null {
  const raw = process.env.WIDGET_ORIGIN?.trim();
  if (!raw) {
    return null;
  }

  try {
    const url = new URL(raw);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return url.origin;
    }
  } catch {
    // Handled below
  }

  throw new Error(
    "Invalid WIDGET_ORIGIN: expected a URL such as https://widgets.example.com"
  );
}

/**
 * Gets the scheme of the AMPECO tenant URL from TENANT_URL_SCHEME
 *
 * Defaults to https. http is only for a tenant on a local development stack:
 * over http the tenant's signing keys and the API token travel unencrypted.
 * @returns "https" or "http"
 * @throws Error if TENANT_URL_SCHEME is set to anything else
 */
export function getTenantUrlScheme(): "https" | "http" {
  const raw = process.env.TENANT_URL_SCHEME?.trim().toLowerCase();
  if (!raw || raw === "https") {
    return "https";
  }
  if (raw === "http") {
    return "http";
  }

  throw new Error('Invalid TENANT_URL_SCHEME: expected "https" or "http"');
}

/**
 * Says whether the widget refuses API calls made without impersonation
 *
 * AMPECO accepts `Bearer {api_token}:{jwt}` whether or not the widget has
 * **Enable admin user impersonation** on. With it off, AMPECO acts as the admin
 * who owns the API token, so every admin who can see the widget reads and
 * changes data with that admin's permissions. With REQUIRE_IMPERSONATION=true
 * the widget does not make those calls at all.
 *
 * The default is false, so a deployment made before this setting existed keeps
 * working unchanged.
 * @returns true when REQUIRE_IMPERSONATION is true, false when it is unset or false
 * @throws Error if REQUIRE_IMPERSONATION is set to anything else
 */
export function getRequireImpersonation(): boolean {
  const raw = process.env.REQUIRE_IMPERSONATION?.trim().toLowerCase();
  if (!raw || raw === "false") {
    return false;
  }
  if (raw === "true") {
    return true;
  }

  throw new Error('Invalid REQUIRE_IMPERSONATION: expected "true" or "false"');
}

/**
 * Reads the API credential this deployment configured
 *
 * A tenant issues an API token in one of two shapes, so a deployment sets one
 * of two things:
 *
 * | Configured                             | Sent to the Public API              |
 * | -------------------------------------- | ----------------------------------- |
 * | `AMPECO_API_TOKEN`, a legacy token     | that token, unchanged               |
 * | `AMPECO_CLIENT_ID` + `AMPECO_CLIENT_SECRET` | a bearer token obtained by exchanging them |
 *
 * Setting both is a configuration error: the widget would have to guess which
 * credential the deployment meant to use.
 * @returns The credential, in whichever shape it was configured
 * @throws Error if neither shape, both shapes, or half of the pair is set
 */
export function getAmpecoCredentials(): AmpecoCredentials {
  const apiToken = process.env.AMPECO_API_TOKEN?.trim();
  const clientId = process.env.AMPECO_CLIENT_ID?.trim();
  const clientSecret = process.env.AMPECO_CLIENT_SECRET?.trim();

  if (apiToken && (clientId || clientSecret)) {
    throw new Error(
      "Both API credential shapes are configured: AMPECO_API_TOKEN and " +
        "AMPECO_CLIENT_ID/AMPECO_CLIENT_SECRET. Set the one your tenant issued, not both"
    );
  }

  if (clientId && clientSecret) {
    return { kind: "clientCredentials", clientId, clientSecret };
  }

  if (clientId || clientSecret) {
    throw new Error(
      `Missing required environment variables: ${
        clientId ? "AMPECO_CLIENT_SECRET" : "AMPECO_CLIENT_ID"
      }. A token issued as a client ID and secret needs both`
    );
  }

  if (apiToken) {
    return { kind: "legacy", apiToken };
  }

  throw new Error(
    "Missing required environment variables: AMPECO_API_TOKEN, or " +
      "AMPECO_CLIENT_ID and AMPECO_CLIENT_SECRET. Settings > API tokens issues " +
      "one of the two shapes, depending on the tenant's API token security setting"
  );
}

/**
 * Gets AMPECO configuration from environment variables
 * @returns AmpecoConfig object with URLs and settings
 */
export function getAmpecoConfig(): AmpecoConfig {
  validateEnv();

  const rawDomain = process.env.AMPECO_BASE_DOMAIN!;
  const baseDomain = normalizeDomain(rawDomain);
  const tenant = `${getTenantUrlScheme()}://${baseDomain}`;

  return {
    baseDomain,
    credentials: getAmpecoCredentials(),
    widgetOrigin: getWidgetOrigin(),
    requireImpersonation: getRequireImpersonation(),
    urls: {
      publicKey: `${tenant}/.well-known/jwks.json`,
      apiBase: `${tenant}/public-api/resources`,
      tokenEndpoint: `${tenant}/public-api/oauth/token`,
      tenant,
    },
    jwt: {
      algorithm: "ES256",
      clockTolerance: 30, // seconds
    },
  };
}

/**
 * Gets the AMPECO base domain
 */
export function getAmpecoBaseDomain(): string {
  return process.env.AMPECO_BASE_DOMAIN || "";
}

/**
 * Gets the AMPECO tenant origin (e.g. https://demo.charge.ampeco.tech)
 * @returns Tenant origin, or empty string if AMPECO_BASE_DOMAIN is not set
 */
export function getAmpecoTenantOrigin(): string {
  const baseDomain = normalizeDomain(getAmpecoBaseDomain());
  return baseDomain ? `${getTenantUrlScheme()}://${baseDomain}` : "";
}

/**
 * Gets the AMPECO API token
 */
export function getAmpecoApiToken(): string {
  return process.env.AMPECO_API_TOKEN || "";
}
