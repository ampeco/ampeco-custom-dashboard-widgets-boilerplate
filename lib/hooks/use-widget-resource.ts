/**
 * The record a widget is shown on
 *
 * A widget listed under **Resource pages** in its AMPECO settings is rendered
 * on a record's detail page. The back office puts that page and that record in
 * the widget token, and this hook reads them back: `charge_point` and `"12"`
 * on charge point 12's page, `dashboards` and `null` on a dashboard.
 */

import { useGet } from "./use-api";

/** The widget's own route that answers from the validated token */
export const WIDGET_CONTEXT_ENDPOINT = "/api/widget-context";

export interface WidgetResource {
  /**
   * The page the widget is shown on: `dashboards`, or a resource page's own
   * name such as `charge_point`. Empty while the answer is still on its way,
   * and on a token issued before AMPECO sent the claim.
   */
  resource: string;
  /** The record that page is about, or null when the page is not about one */
  resourceId: string | null;
}

/**
 * Reads the page and record the widget is shown on
 *
 * Works with both settings of **Impersonation token delivery channel**: the
 * answer is built from the claims the middleware verified, so a page gets the
 * record whether the token arrived in the URL or by postMessage.
 *
 * `resource` is empty until the answer arrives, so a page that behaves
 * differently per page should wait for `isLoading` to finish rather than read
 * an empty `resource` as "not a resource page".
 *
 * @example
 * ```tsx
 * const { resource, resourceId, isLoading } = useWidgetResource();
 * if (!isLoading && resource === "charge_point" && resourceId) {
 *   // the widget is on charge point `resourceId`
 * }
 * ```
 *
 * @returns The page and record, and the state of the request behind them
 */
export function useWidgetResource() {
  const { data, isLoading, error } = useGet<WidgetResource>(
    WIDGET_CONTEXT_ENDPOINT,
    undefined,
    {
      // The claims belong to one token, and a page holds one token for its
      // whole life, so there is nothing to refetch.
      staleTime: Infinity,
    }
  );

  return {
    resource: data?.resource ?? "",
    resourceId: data?.resourceId ?? null,
    isLoading,
    error,
  };
}
