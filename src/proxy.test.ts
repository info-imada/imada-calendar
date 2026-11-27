// @vitest-environment node

import { NextRequest, type NextFetchEvent } from "next/server";
import { encode } from "next-auth/jwt";
import { afterEach, describe, expect, it, vi } from "vitest";

import { config } from "@/proxy";

afterEach(() => vi.unstubAllEnvs());

describe("proxy matcher", () => {
  const matcher = new RegExp(`^${config.matcher[0]}$`);

  it("does not intercept public static assets used by the login screen", () => {
    expect(matcher.test("/brand/logo.png")).toBe(false);
    expect(matcher.test("/fonts/inter.woff2")).toBe(false);
  });

  it("continues protecting application routes", () => {
    expect(matcher.test("/dashboard")).toBe(true);
    expect(matcher.test("/team")).toBe(true);
    expect(matcher.test("/settings")).toBe(true);
  });

  it("allows the public health endpoint without exposing other API routes", () => {
    expect(matcher.test("/api/health")).toBe(false);
    expect(matcher.test("/api/private")).toBe(true);
  });
});

describe("proxy session validation", () => {
  it("reads the secure session cookie even if proxy environment URL is not HTTPS", async () => {
    vi.stubEnv("NEXTAUTH_URL", "http://localhost:3000");
    vi.stubEnv("NEXTAUTH_SECRET", "synthetic-session-secret");
    vi.resetModules();
    const { default: proxy } = await import("@/proxy");
    const token = await encode({ token: { sub: "synthetic-user" }, secret: "synthetic-session-secret" });
    const request = Object.assign(new NextRequest("https://imada-calendar.vercel.app/work-logs", {
      headers: { cookie: `__Secure-next-auth.session-token=${token}` },
    }), { nextauth: { token: null } });

    const response = await proxy(request, {} as NextFetchEvent);

    expect(response?.headers.get("location")).toBeFalsy();
  });

  it("still redirects requests without a session", async () => {
    vi.stubEnv("NEXTAUTH_URL", "https://imada-calendar.vercel.app");
    vi.stubEnv("NEXTAUTH_SECRET", "synthetic-session-secret");
    vi.resetModules();
    const { default: proxy } = await import("@/proxy");

    const request = Object.assign(new NextRequest("https://imada-calendar.vercel.app/work-logs"), { nextauth: { token: null } });
    const response = await proxy(request, {} as NextFetchEvent);

    expect(response?.headers.get("location")).toBe("https://imada-calendar.vercel.app/login?callbackUrl=%2Fwork-logs");
  });

  it("accepts a session issued with the trimmed authentication secret", async () => {
    vi.stubEnv("NEXTAUTH_URL", "https://imada-calendar.vercel.app");
    vi.stubEnv("NEXTAUTH_SECRET", "  synthetic-session-secret  ");
    vi.resetModules();
    const { default: proxy } = await import("@/proxy");
    const token = await encode({
      token: { sub: "synthetic-user", accessDecision: "ACTIVE" },
      secret: "synthetic-session-secret",
    });
    const request = Object.assign(new NextRequest("https://imada-calendar.vercel.app/work-logs", {
      headers: { cookie: `__Secure-next-auth.session-token=${token}` },
    }), { nextauth: { token: null } });

    const response = await proxy(request, {} as NextFetchEvent);

    expect(response?.headers.get("location")).toBeFalsy();
  });
});
