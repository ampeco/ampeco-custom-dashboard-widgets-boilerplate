# CLAUDE.md - AI Agent Context

This file provides context for AI development agents (Claude Code, GitHub Copilot, etc.) working on the AMPECO Custom Widget Template project.

For detailed examples, data fetching patterns, layout patterns, API reference, and troubleshooting, read [INTEGRATION_GUIDE.md](INTEGRATION_GUIDE.md).

## Project Overview

This is a **Next.js 16 template** for building custom widgets that embed in AMPECO's Laravel Nova backend via iframe. The template demonstrates:

- JWT-based authentication with ES256 algorithm
- Token delivery by postMessage or query parameter
- API impersonation for automatic data filtering
- Five example implementations (dashboard, listings, form, edit-charge-point, widget)
- Security best practices (CSP, CORS, rate limiting)
- TypeScript for type safety

**Key Technologies:**

- Next.js 16 (App Router)
- TypeScript
- React Server Components
- TanStack Query (React Query) - Data fetching and caching
- React Hook Form with Zod validation
- Tailwind CSS
- AMPECO Nova Design System
- date-fns for date formatting

## Authentication Flow

### JWT Token Flow

1. **Token Reception**: AMPECO delivers the JWT in one of two ways, set per widget in AMPECO:
   - **postMessage** (recommended): the page loads without a token. `WidgetTokenProvider` (`lib/providers/widget-token-provider.tsx`) posts `ampeco:embed-card:impersonation-token:request` to the parent window and accepts the `ampeco:embed-card:impersonation-token` answer only from the tenant origin and the parent window. The token stays in memory (`lib/auth/token-store.ts`), never in the URL.
   - **Query parameter**: the token arrives as `?token=` on the iframe URL and is preserved in navigation.
2. **Token Extraction**: Middleware (`middleware.ts`) extracts token from Authorization header or query param. A request with a token is always validated. `/api/*` without a token returns 401. A page without a token is served without JWT context and holds no data.
3. **Public Key Fetch**: Fetches public key from `https://{tenant}/.well-known/jwks.json`
4. **Token Verification**: Verifies ES256 signature, validates issuer, audience (against `WIDGET_ORIGIN`), expiration
5. **Context Storage**: Stores validated JWT payload in request headers for Server Components (only when the request carried a token)
6. **Own API calls**: Client hooks send the token to `/api/*` in the `Authorization: Bearer {jwt}` header
7. **API Impersonation**: Calls to AMPECO always use the format `Bearer {api_token}:{jwt_token}`. AMPECO accepts it whether or not the widget has **Enable admin user impersonation** on:
   - **On**: AMPECO acts as the admin viewing the widget, so data is filtered by that admin's permissions
   - **Off**: AMPECO acts as the admin who owns the API token. Every admin who can see the widget then reads and changes data with that admin's permissions
8. **REQUIRE_IMPERSONATION**: With `REQUIRE_IMPERSONATION=true` the API client does not call AMPECO when the token's `impersonate` claim is false. `/api/*` answers 403 with `{ "error": "Turn on \"Enable admin user impersonation\" in this widget's settings." }` and the page shows that message. Without the setting the call is made as before, and the server logs a warning at startup

### JWT Payload Structure

```typescript
{
  iss: string;              // AMPECO tenant URL
  aud: string | string[];   // Widget origin (scheme://host[:port] of the URL to embed)
  admin_id: number;          // Admin user ID
  app_id: number;           // Integration ID
  widget_id: number;        // Widget instance ID
  widget_name: string;      // Widget name
  impersonate: boolean;     // API impersonation enabled
  resource: string;          // Resource type (e.g., "dashboard")
  resource_id?: string;      // Resource ID
  exp: number;              // Expiration timestamp
}
```

### Public Key Verification

- **Endpoint**: `GET https://{tenant}/.well-known/jwks.json`
- **Format**: JWKS (JSON Web Key Set)
- **Algorithm**: ES256 (ECDSA P-256)
- **Caching**: 1 hour (one `createRemoteJWKSet` reused across requests, `cacheMaxAge` 1 hour)
- **Key ID**: Look for `kid: "1"` and `alg: "ES256"`

## Development Guidelines

### Code Style

