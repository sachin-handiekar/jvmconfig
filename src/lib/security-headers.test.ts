import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SECURITY_HEADERS, withSecurityHeaders } from "./security-headers";

describe("security headers", () => {
  it("match the static-file headers in netlify.toml", () => {
    const toml = readFileSync("netlify.toml", "utf8").split("[headers.values]")[1];
    const fromToml = Object.fromEntries(
      [...toml.matchAll(/^\s*([\w-]+) = "(.*)"$/gm)].map((m) => [m[1], m[2]]),
    );
    expect(fromToml).toEqual(SECURITY_HEADERS);
  });

  it("are added without losing the status, body or existing headers", async () => {
    const original = new Response("hi", { status: 404, headers: { "content-type": "text/html" } });
    const secured = withSecurityHeaders(original);
    expect(secured.status).toBe(404);
    expect(secured.headers.get("content-type")).toBe("text/html");
    expect(secured.headers.get("x-frame-options")).toBe("DENY");
    expect(await secured.text()).toBe("hi");
  });

  it("can be added to responses with immutable headers", () => {
    const secured = withSecurityHeaders(Response.redirect("https://jvmconfig.in/", 302));
    expect(secured.status).toBe(302);
    expect(secured.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  });
});
