import { describe, expect, it } from "vitest";

import {
  DEFAULT_RESEND_COOLDOWN_MS,
  DEFAULT_RESEND_MAX_PER_HOUR,
  DEFAULT_RESEND_WINDOW_MS,
  buildAuthHref,
  computeResendCooldownStatus,
  extractAuthError,
  formatResendRetryDelay,
  getResendBlockMessage,
  normalizeAuthResult,
  sanitizeNextUrl,
} from "../core";

describe("@kitze/auth-ui core", () => {
  it("computes ready state when no sends have occurred", () => {
    const now = 1_700_000_000_000;
    const status = computeResendCooldownStatus([], { now });
    expect(status).toEqual({
      canResend: true,
      canResendAt: null,
      maxPerHour: DEFAULT_RESEND_MAX_PER_HOUR,
      sendsInLastHour: 0,
      reason: "ready",
    });
  });

  it("enforces 60s cooldown after a recent send and expires cleanly", () => {
    const sentAt = 1_700_000_000_000;
    const during = computeResendCooldownStatus([sentAt], {
      now: sentAt + 15_000,
    });
    expect(during.canResend).toBe(false);
    expect(during.reason).toBe("cooldown");
    expect(during.sendsInLastHour).toBe(1);
    expect(formatResendRetryDelay(during.canResendAt, sentAt + 15_000)).toBe("45s");
    expect(getResendBlockMessage(during, sentAt + 15_000)).toContain("45 seconds");

    const after = computeResendCooldownStatus([sentAt], {
      now: sentAt + DEFAULT_RESEND_COOLDOWN_MS,
    });
    expect(after.canResend).toBe(true);
    expect(after.canResendAt).toBeNull();
    expect(after.reason).toBe("ready");
  });

  it("enforces 5-per-hour rolling limit even after 60s cooldown passes", () => {
    const base = 1_700_000_000_000;
    const timestamps = [
      base,
      base + 120_000,
      base + 240_000,
      base + 360_000,
      base + 480_000,
    ];
    const checkAt = base + 600_000; // 2 minutes after 5th send, still within 1hr of 1st
    const status = computeResendCooldownStatus(timestamps, { now: checkAt });

    expect(status.canResend).toBe(false);
    expect(status.reason).toBe("hourly_limit");
    expect(status.sendsInLastHour).toBe(5);
    expect(status.canResendAt).toBe(
      new Date(base + DEFAULT_RESEND_WINDOW_MS).toISOString(),
    );
    expect(formatResendRetryDelay(status.canResendAt, checkAt)).toBe("50 min");

    const afterWindow = computeResendCooldownStatus(timestamps, {
      now: base + DEFAULT_RESEND_WINDOW_MS + 1,
    });
    expect(afterWindow.canResend).toBe(true);
    expect(afterWindow.sendsInLastHour).toBe(4);
  });

  it("sanitizes next URLs to prevent open redirects", () => {
    expect(sanitizeNextUrl("/settings/profile")).toBe("/settings/profile");
    expect(sanitizeNextUrl("https://evil.example/phish", "/app")).toBe("/app");
    expect(sanitizeNextUrl("//evil.example/phish", "/app")).toBe("/app");
    expect(sanitizeNextUrl("/\\evil.example", "/dashboard")).toBe("/dashboard");
    expect(sanitizeNextUrl("", "/app")).toBe("/app");
    expect(buildAuthHref("/signup", "/billing?tab=plan")).toBe(
      "/signup?next=%2Fbilling%3Ftab%3Dplan",
    );
    expect(buildAuthHref("/signup", "https://evil.example")).toBe("/signup");
  });

  it("normalizes auth action results and extracts field errors", () => {
    expect(normalizeAuthResult(undefined).ok).toBe(true);
    expect(
      normalizeAuthResult({ fieldErrors: { email: "Invalid email" } }).ok,
    ).toBe(false);

    const extracted = extractAuthError({
      message: "Validation failed",
      errors: { email: ["Email already taken"], password: "Too short" },
    });
    expect(extracted.error).toBe("Validation failed");
    expect(extracted.fieldErrors).toEqual({
      email: "Email already taken",
      password: "Too short",
    });
  });
});
