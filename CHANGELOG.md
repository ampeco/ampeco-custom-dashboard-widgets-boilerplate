# AMPECO Custom Dashboard Widgets Boilerplate

## 0.7.0 (security fix)

An existing deployment needs no change to keep working after this update. Adding `REQUIRE_IMPERSONATION=true` is recommended.

### Added

- **Pages can tell which record they are shown on**: new hook `useWidgetResource()`
  - A widget listed under **Resource pages** is rendered on a record's own detail page, and AMPECO says which one in the token: `resource` is the page (`charge_point`, `location`, `evse`, `partner`, `user`, `session`, `circuit`, `issue`, or `dashboards`) and `resource_id` is the record. The template verified those claims and then dropped them, so a widget on a charge point's page could not tell which charge point it was on
  - `useWidgetResource()` returns the page and the record to a Client Component. It reads them from the widget's own `/api/widget-context` route, which answers from the claims the middleware verified — not by decoding the token in the browser, which would be reading an unverified string, and which with postMessage delivery the page cannot do before the token arrives. So it works with both settings of **Impersonation token delivery channel**
  - The route answers with the page and the record and nothing else. The token is deliberately not in the answer: the browser already holds it, so a second copy would add no capability
  - In a Server Component the same two values are on `getJwtContext()` as `resource` and `resourceId`, subject to the limit every claim there has — with postMessage delivery the page is requested without a token and the context is `null`
  - The middleware leaves both headers unset when the token carries no such claim, so a token issued before AMPECO sent them reads as no record rather than the string `"undefined"`
  - **The edit charge point example uses it**: placed on a charge point's page, the form opens that charge point instead of asking the admin to find it again in a dropdown. Everywhere else nothing changes — `?id=`, which is set only when the page is opened from the widget's own listing, still wins, and the dropdown still overrides both

- **An API token issued as a client ID and secret**: new settings `AMPECO_CLIENT_ID` and `AMPECO_CLIENT_SECRET`
  - A tenant issues its API token in one of two shapes, decided by its **API token security** setting: a single legacy token, or a token ID and a one-time secret. A newly provisioned tenant issues the pair, which the Public API refuses as a bearer — every call answered 401, and nothing in the answer said the credential was the wrong shape
  - A deployment sets one shape. `AMPECO_API_TOKEN` is sent unchanged, as before. `AMPECO_CLIENT_ID` and `AMPECO_CLIENT_SECRET` are exchanged at `POST https://{tenant}/public-api/oauth/token` with `grant_type=client_credentials`, and the bearer token that comes back is sent instead
  - The credentials travel in the request body, never in HTTP Basic authentication as well: the endpoint rejects a request carrying both
  - The bearer token stays in the widget server's memory. It is never sent to the browser, never written to a page and never logged, including in the development log lines that print a masked preview of a legacy token. It is reused until shortly before it expires and renewed then, so no call exchanges credentials of its own: the token endpoint allows 60 exchanges a minute per client ID. Requests that need the token at the same moment share one exchange
  - The impersonation header keeps its shape, `Bearer {token}:{widget_token}`, with whichever credential the deployment uses as `{token}`
  - Setting both shapes is a configuration error naming both, as is setting half the pair. Setting neither is reported as the missing token already was
  - Credentials AMPECO does not accept are a deployment problem, not an expired widget token: `/api/*` answers HTTP 500 with `{ "error": "The widget's API credentials were not accepted by AMPECO. Ask your administrator to check them." }`, and the page shows that message. A token endpoint that cannot be reached is reported as any other unreachable call, with HTTP 502
  - `.env.example`, the README, the integration guide, and the setup and deploy skills say which shape a tenant issues, which settings each shape fills, and that the secret is shown once when the token is created — a lost secret means regenerating the token

- **Cursor pagination helpers**: `lib/utils/cursor.ts`
  - `FIRST_PAGE_CURSOR` asks for the first page. It has to be sent even though it is empty: a listing that still accepts `page` falls back to page pagination when neither parameter is present
  - `nextCursor()` and `prevCursor()` read a cursor out of an answer's own `links`, `pageRecords()` reads its records, and `formatPageCount()` states a count that has no total behind it
  - `ApiResponse<T>` gained `links` and the cursor half of `meta` (`next_cursor`, `prev_cursor`, `path`). Its page fields (`current_page`, `last_page`, `total`) are marked deprecated and left in place, so a fork that still pages with `page` keeps compiling

