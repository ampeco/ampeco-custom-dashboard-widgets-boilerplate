"use client";

import { useEffect } from "react";
import { observePageHeight } from "@/lib/utils/iframe-communication";

interface PageHeightReporterProps {
  /** AMPECO tenant origin, e.g. https://demo.charge.ampeco.tech */
  tenantOrigin: string;
}

/**
 * Tells AMPECO how tall this page is, so a widget set to Height "auto" fits
 *
 * It renders nothing. It sits in the root layout, outside the token gate, so
 * that the loader and the "token is required" message are measured too — a
 * widget that never receives a token still has to be shown at a sensible
 * height rather than the browser's 150 px default.
 *
 * The origin comes from the server, because `AMPECO_BASE_DOMAIN` is read on
 * the server: a Client Component that reads it for itself gets an empty
 * string and the message is never sent.
 */
export function PageHeightReporter({ tenantOrigin }: PageHeightReporterProps) {
  useEffect(() => observePageHeight(tenantOrigin), [tenantOrigin]);

  return null;
}
