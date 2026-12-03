/**
 * Tests for the JWT middleware
 *
 * @jest-environment node
 */

import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import { verifyJwt } from "@/lib/auth/jwt-verifier";

jest.mock("@/lib/auth/jwt-verifier", () => ({
  ...jest.requireActual("@/lib/auth/jwt-verifier"),
  verifyJwt: jest.fn(),
}));

jest.mock("jose", () => ({
  jwtVerify: jest.fn(),
  createRemoteJWKSet: jest.fn(),
}));

const mockedVerifyJwt = verifyJwt as jest.Mock;

const payload = {
  iss: "https://demo.charge.ampeco.tech",
  admin_id: 1,
  app_id: 2,
  widget_id: 3,
  impersonate: true,
};

describe("middleware", () => {
  beforeEach(() => {
    mockedVerifyJwt.mockReset();
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("should serve a page without a token and without JWT context", async () => {
    const request = new NextRequest("https://widgets.example.com/dashboard", {
      headers: { "x-ampeco-jwt-token": "forged", "x-ampeco-admin-id": "1" },
    });

    const response = await middleware(request);

    expect(response.status).toBe(200);
    expect(mockedVerifyJwt).not.toHaveBeenCalled();
    // Forged context headers are removed from the request passed on
    expect(
      response.headers.get("x-middleware-request-x-ampeco-jwt-token")
    ).toBeNull();
    expect(response.headers.get("x-middleware-override-headers")).not.toContain(
      "x-ampeco-jwt-token"
    );
  });

  it("should reject an API request without a token", async () => {
    const request = new NextRequest(
      "https://widgets.example.com/api/sessions/v1.0"
    );

    const response = await middleware(request);

    expect(response.status).toBe(401);
  });

  it("should reject an API request without a token even with a static file extension", async () => {
    const request = new NextRequest(
      "https://widgets.example.com/api/sessions/v1.0/1.js"
    );

    const response = await middleware(request);

    expect(response.status).toBe(401);
  });

  it("should validate a page request with a token in the URL", async () => {
    mockedVerifyJwt.mockResolvedValue(payload);
    const request = new NextRequest(
      "https://widgets.example.com/dashboard?token=abc"
    );

    const response = await middleware(request);

    expect(response.status).toBe(200);
    expect(mockedVerifyJwt).toHaveBeenCalledWith(
      "abc",
      "https://widgets.example.com"
    );
    expect(
      response.headers.get("x-middleware-request-x-ampeco-jwt-token")
    ).toBe("abc");
  });

  it("should reject a page request with an invalid token in the URL", async () => {
    mockedVerifyJwt.mockRejectedValue(new Error("JWT verification failed"));
    const request = new NextRequest(
      "https://widgets.example.com/dashboard?token=bad"
    );

    const response = await middleware(request);

    expect(response.status).toBe(401);
  });

  it("should validate an API request with a token in the Authorization header", async () => {
    mockedVerifyJwt.mockResolvedValue(payload);
    const request = new NextRequest(
      "https://widgets.example.com/api/sessions/v1.0",
      { headers: { Authorization: "Bearer abc" } }
    );

    const response = await middleware(request);

    expect(response.status).toBe(200);
    expect(mockedVerifyJwt).toHaveBeenCalledWith("abc", expect.any(String));
  });

  it("should pass on the page and record the token names", async () => {
    mockedVerifyJwt.mockResolvedValue({
      ...payload,
      resource: "charge_point",
      resource_id: "12",
    });
    const request = new NextRequest(
      "https://widgets.example.com/api/widget-context",
      { headers: { Authorization: "Bearer abc" } }
    );

    const response = await middleware(request);

    expect(response.headers.get("x-middleware-request-x-ampeco-resource")).toBe(
      "charge_point"
    );
    expect(
      response.headers.get("x-middleware-request-x-ampeco-resource-id")
    ).toBe("12");
  });

  it("should leave the record unset on a dashboard rather than writing undefined", async () => {
    mockedVerifyJwt.mockResolvedValue({ ...payload, resource: "dashboards" });
    const request = new NextRequest(
      "https://widgets.example.com/api/widget-context",
      { headers: { Authorization: "Bearer abc" } }
    );

    const response = await middleware(request);

    expect(response.headers.get("x-middleware-request-x-ampeco-resource")).toBe(
      "dashboards"
    );
    expect(
      response.headers.get("x-middleware-request-x-ampeco-resource-id")
    ).toBeNull();
    expect(response.headers.get("x-middleware-override-headers")).not.toContain(
      "x-ampeco-resource-id"
    );
  });

  it("should drop a forged page and record from the caller's own headers", async () => {
    const request = new NextRequest("https://widgets.example.com/dashboard", {
      headers: {
        "x-ampeco-resource": "charge_point",
        "x-ampeco-resource-id": "999",
      },
    });

    const response = await middleware(request);

    expect(response.status).toBe(200);
    expect(
      response.headers.get("x-middleware-request-x-ampeco-resource-id")
    ).toBeNull();
    expect(response.headers.get("x-middleware-override-headers")).not.toContain(
      "x-ampeco-resource"
    );
  });

  it("should drop a forged record the token itself does not name", async () => {
    // A dashboard token names no record, so nothing overwrites a record the
    // caller sends with it.
    mockedVerifyJwt.mockResolvedValue({ ...payload, resource: "dashboards" });
    const request = new NextRequest(
      "https://widgets.example.com/api/widget-context",
      {
        headers: {
          Authorization: "Bearer abc",
          "x-ampeco-resource-id": "999",
        },
      }
    );

    const response = await middleware(request);

    expect(
      response.headers.get("x-middleware-request-x-ampeco-resource-id")
    ).toBeNull();
  });

  it("should drop a forged page a token predating the claim does not name", async () => {
    mockedVerifyJwt.mockResolvedValue(payload);
    const request = new NextRequest(
      "https://widgets.example.com/api/widget-context",
      {
        headers: {
          Authorization: "Bearer abc",
          "x-ampeco-resource": "charge_point",
          "x-ampeco-resource-id": "999",
        },
      }
    );

    const response = await middleware(request);

    expect(
      response.headers.get("x-middleware-request-x-ampeco-resource")
    ).toBeNull();
    expect(
      response.headers.get("x-middleware-request-x-ampeco-resource-id")
    ).toBeNull();
  });
});
