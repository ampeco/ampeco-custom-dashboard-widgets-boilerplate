/**
 * iframe Communication Utilities
 *
 * Handles communication between the widget and AMPECO parent frame
 */

/**
 * Message the widget sends to AMPECO with the height of its page
 *
 * A widget whose **Height** is "auto" is given no usable height by the
 * browser, which falls back to 150 px, so the page says how tall it is and
 * AMPECO resizes the iframe to match. AMPECO rounds the height up to a whole
 * pixel and caps it at 3,000 px.
 */
export const HEIGHT_MESSAGE_TYPE = "ampeco:embed-card:resize";

/**
 * The height of the page content, in CSS pixels
 *
 * `document.body` is measured rather than the document, because a document is
 * never shorter than the window it is shown in: a page shorter than the iframe
 * would report the iframe's own height and the widget could then only grow.
 */
function pageHeight(): number {
  return document.body.scrollHeight;
}

/**
 * Sends the height of the page to AMPECO
 *
 * @param origin AMPECO tenant origin, the same one the token is asked for
 */
export function sendPageHeight(origin: string): void {
  if (typeof window === "undefined" || !origin) {
    return;
  }

  window.parent.postMessage(
    {
      type: HEIGHT_MESSAGE_TYPE,
      height: pageHeight(),
    },
    origin
  );
}

/**
 * Tells AMPECO how tall this page is, and again whenever that changes
 *
 * The height is sent once the page has loaded, whenever the content changes
 * height, and when the window is resized. A height equal to the one last sent
 * is not sent again: the observer fires on every layout change, and most of
 * them leave the page the same height.
 *
 * @param origin AMPECO tenant origin, the same one the token is asked for
 * @returns A function that stops reporting
 */
export function observePageHeight(origin: string): () => void {
  if (typeof window === "undefined" || !origin) {
    return () => {};
  }

  let lastSent: number | null = null;

  const report = () => {
    const height = pageHeight();
    if (height === lastSent) {
      return;
    }

    lastSent = height;
    sendPageHeight(origin);
  };

  if (document.readyState === "complete") {
    report();
  } else {
    window.addEventListener("load", report);
  }

  window.addEventListener("resize", report);

  // ResizeObserver reports the content changing height, which a resize event
  // does not: the window stays the same size while the page inside it grows.
  const observer =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(report);
  observer?.observe(document.body);

  return () => {
    window.removeEventListener("load", report);
    window.removeEventListener("resize", report);
    observer?.disconnect();
  };
}

/**
 * Listens for messages from parent frame
 * @param callback Callback function for received messages
 * @param origin Allowed origin (AMPECO tenant URL)
 */
export function listenForParentMessages(
  callback: (data: unknown) => void,
  origin: string
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const handler = (event: MessageEvent) => {
    if (event.origin !== origin) {
      return;
    }

    callback(event.data);
  };

  window.addEventListener("message", handler);

  // Return cleanup function
  return () => {
    window.removeEventListener("message", handler);
  };
}

/**
 * Sends action message to parent frame
 * @param action Action type
 * @param payload Action payload
 * @param origin Allowed origin (AMPECO tenant URL)
 */
export function sendActionToParent(
  action: string,
  payload: unknown,
  origin: string
): void {
  if (typeof window === "undefined") {
    return;
  }

  window.parent.postMessage(
    {
      type: "action",
      action: action,
      payload: payload,
    },
    origin
  );
}