- **TypeScript**: Use strict mode, prefer interfaces over types for public APIs
- **Naming**: Use camelCase for variables/functions, PascalCase for components
- **Async/Await**: Always use async/await, avoid callbacks
- **Error Handling**: Always use try/catch, provide user-friendly messages
- **Comments**: JSDoc for public functions, inline comments for complex logic

### Security Rules

✅ **ALWAYS:**

- Validate JWT tokens before processing requests
- Use environment variables for secrets
- Validate all user inputs
- Use HTTPS in production
- Cache public keys (1 hour minimum)
- Set `REQUIRE_IMPERSONATION=true` unless the widget is meant to show the same data to every admin, whatever their permissions
- Take the expected JWT audience from `WIDGET_ORIGIN`, never from request headers
- Accept a postMessage token only when `event.origin` is the tenant origin and `event.source` is `window.parent`

❌ **NEVER:**

- Log JWT tokens or API tokens
- Skip JWT validation for "testing"
- Commit secrets to version control
- Use deprecated `/api/v1/` endpoints (use `/public-api/resources/`)
- Trust client-side data without server validation
- Write a token received by postMessage to the URL
- Add an exemption from the audience check for `localhost` or development mode

### Error Handling Patterns

```typescript
// ✅ Good: User-friendly error messages
try {
  const apiService = getApiService();
  const data = await apiService.request("charge-points/v1.0", {
    method: "GET",
    params: { per_page: 100 },
  });
} catch (error) {
  const message = formatApiError(error);
  return <ErrorMessage message={message} />;
}

// ❌ Bad: Exposing internal errors
catch (error) {
  return <div>{error.toString()}</div>; // Exposes stack traces
}
```

### API Integration Patterns

```typescript
// ✅ Good: Use API service with impersonation
import { getApiService } from "@/lib/services/api";
const apiService = getApiService();
const data = await apiService.request("charge-points/v1.0", {
  method: "GET",
  params: { per_page: 100 },
}); // Automatically uses JWT if available

// ❌ Bad: Manual API calls without service
const response = await fetch(url, {
  headers: { Authorization: `Bearer ${token}` }, // Missing impersonation format
});
```

## Quick Reference

### Environment Variables

```bash
AMPECO_BASE_DOMAIN=demo.charge.ampeco.tech  # Without https://
AMPECO_API_TOKEN=xxxxx                       # A legacy token from Settings > API tokens
AMPECO_CLIENT_ID=42                          # Instead of AMPECO_API_TOKEN, when the
AMPECO_CLIENT_SECRET=xxxxx                   # tenant issued an ID and a secret
WIDGET_ORIGIN=https://widgets.example.com    # Origin of the "URL to embed" (http://localhost:3000 locally)
REQUIRE_IMPERSONATION=true                   # Refuse API calls when impersonation is off
```

A deployment sets **one** credential shape. `AMPECO_API_TOKEN` is a legacy token and is itself the bearer. `AMPECO_CLIENT_ID` and `AMPECO_CLIENT_SECRET` are not: `lib/services/ampeco-token.ts` exchanges them at `POST https://{tenant}/public-api/oauth/token` for a bearer valid one hour, kept in server memory, reused and renewed before expiry. Setting both shapes, or half the pair, is a configuration error. Credentials AMPECO refuses give HTTP 500 and `CREDENTIALS_REJECTED_MESSAGE`; an unreachable token endpoint gives 502.

`WIDGET_ORIGIN` is optional for backward compatibility: without it the pre-0.6.0 audience check is used and a warning is logged at startup. Always set it in new deployments.

`REQUIRE_IMPERSONATION` is optional for backward compatibility: without it a widget with impersonation off keeps calling AMPECO with the API token owner's permissions, and a warning is logged at startup. Set it in new deployments. Leave it unset only for a widget that is meant to show the same data to every admin, whatever their permissions.

`TENANT_URL_SCHEME=http` is only for a tenant on a local development stack served without TLS. The default is `https`; never set it for a hosted tenant.

### Configuration Helper

```typescript
import { getAmpecoConfig } from "@/lib/config/ampeco";

const config = getAmpecoConfig();
// Returns: { baseDomain, apiToken, widgetOrigin, requireImpersonation, urls: { publicKey, apiBase, tenant }, jwt: {...} }
```

### API Base URL

