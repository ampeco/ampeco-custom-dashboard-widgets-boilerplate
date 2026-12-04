---
name: deploy
description: |
  Interactive guide for deploying your AMPECO custom widget to production.
  Walks through hosting platform setup, environment variables, widget registration,
  and deployment verification.
  Trigger keywords: "deploy", "production", "vercel", "hosting", "go live"
allowed-tools: Read, Glob, Grep, Bash, WebFetch, AskUserQuestion
---

# Deploy Your AMPECO Custom Widget

This skill guides you through deploying your custom widget to production.

---

## Deployment Flow

Follow these steps in order:

### Step 1: Hosting Platform Selection

Currently supported:
- **Vercel** (recommended) - one-click deploy, pre-configured

Ask the user which platform they want to use. If they haven't chosen yet, recommend Vercel for its simplicity.

---

### Step 2: Vercel Deployment

#### Option A: One-Click Deploy (New Project)

If the user is deploying for the first time or wants to use the deploy button:

1. The repo includes a deploy button in README.md, pointing at `ampeco/ampeco-custom-dashboard-widgets-boilerplate`
2. If they are deploying a fork, guide them to customize the button URL with their repo info:
   - Replace `ampeco` with their GitHub username/org
   - Replace `ampeco-custom-dashboard-widgets-boilerplate` with their repo name

**Deploy Button URL structure:**
```
https://vercel.com/new/clone?repository-url=https://github.com/{username}/{repo}&env=AMPECO_BASE_DOMAIN,AMPECO_API_TOKEN
```

`WIDGET_ORIGIN` is not in that list: the deployment's address does not exist until the first deploy has finished. Add it in Step 3 afterwards and deploy again.

If the tenant issued the API token as an ID and a secret rather than a single value, swap `AMPECO_API_TOKEN` in that `env` list for `AMPECO_CLIENT_ID,AMPECO_CLIENT_SECRET`.

#### Option B: Manual Vercel Setup (Existing Project)

If connecting an existing repository:

1. **Import Project**
   - Go to https://vercel.com/new
   - Select "Import Git Repository"
   - Choose the repository containing their widget code
   - Vercel auto-detects Next.js framework

2. **Configure Project**
   - Framework Preset: Next.js (auto-detected)
   - Build Command: `npm run build` (from vercel.json)
   - Output Directory: Leave default (`.next`)
   - Install Command: `npm install`

3. **Proceed to Environment Variables** (Step 3)

---

### Step 3: Environment Variables

Guide the user to configure these in Vercel Settings > Environment Variables:

