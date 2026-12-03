/**
 * Tests for which charge point the edit form opens
 *
 * Placed on a charge point's page, the widget is told which charge point that
 * is. Before this, the form could only be told through `?id=`, which the back
 * office never sets, so an admin had to find the record again in a dropdown.
 */

import "@testing-library/jest-dom";
import { fireEvent, render } from "@testing-library/react";
import { EditChargePointForm } from "@/app/edit-charge-point/components/EditChargePointForm";

type Params = Record<string, string | number | boolean>;

const getCalls: { endpoint: string; params: Params }[] = [];
/** What each endpoint answers, for the tests that need loaded data */
let getAnswers: Record<string, unknown>;
let widgetResource: { resource: string; resourceId: string | null };
let urlParams: URLSearchParams;

jest.mock("@/lib/hooks", () => ({
  useGet: (endpoint: string, params: Params) => {
    getCalls.push({ endpoint, params });
    return { data: getAnswers[endpoint], isLoading: false, error: null };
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
  Button: ({
    children,
    onClick,
  }: {
    children?: React.ReactNode;
    onClick?: () => void;
  }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
  Card: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Input: ({ label, value }: { label?: string; value?: string }) => (
    <label data-testid={label} data-value={value ?? ""}>
      {label}
    </label>
  ),
  Select: ({
    label,
    value,
    onChange,
    options,
  }: {
    label?: string;
    value?: string | null;
    onChange?: (value: string) => void;
    options?: { label: string; value: string }[];
  }) => (
    <select
      data-testid={label}
      data-value={value ?? ""}
      value={value ?? ""}
      onChange={(event) => onChange?.(event.target.value)}
    >
      {(options ?? []).map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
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
    getAnswers = {};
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

  it("should put the fields back on Reset, not empty them, on a resource page", () => {
    // Reset clears the dropdown, but the page's own charge point stays, so the
    // form must not be left showing that charge point with nothing in it.
    widgetResource = { resource: "charge_point", resourceId: "12" };
    getAnswers["/api/charge-points/v2.0/12"] = {
      data: { id: 12, name: "ETREL", status: "enabled" },
    };

    const { getByTestId, getByText } = render(<EditChargePointForm />);
    expect(getByTestId("Name")).toHaveAttribute("data-value", "ETREL");

    fireEvent.click(getByText("Reset"));

    expect(getByTestId("Select Charge Point")).toHaveAttribute(
      "data-value",
      "12"
    );
    expect(getByTestId("Name")).toHaveAttribute("data-value", "ETREL");
    expect(getByTestId("Status")).toHaveAttribute("data-value", "enabled");
  });

  it("should empty the fields on Reset when nothing holds the charge point", () => {
    // Picked from the dropdown on a dashboard, Reset drops the selection
    // itself, so the fields go with it.
    getAnswers["/api/charge-points/v2.0"] = {
      data: [{ id: 5, name: "ETREL", status: "enabled" }],
      links: {},
    };
    getAnswers["/api/charge-points/v2.0/5"] = {
      data: { id: 5, name: "ETREL", status: "enabled" },
    };

    const { getByTestId, getByText, queryByTestId } = render(
      <EditChargePointForm />
    );
    fireEvent.change(getByTestId("Select Charge Point"), {
      target: { value: "5" },
    });

    fireEvent.click(getByText("Reset"));

    expect(getByTestId("Select Charge Point")).toHaveAttribute(
      "data-value",
      ""
    );
    expect(queryByTestId("Name")).toBeNull();
  });
});