### Security

- **Refuse API calls when impersonation is off**: new optional setting `REQUIRE_IMPERSONATION`
  - AMPECO accepts `Bearer {api_token}:{jwt}` whether or not the widget has **Enable admin user impersonation** on. With it off, AMPECO acts as the admin who owns `AMPECO_API_TOKEN`, so every admin who can see the widget reads and changes data with that admin's permissions
  - When set to `true` and the widget token's `impersonate` claim is false, the API client does not call AMPECO. `/api/*` answers HTTP 403 with `{ "error": "Turn on \"Enable admin user impersonation\" in this widget's settings." }`, and the page shows that message. The check sits in the API client, so it covers the `/api` proxy and any Server Component that uses `getApiService()`
  - When not set, the call is made as before and the server logs a warning at startup
  - `.env.example` sets it, and the setup and deploy skills set it for a new deployment. Leave it unset only for a widget that is meant to show the same data to every admin, whatever their permissions

### Fixed

- **A widget set to Height "auto" is shown at the height of its page.** The back office writes `height="auto"` on the iframe, which browsers do not accept, so they use their own default of 150 px and the widget showed as a strip a few lines tall. The template was meant to send its height and never sent anything: the one page that tried built the target origin from `AMPECO_BASE_DOMAIN` in browser code, where a server-only setting is always empty, and the message it would have sent was not the one the back office accepts
  - `PageHeightReporter` in `app/layout.tsx` now posts `{ "type": "ampeco:embed-card:resize", "height": 840 }` to the tenant origin — the same origin the token is asked for, including the `http` origin of a local tenant. It covers every page of the template, so no page carries code for it
  - The height is sent as soon as the page can be measured, whenever the content changes height, whenever the page's elements change, and when the window is resized. The DOM is watched as well as the layout because a dropdown or a date picker is positioned absolutely: it lengthens the page without resizing anything, so a widget sized to the closed page would cut the open menu off. A height equal to the last one sent is not sent again: the observers fire on every layout change and most leave the page the same height
  - The body contains its children's margins (`display: flow-root`). A margin on the body's own child otherwise collapses out of the body and is not measured, which reported the error and 404 pages 80 px short and left the bottom of each below the frame
  - The dashboard layout no longer has a minimum height of the window. A page stretched to the frame it sits in reports the frame's own height, so the widget could grow and never shrink back
  - AMPECO ignores the message until the back office side ships. Nothing regresses in the meantime: a widget with a fixed height is unaffected, and one set to `auto` stays as it is today

- **The dashboard says which sessions its figures cover, and no longer reads the tenant's first hundred ever.** Unfiltered, the sessions listing is ordered by id ascending, so its first page holds the oldest sessions the tenant has. Every card and chart on the dashboard was built from that page, so on a tenant with more than 100 sessions the figures described its first week rather than this one
  - **Active sessions** is now asked for as `filter[status]=active` instead of counted out of that page, so the card no longer reads 0 while the network is charging. It states the count by the rule the rest of the template follows: `100+` while a next page follows, and otherwise the exact number. No window applies to it, because a session that started earlier can still be charging
  - **The figures and charts** are bounded with `filter[startedAfter]`, seven days back, and each card header says so: **Energy Delivered, last 7 days** rather than **Total Energy Delivered**. Worth knowing what this does and does not do: `startedAfter` makes the listing order by `started_at` ascending, so the page holds the _earliest_ sessions inside the window, not the latest. On a tenant with more than 100 sessions a week these figures are the first 100 of that week. A window bounds the span a figure covers; it does not turn a page into a total, and it does not deliver the most recent sessions. The sessions listing takes no sort parameter, so there is no way to ask for the latest — that would be a Public API change, not a template one
  - **Two notes say it on screen** rather than only here: one under the cards naming what the window covers and that active sessions sits outside it, one above the charts, both saying `first 100` only when the window holds more than the page that was read. A window with no sessions in it says so, instead of showing zeros and five empty charts with no explanation
  - The window is computed once per page load, in `lib/utils/session-window.ts`. It is part of the query key, so a value recomputed on each render would start a new query every second
  - Not a consequence of moving to cursor pagination: page pagination applied the same ascending order. It stayed hidden because the demo tenant the template is developed against holds fewer than 100 sessions

