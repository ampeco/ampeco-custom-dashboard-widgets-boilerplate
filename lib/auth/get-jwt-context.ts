/**
 * Helper to extract JWT context from Next.js request headers
 *
 * The middleware verifies the token and puts its claims on the request. This
 * reads them back, without verifying the token a second time.
 */

import { headers } from "next/headers";

/**
 * JWT Context extracted from request headers
 */
export interface JwtContext {
  adminId: number;
  appId: number;
  widgetId: number;
  impersonate: boolean;
  jwtToken: string;
  tenantUrl: string;
}

/**
 * Gets JWT context from request headers
 *
 * In an `/api` route handler it returns a context with either token delivery
 * channel, because the hooks in `lib/hooks` send the token in the
 * `Authorization` header. In a Server Component it returns one only with query
 * parameter delivery: with postMessage the page itself is requested without a
 * token, so there are no claims on the request and this returns null.
 * @returns JWT context, or null when the request carried no validated token
 */
export async function getJwtContext(): Promise<JwtContext | null> {
  const headersList = await headers();

  const adminId = headersList.get("x-ampeco-admin-id");
  const appId = headersList.get("x-ampeco-app-id");
  const widgetId = headersList.get("x-ampeco-widget-id");
  const impersonate = headersList.get("x-ampeco-impersonate");
  const jwtToken = headersList.get("x-ampeco-jwt-token");
  const tenantUrl = headersList.get("x-ampeco-tenant-url");

  if (!adminId || !appId || !widgetId || !jwtToken) {
    return null;
  }

  return {
    adminId: parseInt(adminId, 10),
    appId: parseInt(appId, 10),
    widgetId: parseInt(widgetId, 10),
    impersonate: impersonate === "true",
    jwtToken,
    tenantUrl: tenantUrl || "",
  };
}

/**
 * Gets JWT token for API impersonation
 * @returns JWT token string or null
 */
export async function getJwtToken(): Promise<string | null> {
  const context = await getJwtContext();
  return context?.jwtToken || null;
}
