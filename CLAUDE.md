# CLAUDE.md - AI Agent Context

This file provides context for AI development agents (Claude Code, GitHub Copilot, etc.) working on the AMPECO Custom Widget Template project.

For detailed examples, data fetching patterns, layout patterns, API reference, and troubleshooting, read [INTEGRATION_GUIDE.md](INTEGRATION_GUIDE.md).

## Project Overview

This is a **Next.js 16 template** for building custom widgets that embed in AMPECO's Laravel Nova backend via iframe. The template demonstrates:

- JWT-based authentication with ES256 algorithm
- Token delivery by postMessage or query parameter
- API impersonation for automatic data filtering
- Five example implementations (dashboard, listings, form, edit-charge-point, widget)
- Security best practices (CSP, CORS)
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
  const data = await apiService.request("charge-points/v2.0", {
    method: "GET",
    params: { per_page: 100, cursor: "" },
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
const data = await apiService.request("charge-points/v2.0", {
  method: "GET",
  params: { per_page: 100, cursor: "" },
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
- **The page the widget is on**: a widget placed under **Resource pages** is rendered on a record's detail page, and the token says which: `resource` (`charge_point`, `location`, `evse`, `partner`, `user`, `session`, `circuit`, `issue`, or `dashboards`) and `resource_id`. Read them in a Client Component with `useWidgetResource()` from `lib/hooks`, which asks `/api/widget-context` and so works with both delivery channels; in a Server Component they are `context.resource` and `context.resourceId`
- **`getJwtContext()`**: returns a context in an `/api` route handler with either delivery channel — the middleware answers 401 before a handler without a validated token runs, except on `/api/health`, which it skips — and in a Server Component only with query parameter delivery
- **No Server Actions**: All form submissions use TanStack Query mutations

### Pagination and Filters

Every listing is paged with a cursor and filtered with `filter[...]`.

```typescript
import {
  FIRST_PAGE_CURSOR,
  formatPageCount,
  nextCursor,
  prevCursor,
} from "@/lib/utils/cursor";

const [cursor, setCursor] = useState(FIRST_PAGE_CURSOR);

const { data } = useGet("/api/sessions/v1.0", {
  "filter[status]": "active", // camelCase field, inside filter[...]
  per_page: 100, // 100 is the largest the API allows
  cursor, // empty asks for the first page
});

// Move a page at a time. The cursor always comes out of the answer's own
// links; it is never built by hand.
<button disabled={!nextCursor(data)} onClick={() => setCursor(nextCursor(data)!)}>
  Next
</button>;
```

A cursor answer carries `data` and `links` (`first`, `last`, `prev`, `next`)
and **no total**: nothing counted the matching records. So a count states what
one page holds, with a `+` when a next page follows — `formatPageCount(data)`
gives `37` or `100+`. There is no last page to jump to and no page number, so a
listing control is Previous and Next only (`app/listings/components/CursorPagination.tsx`).

Filter field names are camelCase and live inside `filter[...]`:
`filter[status]`, `filter[chargePointId]`, `filter[startedAfter]`. A plain
`status=active` is not a filter; the API ignores it and returns everything.

Session statuses: `unknown`, `pending`, `active`, `finished`, `failed`,
`expired`. Charge point statuses (`charge-points/v2.0`): `enabled`,
`disabled`, `out of order`, `demo`.

## Common Pitfalls

### ❌ Using Deprecated Endpoints

```typescript
// ❌ Bad: Old endpoint
GET /api/v1/charge-points

// ✅ Good: New endpoint
GET /public-api/resources/charge-points/v2.0
```

### ❌ Page Pagination

```typescript
// ❌ Bad: `page` is deprecated, sunset 1 June 2026, and only page answers
// carry meta.total
const { data } = useGet("/api/sessions/v1.0", { page: 2, per_page: 10 });
const total = data.meta.total;

// ✅ Good: ask for a page by cursor, and count what the page holds
const { data } = useGet("/api/sessions/v1.0", {
  per_page: 10,
  cursor, // "" for the first page, then nextCursor(data) / prevCursor(data)
});
const count = formatPageCount(data); // "10+" while a next page follows
```

### ❌ A Filter the API Ignores

```typescript
// ❌ Bad: not a filter. The API drops it and counts every session
const { data } = useGet("/api/sessions/v1.0", { status: "active" });

// ✅ Good: filters are filter[...] with the field name in camelCase
const { data } = useGet("/api/sessions/v1.0", { "filter[status]": "active" });
```

### ❌ Charge Point v1.0 Status Values

```typescript
// ❌ Bad: `active` is a v1.0 value. v2.0 never reports it, so counting or
// matching by it finds nothing
updateMutation.mutate({ id, data: { status: "active" } });

// ✅ Good: v2.0 states a fully operative charge point as `enabled`
updateMutation.mutate({ id, data: { status: "enabled" } });
```

### ❌ Skipping JWT Validation

```typescript
// ❌ Bad: No validation
const token = request.query.token;
const data = await fetch(url, { headers: { Authorization: token } });

// ✅ Good: Validate first
const payload = await verifyJwt(token);
const apiService = getApiService();
const data = await apiService.request("charge-points/v2.0", {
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

### ❌ A Page Stretched to the Frame It Sits In

```tsx
// ❌ Bad: the page is always as tall as the iframe, so the height it reports
// is the height it already has. The widget can grow and never shrink back
<div className="min-h-screen p-4">{children}</div>

// ✅ Good: the page is as tall as its content
<div className="p-4">{children}</div>
```

`PageHeightReporter` in `app/layout.tsx` tells AMPECO how tall the page is, so a widget whose **Height** is `auto` fits its content instead of falling back to the browser's 150 px. It covers every page; a page needs no code of its own for it, and must not report a height it did not earn.

### ❌ A Page That Styles Itself

```tsx
// ❌ Bad: the page sets what the template already sets, in the wrong values,
// and pads itself inside the padding the back office already applied
<div className="p-4 font-sans text-slate-500">{children}</div>

// ✅ Good: the page inherits the back office styling and leaves spacing alone
<div>{children}</div>
```

`app/globals.css` gives every page Nunito Sans at 14 px, the back office's grey scale and its dark mode colours. Write `gray-*` for greys, never `slate-*`: the slate scale is defined under Tailwind's `gray` name, so `text-gray-500` is already `#64748b`. Never load a font from Google — the bundler drops a remote `@import`, so the font is simply never fetched. Serve it with `next/font`, as `app/layout.tsx` does.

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
  const { data } = useGet("/api/charge-points/v2.0"); // Automatic caching, refetching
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

1. ✅ ALWAYS use `/public-api/resources/` endpoints (NOT `/api/v1/`), and `charge-points/v2.0` (NOT `v1.0`, whose listing, read, create, update and delete are deprecated)
2. ✅ ALWAYS page with `cursor`, never `page`, and filter with `filter[...]` in camelCase
3. ✅ ALWAYS validate JWT before processing requests
4. ✅ ALWAYS set `REQUIRE_IMPERSONATION=true`, unless the widget is meant to show the same data to every admin
5. ✅ ALWAYS cache public key for at least 1 hour
6. ✅ ALWAYS validate JWT issuer matches AMPECO tenant domain
7. ❌ NEVER log JWT tokens or API tokens
8. ❌ NEVER skip JWT validation for "testing"
9. ❌ NEVER read `meta.total` from a listing: a cursor answer has no total
10. ❌ NEVER build a cursor by hand — take it from the answer's `links.next` or `links.prev`
11. ❌ NEVER use client-side data fetching for sensitive operations