| Variable | Description | Example | Validation |
|----------|-------------|---------|------------|
| `AMPECO_BASE_DOMAIN` | Production tenant hostname (no https://) | `company.charge.ampeco.tech` | Must NOT include `https://` or trailing `/` |
| `AMPECO_API_TOKEN` | Production API token from AMPECO, when the tenant issued it as a single value | `9f1c2e4a-...` | Set this **or** the client ID and secret below, never both |
| `AMPECO_CLIENT_ID` | Token ID, when the tenant issued the token as an ID and a secret | `42` | Needs `AMPECO_CLIENT_SECRET` beside it |
| `AMPECO_CLIENT_SECRET` | The one-time secret shown when that token was created | `xxxx...` | Shown once; a lost secret means regenerating the token |
| `WIDGET_ORIGIN` | Public origin of the deployed widget | `https://my-widget.vercel.app` | Scheme and host only, no path. Must equal the origin of "URL to embed" |
| `REQUIRE_IMPERSONATION` | Refuse API calls when the widget's impersonation setting is off | `true` | `true` or left out entirely |

**Important checks:**
- Set variables for **Production** environment (optionally Preview/Development)
- `AMPECO_BASE_DOMAIN` is bare hostname only (e.g., `demo.charge.ampeco.tech` NOT `https://demo.charge.ampeco.tech/`)
- Set exactly one credential shape. Both at once, or half the pair, is a configuration error the widget server reports instead of calling AMPECO
- A token issued as an ID and a secret is not a bearer token. Set as `AMPECO_API_TOKEN` it is refused with 401 on every call
- `WIDGET_ORIGIN` is the production origin, not the `http://localhost:3000` used during development. Without it the JWT audience check is not strict
- Set `REQUIRE_IMPERSONATION=true`. Without it, a widget whose **Enable admin user impersonation** setting is off calls AMPECO with the permissions of the admin who owns the API token, and every admin who can see the widget reads and changes data with those permissions. Leave it out only for a widget that is meant to show the same data to every admin, whatever their permissions

**Common mistakes to detect:**
- Including `https://` in AMPECO_BASE_DOMAIN
- Including trailing slash in domain
- Using test API token for production
- Leaving `WIDGET_ORIGIN` at the localhost value, or setting it to a domain other than the one in "URL to embed" (every request then fails with 401)
- Setting `REQUIRE_IMPERSONATION=true` while the widget's **Enable admin user impersonation** setting is off (the widget then shows the message naming that setting instead of data; turn the setting on in AMPECO)
After setting variables, trigger a redeploy in Vercel.

---

### Step 4: Widget Registration in AMPECO

After deployment completes, the user needs to register or update the widget in AMPECO.

**Get the production URL:**
- From Vercel dashboard: `https://{project-name}.vercel.app`
- Or custom domain if configured

**Navigate in AMPECO:**
1. Log in to the **production** AMPECO tenant
2. Go to **Marketplace** > **Catalog** > **Custom Widgets**

**If updating existing widget (was localhost):**
1. Find the widget used during development
2. Edit it
3. Update "URL to embed" from localhost to production HTTPS URL (its origin must equal `WIDGET_ORIGIN` in Vercel)
4. Ensure "Enable admin user impersonation" is checked
5. Save changes

**If creating new widget:**
1. Click "Create Custom Widget"
2. Fill in:
   - **Name**: Descriptive name for the widget
   - **URL to embed**: `https://{your-vercel-domain}/dashboard` (or your route)
   - **Width**: Full width or 1/3 (depending on widget type)
   - **Height**: Auto or fixed pixels
   - **Enable admin user impersonation**: MUST be enabled

**Critical settings:**
- URL MUST use HTTPS (required for iframe embedding)
- Admin user impersonation MUST be enabled for API calls to work

---

### Step 5: Verification

Guide the user through verification:

1. **Open Widget from AMPECO**
   - Navigate to where the widget appears in AMPECO backend
   - Click to load the widget in iframe

2. **Check Widget Loads**
   - Widget should display without errors
   - Data should load correctly (filtered by user permissions)

3. **Check Browser Console**
   - Open DevTools (F12)
   - Look for:
     - No CORS errors
     - No CSP errors
     - No authentication errors
     - Successful API calls in Network tab

4. **Verify API Authorization**
   - In Network tab, check API requests
   - Authorization header should be: `Bearer {api_token}:{jwt_token}`
   - API responses should return 200 OK
   - A 403 whose body names **Enable admin user impersonation** means the widget refused the call because that setting is off and `REQUIRE_IMPERSONATION=true`

**Troubleshooting common issues:**

| Issue | Cause | Solution |
|-------|-------|----------|
| Blank iframe | CSP blocking | Check frame-ancestors in response headers |
| 401 errors | Wrong API token, or a token issued as an ID and a secret set as `AMPECO_API_TOKEN` | Verify the credential is the production one, and that an ID-and-secret token is set as `AMPECO_CLIENT_ID` + `AMPECO_CLIENT_SECRET` |
| `The widget's API credentials were not accepted by AMPECO...`, 500 | AMPECO refused the client ID and secret | Check them, or regenerate the token; the secret is shown only once |
| CORS errors | Missing CORS config | Check Next.js middleware allows AMPECO domains |
| No data | Impersonation disabled | Enable "Admin user impersonation" in AMPECO |
| `Turn on "Enable admin user impersonation"...`, 403 | Impersonation off while `REQUIRE_IMPERSONATION=true` | Tick "Enable admin user impersonation" on the widget, then reload the back office page so a new token is issued |

---

## Verification Checklist

Before considering deployment complete, verify:

- [ ] Vercel deployment successful (green status)
- [ ] Environment variables set for Production, including `REQUIRE_IMPERSONATION=true`
- [ ] Widget registered in AMPECO with production URL
- [ ] Admin user impersonation enabled
- [ ] Widget loads without errors
- [ ] Data displays correctly
- [ ] No console errors (CORS, CSP, auth)
- [ ] API calls return 200 OK

---

## Quick Reference

**Vercel Dashboard:** https://vercel.com/dashboard
**AMPECO Widget Registration:** Marketplace > Catalog > Custom Widgets

**Environment Variables:**
```
AMPECO_BASE_DOMAIN=company.charge.ampeco.tech
AMPECO_API_TOKEN=xxxxx
WIDGET_ORIGIN=https://{your-vercel-domain}
REQUIRE_IMPERSONATION=true
```

or, for a tenant that issues the token as an ID and a secret:

```
AMPECO_BASE_DOMAIN=company.charge.ampeco.tech
AMPECO_CLIENT_ID=42
AMPECO_CLIENT_SECRET=xxxxx
WIDGET_ORIGIN=https://{your-vercel-domain}
REQUIRE_IMPERSONATION=true
```

**Production URL Format:**
```
https://{project-name}.vercel.app/{route}
```

**Widget URL Examples:**
- Dashboard: `https://my-widget.vercel.app/dashboard`
- Listings: `https://my-widget.vercel.app/listings`
- Single Widget: `https://my-widget.vercel.app/widget`