- **The example pages call the Public API the way the current spec requires.** They used a session filter the API ignores, page pagination the API deprecated, and a charge point resource whose operations are deprecated
  - **Session filters.** The `/widget` page passed `status=active` as a plain query parameter. The sessions listing takes its filters as `filter[...]` with the field name in camelCase, so the plain one was dropped and the card counted every session. It now sends `filter[status]=active`. Valid statuses: `unknown`, `pending`, `active`, `finished`, `failed`, `expired`
  - **Cursor pagination.** Every listing is now asked for with `cursor`: empty for the first page, and afterwards the value taken out of the previous answer's `links.next` or `links.prev`. A cursor is never built by hand. `page` is deprecated with a sunset date of 1 June 2026; the API still answers it, with `Deprecation` and `Sunset` headers
  - **Counts without a total.** Only a page answer carries `meta.total`, so the pages no longer read one. A count states how many records the answer holds, with a `+` when a next page follows: `37`, `100`, or `100+` at the largest `per_page` of 100. The `/widget` card is now labelled **Active sessions** and the dashboard's **Total Sessions** card **Sessions**, because `100+` is not a total
  - **The listings control is Previous and Next**, with no page numbers: a cursor answer says only whether a page comes before and after this one, so there is no page count to render and no last page to jump to. The library's `Pagination` component needs `totalItems` and `pageSize`, which a cursor answer cannot give it, so the control is built from the library's own `Button` (`app/listings/components/CursorPagination.tsx`)
  - **Charge points v2.0.** The dashboard, listings and edit charge point pages moved off `charge-points/v1.0`, whose listing, read, create, update and delete are deprecated. v2.0 is paged with a cursor only, and states a fully operative charge point as `enabled` where v1.0 said `active`: the edit form's status options are now **Enabled** (`enabled`), **Disabled** (`disabled`), **Out of order** (`out of order`) and **Demo** (`demo`)
  - **The dashboard's counts per status** come from the charge points on one page, because `charge-points/v2.0` has no filter for the status. The section says `Based on the first 100 charge points.` when a next page follows
  - `CLAUDE.md`, the integration guide, the hook template, the API proxy's comments, the hook docblocks and the widget-scaffolding skill show these calls

- **A tenant on its own domain can embed the widget.** `frame-ancestors` listed `https://*.charge.ampeco.tech` and `https://*.ampeco.tech` only, so the back office of a tenant on its own domain showed a blank widget: the browser refused to frame the page
  - The tenant this deployment serves is now named in `frame-ancestors`, built from `AMPECO_BASE_DOMAIN` and `TENANT_URL_SCHEME`: `https://charge.example-energy.com` for a tenant on its own domain, `http://demo.local.example` for one on a local development stack. The two wildcards stay for the tenants hosted on AMPECO's own domains. The previous version named the tenant only when `TENANT_URL_SCHEME=http`, so a local development stack is unaffected
  - The list is fixed when the widget is built, not when the server starts: `next build` writes the finished header into the build output. `AMPECO_BASE_DOMAIN` has to be set before building, and the widget built again after it changes. The integration guide says so in its "CORS configuration" section
  - `connect-src` is unchanged. Browser code calls the widget's own `/api` routes and nothing else: the tenant is called from the widget's server
  - The integration guide's "CORS configuration" section says what the list holds, and that a tenant on its own domain needs nothing added by hand

