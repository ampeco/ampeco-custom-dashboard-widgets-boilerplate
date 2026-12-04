# AMPECO Custom Widget Integration Guide

Step-by-step guide for integrating your custom widget with AMPECO backend.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [AMPECO Backend Configuration](#ampeco-backend-configuration)
3. [Widget Configuration](#widget-configuration)
4. [Project Structure](#project-structure)
5. [Development Workflow](#development-workflow)
6. [Testing](#testing)
7. [Data Fetching with TanStack Query](#data-fetching-with-tanstack-query)
8. [Common Integration Patterns](#common-integration-patterns)
9. [Styling](#styling)
10. [Layout Patterns with Tailwind CSS Grid System](#layout-patterns-with-tailwind-css-grid-system)
11. [API Endpoint Reference](#api-endpoint-reference)
12. [Security Best Practices](#security-best-practices)
13. [Performance Optimization](#performance-optimization)
14. [Troubleshooting](#troubleshooting)

## Prerequisites

Before integrating your widget, ensure you have:

- ✅ AMPECO tenant access (staging or production)
- ✅ AMPECO API token (from Settings > API Tokens)
- ✅ Deployed widget application (with HTTPS)
- ✅ Widget URL accessible from AMPECO backend

## AMPECO Backend Configuration

### Step 1: Create Custom Widget Integration

1. Log in to your AMPECO tenant admin panel
2. Navigate to **Marketplace** > **Catalog** > **Custom Widgets**
3. Create a new custom widget
4. Fill in the following:

   | Field                                    | Value                         | Description                                                                                                     |
   | ---------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------- |
   | **Name**                                 | Your Widget Name              | Human-readable name for the widget                                                                              |
   | **URL to embed**                         | `https://your-widget.com/`    | The page address. AMPECO adds the token itself and fills in no placeholders                                     |
   | **Width**                                | Full width or 1/3             | Widget width in dashboard                                                                                       |
   | **Height**                               | `auto`, or a height in pixels | With `auto` the widget is shown at the height its page reports, up to 3,000 px. See [Page Height](#page-height) |
   | **Sandbox options**                      | See below                     | iframe sandbox attributes                                                                                       |
   | **Enable admin user impersonation**      | ✅ Enabled                    | Allow JWT for API calls                                                                                         |
   | **Impersonation token delivery channel** | postMessage (recommended)     | How the JWT reaches the widget, see [Token Delivery](#token-delivery)                                           |

### Step 2: Configure Sandbox Options

The sandbox attribute for the iframe. If nothing is selected the iframe will not be sandboxed and everything will be allowed.

- Allows to run scripts
- Allows form submission
- Allows to open modal windows
- Allows the iframe content to be treated as being from the same origin
- Allows to lock the screen orientation
- Allows to use the Pointer Lock API
- Allows popups
- Allows popups to open new windows without inheriting the sandboxing
- Allows to start a presentation session
- Allows the iframe content to navigate its top-level browsing context
- Allows the iframe content to navigate its top-level browsing context, but only if initiated by user

If you select any sandbox option and use postMessage delivery, **Allows the iframe content to be treated as being from the same origin** has to be selected: the form refuses to save without it. An iframe sandboxed without that option has no origin of its own, so AMPECO has nowhere to send the token.

### Step 3: Enable Impersonation

**Important:** Enable **Enable admin user impersonation** so that the widget's API calls act as the admin who is viewing it, and AMPECO filters the data by that admin's permissions.

With it off, AMPECO still accepts the widget's calls, but acts as the admin who owns the API token. Every admin who can see the widget then reads and changes data with that admin's permissions, whatever their own. Set `REQUIRE_IMPERSONATION=true` (see [Environment Variables](#environment-variables)) so the widget refuses to make those calls.

## Widget Configuration

### Environment Variables

Set the following in your deployment platform:

```bash
AMPECO_BASE_DOMAIN=demo.charge.ampeco.tech
AMPECO_API_TOKEN=your_legacy_token_here
WIDGET_ORIGIN=https://your-widget.com
REQUIRE_IMPERSONATION=true
```

#### The API credential

A tenant issues an API token in one of two shapes, and which one you get depends on the tenant's **API token security** setting. A newly provisioned tenant issues the client ID and secret pair. Look at what **Settings > API tokens** gave you and fill in that shape:

| What the back office gave you | What you set                                  | What the widget sends                      |
| ----------------------------- | --------------------------------------------- | ------------------------------------------ |
| A single token value          | `AMPECO_API_TOKEN`                            | that token, unchanged                      |
| A token ID and a secret       | `AMPECO_CLIENT_ID` and `AMPECO_CLIENT_SECRET` | a bearer token obtained by exchanging them |

```bash
# A tenant that issues a client ID and secret instead
AMPECO_BASE_DOMAIN=demo.charge.ampeco.tech
AMPECO_CLIENT_ID=42
AMPECO_CLIENT_SECRET=your_client_secret_here
```

**The secret is shown once, when the token is created.** Copy it then. A lost secret cannot be read back from the back office: regenerate the token, which issues a new secret and stops the old one working.

Set one shape or the other. Setting both is a configuration error, and so is setting a client ID without its secret: the widget server reports it instead of guessing which credential you meant.

A client ID and secret are not a bearer token. The widget exchanges them at `POST https://{AMPECO_BASE_DOMAIN}/public-api/oauth/token` with `grant_type=client_credentials`, and the Public API accepts the bearer token that comes back. That bearer is valid for one hour. The widget server keeps it in memory, reuses it and renews it before it expires, so a call never exchanges credentials of its own — the token endpoint allows 60 exchanges a minute per client ID. The bearer is never sent to the browser, never written to a page and never logged.

If AMPECO refuses the credentials, `/api/*` answers HTTP 500 with `{ "error": "The widget's API credentials were not accepted by AMPECO. Ask your administrator to check them." }`, and the page shows that message. It is not reported as an expired widget token, because reloading the page would not fix it. A token endpoint the widget cannot reach is reported as any other unreachable call, with HTTP 502.

`WIDGET_ORIGIN` is the widget's own public origin: the scheme, host and port of the **URL to embed**, without a path. AMPECO puts this origin in the `aud` (audience) claim of every JWT it issues for the widget.

- **Set (recommended):** a token is accepted only when its audience equals `WIDGET_ORIGIN`. A token issued for another widget is rejected with HTTP 401. There is no exemption for `localhost` or development mode.
- **Not set:** the widget keeps the audience check of versions before 0.6.0, which takes the expected audience from the request and does not check it on `localhost` or in development mode. The server logs a warning at startup. Use this only to keep an existing deployment running until you add the setting.

`REQUIRE_IMPERSONATION` decides what the widget does when its **Enable admin user impersonation** setting is off.

- **`true` (recommended):** the widget does not call AMPECO at all. `/api/*` answers HTTP 403 with `{ "error": "Turn on \"Enable admin user impersonation\" in this widget's settings." }`, and the page shows that message. The check sits in the API client, so it covers the `/api` proxy and any Server Component that uses `getApiService()`
- **Not set:** the widget calls AMPECO as before, with the permissions of the admin who owns the API token. The server logs a warning at startup. Use this only to keep an existing deployment running until you add the setting, or for a widget that is meant to show the same data to every admin, whatever their permissions

With `REQUIRE_IMPERSONATION=true`, a token passed to `getApiService().request()` through the `jwtToken` option is used only when it is the token the middleware verified for that request. That token's `impersonate` claim is the only one the widget has checked.

`TENANT_URL_SCHEME` is optional and defaults to `https`. Set it to `http` only when the tenant runs on a local development stack without TLS. The widget then reaches the tenant, checks the JWT issuer and accepts postMessage tokens over `http://{AMPECO_BASE_DOMAIN}`, and allows that origin to embed it. The server logs a warning at startup. Never use it against a hosted tenant: the signing keys and the API token would travel unencrypted.

### Token Delivery

AMPECO gives the widget its JWT in one of two ways, chosen in the widget's settings under **Impersonation token delivery channel**. The template supports both without configuration.

A widget created on AMPECO 3.285.0 or later starts on **postMessage**. One created before that keeps **Query parameter** until someone changes it, so check the setting on an older widget rather than assuming.

**postMessage (recommended)** keeps the token out of the URL, and so out of server logs, browser history and referrer headers:

1. AMPECO loads the widget page without a token. The page is served without authentication and holds no data.
2. The widget posts `ampeco:embed-card:impersonation-token:request` to the parent window, addressed to the tenant origin (`https://{AMPECO_BASE_DOMAIN}`).
3. AMPECO answers with `{ type: "ampeco:embed-card:impersonation-token", token }`. The widget accepts the message only from the tenant origin and from the parent window.
4. The widget keeps the token in memory and sends it to its own `/api` routes in the `Authorization: Bearer {jwt}` header.
5. If no token arrives within 3 seconds, the widget shows "JWT token is required. Please ensure the widget is loaded from AMPECO backend."

**Query parameter** appends the token to the iframe URL as `?token={jwt}`. The middleware validates the token when the page is requested, and links between pages keep it in the URL. Requests to the widget's own `/api` routes carry it in the `Authorization` header.

This is implemented in `lib/providers/widget-token-provider.tsx` (browser) and `middleware.ts` (server). Every request to `/api/*` requires a valid token in both channels.

Because a page can be requested by anyone without a token, a Server Component must not render data unless `getJwtContext()` returns a context. `getApiService()` enforces this itself: it throws when the request has no validated JWT. Data from any other source needs your own check.

`getJwtContext()` returns a context in an `/api` route handler with either delivery channel. The middleware is what guarantees it: a request to `/api/*` without a validated token is answered 401 before the handler runs, so a handler that runs always has claims on its request. `/api/health` is the exception, because the middleware skips it. In a Server Component it returns a context only with query parameter delivery: with postMessage the page itself is requested without a token, and it returns `null`.

The token is valid for 12 hours. AMPECO does not issue a new one while the page stays open, so a widget left open longer stops loading data until the admin reloads the page.

### The Page the Widget Is Shown On

A widget can sit on a dashboard, and it can sit on a record's own detail page. The **Resource pages** setting is where you say which detail pages it appears on. AMPECO then tells the widget where it is, in two claims on the token:

- `resource` — the page, such as `charge_point`. On a dashboard it is `dashboards`
- `resource_id` — the record that page is about. Empty on a dashboard

These are the `resource` values of the detail pages a widget can be placed on:

`charge_point`, `location`, `evse`, `partner`, `user`, `session`, `circuit`, `issue`

In a Client Component, read them with `useWidgetResource()`:

```tsx
"use client";
import { useWidgetResource } from "@/lib/hooks";

export function ChargePointNotes() {
  const { resource, resourceId, isLoading } = useWidgetResource();

  if (isLoading) {
    return <Loader size="sm" />;
  }

  // The same widget can also be on a dashboard, where there is no record
  if (resource !== "charge_point" || !resourceId) {
    return <p>Open a charge point to see its notes.</p>;
  }

  return <Notes chargePointId={resourceId} />;
}
```

The hook asks the widget's own `/api/widget-context` route, which answers from the claims the middleware verified. That is what makes it work with both delivery channels: with postMessage the page is requested without a token, so the page itself was rendered knowing nothing, and the browser cannot verify a token for itself.

`resource` is empty until the answer arrives, so wait for `isLoading` rather than reading an empty `resource` as "not a resource page".

In a Server Component the same two values are on the context, with the caveat that applies to every claim there — `getJwtContext()` returns `null` with postMessage delivery:

```tsx
const context = await getJwtContext();
if (context?.resource === "charge_point" && context.resourceId) {
  // the widget is on charge point context.resourceId
}
```

A token issued before AMPECO sent these claims carries neither, so a widget that needs a record should say what to do when there is none rather than assume one.

### Page Height

A widget is shown in an iframe whose height the back office sets. With a number in the **Height** field, that is the height, and content taller than it scrolls inside the frame. With `auto`, the browser has no height to use and falls back to its own default of 150 px, so the page says how tall it is instead:

```json
{ "type": "ampeco:embed-card:resize", "height": 840 }
```

`PageHeightReporter` in `app/layout.tsx` sends this to the tenant origin for every page of the template — as soon as the page can be measured, whenever its content changes height, whenever the page's elements change (a dropdown or a date picker opening, for instance), and when the window is resized. A page needs no code of its own for it. AMPECO rounds the height up to a whole pixel and caps it at 3,000 px.

Two things to keep in mind when building a page:

- **Never give a page a minimum height of the window** (`min-h-screen`), or anything else that stretches it to the frame it is in. Such a page reports whatever height the frame already has, so the widget can grow but never shrink back.
- **Space a page's outermost element with padding, not a margin.** The height is measured from `document.body`, and a margin on the body's own child collapses out of the body rather than counting towards it: a page whose outermost element uses `my-10` is reported 80 px short and its last control sits below the bottom of the frame. The template's own `app/globals.css` gives the body `display: flow-root`, which contains those margins; keep that rule if you replace the stylesheet.
- **`auto` needs an AMPECO version that accepts the message.** A version that does not accept it ignores it, and the widget stays at the height the back office gave it — so on an older tenant, set a height in pixels.

### CORS Configuration

`next.config.ts` lists in `frame-ancestors` the pages allowed to embed the widget:

- `https://*.charge.ampeco.tech`
- `https://*.ampeco.tech`
- the tenant this deployment serves, built from `AMPECO_BASE_DOMAIN` and `TENANT_URL_SCHEME`

A tenant on its own domain therefore needs nothing added by hand: with `AMPECO_BASE_DOMAIN=charge.example-energy.com`, `https://charge.example-energy.com` is allowed to embed the widget. The two wildcards stay for the tenants hosted on AMPECO's own domains.

**The list is fixed when the widget is built, not when the server starts.** `next build` writes the finished header into the build output, while every other use of `AMPECO_BASE_DOMAIN` is read on each request. Set it before building, and build again after changing it. On a host that supplies environment variables only when the server starts, the build sees no domain, the tenant is missing from the list, and the widget is blank in the back office while the configuration looks right.

The same response carries `X-Frame-Options: SAMEORIGIN`. A browser that supports `frame-ancestors` ignores that header, so the list above is what decides. A browser that does not support `frame-ancestors` obeys `SAMEORIGIN`, which forbids every cross-origin frame, the back office included, so such a browser cannot show the widget at all.

## Project Structure

```text
ampeco-custom-dashboard-widgets-boilerplate/
├── app/
│   ├── dashboard/         # Full dashboard example
│   ├── listings/          # Data listing example
│   ├── form/              # Form demo example
│   ├── edit-charge-point/ # Edit charge point example
│   ├── widget/            # Single widget example
│   ├── api/               # API routes
│   ├── error.tsx          # Error boundary
│   ├── not-found.tsx      # 404 page
│   └── layout.tsx         # Root layout
├── components/
│   ├── ui/                # Design system components
│   └── layout/            # Layout components
├── lib/
│   ├── auth/              # JWT authentication
│   ├── config/            # Configuration
│   ├── hooks/             # React hooks
│   ├── providers/         # React providers (QueryProvider)
│   ├── services/          # API services
│   └── utils/             # Helper utilities
├── .env.example           # Environment variables example
├── CHANGELOG.md           # Changelog
├── CLAUDE.md              # AI development context
├── INTEGRATION_GUIDE.md   # Integration guide
├── middleware.ts          # Next.js middleware
├── next.config.ts         # Next.js configuration
├── package.json           # Package configuration
├── README.md              # README
└── vercel.json            # Vercel configuration
```

## Development Workflow

### Development Prerequisites

- Node.js 20.9.0 or higher
- npm or yarn
- AMPECO tenant access
- AMPECO API token

### Local Development Setup

1. **Clone the repository**

   ```bash
   git clone https://github.com/ampeco/ampeco-custom-dashboard-widgets-boilerplate
   cd ampeco-custom-dashboard-widgets-boilerplate
   ```

2. **Install dependencies**

   ```bash
   npm install
   ```

3. **Configure environment variables**

   ```bash
   cp .env.example .env
   ```

   Edit `.env` and fill in:

   - `AMPECO_BASE_DOMAIN` - Your AMPECO tenant domain (e.g., `demo.charge.ampeco.tech`)
   - `AMPECO_API_TOKEN` - Your AMPECO API token (from Settings > API tokens), **or** `AMPECO_CLIENT_ID` and `AMPECO_CLIENT_SECRET` if your tenant issued the token as an ID and a secret. See [The API credential](#the-api-credential)
   - `WIDGET_ORIGIN` - `http://localhost:3000` (the origin of the **URL to embed** you register for local development)
   - `REQUIRE_IMPERSONATION` - `true`, so the widget refuses API calls when the widget's impersonation setting is off
   - `NODE_ENV` - development

4. **Start development server**

   ```bash
   npm run dev
   ```

5. **Open the widget from AMPECO**
   - Create a custom widget on your tenant with **URL to embed** `http://localhost:3000/dashboard` (or any route like `/listings`, `/form`, etc.)
   - Open the dashboard in AMPECO that shows the widget. AMPECO issues a JWT whose audience is `http://localhost:3000` and delivers it to the widget
   - `localhost` is not exempt from the audience check: a token copied from a widget with a different URL is rejected when `WIDGET_ORIGIN` is set
   - The back office is served over `https` and the widget over `http://localhost:3000`. That is not mixed content: browsers count `http://localhost` as a secure origin, so there is no mixed content error to look for. What does stop it is that a hosted tenant's back office is a public site, and Chrome 158 does not let a public site load a page from your own machine — the frame stays blank, the request never reaches the widget's server, and the console says nothing. Give the widget an address the back office can reach instead of hunting the console

### Adding New Features

1. **New Route**: Create `app/your-route/page.tsx`
2. **New API Integration**: Call your `/api/...` route from a Client Component with the TanStack Query hooks. `getApiService()` from `lib/services/api.ts` runs on the server behind those routes
3. **New Component**: Add to `components/` directory
4. **Client Component with Data Fetching**: Use TanStack Query hooks (`useGet`, `usePost`, etc.) from `lib/hooks`

### Data Fetching Patterns

**Server Components** (query parameter delivery only):

A page has the JWT while it renders on the server only when the token is in the URL. With postMessage delivery the page is requested without a token, so `getApiService()` in a Server Component has no admin to impersonate. Fetch data in Client Components unless the widget will only ever use query parameter delivery.

```typescript
import { getApiService } from "@/lib/services/api";
import type { ApiResponse } from "@/lib/services/api";

export default async function Page() {
  const apiService = getApiService();
  const data = await apiService.request<ApiResponse<unknown[]>>(
    "charge-points/v2.0",
    {
      method: "GET",
      params: { per_page: 100, cursor: "" },
    }
  );
  return <YourComponent data={data} />;
}
```

**Client Components** (recommended, works with both delivery channels):

```typescript
"use client";
import { useGet } from "@/lib/hooks";

export function YourComponent() {
  const { data, isLoading } = useGet("/api/charge-points/v2.0", {
    per_page: 10,
    cursor: "", // asks for the first page; see Pagination and Filters below
  });
  // TanStack Query handles caching, refetching, and error states
  return <div>{/* Render */}</div>;
}
```

See the [Data Fetching with TanStack Query](#data-fetching-with-tanstack-query) section below for detailed information about hook structure and usage.

## Testing

This section covers how to test your widget integration, verify JWT authentication, and ensure API calls work correctly.

### Testing Locally

Before deploying, test your widget locally:

1. **Start your development server** (see [Local Development Setup](#local-development-setup))

2. **Register the local widget in AMPECO**:

   - Create a custom widget with **URL to embed** `http://localhost:3000/dashboard` (or any route)
   - Set `WIDGET_ORIGIN=http://localhost:3000` in `.env`

3. **Open the widget from AMPECO**:

   - Open the AMPECO dashboard that shows the widget
   - Verify the widget loads without errors
   - Check browser console for any warnings or errors

4. **Test different routes**:
   - `/dashboard` - Full dashboard
   - `/listings` - Data tables
   - `/form` - Form demo
   - `/edit-charge-point` - Edit resource
   - `/widget` - Single widget

### Testing JWT Validation

1. **Verify token delivery**:

   - postMessage: the iframe URL has no `token` parameter, and requests to `/api/` carry an `Authorization: Bearer {jwt}` header
   - Query parameter: the iframe URL has `?token={jwt}`, and the token is preserved in navigation

2. **Check JWT payload** (using browser DevTools):

   - Open Console tab
   - Decode JWT token (use `jwt.io` or browser extension)
   - Verify payload includes:
     - `admin_id` - Admin user ID
     - `app_id` - Integration ID
     - `widget_id` - Widget instance ID
     - `impersonate: true` - Required for API calls
     - `iss` - Should match your AMPECO tenant domain
     - `aud` - Should include your widget origin (the value of `WIDGET_ORIGIN`)
     - `exp` - Expiration timestamp (tokens expire after 12 hours)

3. **Verify JWT validation**:
   - Check browser console for authentication errors
   - Verify middleware validates token correctly
   - Test with invalid/expired token to ensure proper error handling

### Testing API Calls

1. **Verify API request format**:

   - Open browser DevTools → Network tab
   - Look for requests to `/api/` routes
   - Check Authorization header: it is `Bearer {api_token}:{jwt_token}` on every call
   - With `REQUIRE_IMPERSONATION=true` and the widget's impersonation setting off, there is no call to AMPECO at all: the `/api` request answers 403 and the page shows the message naming the setting

2. **Test data filtering**:

   - Verify API responses are filtered based on user permissions
   - Test with different user roles (if available)
   - Ensure users only see data they have access to

3. **Test API endpoints**:

   - GET requests should return data successfully
   - POST/PATCH requests should update resources
   - DELETE requests should remove resources
   - Verify error handling for invalid requests

4. **Check API response format**:

   - A listing answer should match `ApiResponse<T>`, the cursor shape:

     ```typescript
     {
       data: T[],
       links: {
         first: string | null,
         last: string | null,
         prev: string | null,   // null on the first page
         next: string | null    // null on the last page
       },
       meta: {
         path: string,
         per_page: number,
         next_cursor: string | null,
         prev_cursor: string | null
       }
     }
     ```

   - There is no `total`. If one appears, the call did not send `cursor` at
     all: the API falls back to page pagination, which counts the matching
     records. It only adds a `Sunset` header when the call sent `page`, so a
     `total` with no header means the `cursor` parameter was forgotten

### Testing Error Scenarios

1. **Missing JWT token**:

   - Open the widget URL directly in a browser tab, without `?token=`
   - Should show "JWT token is required. Please ensure the widget is loaded from AMPECO backend."
   - Should not make API calls
   - A request to `/api/...` without a token should return HTTP 401

2. **Invalid JWT token**:

   - Use an invalid or expired token
   - Should show authentication error
   - Should not proceed with API calls

3. **API failures**:

   - Test with invalid API token
   - Test with incorrect endpoint URLs
   - Verify error messages are user-friendly
   - Check error handling in components

4. **Network issues**:
   - Test with network disconnected
   - Verify loading states display correctly
   - Check error messages for network failures

### Testing in Production

1. **Deploy to production** (Vercel, etc.)

2. **Update widget URL in AMPECO**:

   - Go to Marketplace → Catalog → Custom Widgets
   - Edit your widget
   - Update "URL to embed" to production URL
   - Save changes

3. **Test from AMPECO backend**:

   - Access widget from AMPECO dashboard
   - Verify widget loads correctly in iframe
   - Test all functionality
   - Check console for errors

4. **Verify HTTPS**:
   - Ensure production URL uses HTTPS
   - Check SSL certificate is valid
   - Verify CSP headers allow AMPECO domains

### Browser DevTools Tips

**Console Tab**:

- Check for JavaScript errors
- Look for authentication warnings
- Verify React Query DevTools (if enabled)

**Network Tab**:

- Filter by "Fetch/XHR" to see API calls
- Check request headers (especially Authorization)
- Verify response status codes (200, 401, 403, etc.)
- Inspect response payloads

**Application Tab**:

- Check localStorage/sessionStorage (if used)
- Verify cookies (if used)
- Check service workers (if used)

### Common Issues to Check

- ✅ JWT token present in URL
- ✅ `impersonate: true` in JWT payload (otherwise data is not filtered by the viewing admin's permissions)
- ✅ Authorization header format correct
- ✅ API endpoints use `/public-api/resources/` prefix
- ✅ CORS headers allow AMPECO domains
- ✅ CSP headers configured correctly
- ✅ Widget URL accessible from AMPECO backend
- ✅ Environment variables set correctly
- ✅ No console errors or warnings

## Data Fetching with TanStack Query

This template includes [TanStack Query](https://tanstack.com/query) (React Query) for efficient data fetching, caching, and state management.

### Quick Start: Generic Hooks (Recommended) ⭐

The easiest way to make API calls is using the generic hooks directly in your components:

```tsx
"use client";

import { useGet, usePost, usePatch, useDelete } from "@/lib/hooks";
import { useQueryClient } from "@tanstack/react-query";
import type { ApiResponse } from "@/lib/services/api";

export function MyComponent() {
  const queryClient = useQueryClient();

  // GET - Fetch data. `cursor` empty asks for the first page
  const { data, isLoading } = useGet("/api/charge-points/v2.0", {
    per_page: 10,
    cursor: "",
  });

  // POST - Create
  const create = usePost("/api/charge-points/v2.0", {
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["ampeco", "api", "/api/charge-points/v2.0"],
      });
    },
  });

  // PATCH - Update (pass { id, data })
  const update = usePatch("/api/charge-points/v2.0");

  // DELETE (pass id as string)
  const deleteItem = useDelete<void, string>("/api/charge-points/v2.0");

  // Use the hooks
  const handleCreate = () => create.mutate({ name: "New", status: "disabled" });
  const handleUpdate = (id: string) =>
    update.mutate({ id, data: { status: "enabled" } });
  const handleDelete = (id: string) => deleteItem.mutate(id);

  return <div>{/* Your UI */}</div>;
}
```

**Benefits:**

- ✅ No need to create new hook files
- ✅ Works with any AMPECO API endpoint
- ✅ Automatic token handling
- ✅ Full TypeScript support
- ✅ Flexible - pass any query/mutation options

For more examples, see the [Hook Template Guide](../lib/hooks/HOOK_TEMPLATE.md).

### Pagination and Filters

Every Public API listing is paged with a cursor and filtered with `filter[...]`.
`lib/utils/cursor.ts` holds the helpers this section uses.

#### Asking for a page

```tsx
"use client";
import { useState } from "react";
import { useGet } from "@/lib/hooks";
import {
  FIRST_PAGE_CURSOR,
  formatPageCount,
  nextCursor,
  prevCursor,
} from "@/lib/utils/cursor";

export function ChargePoints() {
  const [cursor, setCursor] = useState(FIRST_PAGE_CURSOR);

  const { data } = useGet("/api/charge-points/v2.0", {
    per_page: 10, // 100 is the largest the API allows
    cursor, // empty asks for the first page
  });

  return (
    <>
      <p>Showing {formatPageCount(data)} charge point(s)</p>
      {/* The cursor always comes out of the answer's own links */}
      <button
        disabled={!prevCursor(data)}
        onClick={() => setCursor(prevCursor(data)!)}
      >
        Previous
      </button>
      <button
        disabled={!nextCursor(data)}
        onClick={() => setCursor(nextCursor(data)!)}
      >
        Next
      </button>
    </>
  );
}
```

The `cursor` parameter has to be sent even when it is empty. A listing that
still accepts `page` falls back to page pagination when neither is present, and
`page` is deprecated with a sunset date of 1 June 2026.

Never build a cursor by hand. It is an opaque value the API encodes, and the
only correct ones are those the previous answer handed back in `links.next` and
`links.prev`. `nextCursor()` and `prevCursor()` read them out of those links.

#### Counting without a total

A cursor answer has no `total`: nothing counted the matching records, which is
what makes the paging fast on large datasets. So a count states how many
records one page holds, with a `+` after it when a next page follows.

| Records matching | `per_page` | Shown |
| ---------------- | ---------- | ----- |
| 37               | 100        | 37    |
| 100, no next     | 100        | 100   |
| 240              | 100        | 100+  |

```tsx
formatPageCount(data); // "37" or "100+"
```

Because there is no total and no last page, a listing control offers Previous
and Next only. The library's `Pagination` component cannot be used: it needs
`totalItems` and `pageSize` to render numbered pages. See
`app/listings/components/CursorPagination.tsx` for the two-button control.

#### Filtering

Filters go inside `filter[...]`, with the field name in camelCase. A plain
`status=active` is not a filter: the API ignores it and returns everything.

```tsx
useGet("/api/sessions/v1.0", {
  "filter[status]": "active",
  "filter[startedAfter]": "2026-11-01T00:00:00Z",
  per_page: 100,
  cursor: FIRST_PAGE_CURSOR,
});
```

The status values each resource uses. Only the sessions one can be filtered
on:

| Resource             | Status values                                                   | Filterable |
| -------------------- | --------------------------------------------------------------- | ---------- |
| `sessions/v1.0`      | `unknown`, `pending`, `active`, `finished`, `failed`, `expired` | yes        |
| `charge-points/v2.0` | `enabled`, `disabled`, `out of order`, `demo`                   | no         |

`charge-points/v2.0` has **no filter for the status**, so a count per status
has to be worked out from the charge points a page holds. Say so in the UI when
a next page follows, as `/dashboard` does with
`Based on the first 100 charge points.`

`charge-points/v1.0` is the older resource: its listing, read, create, update
and delete are all deprecated, and it states a fully operative charge point as
`active` where v2.0 says `enabled`.

### Why TanStack Query?

- ✅ **Automatic Caching**: Reduces unnecessary API calls
- ✅ **Background Refetching**: Keeps data fresh automatically
- ✅ **Optimistic Updates**: Better UX for mutations
- ✅ **Error Handling**: Built-in retry and error states
- ✅ **DevTools**: Visual debugging of queries

### Setup

TanStack Query is already configured in the template:

- **Provider**: `lib/providers/query-provider.tsx`
- **Hooks**: `lib/hooks/` - Generic hooks for API calls
- **DevTools**: Enabled in development mode

### Using Query Hooks

#### Fetching Data (Queries)

```tsx
"use client";

import { useGet } from "@/lib/hooks";

export function DashboardStats() {
  const {
    data: chargePoints,
    isLoading,
    error,
  } = useGet("/api/charge-points/v2.0", {
    per_page: 100,
    cursor: "",
  });
  const { data: sessions } = useGet("/api/sessions/v1.0", {
    per_page: 100,
    cursor: "",
  });

  if (isLoading) return <div>Loading...</div>;
  if (error) return <div>Error: {error.message}</div>;

  // formatPageCount states what one page holds, and adds a `+` when a next
  // page follows: `37` or `100+`. A cursor answer carries no total.
  return (
    <div>
      <p>Charge Points: {formatPageCount(chargePoints)}</p>
      <p>Sessions: {formatPageCount(sessions)}</p>
    </div>
  );
}
```

**Modular Hook Structure:**

The hooks are organized in a modular structure for easier maintenance and better tree-shaking. Each hook file is self-contained with its own query keys:

```text
lib/hooks/
├── index.ts              # Main entry point (re-exports all hooks)
├── use-api.ts            # Generic hooks (useGet, usePost, usePatch, usePut, useDelete) ⭐
├── utils.ts              # Shared utilities (token extraction, URL helpers)
└── HOOK_TEMPLATE.md      # Template guide for creating new hooks
```

**Import Options:**

```typescript
// Option 1: Import generic hooks (recommended)
import { useGet, usePost, usePatch, useDelete } from "@/lib/hooks";

// Option 2: Import from specific files (better tree-shaking)
import { useGet } from "@/lib/hooks/use-api";

// Option 3: Import utilities separately
import { appendTokenToUrl } from "@/lib/hooks/utils";
```

**Creating New API Calls:**

**Recommended:** Use the generic hooks (`useGet`, `usePost`, etc.) directly in your components - no new files needed! See the [Hook Template Guide](lib/hooks/HOOK_TEMPLATE.md) for examples.

#### Creating/Updating Data (Mutations)

```tsx
"use client";

import { usePost, usePatch } from "@/lib/hooks";
import { useState } from "react";

export function ChargePointForm() {
  const queryClient = useQueryClient();
  const createMutation = usePost("/api/charge-points/v2.0", {
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["ampeco", "api", "/api/charge-points/v2.0"],
      });
    },
  });
  const [name, setName] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createMutation.mutateAsync({ name, status: "enabled" });
      setName("");
      // Query will automatically refetch after mutation
    } catch (error) {
      console.error("Failed to create charge point:", error);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Charge Point Name"
      />
      <button type="submit" disabled={createMutation.isPending}>
        {createMutation.isPending ? "Creating..." : "Create"}
      </button>
    </form>
  );
}
```

#### Fetching Single Resource

```tsx
"use client";

import { useGet } from "@/lib/hooks";

export function ChargePointDetails({ id }: { id: string }) {
  const { data, isLoading, error } = useGet(`/api/charge-points/v2.0/${id}`);

  if (isLoading) return <div>Loading...</div>;
  if (error) return <div>Error loading charge point</div>;

  return (
    <div>
      <h2>{data?.name}</h2>
      <p>Status: {data?.status}</p>
    </div>
  );
}
```

### Query Configuration

`useGet` keeps data fresh for 30 seconds; after that the next render fetches again. The hook sets this itself, so it is what you get from every call that does not override it.

The query client (in `query-provider.tsx`) sets three defaults. `useGet` overrides the first and inherits the other two:

- **staleTime**: 60 seconds — overridden by the hook's 30, so it reaches only queries written without the template's hooks
- **refetchOnWindowFocus**: false (prevents refetch on tab focus) — inherited by `useGet`
- **retry**: 1 (retry failed requests once) — inherited by `useGet`, and set again for the mutation hooks

You can override these per query:

```tsx
const { data } = useGet(
  "/api/charge-points/v2.0",
  { per_page: 10, cursor: "" },
  {
    staleTime: 5 * 60 * 1000, // 5 minutes
    refetchInterval: 30 * 1000, // Refetch every 30 seconds
  }
);
```

### React Query DevTools

In development mode, React Query DevTools appear automatically:

- **Location**: Bottom-right corner of the screen
- **Features**: View all queries, mutations, cache state
- **Usage**: Click to expand and inspect query details

### Server Components vs Client Components

**Important**: TanStack Query hooks only work in Client Components.

- ✅ **Client Components**: Use `useQuery`, `useMutation` hooks
- ✅ **Server Components**: Use direct API calls with `getApiService()`, only with query parameter delivery (see [Token Delivery](#token-delivery))

Example pattern:

```tsx
// app/dashboard/page.tsx (Server Component)
import { getApiService } from "@/lib/services/api";
import type { ApiResponse } from "@/lib/services/api";

export default async function DashboardPage() {
  const apiService = getApiService();
  const chargePoints = await apiService.request<ApiResponse<unknown[]>>(
    "charge-points/v2.0",
    {
      method: "GET",
      params: { per_page: 100, cursor: "" },
    }
  );

  return <DashboardClient initialData={chargePoints} />;
}

// app/dashboard/components/DashboardClient.tsx (Client Component)
("use client");
import { useGet } from "@/lib/hooks";

export function DashboardClient({ initialData }: { initialData: any }) {
  // Can use queries for real-time updates
  const { data } = useGet(
    "/api/charge-points/v2.0",
    { per_page: 100, cursor: "" },
    {
      initialData, // Use server-fetched data as initial
    }
  );

  return <div>{/* Render data */}</div>;
}
```

#### Option 2: Create Resource-Specific Hooks

For creating custom hooks, see the [Hook Template Guide](../lib/hooks/HOOK_TEMPLATE.md) for a complete template and step-by-step instructions.

#### Example: Creating a simple custom hook

```tsx
// lib/hooks/use-active-sessions.ts
import { useQuery } from "@tanstack/react-query";
import type { QueryKey } from "@tanstack/react-query";
import type { ApiResponse } from "@/lib/services/api";
import { appendTokenToUrl } from "./utils";

const activeSessionKeys = {
  all: ["ampeco", "sessions", "active"] as const,
};

export function useActiveSessions() {
  return useQuery<ApiResponse<unknown[]>, Error>({
    queryKey: activeSessionKeys.all,
    queryFn: async () => {
      // Filters are `filter[...]` with the field name in camelCase. A plain
      // `status=active` is not a filter: the API ignores it and returns
      // every session.
      let url = "/api/sessions/v1.0?filter[status]=active&cursor=";
      url = appendTokenToUrl(url);

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(
          `Failed to fetch active sessions: ${response.statusText}`
        );
      }
      return response.json();
    },
    refetchInterval: 30 * 1000, // Auto-refresh every 30 seconds
  });
}
```

Then re-export from `lib/hooks/index.ts`:

```typescript
export { useActiveSessions } from "./use-active-sessions";
```

**For complete CRUD hooks (list, detail, create, update, delete)**, see the [Hook Template Guide](../lib/hooks/HOOK_TEMPLATE.md).

## Common Integration Patterns

The template includes five example implementations that demonstrate different patterns and use cases. Each pattern below corresponds to an example in the codebase and shows how to implement similar functionality.

### Pattern 1: Full Dashboard (`/dashboard`)

**Example implementation:** See `app/dashboard/` in the codebase

**Use case:** Complete dashboard with navigation and multiple views

**Configuration:**

- Width: Full width
- Height: Auto or fixed (e.g., 800px)
- URL: `https://your-widget.com/dashboard`

**Implementation:**

- Use `DashboardLayout` component
- Fetch data in Client Components with the TanStack Query hooks: with postMessage delivery a Server Component is rendered without a token, so it has no admin to impersonate
- Implement navigation between views
- Multiple KPI cards using Card component from @ampeco/ampeco-ui
- Charts and visualizations
- Responsive layout for full-width iframe
- Error handling around every fetch

### Pattern 2: Single Metric Widget (`/widget`)

**Example implementation:** See `app/widget/` in the codebase

**Use case:** Display single KPI (e.g., "Active Sessions: 42")

**Configuration:**

- Width: 1/3
- Height: Auto or fixed (e.g., 200px)
- URL: `https://your-widget.com/widget`

**Implementation:**

- Use `WidgetLayout` component
- Use TanStack Query with `refetchInterval` for auto-refresh
- Minimal UI, focused on single metric
- Compact single-metric display
- Auto-refreshing data using TanStack Query with `refetchInterval`
- Designed for 1/3 width

**Example with TanStack Query:**

```tsx
"use client";
import { useGet } from "@/lib/hooks";

export function ActiveSessionsWidget() {
  const { data, isLoading } = useGet(
    "/api/sessions/v1.0",
    { "filter[status]": "active", per_page: 100, cursor: FIRST_PAGE_CURSOR },
    {
      refetchInterval: 30 * 1000, // Refresh every 30 seconds
    }
  );

  if (isLoading) return <div>Loading...</div>;

  // No total to read: the card states what the first page holds, and `100+`
  // when a next page follows.
  const activeCount = formatPageCount(data);
  return <div>Active sessions: {activeCount}</div>;
}
```

### Pattern 3: Data Table (`/listings`)

**Example implementation:** See `app/listings/` in the codebase

**Use case:** Paginated list of resources (charge points, sessions, etc.)

**Configuration:**

- Width: Full width
- Height: Auto
- URL: `https://your-widget.com/listings`

**Implementation:**

- Cursor pagination, a page at a time (Previous and Next, no page numbers)
- Filtering and sorting
- Export functionality (optional)
- Tables of charge points and sessions
- Counts stated as `10+` while a next page follows, since there is no total

### Pattern 4: Form Demo (`/form`)

**Example implementation:** See `app/form/` in the codebase

**Use case:** Demonstrate form components and validation

**Configuration:**

- Width: Full width
- Height: Auto
- URL: `https://your-widget.com/form`

**Implementation:**

- Comprehensive form demonstration with react-hook-form and zod
- Shows all available form components from @ampeco/ampeco-ui
- Client-side validation examples
- Form reset functionality

### Pattern 5: Edit Resource (`/edit-charge-point`)

**Example implementation:** See `app/edit-charge-point/` in the codebase

**Use case:** Edit existing resources (e.g., charge points)

**Configuration:**

- Width: Full width
- Height: Auto
- URL: `https://your-widget.com/edit-charge-point`
- Resource pages: add the charge point page, so the widget opens the charge
  point the admin is already looking at

**Implementation:**

- Use TanStack Query mutations (`usePatch`)
- Open the charge point the widget is placed on, read with `useWidgetResource()`
- Otherwise select the charge point from the dropdown or via URL parameter
- Automatic form prefilling when resource is selected
- Client and server-side validation
- Error handling and success messages
- Automatic cache invalidation after mutations
- Can be linked from listings tables for direct navigation
- Edit charge point resources using PATCH requests with TanStack Query mutations
- Select charge point from dropdown or via URL parameter (`?id={chargePointId}`)

**Example with TanStack Query:**

```tsx
"use client";
import { usePost } from "@/lib/hooks";

export function CreateChargePointForm() {
  const queryClient = useQueryClient();
  const createMutation = usePost("/api/charge-points/v2.0", {
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["ampeco", "api", "/api/charge-points/v2.0"],
      });
    },
  });

  const handleSubmit = async (data: FormData) => {
    try {
      await createMutation.mutateAsync({
        name: data.get("name") as string,
        status: "enabled",
      });
      // Query automatically refetches charge points list
    } catch (error) {
      // Handle error
    }
  };

  return <form action={handleSubmit}>{/* Form fields */}</form>;
}
```

## Styling

A widget is shown inside a back office card, so it should look like the page around it. The template is set up to do that already; a page you add inherits it and needs no styling of its own.

### Typeface

Pages use **Nunito Sans at 14 px, medium weight**, the back office's own typeface. The widget serves the font files itself: `app/layout.tsx` loads it through `next/font`, which downloads it when the widget is built and serves it from the widget's own origin.

Do not load it from Google Fonts. The design system's own stylesheet opens with such an `@import` and the bundler drops it, so the font is simply never fetched — which is what used to happen. Opening up the Content Security Policy in `next.config.ts` would not help either, because no request is made in the first place. Serve the font instead.

> On a developer's machine the fault is easy to miss: Nunito Sans is often installed locally, so the page looks right while an admin's browser falls back to a system sans-serif.

### Greys

The back office greys are Tailwind's **slate** scale. The template defines that scale under Tailwind's `gray` name in `app/globals.css`, so `text-gray-500` and the design system's own components both land on the back office colour. Write `gray-*`, not `slate-*`.

| Shade | 50        | 100       | 200       | 300       | 400       | 500       | 600       | 700       | 800       | 900       | 950       |
| ----- | --------- | --------- | --------- | --------- | --------- | --------- | --------- | --------- | --------- | --------- | --------- |
| Value | `#f8fafc` | `#f1f5f9` | `#e2e8f0` | `#cbd5e1` | `#94a3b8` | `#64748b` | `#475569` | `#334155` | `#1e293b` | `#0f172a` | `#020617` |

Page text is grey 500 (`#64748b`).

### Dark mode

Pages follow the computer's dark mode setting, which is what the back office does under its default theme, **System**. In dark mode the page background becomes grey 800 (`#1e293b`, the colour of the card the widget sits in) and page text becomes grey 400 (`#94a3b8`).

An admin who picked **Light** or **Dark** explicitly, or who is on a tenant with the theme switcher turned off, can still end up seeing the widget in the other mode: the back office does not tell the widget which theme is active. Nothing in the template can currently detect that.

### Padding

**A page adds no padding of its own.** The back office pads the card already — 24 px, from the widget's **Apply standard widget padding** setting, which is on by default. Padding in the page is added inside that one.

| Apply standard widget padding | Space around the page |
| ----------------------------- | --------------------- |
| On (default)                  | 24 px                 |
| Off                           | none                  |

Turn the setting off only for a page that brings its own spacing.

## Layout Patterns with Tailwind CSS Grid System

When building dashboards, you often need cards and widgets of different widths. Tailwind CSS provides a flexible grid system that makes this easy.

### Basic Grid Setup

Use a 12-column grid system for maximum flexibility:

```tsx
<div className="grid md:grid-cols-12 gap-4">{/* Your cards here */}</div>
```

**Key classes:**

- `grid` - Creates a CSS grid container
- `md:grid-cols-12` - Creates 12 columns on medium screens and up (stacks on mobile)
- `gap-4` - Adds spacing between grid items (1rem / 16px)

### Card Width Examples

Control card width using `col-span-*` classes:

```tsx
<div className="grid md:grid-cols-12 gap-4">
  {/* Full width (12/12) */}
  <Card className="md:col-span-12">
    <p>Full width card</p>
  </Card>

  {/* 2/3 width (8/12) */}
  <Card className="md:col-span-8">
    <p>Two-thirds width card</p>
  </Card>

  {/* 1/3 width (4/12) */}
  <Card className="md:col-span-4">
    <p>One-third width card</p>
  </Card>

  {/* 1/2 width (6/12) */}
  <Card className="md:col-span-6">
    <p>Half width card</p>
  </Card>

  {/* 1/4 width (3/12) */}
  <Card className="md:col-span-3">
    <p>Quarter width card</p>
  </Card>
</div>
```

### Common Width Patterns

| Width | Class            | Columns | Use Case                           |
| ----- | ---------------- | ------- | ---------------------------------- |
| Full  | `md:col-span-12` | 12/12   | Main content, tables, wide charts  |
| 2/3   | `md:col-span-8`  | 8/12    | Primary metrics, large charts      |
| 1/2   | `md:col-span-6`  | 6/12    | Side-by-side comparisons           |
| 1/3   | `md:col-span-4`  | 4/12    | KPI cards, small widgets           |
| 1/4   | `md:col-span-3`  | 3/12    | Compact metrics, status indicators |

### Real-World Example

Here's how the dashboard example uses different card widths:

```tsx
<div className="grid md:grid-cols-12 gap-4">
  {/* 2/3 width - Active Sessions */}
  <Card className="md:col-span-8">
    <h3>Active Sessions</h3>
    <p className="text-3xl font-bold">42</p>
  </Card>

  {/* 1/3 width - Energy Delivered */}
  <Card className="md:col-span-4">
    <h3>Energy Delivered, last 7 days</h3>
    <p className="text-3xl font-bold">1,234.56 kWh</p>
  </Card>

  {/* 1/4 width - Status cards (4 cards in a row) */}
  <Card className="md:col-span-3">
    <h3>Active</h3>
    <p className="text-3xl font-bold">25</p>
  </Card>
  <Card className="md:col-span-3">
    <h3>Disabled</h3>
    <p className="text-3xl font-bold">5</p>
  </Card>
  <Card className="md:col-span-3">
    <h3>Out of Order</h3>
    <p className="text-3xl font-bold">2</p>
  </Card>
  <Card className="md:col-span-3">
    <h3>Demo</h3>
    <p className="text-3xl font-bold">1</p>
  </Card>

  {/* Full width - Large chart */}
  <Card className="md:col-span-12">
    <h3>Power Consumption, last 7 days</h3>
    <PowerConsumptionChart />
  </Card>

  {/* 1/2 width - Side-by-side charts */}
  <Card className="md:col-span-6">
    <h3>Sessions by Status, last 7 days</h3>
    <SessionsStatusChart />
  </Card>
  <Card className="md:col-span-6">
    <h3>Energy Delivered Over Time, last 7 days</h3>
    <EnergyChart />
  </Card>
</div>
```

### Responsive Behavior

Cards automatically stack on mobile devices:

- **Mobile (< md breakpoint)**: All cards stack vertically (full width)
- **Tablet/Desktop (≥ md breakpoint)**: Cards use their specified column spans

You can also add responsive variations:

```tsx
<Card className="col-span-12 md:col-span-6 lg:col-span-4">
  {/* Full width on mobile, half on tablet, third on desktop */}
</Card>
```

### Tips

1. **Always use `md:` prefix** - Ensures cards stack on mobile for better UX
2. **Sum to 12** - Each row should total 12 columns (e.g., `col-span-8` + `col-span-4` = 12)
3. **Use `gap-4` or `gap-6`** - Provides consistent spacing between cards
4. **Combine with Card component** - The `Card` component from `@ampeco/ampeco-ui` works perfectly with grid layouts

## API Endpoint Reference

### Base URL Structure

All API endpoints follow this pattern:

```text
https://{tenant-domain}/public-api/resources/{resource}/{version}
```

### Common Endpoints

#### Charge Points

```bash
# List charge points (v1.0's listing, read, create, update and delete are
# deprecated; v2.0 is paged with a cursor only)
GET /public-api/resources/charge-points/v2.0
Query params: cursor, per_page (max 100), include,
              filter[name], filter[locationId], filter[type],
              filter[networkStatus], filter[tag], filter[createdAfter], ...
Statuses:     enabled, disabled, out of order, demo
Note:         v2.0 has no filter for the status

# Get single charge point
GET /public-api/resources/charge-points/v2.0/{id}

# Create charge point
POST /public-api/resources/charge-points/v2.0
Body: { name, status, ... }

# Update charge point
PATCH /public-api/resources/charge-points/v2.0/{id}
Body: { name, status, ... }
```

#### Sessions

```bash
# List sessions
GET /public-api/resources/sessions/v1.0
Query params: cursor, per_page (max 100), include,
              filter[status], filter[chargePointId], filter[userId],
              filter[startedAfter], filter[endedBefore], ...
Statuses:     unknown, pending, active, finished, failed, expired

# Get single session
GET /public-api/resources/sessions/v1.0/{id}
```

#### EVSEs

```bash
# List EVSEs
GET /public-api/resources/evses/v2.1
Query params: cursor, per_page (max 100), filter[chargePointId], ...

# Get single EVSE
GET /public-api/resources/evses/v2.1/{id}
```

### Authorization Header

Every call carries both tokens:

```http
Authorization: Bearer {api_token}:{jwt_token}
```

AMPECO accepts this header whether or not the widget has **Enable admin user impersonation** on. With it on, AMPECO acts as the admin viewing the widget. With it off, AMPECO acts as the admin who owns the API token — which is the call `REQUIRE_IMPERSONATION=true` refuses to make.

### Complete API Documentation

For full API reference, see: <https://developers.ampeco.com/>

## Security Best Practices

### 1. JWT Validation

✅ **Always validate JWT tokens**

- Verify signature using public key
- Check issuer matches AMPECO tenant
- Set `WIDGET_ORIGIN` so that the audience is checked against configuration, never against request headers
- Accept a token by postMessage only when `event.origin` is the tenant origin and `event.source` is the parent window
- Check expiration with clock tolerance

❌ **Never skip validation for "testing"**

### 2. Impersonation

✅ **Set `REQUIRE_IMPERSONATION=true`**

- With the widget's **Enable admin user impersonation** setting off, AMPECO acts as the admin who owns the API token, so every admin who can see the widget reads and changes data with that admin's permissions
- Leave it unset only for a widget that is meant to show the same data to every admin, whatever their permissions

### 3. API Token Security

✅ **Store API token in environment variables**
✅ **Never commit tokens to version control**
✅ **Rotate tokens regularly**
✅ **Never log API tokens or JWT tokens**

### 4. Input Validation

✅ **Validate all user inputs**
✅ **Sanitize data before API calls**
✅ **Use TypeScript for type safety**

### 5. HTTPS

✅ **Always use HTTPS in production**
✅ **Enforce HTTPS redirects**
✅ **Use secure cookies**

### 6. CSP Headers

✅ **Configure Content Security Policy**
✅ **Allow only necessary sources**
✅ **Restrict frame-ancestors to AMPECO domains**

### 7. General Security Practices

✅ **Always validate JWT tokens before processing**
✅ **Keep dependencies updated** (`npm audit`)
✅ **Use environment variables for secrets**

## Performance Optimization

### 1. Caching

- **Public Key**: Cache for 1 hour (already implemented)
- **API Responses**: TanStack Query handles automatic caching
  - `useGet` keeps data fresh for 30 seconds; the query client's 60-second default applies only to queries made without the template's hooks
  - Adjust per query based on data freshness needs
  - Use `gcTime` (formerly `cacheTime`) to control how long unused data stays in cache
- **Static Assets**: Use CDN for images, fonts, etc.

**TanStack Query Caching Tips:**

```tsx
// For frequently changing data (sessions, real-time metrics)
useGet(
  "/api/sessions/v1.0",
  { cursor: "" },
  { staleTime: 0, refetchInterval: 30 * 1000 }
);

// For relatively static data (charge points, configurations)
useGet("/api/charge-points/v2.0", { cursor: "" }, { staleTime: 5 * 60 * 1000 }); // 5 minutes
```

### 2. API Calls

- **Batch Requests**: Fetch multiple resources in parallel using `Promise.all()` or multiple `useQuery` hooks
- **Pagination**: Use server-side pagination for large datasets
- **Debounce**: Debounce search/filter inputs (TanStack Query supports this with `enabled` option)
- **Parallel Queries**: TanStack Query automatically batches and deduplicates requests

**Example - Parallel Queries:**

```tsx
"use client";
import { useGet } from "@/lib/hooks";

export function Dashboard() {
  // Both queries run in parallel automatically
  const { data: chargePoints } = useGet("/api/charge-points/v2.0", {
    per_page: 100,
    cursor: "",
  });
  const { data: sessions } = useGet("/api/sessions/v1.0", {
    per_page: 100,
    cursor: "",
  });

  // Queries are deduplicated - if multiple components use same query,
  // only one request is made
}
```

### 3. Code Splitting

- **Route-based**: Next.js automatically splits by route
- **Component-based**: Use dynamic imports for large components
- **Lazy Loading**: Load charts/visualizations on demand

### 4. Database Queries

- **Indexing**: Ensure API endpoints use indexed queries
- **Filtering**: Use API filters instead of client-side filtering
- **Pagination**: Always paginate large datasets

### 5. Monitoring

- **Response Times**: Monitor API response times
- **Error Rates**: Track authentication and API errors
- **User Experience**: Monitor page load times

## Troubleshooting

### Widget Not Loading

**Symptoms:** Widget shows blank or error in iframe

**Solutions:**

1. Check browser console for errors
2. Verify the widget receives the JWT token: in the URL with query parameter delivery, or by postMessage. With any sandbox option selected, postMessage needs **Allows the iframe content to be treated as being from the same origin**, and the widget's form refuses to save without it
3. Check CSP headers allow AMPECO domains
4. Verify widget URL is accessible from AMPECO backend
5. Check that "Admin user impersonation" is enabled in AMPECO
6. Verify `frame-ancestors` includes AMPECO tenant URL
7. In local development against a hosted tenant, do not look for a mixed content error: `http://localhost` counts as a secure origin, so there is none. Chrome 158 does not let a public site load a page from your own machine, so the frame stays blank and the request never reaches the widget's server. Serve the widget from an address the back office can reach

### JWT Verification Fails

**Symptoms:** 401 error, "JWT verification failed"

**Solutions:**

1. Check that `AMPECO_BASE_DOMAIN` is correct
2. Verify API token is valid
3. Ensure `WIDGET_ORIGIN` equals the origin of the **URL to embed** in AMPECO (same scheme, host and port)
4. Check that "Admin user impersonation" is enabled in AMPECO
5. Check public key endpoint is accessible
6. Verify JWT token format is correct
7. Check token expiration (tokens expire after 12 hours)

### API Calls Fail

**Symptoms:** API returns 401 or 403 errors

**Solutions:**

1. Verify the API credential is correct: `AMPECO_API_TOKEN`, or `AMPECO_CLIENT_ID` and `AMPECO_CLIENT_SECRET`. A token issued as an ID and a secret is refused with 401 if it is set as `AMPECO_API_TOKEN`: it is not a bearer token, and must be set as the pair so the widget exchanges it
2. Check that JWT token includes `impersonate: true`
3. Verify authorization header format: `Bearer {api_token}:{jwt_token}`
4. Check API endpoint URL is correct (use `/public-api/resources/`)
5. Check if the API endpoint is correct and accessible

### Widget Asks for Impersonation to Be Turned On

**Symptoms:** The page shows `Turn on "Enable admin user impersonation" in this widget's settings.`, and `/api/*` answers HTTP 403

**Cause:** `REQUIRE_IMPERSONATION=true` and the widget token's `impersonate` claim is false, so the widget did not call AMPECO.

**Solutions:**

1. Edit the widget in AMPECO and tick **Enable admin user impersonation**, then reload the back office page so a new token is issued
2. If the widget is meant to show the same data to every admin, whatever their permissions, remove `REQUIRE_IMPERSONATION` from the deployment instead

### Data Not Filtered

**Symptoms:** Widget shows data user shouldn't see

**Solutions:**

1. Verify "Admin user impersonation" is enabled
2. Check JWT includes `impersonate: true`
3. Set `REQUIRE_IMPERSONATION=true` so the widget refuses the call instead of showing the API token owner's data
4. Test with different user roles
