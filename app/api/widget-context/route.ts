import { NextResponse } from "next/server";
import { getJwtContext } from "@/lib/auth/get-jwt-context";

/**
 * The page the widget is shown on
 *
 * A widget placed under **Resource pages** is rendered on a record's detail
 * page, and the back office says which one in the token: `resource` is the
 * page, such as `charge_point`, and `resource_id` is that record. On a
 * dashboard `resource` is `dashboards` and there is no record.
 *
 * A Client Component cannot read those claims for itself. With postMessage
 * delivery the page is requested without a token at all, so nothing was
 * rendered from it, and decoding the token in the browser would be reading an
 * unverified string. This route answers from the claims the middleware
 * verified, which is the same source a Server Component reads.
 *
 * This is a route of the widget's own, not a call passed on to AMPECO: a
 * static segment takes precedence over the `[...path]` proxy beside it, the
 * way `/api/health` already does.
 *
 * The token itself is deliberately not in the answer. The browser already
 * holds it — it is what authorises this very request — so repeating it would
 * add a second copy and no capability.
 */
export async function GET() {
  const context = await getJwtContext();

  // The middleware answers `/api/*` without a validated token with 401 before
  // this handler runs, so this is unreachable in the app. It stands so that
  // the handler is safe to call directly, in a test or from a route that is
  // one day exempted the way `/api/health` is.
  if (!context) {
    return NextResponse.json(
      {
        error: "Missing JWT token",
        message:
          "JWT token is required. Please ensure the widget is loaded from AMPECO backend.",
      },
      { status: 401 }
    );
  }

  return NextResponse.json({
    resource: context.resource,
    resourceId: context.resourceId,
  });
}