- **The documentation describes what the product actually does.** The README and the integration guide carried instructions that do not work against the back office
  - **The Deploy with Vercel button** pointed at `github.com/YOUR_USERNAME/ampeco-custom-widget-template`, which does not exist. It points at this repository and asks for `AMPECO_BASE_DOMAIN` and `AMPECO_API_TOKEN`. It cannot ask for `WIDGET_ORIGIN`, because a deployment has no address until its first deploy has finished: the steps say to add it afterwards and deploy again. The instructions for pointing the button at a fork stay, with the repository's real name. Its demo preview named a host that no longer resolves, so the three `demo-*` parameters are gone and the fork instructions say how to add your own
  - **Widget width.** The guide offered a 2/3 width in four places. The back office offers **Full width** and **1/3**. The comments on `app/widget/page.tsx` and `components/layout/WidgetLayout.tsx` offered it too, and now say 1/3. The 12-column grid widths used inside a widget page, 8/12 among them, are not back office widths and are unchanged
  - **The example "URL to embed" values** carried `?token={jwt}` and `&id={resourceId}`. The back office adds the token itself and fills in no placeholders, so an example is now the page address alone
  - **The dashboard pattern** said to fetch data in Server Components. With postMessage delivery, the recommended channel, a Server Component is rendered without a token, so the pattern fetches in Client Components
  - **Back office settings the guide left out**: with any sandbox option selected, postMessage delivery needs **Allows the iframe content to be treated as being from the same origin** and the widget's form refuses to save without it; a widget created on AMPECO 3.285.0 or later starts on **postMessage**, while an older one keeps **Query parameter** until someone changes it; and a widget on `http://localhost:3000` cannot be shown by a hosted tenant's back office, which is not mixed content — `http://localhost` is a secure origin — but Chrome refusing a public site a page from the developer's own machine, so there is no console error to find
  - **Where `getJwtContext()` returns a context**: in an `/api` route handler with either delivery channel, and in a Server Component only with query parameter delivery
  - **How long data stays fresh**: `useGet` keeps it for 30 seconds. The query client's 60-second default applies only to queries written without the template's hooks; its `refetchOnWindowFocus` and `retry` defaults do reach the hooks, which the guide used to deny
  - **Where `getJwtContext()` gets its guarantee**: the middleware answers 401 before an `/api` handler without a validated token runs. `/api/health` is skipped by the middleware, so it has no context
  - **The deployment region**: the README says `vercel.json` pins the deployment to `iad1`, Vercel's US East region, and how to change it — `fra1` for a tenant hosted in the EU. The pin stays
- **A page says why an API call failed instead of showing a generic server error.** An expired widget token, a missing permission, a missing record and a validation error all reached the page as `API request failed: Unknown error`, or as a message that stopped after `Failed to fetch:`
  - **The API client keeps the status.** It threw a plain object carrying the status and message AMPECO returned, inside its own `try`. The `catch` rethrew only `Error` instances, so that object fell through to the generic branch. The client now throws a real `Error` carrying the status, and a separate error type for a call that never reached AMPECO
  - **The `/api` proxy answers the real status.** All five handlers answered 500 to everything. An error status from AMPECO is now passed through as it came, an AMPECO that could not be reached or did not answer is 502, and any other failure in the widget server stays 500. The middleware’s 401 for a missing, invalid or expired widget token is unchanged
  - **Field validation errors reach the page.** The body keeps its shape, `{ "error": "<message>" }`, and carries `errors` exactly as AMPECO returned them, so a form can show them next to its fields. A body that does not have AMPECO’s `{ "field": ["message"] }` shape is dropped rather than passed on half-formed
  - **The hooks keep the status and the proxy’s message** instead of the HTTP status text, which is empty over HTTP/2 and left the message trailing after the colon. A call answered 401 now says the access to the widget has expired and to reload the page, and to ask an administrator to check the widget’s API token if it keeps happening
  - **No page needed changing**: the example pages already read `error.message`. Worth knowing for a fork — `/api` no longer answers 500 for everything, so 401, 403, 404, 422 and 502 now reach code that treated 500 as any failure
  - No response body and no log line carries a full API token or widget token; the development-mode previews that show only the first and last characters are untouched

### Changed

- **Widget pages look like the back office page around them.** The base stylesheet was still the Next.js starter file, so the page a widget showed was styled unlike everything near it. Nothing a fork wrote itself changes; the template's own base styling does
  - **Typeface**: pages use Nunito Sans at 14 px, medium weight, the back office's own. The widget serves the font files itself, through `next/font` in `app/layout.tsx`. The design system's stylesheet opens with an `@import` of Google Fonts for the same font, which the bundler drops, so nothing ever fetched it and the page fell back to a system sans-serif. It looked right on a developer's machine only because Nunito Sans is often installed locally. Widening the Content Security Policy would not have helped: the request is never made. The Arial declaration and the references to a Geist font the template never loaded are gone
  - **Greys**: the back office's slate scale replaces Tailwind's default greys — grey 500 is `#64748b`, not `#6b7280`. It is defined under Tailwind's own `gray` name in `app/globals.css`, so `text-gray-500` in the template and the design system's compiled CSS both land on the back office colour. Write `gray-*` for greys, not `slate-*`
  - **Page text** is grey 500. The template's own stylesheet asked for `#171717` and never got it: the design system ships a `body` rule of equal specificity and its stylesheet is imported second, so what rendered was its own grey 500 in Tailwind's default hue
  - **Dark mode** follows the computer's setting, as the back office does under its default theme ("System"). The page background becomes grey 800 (`#1e293b`, the colour of the card the widget sits in) and page text grey 400 (`#94a3b8`). Here too the template's own `#0a0a0a` never rendered — the design system's dark `body` rule won, giving grey 900 — so the visible change is from grey 900 to the card's own colour. The filter panel, the submitted-data block and the dashboard's error banner gained the dark variants they had lacked. An admin who chose Light or Dark explicitly can still see the widget in the other mode: the back office does not tell the widget which theme is active
  - **Padding**: a page adds none of its own. The back office already pads the card, 24 px from **Apply standard widget padding**, and the template's 16 px was added inside that for a total of 40. With the setting on a page now has 24 px around it rather than 40; with it off, none rather than 16
  - These rules use an `html body` selector. The design system ships its own unlayered `body` rule and its stylesheet is imported second, so an equally specific rule in the template would lose to it

