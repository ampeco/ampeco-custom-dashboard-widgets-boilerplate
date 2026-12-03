/**
 * Tests for the height a page reports to AMPECO
 *
 * A widget whose Height is "auto" gets no usable height from the browser,
 * which shows it as a 150 px strip, so the page has to say how tall it is.
 */

import {
  HEIGHT_MESSAGE_TYPE,
  observePageHeight,
  sendPageHeight,
} from "@/lib/utils/iframe-communication";

const TENANT_ORIGIN = "https://demo.charge.ampeco.tech";

let postMessage: jest.Mock;
let observed: Element[];
let fireObserver: () => void;
let stopObserving: (() => void)[];

/**
 * Starts reporting and remembers how to stop, so that one test's listeners
 * never answer the next test's events
 */
function startObserving(origin: string) {
  const stop = observePageHeight(origin);
  stopObserving.push(stop);
  return stop;
}

/** Makes `document.body.scrollHeight` answer the given height */
function setPageHeight(height: number) {
  Object.defineProperty(document.body, "scrollHeight", {
    configurable: true,
    value: height,
  });
}

beforeEach(() => {
  postMessage = jest.fn();
  Object.defineProperty(window, "parent", {
    configurable: true,
    value: { postMessage },
  });

  observed = [];
  fireObserver = () => {};
  class FakeResizeObserver {
    constructor(callback: () => void) {
      fireObserver = callback;
    }
    observe(element: Element) {
      observed.push(element);
    }
    disconnect() {
      observed.length = 0;
    }
  }
  (global as unknown as { ResizeObserver: unknown }).ResizeObserver =
    FakeResizeObserver;

  Object.defineProperty(document, "readyState", {
    configurable: true,
    value: "complete",
  });
  setPageHeight(840);
  stopObserving = [];
});

afterEach(() => {
  stopObserving.forEach((stop) => stop());
});

describe("sendPageHeight", () => {
  it("should send the height of the page to the tenant", () => {
    sendPageHeight(TENANT_ORIGIN);

    expect(postMessage).toHaveBeenCalledWith(
      { type: HEIGHT_MESSAGE_TYPE, height: 840 },
      TENANT_ORIGIN
    );
  });

  it("should send the message type the back office accepts", () => {
    // The back office ignores every other message, so the name is the contract
    expect(HEIGHT_MESSAGE_TYPE).toBe("ampeco:embed-card:resize");
  });

  it("should send nothing without a tenant origin", () => {
    // An unset AMPECO_BASE_DOMAIN leaves the origin empty, and postMessage
    // rejects an empty target origin
    sendPageHeight("");

    expect(postMessage).not.toHaveBeenCalled();
  });
});

describe("observePageHeight", () => {
  it("should report the height once the page is loaded", () => {
    startObserving(TENANT_ORIGIN);

    expect(postMessage).toHaveBeenCalledWith(
      { type: HEIGHT_MESSAGE_TYPE, height: 840 },
      TENANT_ORIGIN
    );
  });

  it("should wait for the load event when the page is still loading", () => {
    Object.defineProperty(document, "readyState", {
      configurable: true,
      value: "loading",
    });

    startObserving(TENANT_ORIGIN);
    expect(postMessage).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("load"));

    expect(postMessage).toHaveBeenCalledTimes(1);
  });

  it("should report again when the content changes height", () => {
    startObserving(TENANT_ORIGIN);
    expect(observed).toEqual([document.body]);

    setPageHeight(1200);
    fireObserver();

    expect(postMessage).toHaveBeenLastCalledWith(
      { type: HEIGHT_MESSAGE_TYPE, height: 1200 },
      TENANT_ORIGIN
    );
  });

  it("should report again when the window is resized", () => {
    startObserving(TENANT_ORIGIN);

    setPageHeight(600);
    window.dispatchEvent(new Event("resize"));

    expect(postMessage).toHaveBeenLastCalledWith(
      { type: HEIGHT_MESSAGE_TYPE, height: 600 },
      TENANT_ORIGIN
    );
  });

  it("should report a height that shrank", () => {
    // A page that got shorter has to be able to say so, or the widget keeps
    // the empty space its tallest moment asked for
    startObserving(TENANT_ORIGIN);

    setPageHeight(300);
    fireObserver();

    expect(postMessage).toHaveBeenLastCalledWith(
      { type: HEIGHT_MESSAGE_TYPE, height: 300 },
      TENANT_ORIGIN
    );
  });

  it("should not repeat a height it already sent", () => {
    // The observer fires on every layout change, and most leave the height alone
    startObserving(TENANT_ORIGIN);
    expect(postMessage).toHaveBeenCalledTimes(1);

    fireObserver();
    window.dispatchEvent(new Event("resize"));

    expect(postMessage).toHaveBeenCalledTimes(1);
  });

  it("should stop reporting once cleaned up", () => {
    const stop = startObserving(TENANT_ORIGIN);

    stop();
    setPageHeight(1500);
    window.dispatchEvent(new Event("resize"));

    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(observed).toEqual([]);
  });

  it("should report nothing without a tenant origin", () => {
    startObserving("");

    window.dispatchEvent(new Event("resize"));

    expect(postMessage).not.toHaveBeenCalled();
  });
});
