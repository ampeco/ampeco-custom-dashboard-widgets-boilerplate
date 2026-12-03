/**
 * Tests for which charge point the edit form opens
 *
 * Placed on a charge point's page, the widget is told which charge point that
 * is. Before this, the form could only be told through `?id=`, which the back
 * office never sets, so an admin had to find the record again in a dropdown.
 */

import "@testing-library/jest-dom";
import { render } from "@testing-library/react";
import { EditChargePointForm } from "@/app/edit-charge-point/components/EditChargePointForm";

type Params = Record<string, string | number | boolean>;

const getCalls: { endpoint: string; params: Params }[] = [];
let widgetResource: { resource: string; resourceId: string | null };
let urlParams: URLSearchParams;

jest.mock("@/lib/hooks", () => ({
  useGet: (endpoint: string, params: Params) => {
    getCalls.push({ endpoint, params });
    return { data: undefined, isLoading: false, error: null };
  },
  usePatch: () => ({ mutateAsync: jest.fn(), isPending: false }),
  useWidgetResource: () => ({
    ...widgetResource,
    isLoading: false,
    error: null,
  }),
}));

jest.mock("next/navigation", () => ({
  useSearchParams: () => urlParams,
}));

jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));

jest.mock("@ampeco/ampeco-ui", () => ({
  Button: ({ children }: { children?: React.ReactNode }) => (
    <button type="button">{children}</button>
  ),
  Card: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Input: ({ label }: { label?: string }) => <label>{label}</label>,
  Select: ({ label, value }: { label?: string; value?: string | null }) => (
    <label data-testid={label} data-value={value ?? ""}>
      {label}
    </label>
  ),
  Message: ({ text }: { text?: string }) => <p>{text}</p>,
  Loader: () => <div>loading</div>,
}));

/** The endpoint the form asked one charge point for, if it asked for one */
function detailEndpoint() {
  return getCalls
    .map((call) => call.endpoint)
    .find((endpoint) => /\/api\/charge-points\/v2\.0\/.+/.test(endpoint));
}

describe("EditChargePointForm", () => {
  beforeEach(() => {
    getCalls.length = 0;
    urlParams = new URLSearchParams();
    widgetResource = { resource: "dashboards", resourceId: null };
  });

  it("should open the charge point whose page the widget is on", () => {
    widgetResource = { resource: "charge_point", resourceId: "12" };

    render(<EditChargePointForm />);

    expect(detailEndpoint()).toBe("/api/charge-points/v2.0/12");
  });

  it("should ask for no charge point on a dashboard", () => {
    render(<EditChargePointForm />);

    expect(detailEndpoint()).toBeUndefined();
  });

  it("should ignore the record of a resource page about something else", () => {
    widgetResource = { resource: "location", resourceId: "4" };

    render(<EditChargePointForm />);

    expect(detailEndpoint()).toBeUndefined();
  });

  it("should still prefer ?id=, which is set when opened from the listing", () => {
    widgetResource = { resource: "charge_point", resourceId: "12" };
    urlParams = new URLSearchParams("id=7");

    render(<EditChargePointForm />);

    expect(detailEndpoint()).toBe("/api/charge-points/v2.0/7");
  });

  it("should show the page's charge point as the one selected", () => {
    widgetResource = { resource: "charge_point", resourceId: "12" };

    const { getByTestId } = render(<EditChargePointForm />);

    expect(getByTestId("Select Charge Point")).toHaveAttribute(
      "data-value",
      "12"
    );
  });
});