- `getAmpecoConfig()` returns `requireImpersonation`, and `getRequireImpersonation()` reads the setting. A value other than `true` or `false` is rejected rather than ignored
- With `REQUIRE_IMPERSONATION=true`, a token passed to `getApiService().request()` through the `jwtToken` option is used only when it is the token the middleware verified for that request: that token's claim is the only one the widget has checked
- `CLAUDE.md` and the integration guide no longer describe `Bearer {api_token}` as a header the template sends, and state what impersonation off means for the data an admin sees
- `getAmpecoConfig()` returns `credentials` in place of `apiToken`: `{ kind: "legacy", apiToken }` or `{ kind: "clientCredentials", clientId, clientSecret }`. A fork that read `config.apiToken` reads `config.credentials` instead. `getAmpecoApiToken()` is unchanged, and `getAmpecoCredentials()` reads the configured shape
- `getAmpecoConfig().urls` gains `tokenEndpoint`, the tenant's OAuth token endpoint
- The development log prints a masked preview of a legacy token as before. For a client ID and secret it prints the client ID and says a bearer token was exchanged, and never the bearer itself
- Removed `lib/middleware/security.ts`. Nothing used its `RATE_LIMIT_CONFIG`, `isAllowedAmpecoDomain`, `sanitizeInput` or `validateOrigin`, and `isAllowedAmpecoDomain` would have rejected a tenant on its own domain had anything called it. `CLAUDE.md` no longer lists rate limiting among the template's security features, because the template does not do it

## 0.6.0 (security fix)

An existing deployment needs no change to keep working after this update. Adding `WIDGET_ORIGIN` is recommended.

### Security

- **Audience validation from configuration**: new optional setting `WIDGET_ORIGIN`, the widget's own public origin (scheme, host and port of the **URL to embed**)
  - When set, a JWT is accepted only if its audience equals `WIDGET_ORIGIN`. The `Origin` request header is not used, and `localhost`, `127.0.0.1` and development mode are not exempt
  - When not set, the audience check of earlier versions is kept and the server logs a warning at startup. In that mode a token issued for another widget on the same tenant can be accepted, so set `WIDGET_ORIGIN`
  - For local development set `WIDGET_ORIGIN=http://localhost:3000` and register the widget with a `http://localhost:3000/...` URL
- **Token delivery by postMessage**: the widget now accepts the JWT through the AMPECO delivery channel **postMessage**, which keeps the token out of the URL. Query parameter delivery keeps working
  - A page opened without a token asks the parent window for it and accepts it only from the tenant origin and the parent window
  - A page opened without a token is served without authentication and holds no data. It shows "JWT token is required..." after 3 seconds without a token, instead of an HTTP 401 response
  - Every request to `/api/*` still requires a valid token
- Requests from the hooks in `lib/hooks` to `/api/*` carry the token in the `Authorization` header instead of the URL, in both delivery channels. `appendTokenToUrl` and `preserveToken` are unchanged
- JWT context headers (`x-ampeco-*`) sent by a caller are removed from page requests without a token
- `getApiService().request()` now throws when the request has no validated JWT, instead of calling AMPECO with the API token alone. A page can be requested without a token, so a Server Component that fetches data must not return unfiltered data to an anonymous caller
- A request to `/api/*` whose path ends in a static file extension (for example `.js`) no longer skips JWT validation

### Check when updating a fork