```text
https://{AMPECO_BASE_DOMAIN}/public-api/resources/{resource}/{version}
```

### Authorization Header

`Bearer {api_token}:{jwt_token}` on every call. `{api_token}` is this deployment's credential — the legacy token, or the bearer its client ID and secret were exchanged for — and says which operator the call belongs to; the widget token says which admin it acts for — but only when that widget has **Enable admin user impersonation** on. With it off, AMPECO acts as the admin who owns the API token instead, which is what `REQUIRE_IMPERSONATION=true` refuses.

### Data Fetching

- **Client Components** (default): Use TanStack Query hooks (`useGet`, `usePost`, `usePatch`, `usePut`, `useDelete`) from `lib/hooks`. They work with both delivery channels
- **Server Components**: `getApiService()` from `lib/services/api.ts` has the JWT during page render only with query parameter delivery. With postMessage the page is requested without a token, so do not fetch impersonated data while rendering a page
- **Pages**: A page that only renders Client Components needs no `getJwtContext()` gate: `WidgetTokenProvider` in `app/layout.tsx` renders page content only once the widget has a token. A Server Component that renders data itself MUST check `getJwtContext()` first, because pages are served without a token. `getApiService()` throws without a validated JWT
- **No Server Actions**: All form submissions use TanStack Query mutations

## Common Pitfalls

### ❌ Using Deprecated Endpoints

```typescript
// ❌ Bad: Old endpoint
GET /api/v1/charge-points

// ✅ Good: New endpoint
GET /public-api/resources/charge-points/v2.0
```

### ❌ Skipping JWT Validation

```typescript
// ❌ Bad: No validation
const token = request.query.token;
const data = await fetch(url, { headers: { Authorization: token } });

// ✅ Good: Validate first
const payload = await verifyJwt(token);
const apiService = getApiService();
const data = await apiService.request("charge-points/v1.0", {
  method: "GET",
});
```

### ❌ Wrong Authorization Format

```typescript
// ❌ Bad: The widget token alone. AMPECO does not accept it as an API token
Authorization: Bearer ${jwtToken}

// ✅ Good: The operator's API token and the widget token together
Authorization: Bearer ${apiToken}:${jwtToken}
```

### ❌ Leaving Impersonation Optional

```bash
# ❌ Bad: nothing is set, so a widget with "Enable admin user impersonation"
# off reads and changes data with the API token owner's permissions for every
# admin who can see it

# ✅ Good: the widget refuses those calls
REQUIRE_IMPERSONATION=true
```

### ❌ Client-Side Data Fetching

```typescript
// ❌ Bad: Manual fetch in Client Component
"use client";
useEffect(() => {
  fetch("/api/data").then(...); // Exposes API token, no caching
}, []);

// ✅ Good: Use TanStack Query in Client Component
"use client";
import { useGet } from "@/lib/hooks";

export function MyComponent() {
  const { data } = useGet("/api/charge-points/v1.0"); // Automatic caching, refetching
  return <div>{/* Render */}</div>;
}
```

## Resources

- **Integration Guide**: [INTEGRATION_GUIDE.md](INTEGRATION_GUIDE.md) — Setup, examples, data fetching patterns, layout patterns, API reference, and troubleshooting
- **Hook Template Guide**: [lib/hooks/HOOK_TEMPLATE.md](lib/hooks/HOOK_TEMPLATE.md) — Creating custom TanStack Query hooks
- **AMPECO API Docs**: <https://developers.ampeco.com/>
- **AMPECO UI Docs**: <https://ampeco.github.io/ampeco-backend-ui-package/>
- **Next.js Docs**: <https://nextjs.org/docs>

## Critical Rules Summary

1. ✅ ALWAYS use `/public-api/resources/` endpoints (NOT `/api/v1/`)
2. ✅ ALWAYS validate JWT before processing requests
3. ✅ ALWAYS set `REQUIRE_IMPERSONATION=true`, unless the widget is meant to show the same data to every admin
4. ✅ ALWAYS cache public key for at least 1 hour
5. ✅ ALWAYS validate JWT issuer matches AMPECO tenant domain
6. ❌ NEVER log JWT tokens or API tokens
7. ❌ NEVER skip JWT validation for "testing"
8. ❌ NEVER use client-side data fetching for sensitive operations
