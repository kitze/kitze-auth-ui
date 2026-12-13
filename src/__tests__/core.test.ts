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

    const blank = normalizeAuthResult({ ok: false, error: "   ", message: "  " });
    expect(blank.ok).toBe(false);
    expect(blank.error).toBeNull();
    expect(blank.message).toBeNull();
  });

  it("computes rolling-window expiration accurately when sends exceed maxPerHour", () => {
    const base = 1_700_000_000_000;
    const windowMs = 60 * 60 * 1000;
    const timestamps = [
      base + 1_000,
      base + 2_000,
      base + 3_000, // 3rd timestamp: must expire to drop 7 -> 4 (< 5)
      base + 4_000,
      base + 5_000,
      base + 6_000,
      base + 7_000,
    ];

    const blocked = computeResendCooldownStatus(timestamps, {
      now: base + 10_000,
      maxPerHour: 5,
      cooldownMs: 0,
      windowMs,
    });

    const expectedExpiry = timestamps[2]! + windowMs;
    expect(blocked.canResend).toBe(false);
    expect(blocked.reason).toBe("hourly_limit");
    expect(blocked.sendsInLastHour).toBe(7);
    expect(blocked.canResendAt).toBe(new Date(expectedExpiry).toISOString());

    const atExpiry = computeResendCooldownStatus(timestamps, {
      now: expectedExpiry,
      maxPerHour: 5,
      cooldownMs: 0,
      windowMs,
    });
    expect(atExpiry.canResend).toBe(true);
    expect(atExpiry.canResendAt).toBeNull();
    expect(atExpiry.sendsInLastHour).toBe(4);
  });

  it("handles non-finite, fractional, and out-of-range cooldown options without throwing", () => {
    const now = 1_700_000_000_000;
    const recent = [now - 10_000];

    const infStatus = computeResendCooldownStatus(recent, {
      now,
      cooldownMs: Number.POSITIVE_INFINITY,
      maxPerHour: Number.NaN,
      windowMs: Number.NaN,
    });
    expect(infStatus.canResend).toBe(false);
    expect(infStatus.maxPerHour).toBe(DEFAULT_RESEND_MAX_PER_HOUR);
    expect(infStatus.canResendAt).not.toBeNull();

    const fractional = computeResendCooldownStatus([now - 5_000, now - 1_000], {
      now,
      cooldownMs: 0,
      maxPerHour: 2.9,
    });
    expect(fractional.maxPerHour).toBe(2);
    expect(fractional.canResend).toBe(false);
    expect(fractional.reason).toBe("hourly_limit");

    const hugeDuration = computeResendCooldownStatus(recent, {
      now,
      cooldownMs: 1e20,
    });
    expect(hugeDuration.canResend).toBe(false);
    expect(hugeDuration.canResendAt).toBeNull();
  });

  it("evaluates custom rolling window independently from a longer cooldown", () => {
    const now = 1_700_000_000_000;
    const sentTwoMinutesAgo = now - 120_000;

    const status = computeResendCooldownStatus([sentTwoMinutesAgo], {
      now,
      cooldownMs: 300_000,
      windowMs: 60_000,
    });

    expect(status.canResend).toBe(false);
    expect(status.reason).toBe("cooldown");
    expect(status.sendsInLastHour).toBe(0);
    expect(status.canResendAt).toBe(
      new Date(sentTwoMinutesAgo + 300_000).toISOString(),
    );
  });

  it("formats block messages for undated blocked server statuses", () => {
    expect(
      getResendBlockMessage({
        canResend: false,
        canResendAt: null,
        maxPerHour: 5,
        sendsInLastHour: 5,
        reason: "hourly_limit",
      }),
    ).toContain("Hourly resend limit reached");

    expect(
      getResendBlockMessage({
        canResend: false,
        canResendAt: null,
        maxPerHour: 5,
        sendsInLastHour: 1,
        reason: "cooldown",
      }),
    ).toContain("Please wait");
  });

  it("preserves URL fragments and replaces existing next params in buildAuthHref", () => {
    expect(buildAuthHref("/signup#details", "/billing")).toBe(
      "/signup?next=%2Fbilling#details",
    );
    expect(buildAuthHref("/signup?tab=1#details", "/billing")).toBe(
      "/signup?tab=1&next=%2Fbilling#details",
    );
    expect(buildAuthHref("/signup?next=%2Fold&tab=2#top", "/new")).toBe(
      "/signup?next=%2Fnew&tab=2#top",
    );
    expect(sanitizeNextUrl("/\t/evil.example", "/app")).toBe("/app");
    expect(sanitizeNextUrl("/\n/evil.example", "/app")).toBe("/app");
  });
});
