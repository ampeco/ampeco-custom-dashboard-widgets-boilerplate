import type { NextConfig } from "next";

// The one tenant this deployment serves. Its back office embeds the widget, so
// its origin has to be allowed to frame the page. The two wildcard domains
// below cover a tenant hosted on AMPECO's own domains over https and nothing
// else, so a tenant on its own domain, and a tenant on a local development
// stack served over http, are named here explicitly.
const tenantScheme =
  process.env.TENANT_URL_SCHEME?.trim().toLowerCase() === "http"
    ? "http"
    : "https";
const tenantDomain = process.env.AMPECO_BASE_DOMAIN?.replace(
  /^https?:\/\//,
  ""
).trim();
const tenantOrigin = tenantDomain ? `${tenantScheme}://${tenantDomain}` : null;

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        // Apply security headers to all routes
        source: "/:path*",
        headers: [
          {
            key: "X-DNS-Prefetch-Control",
            value: "on",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            // Only for browsers that do not support frame-ancestors: a browser
            // that does ignores this header entirely, and AMPECO embeds the
            // widget cross-origin, which this value on its own forbids
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-XSS-Protection",
            value: "1; mode=block",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-eval' 'unsafe-inline'", // 'unsafe-eval' needed for some chart libraries
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: https:",
              "font-src 'self' data:",
              // Browser code calls the widget's own /api routes and nothing
              // else: the tenant is called from the widget's server
              "connect-src 'self' https://*.charge.ampeco.tech https://*.ampeco.tech",
              [
                "frame-ancestors 'self' https://*.charge.ampeco.tech https://*.ampeco.tech",
                tenantOrigin,
              ]
                .filter(Boolean)
                .join(" "),
              "base-uri 'self'",
              "form-action 'self'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
