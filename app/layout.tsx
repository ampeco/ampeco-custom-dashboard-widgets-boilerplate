import type { Metadata } from "next";
import { Nunito_Sans } from "next/font/google";
import "./globals.css";
import "@ampeco/ampeco-ui/dist/style.css";
import { QueryProvider } from "@/lib/providers/query-provider";
import { WidgetTokenProvider } from "@/lib/providers/widget-token-provider";
import { PageHeightReporter } from "@/components/layout/PageHeightReporter";
import { getJwtContext } from "@/lib/auth/get-jwt-context";
import { getAmpecoTenantOrigin } from "@/lib/config/ampeco";

/**
 * The back office's typeface, served by the widget itself
 *
 * `next/font` downloads the files at build time and serves them from the
 * widget's own origin, so the admin's browser asks Google for nothing. The
 * design system's stylesheet does ask, with an `@import` of Google Fonts, and
 * the Content Security Policy here blocks it — which is why the font never
 * arrived before, and why serving it is what fixes that rather than opening
 * the policy up.
 */
const nunitoSans = Nunito_Sans({
  subsets: ["latin"],
  variable: "--font-nunito-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AMPECO Custom Dashboard Widgets Boilerplate",
  description: "Template for building AMPECO custom widgets",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Set by the middleware when the page request carried a valid token (?token=)
  const jwtContext = await getJwtContext();
  const tenantOrigin = getAmpecoTenantOrigin();

  return (
    <html lang="en" className={nunitoSans.variable}>
      <body className="antialiased">
        <PageHeightReporter tenantOrigin={tenantOrigin} />
        <QueryProvider>
          <WidgetTokenProvider
            tenantOrigin={tenantOrigin}
            authenticated={jwtContext !== null}
          >
            {children}
          </WidgetTokenProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