- A Server Component of yours that renders data from another source than `getApiService()` (your own database, another API) was protected by the middleware rejecting every page request without a token. Pages are now served without a token. Keep or add a `getJwtContext()` check in such a component, as the example pages had before this version

### Changed

- The tenant's signing keys are reused across requests for one hour instead of being set up again on every request. The API token is no longer sent to the tenant's public JWKS endpoint
- Pages no longer check for the JWT on the server. `WidgetTokenProvider` in `app/layout.tsx` renders page content once the widget has a token
- New optional setting `TENANT_URL_SCHEME` (default `https`). `http` lets the widget work with a tenant on a local development stack served without TLS
- Removed the `node-cache` dependency
- Integration guide, setup, deploy and create-widget skills updated for `WIDGET_ORIGIN` and both delivery channels

## 0.5.1 (feat/changed-jwt-payload)

- Updated JWT payload to include `admin_id` instead of `user_id`
- Updated JWT verification endpoint to use `/.well-known/jwks.json` instead of `/api/v1/marketplace/public-key`
- Fixed security vulnerabilities in Next.js by updating from 16.0.10 to 16.1.6
  - Fixed DoS vulnerability via Image Optimizer remotePatterns configuration
  - Fixed unbounded memory consumption via PPR Resume Endpoint
  - Fixed HTTP request deserialization DoS when using insecure React Server Components

## 0.5.0

### Added

- **Comprehensive Documentation**: Complete documentation overhaul
  - README.md: Added deploy button setup instructions
  - INTEGRATION_GUIDE.md: Added comprehensive integration guide with examples and patterns
  - CLAUDE.md: Added AI development context

### Cleaned up

- Removed unused environment variables from .env.example
- Removed unused server actions

## 0.4.0 (feat/example-pages)

### Added

- **Dashboard Charts**: Demonstration of different chart types and how to use the Card component from @ampeco/ampeco-ui
  - Layout using Tailwind CSS grid system
  - Card component implementation from @ampeco/ampeco-ui
  - Sessions by Status (Donut Chart) - Visual distribution of session statuses
  - Energy Delivered Over Time (Area Chart) - Groups sessions by date and displays energy consumption
  - Revenue Over Time (Line Chart) - Revenue trends grouped by date
  - Daily Session Count (Bar Chart) - Number of sessions per day
  - Power Consumption (Line Chart) - Average power consumption over time
- **Sessions Table**: Added sessions table to listings page using SmartTable from @ampeco/ampeco-ui
  - Displays ID Tag, Status, Started At, Duration, Energy, and Revenue
  - Formatted date/time, duration calculation, and currency display
  - Independent pagination from charge points table
- **Client-Side Pagination**: Client-side pagination using TanStack Query
  - No page refreshes when navigating between pages
  - Uses Pagination component from @ampeco/ampeco-ui
  - Independent pagination state for charge points and sessions
- **Loading States**: Added Loader component from @ampeco/ampeco-ui
  - Consistent loading indicators across the application
  - Centered display with proper spacing
- **Demo Form**: Comprehensive form demonstration with react-hook-form and zod validation
  - Demonstrates all major form components from @ampeco/ampeco-ui:
    - Input (text, email, tel, password)
    - Textarea
    - Select dropdowns
    - Checkboxes
    - Radio buttons with RadioGroup
    - Toggle switches
    - DatePicker
  - Full zod schema validation with error messages
  - Form reset functionality
  - Displays submitted data in JSON format
- **Form Libraries**: Added react-hook-form, zod, and @hookform/resolvers
  - Type-safe form handling
  - Schema-based validation
  - Easy integration with @ampeco/ampeco-ui components
- **Edit Charge Point Form**: Form for editing charge point resources
  - Select charge point from dropdown or via URL parameter
  - Automatic form prefilling when charge point is selected
  - Uses react-hook-form and zod validation
  - Integrated with API using usePatch hook for PATCH requests
  - Supports status options: active, disabled, out of order, demo
  - Query invalidation on successful update
  - Loading and error states with Loader and Message components
- **Edit Charge Point Page**: Dedicated page at `/edit-charge-point` for editing charge points
  - Linked in navigation bar
  - Supports URL parameter (`?id={chargePointId}`) for direct charge point selection
  - Automatic form population when navigating from listings
