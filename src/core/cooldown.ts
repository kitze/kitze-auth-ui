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

const MAX_DATE_MS = 8_640_000_000_000_000;

function normalizeNow(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) ? value : Date.now();
}

function normalizeNonNegativeMs(
  value: number | undefined,
  fallback: number,
): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, value);
}

function normalizeMaxPerHour(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return DEFAULT_RESEND_MAX_PER_HOUR;
  }
  return Math.max(1, Math.floor(value));
}

function toSafeIsoString(epochMs: number): string | null {
  if (!Number.isFinite(epochMs) || Math.abs(epochMs) > MAX_DATE_MS) {
    return null;
  }
  return new Date(epochMs).toISOString();
}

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
  const safeNow = normalizeNow(now);
  const validWindow = normalizeNonNegativeMs(windowMs, DEFAULT_RESEND_WINDOW_MS);
  if (validWindow <= 0) {
    return [];
  }
  return timestamps
    .map(toEpochMs)
    .filter((ts): ts is number => ts !== null && ts <= safeNow + 5_000)
    .filter((ts) => safeNow - ts < validWindow)
    .sort((a, b) => a - b);
}

export function computeResendCooldownStatus(
  timestamps: readonly (string | number)[],
  options: ResendCooldownOptions & { now?: number } = {},
): ResendCooldownStatus {
  const now = normalizeNow(options.now);
  const cooldownMs = normalizeNonNegativeMs(
    options.cooldownMs,
    DEFAULT_RESEND_COOLDOWN_MS,
  );
  const maxPerHour = normalizeMaxPerHour(options.maxPerHour);
  const windowMs = normalizeNonNegativeMs(
    options.windowMs,
    DEFAULT_RESEND_WINDOW_MS,
  );

  const recentInWindow = getRecentResendTimestamps(timestamps, now, windowMs);
  const recentForCooldown =
    cooldownMs > windowMs
      ? getRecentResendTimestamps(timestamps, now, cooldownMs)
      : recentInWindow;
  const lastSentAt =
    cooldownMs > 0 && recentForCooldown.length > 0
      ? recentForCooldown[recentForCooldown.length - 1]
      : undefined;
  const cooldownEndsAt = lastSentAt !== undefined ? lastSentAt + cooldownMs : 0;

  const hourlyLimitReached = windowMs > 0 && recentInWindow.length >= maxPerHour;
  const limitTimestamp = hourlyLimitReached
    ? recentInWindow[recentInWindow.length - maxPerHour]
    : undefined;
  const hourlyWindowEndsAt =
    limitTimestamp !== undefined ? limitTimestamp + windowMs : 0;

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
    canResendAt: canResend ? null : toSafeIsoString(blockedUntil),
    maxPerHour,
    sendsInLastHour: recentInWindow.length,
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
  return Math.max(0, target - normalizeNow(now));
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
  if (status.canResend) {
    return "You can resend the verification email now.";
  }

  if (!status.canResendAt) {
    return status.reason === "hourly_limit"
      ? "Hourly resend limit reached. Please try again later."
      : "Please wait before requesting another verification email.";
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
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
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

  const hashIndex = basePath.indexOf("#");
  const withoutHash = hashIndex === -1 ? basePath : basePath.slice(0, hashIndex);
  const hash = hashIndex === -1 ? "" : basePath.slice(hashIndex);

  const queryIndex = withoutHash.indexOf("?");
  const pathname =
    queryIndex === -1 ? withoutHash : withoutHash.slice(0, queryIndex);
  const search = queryIndex === -1 ? "" : withoutHash.slice(queryIndex + 1);

  const params = new URLSearchParams(search);
  params.set("next", safe);
  const queryString = params.toString();

  return `${pathname}${queryString ? `?${queryString}` : ""}${hash}`;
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

  const fieldErrors: AuthFieldErrors = {};
  if (result.fieldErrors) {
    for (const [key, value] of Object.entries(result.fieldErrors)) {
      if (typeof value === "string" && value.trim().length > 0) {
        fieldErrors[key] = value;
      }
    }
  }
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  const error =
    typeof result.error === "string" && result.error.trim().length > 0
      ? result.error
      : null;
  const message =
    typeof result.message === "string" && result.message.trim().length > 0
      ? result.message
      : null;
  const ok = result.ok ?? (!error && !hasFieldErrors);

  return {
    ok,
    error,
    fieldErrors,
    message,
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
