/**
 * Errors that carry what actually went wrong on an API call
 *
 * This module deliberately imports nothing. It is used by the API client on the
 * server, by the `/api` proxy routes and by the data hooks in the browser, so
 * it must not pull server-only configuration into a client bundle.
 */

/**
 * AMPECO, or the widget's own `/api` proxy, answered with an error status
 *
 * `status` is the status that was answered, so a caller can tell an expired
 * token (401) from a missing permission (403), a missing record (404), a
 * validation error (422) or a crash. `errors` holds field validation errors as
 * AMPECO returned them, so a form can show them next to its fields.
 */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly errors?: Record<string, string[]>;

  constructor(
    message: string,
    status: number,
    errors?: Record<string, string[]>
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    if (errors) {
      this.errors = errors;
    }
  }
}

/**
 * What a page shows when the widget refuses to call AMPECO without impersonation
 *
 * It names the setting as the widget's own settings form names it, because
 * turning it on is the whole fix and only an admin of the tenant can do it.
 */
export const IMPERSONATION_REQUIRED_MESSAGE =
  'Turn on "Enable admin user impersonation" in this widget\'s settings.';

/**
 * The widget token says impersonation is off and this deployment requires it
 *
 * The call to AMPECO is never made. AMPECO would have accepted it and acted as
 * the admin who owns the API token, so the data it returned would be the same
 * for every admin who can see the widget, whatever their own permissions.
 *
 * It carries 403 so the `/api` proxy answers with that status, next to the 403
 * AMPECO itself answers when the viewing admin lacks a permission.
 */
export class ImpersonationRequiredError extends ApiRequestError {
  constructor() {
    super(IMPERSONATION_REQUIRED_MESSAGE, 403);
    this.name = "ImpersonationRequiredError";
  }
}

/**
 * What a page shows when AMPECO refuses the widget's own API credentials
 *
 * It names no setting, because the credentials live in the widget's own
 * deployment rather than in the back office: whoever deployed the widget is the
 * only one who can replace them.
 */
export const CREDENTIALS_REJECTED_MESSAGE =
  "The widget's API credentials were not accepted by AMPECO. Ask your administrator to check them.";

/**
 * AMPECO did not accept the API token, or the client ID and secret
 *
 * The widget's own credentials are wrong, expired or revoked, which is a
 * problem with the deployment rather than with the admin's widget token. It
 * carries 500 so the `/api` proxy answers with that status, away from the 401
 * that says the admin's widget token has expired and reloading the page would
 * fix it.
 */
export class ApiCredentialsRejectedError extends ApiRequestError {
  constructor() {
    super(CREDENTIALS_REJECTED_MESSAGE, 500);
    this.name = "ApiCredentialsRejectedError";
  }
}

/**
 * AMPECO could not be reached, or did not answer
 *
 * The request never produced a status, so this is not a failure of the widget
 * server and not something AMPECO rejected. The proxy answers 502 for it.
 */
export class ApiUnreachableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "ApiUnreachableError";
  }
}

/**
 * Reads AMPECO's field validation errors out of a response body
 *
 * AMPECO returns them as `{ "field": ["message", ...] }`. Anything that does
 * not have that shape is dropped rather than passed on half-formed.
 */
export function toFieldErrors(
  value: unknown
): Record<string, string[]> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }

  const fieldErrors: Record<string, string[]> = {};
  for (const [field, messages] of Object.entries(value)) {
    if (
      Array.isArray(messages) &&
      messages.every((message) => typeof message === "string")
    ) {
      fieldErrors[field] = messages;
    }
  }

  return Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined;
}