- **Charge Point Name Links**: Made charge point names in listings table clickable
  - Names link to edit charge point page with charge point ID
  - Preserves JWT token in URL
  - Auto-prefills form when navigating from listings table

### Changed

- **Listings Page**: Converted to client-side component with TanStack Query
  - Removed server-side data fetching
  - Added client-side pagination with Pagination component
  - Improved loading and error states with Loader and Message components
- **Dashboard**: Enhanced with multiple chart visualizations
  - Replaced placeholder charts with functional ApexCharts implementations
  - Data grouping and aggregation for time-series charts
  - Status distribution visualization
- **Form Page**: Added DemoForm with comprehensive form demonstration
  - Demonstrates all available form components
  - Shows best practices for form validation
- **Navigation**: Added "Edit Charge Point" link to navigation bar
  - Provides quick access to charge point editing functionality
- **Listings Table**: Charge point names are now clickable links
  - Direct navigation to edit page with charge point pre-selected
  - Improved user experience for editing charge points
- **UI Components**: All components use design system components from @ampeco/ampeco-ui

### Fixed

- Fixed pagination to use client-side state management
- Improved error handling with Message component from @ampeco/ampeco-ui
- Enhanced loading states with proper Loader component usage

## 0.3.0 (feat/api-integration)

### Added

- **TanStack Query Integration**: Added @tanstack/react-query for efficient data fetching and caching
  - QueryProvider component with default configuration
  - Generic API hooks (useGet, usePost, usePatch, usePut, useDelete) for any endpoint
  - React Query DevTools in development mode
  - Unified hook structure for easy API integration
- **Unified API Route Handler**: Created catch-all route `/api/[...path]/route.ts` that handles all AMPECO API requests dynamically
  - Supports GET, POST, PATCH, PUT, DELETE methods
  - Automatic query parameter parsing (numbers, booleans, strings)
  - Works with any AMPECO API endpoint without code changes
- **Hook Template Guide**: Created HOOK_TEMPLATE.md with complete template and examples for creating new hooks
  - Step-by-step instructions
  - Self-contained hook structure
  - Example implementations

### Changed

- **Next.js 16 Compatibility**: Updated all page components to handle async searchParams (Next.js 16 requirement)
- **Git Configuration**: Updated .gitignore to allow .env.example file to be committed

### Fixed

- Fixed linting errors in dashboard page (JSX in try/catch warnings)
- Fixed TypeScript type issues with React type version mismatches

## 0.2.0 (feat/config-and-auth)

### Added

- **JWT Authentication System**: Complete JWT verification and validation
  - ES256 algorithm support with public key verification
  - JWKS (JSON Web Key Set) format support
  - Public key caching with 1-hour TTL
  - Audience validation with development mode bypass for localhost
  - Clock tolerance for token expiration (30 seconds)
- **Configuration Management**: Centralized configuration system
  - Environment variable validation
  - AMPECO URL construction helpers
  - Domain normalization (handles URLs with/without protocol)
  - JWT algorithm and settings configuration
- **Next.js Middleware**: JWT token extraction and verification middleware
  - Extracts token from query parameter or Authorization header
  - Validates JWT and stores context in request headers
  - Skips static files and health check endpoints
  - Provides user-friendly error messages
- **API Service**: AMPECO API client with impersonation support
  - Automatic JWT impersonation when `impersonate: true`
  - TypeScript interfaces for ChargePoint, Session, EVSE resources
  - Pagination and filtering support
  - Error handling and response typing
- **JWT Context Helpers**: Utilities for accessing JWT data in Server Components
  - `getJwtContext()` - Retrieves user ID, app ID, widget ID, etc.
  - `getJwtToken()` - Gets JWT token for API impersonation
  - Type-safe JWT context interface
- **Token Preservation**: JWT token query parameter now persists across all navigation links
  - Utility functions for preserving token in URLs
  - Updated all navigation components to maintain token parameter
- **Error Handling**: Centralized error handling utilities
  - `formatApiError()` for consistent error message formatting
- **Security Headers**: Content Security Policy and security headers configuration
  - CSP with frame-ancestors for AMPECO domains
  - XSS protection, HSTS, and other security headers

### Changed

- **Environment Variables**: Added comprehensive environment variable support
  - `AMPECO_BASE_DOMAIN` - AMPECO tenant domain
  - `AMPECO_API_TOKEN` - API token for authentication
  - Validation on application startup

## 0.1.0

- Next.js initial setup
