/**
 * Tests for the component that reports the page height
 *
 * It sits in the root layout, which is what makes every page of the template
 * report its height rather than only the pages that remember to.
 */

import { render } from "@testing-library/react";
import { PageHeightReporter } from "@/components/layout/PageHeightReporter";
import { observePageHeight } from "@/lib/utils/iframe-communication";

jest.mock("@/lib/utils/iframe-communication", () => ({
  observePageHeight: jest.fn(() => jest.fn()),
}));

const mockedObserve = observePageHeight as jest.Mock;

describe("PageHeightReporter", () => {
  beforeEach(() => {
    mockedObserve.mockClear();
    mockedObserve.mockReturnValue(jest.fn());
  });

  it("should report the height to the tenant origin it is given", () => {
    render(
      <PageHeightReporter tenantOrigin="https://demo.charge.ampeco.tech" />
    );

    expect(mockedObserve).toHaveBeenCalledWith(
      "https://demo.charge.ampeco.tech"
    );
  });

  it("should render nothing", () => {
    const { container } = render(
      <PageHeightReporter tenantOrigin="https://demo.charge.ampeco.tech" />
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("should stop reporting when it is removed", () => {
    const stop = jest.fn();
    mockedObserve.mockReturnValue(stop);

    const { unmount } = render(
      <PageHeightReporter tenantOrigin="https://demo.charge.ampeco.tech" />
    );
    unmount();

    expect(stop).toHaveBeenCalled();
  });
});
