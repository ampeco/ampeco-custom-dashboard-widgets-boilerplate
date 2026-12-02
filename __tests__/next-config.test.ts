/**
 * Tests for the security headers in next.config.ts
 *
 * `frame-ancestors` decides which pages may embed the widget, so a tenant
 * whose back office is on its own domain has to be named in it. The directive
 * is built when the module is loaded, which is why every case here reloads it
 * with its own environment.
 */

import type { NextConfig } from "next";
import { getAmpecoTenantOrigin } from "@/lib/config/ampeco";

type Directives = Record<string, string[]>;

/**
 * Loads next.config.ts with the given environment and returns its CSP
 * directives, each as the list of sources that follow its name
 */
async function loadCspDirectives(
  env: Record<string, string | undefined>
): Promise<Directives> {
  jest.resetModules();

  Object.entries(env).forEach(([key, value]) => {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  });

  const config: NextConfig = (await import("@/next.config")).default;
  const [route] = await config.headers!();
  const csp = route.headers.find(
    (header) => header.key === "Content-Security-Policy"
  )!.value;

  return Object.fromEntries(
    csp.split("; ").map((directive) => {
      const [name, ...sources] = directive.split(" ");
      return [name, sources];
    })
  );
}

describe("Security headers", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe("frame-ancestors", () => {
    it("allows a tenant on its own domain to embed the widget", async () => {
      const directives = await loadCspDirectives({
        AMPECO_BASE_DOMAIN: "charge.example-energy.com",
        TENANT_URL_SCHEME: undefined,
      });

      expect(directives["frame-ancestors"]).toEqual([
        "'self'",
        "https://*.charge.ampeco.tech",
        "https://*.ampeco.tech",
        "https://charge.example-energy.com",
      ]);
    });

    it("keeps the AMPECO domains for a tenant hosted on one of them", async () => {
      const directives = await loadCspDirectives({
        AMPECO_BASE_DOMAIN: "demo.charge.ampeco.tech",
        TENANT_URL_SCHEME: undefined,
      });

      // The wildcard already covers this tenant, and it is named anyway: one
      // tenant can be reached on more than one host, and which one is listed
      // twice is not worth a special case
      expect(directives["frame-ancestors"]).toEqual([
        "'self'",
        "https://*.charge.ampeco.tech",
        "https://*.ampeco.tech",
        "https://demo.charge.ampeco.tech",
      ]);
    });

    it("names the tenant over http on a local development stack", async () => {
      const directives = await loadCspDirectives({
        AMPECO_BASE_DOMAIN: "demo.local.example",
        TENANT_URL_SCHEME: "http",
      });

      expect(directives["frame-ancestors"]).toContain(
        "http://demo.local.example"
      );
      expect(directives["frame-ancestors"]).not.toContain(
        "https://demo.local.example"
      );
    });

    it("ignores a scheme written into AMPECO_BASE_DOMAIN", async () => {
      const directives = await loadCspDirectives({
        AMPECO_BASE_DOMAIN: "https://charge.example-energy.com",
        TENANT_URL_SCHEME: undefined,
      });

      expect(directives["frame-ancestors"]).toContain(
        "https://charge.example-energy.com"
      );
    });

    it("stays valid when AMPECO_BASE_DOMAIN is not set", async () => {
      const directives = await loadCspDirectives({
        AMPECO_BASE_DOMAIN: undefined,
        TENANT_URL_SCHEME: undefined,
      });

      expect(directives["frame-ancestors"]).toEqual([
        "'self'",
        "https://*.charge.ampeco.tech",
        "https://*.ampeco.tech",
      ]);
    });
  });

  describe("the tenant origin", () => {
    // The same origin decides two things: which page may embed the widget
    // (here) and which window the widget accepts the token from
    // (getAmpecoTenantOrigin, used by app/layout.tsx). If the two ever
    // disagreed, the back office would be allowed to frame a widget that then
    // refuses its token, or the other way round
    it.each([
      ["charge.example-energy.com", undefined],
      ["demo.charge.ampeco.tech", undefined],
      ["demo.local.example", "http"],
      ["https://charge.example-energy.com", undefined],
    ])(
      "matches the origin the widget accepts the token from (%s)",
      async (domain, scheme) => {
        const directives = await loadCspDirectives({
          AMPECO_BASE_DOMAIN: domain,
          TENANT_URL_SCHEME: scheme,
        });
        const sources = directives["frame-ancestors"];

        expect(sources[sources.length - 1]).toBe(getAmpecoTenantOrigin());
      }
    );
  });

  describe("connect-src", () => {
    it("does not gain the tenant: browser code calls the widget's own routes only", async () => {
      const directives = await loadCspDirectives({
        AMPECO_BASE_DOMAIN: "charge.example-energy.com",
        TENANT_URL_SCHEME: undefined,
      });

      expect(directives["connect-src"]).toEqual([
        "'self'",
        "https://*.charge.ampeco.tech",
        "https://*.ampeco.tech",
      ]);
    });
  });
});
