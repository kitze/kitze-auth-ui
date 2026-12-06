import type {
  AuthActionResult,
  AuthFieldErrors,
  NormalizedAuthResult,
  ResendCooldownOptions,
  ResendCooldownStatus,
} from "./types";

export const DEFAULT_RESEND_COOLDOWN_MS = 60_000;
export const DEFAULT_RESEND_MAX_PER_HOUR = 5;
export const DEFAULT_RESEND_WINDOW_MS = 60 * 60 * 1000;

export function toEpochMs(value: string | number): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function getRecentResendTimestamps(
  timestamps: readonly (string | number)[],
  now: number = Date.now(),
  windowMs: number = DEFAULT_RESEND_WINDOW_MS,
): number[] {
  const validWindow = Math.max(0, windowMs);
  return timestamps
    .map(toEpochMs)
    .filter((ts): ts is number => ts !== null && ts <= now + 5_000)
    .filter((ts) => now - ts < validWindow)
    .sort((a, b) => a - b);
}

export function computeResendCooldownStatus(
  timestamps: readonly (string | number)[],
  options: ResendCooldownOptions & { now?: number } = {},
): ResendCooldownStatus {
  const now = options.now ?? Date.now();
  const cooldownMs = Math.max(0, options.cooldownMs ?? DEFAULT_RESEND_COOLDOWN_MS);
  const maxPerHour = Math.max(1, options.maxPerHour ?? DEFAULT_RESEND_MAX_PER_HOUR);
  const windowMs = Math.max(cooldownMs, options.windowMs ?? DEFAULT_RESEND_WINDOW_MS);

  const recent = getRecentResendTimestamps(timestamps, now, windowMs);
  const lastSentAt = recent.length > 0 ? recent[recent.length - 1] : undefined;
  const cooldownEndsAt = lastSentAt !== undefined ? lastSentAt + cooldownMs : 0;

  const hourlyLimitReached = recent.length >= maxPerHour;
  const oldestInWindow = recent[0];
  const hourlyWindowEndsAt =
    hourlyLimitReached && oldestInWindow !== undefined
      ? oldestInWindow + windowMs
      : 0;

  const blockedUntil = Math.max(cooldownEndsAt, hourlyWindowEndsAt);
  const canResend = now >= blockedUntil;

  let reason: ResendCooldownStatus["reason"] = "ready";
  if (!canResend) {
    reason =
      hourlyLimitReached && hourlyWindowEndsAt >= cooldownEndsAt
        ? "hourly_limit"
        : "cooldown";
  }

  return {
    canResend,
    canResendAt: canResend ? null : new Date(blockedUntil).toISOString(),
    maxPerHour,
    sendsInLastHour: recent.length,
    reason,
  };
}

export function getRemainingCooldownMs(
  canResendAt: string | number | null | undefined,
  now: number = Date.now(),
): number {
  if (canResendAt === null || canResendAt === undefined) {
    return 0;
  }
  const target = toEpochMs(canResendAt);
  if (target === null) {
    return 0;
  }
  return Math.max(0, target - now);
}

export function formatResendRetryDelay(
  canResendAt: string | number | null | undefined,
  now: number = Date.now(),
): string {
  const waitMs = getRemainingCooldownMs(canResendAt, now);
  if (waitMs <= 0) {
    return "0s";
  }
  const waitSeconds = Math.max(1, Math.ceil(waitMs / 1000));
  if (waitSeconds <= 60) {
    return `${waitSeconds}s`;
  }
  const waitMinutes = Math.ceil(waitSeconds / 60);
  if (waitMinutes < 60) {
    return `${waitMinutes} min`;
  }
  const hours = Math.floor(waitMinutes / 60);
  const remMinutes = waitMinutes % 60;
  return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`;
}

export function getResendBlockMessage(
  status: ResendCooldownStatus,
  now: number = Date.now(),
): string {
  if (status.canResend || !status.canResendAt) {
    return "You can resend the verification email now.";
  }

  const waitMs = getRemainingCooldownMs(status.canResendAt, now);
  if (waitMs <= 0) {
    return "You can resend the verification email now.";
  }

  const waitSeconds = Math.max(1, Math.ceil(waitMs / 1000));
  if (waitSeconds <= 60) {
    return `Please wait ${waitSeconds} second${waitSeconds === 1 ? "" : "s"} before requesting another verification email.`;
  }

  const waitMinutes = Math.ceil(waitSeconds / 60);
  return `Please wait ${waitMinutes} minute${waitMinutes === 1 ? "" : "s"} before requesting another verification email.`;
}

/**
 * Ensures a redirect path is a safe relative internal URL (prevents open redirects
 * like `//evil.com` or `https://evil.com`).
 */
export function sanitizeNextUrl(
  next: string | null | undefined,
  fallback = "/app",
): string {
  if (!next) {
    return fallback;
  }
  const trimmed = next.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }
  return trimmed;
}

export function buildAuthHref(basePath: string, nextUrl?: string | null): string {
  if (!nextUrl) {
    return basePath;
  }
  const safe = sanitizeNextUrl(nextUrl, "");
  if (!safe) {
    return basePath;
  }
  const separator = basePath.includes("?") ? "&" : "?";
  return `${basePath}${separator}next=${encodeURIComponent(safe)}`;
}

export function normalizeAuthResult(
  result: AuthActionResult | void,
): NormalizedAuthResult {
  if (!result) {
    return {
      ok: true,
      error: null,
      fieldErrors: {},
      message: null,
      redirectTo: null,
    };
  }

  const fieldErrors: AuthFieldErrors = result.fieldErrors ?? {};
  const hasFieldErrors = Object.values(fieldErrors).some(
    (v) => typeof v === "string" && v.trim().length > 0,
  );
  const error = result.error ?? null;
  const ok = result.ok ?? (!error && !hasFieldErrors);

  return {
    ok,
    error,
    fieldErrors,
    message: result.message ?? null,
    redirectTo: result.redirectTo ?? null,
  };
}

export function extractAuthError(
  err: unknown,
  fallback = "Something went wrong. Please try again.",
): { error: string; fieldErrors: AuthFieldErrors } {
  const fieldErrors: AuthFieldErrors = {};

  if (err && typeof err === "object") {
    const obj = err as Record<string, unknown>;
    const rawFields = obj.fieldErrors ?? obj.errors;
    if (rawFields && typeof rawFields === "object" && !Array.isArray(rawFields)) {
      for (const [key, val] of Object.entries(rawFields as Record<string, unknown>)) {
        if (typeof val === "string") {
          fieldErrors[key] = val;
        } else if (Array.isArray(val) && typeof val[0] === "string") {
          fieldErrors[key] = val[0];
        }
      }
    }

    if (typeof obj.message === "string" && obj.message.trim().length > 0) {
      return { error: obj.message, fieldErrors };
    }
    if (typeof obj.error === "string" && obj.error.trim().length > 0) {
      return { error: obj.error, fieldErrors };
    }
  }

  if (typeof err === "string" && err.trim().length > 0) {
    return { error: err, fieldErrors };
  }

  return { error: fallback, fieldErrors };
}
