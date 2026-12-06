import * as React from "react";

import {
  DEFAULT_RESEND_COOLDOWN_MS,
  DEFAULT_RESEND_MAX_PER_HOUR,
  DEFAULT_RESEND_WINDOW_MS,
  computeResendCooldownStatus,
  formatResendRetryDelay,
  getRemainingCooldownMs,
  getResendBlockMessage,
  toEpochMs,
} from "../core/cooldown";
import type {
  ResendCooldownOptions,
  ResendCooldownStatus,
} from "../core/types";

export interface UseResendCooldownOptions extends ResendCooldownOptions {
  /** Optional server-computed initial resend status (e.g. hydrated from Better Auth / Laravel / tRPC). */
  initialStatus?: ResendCooldownStatus | null;
  /** Optional historical send timestamps (ISO strings or epoch ms). */
  initialTimestamps?: readonly (string | number)[];
  /** Optional localStorage key to persist send timestamps across reloads. */
  storageKey?: string;
  /** Countdown tick interval in milliseconds. @default 1000 */
  tickMs?: number;
}

export interface UseResendCooldownReturn {
  status: ResendCooldownStatus;
  canResend: boolean;
  canResendAt: string | null;
  remainingMs: number;
  remainingSeconds: number;
  formattedDelay: string;
  blockMessage: string;
  sendsInLastHour: number;
  maxPerHour: number;
  isHourlyLimited: boolean;
  recordSend: (timestamp?: number) => ResendCooldownStatus;
  syncServerStatus: (nextStatus: ResendCooldownStatus) => void;
  reset: () => void;
}

function readStoredTimestamps(storageKey: string | undefined): number[] {
  if (!storageKey || typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .map((item) =>
        typeof item === "string" || typeof item === "number"
          ? toEpochMs(item)
          : null,
      )
      .filter((ts): ts is number => ts !== null);
  } catch {
    return [];
  }
}

function writeStoredTimestamps(
  storageKey: string | undefined,
  timestamps: readonly number[],
): void {
  if (!storageKey || typeof window === "undefined") {
    return;
  }
  try {
    if (timestamps.length === 0) {
      window.localStorage.removeItem(storageKey);
    } else {
      window.localStorage.setItem(storageKey, JSON.stringify(timestamps));
    }
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export function useResendCooldown(
  options: UseResendCooldownOptions = {},
): UseResendCooldownReturn {
  const {
    cooldownMs = DEFAULT_RESEND_COOLDOWN_MS,
    maxPerHour = DEFAULT_RESEND_MAX_PER_HOUR,
    windowMs = DEFAULT_RESEND_WINDOW_MS,
    initialStatus = null,
    initialTimestamps,
    storageKey,
    tickMs = 1000,
  } = options;

  const [now, setNow] = React.useState(() => Date.now());
  const [serverStatus, setServerStatus] =
    React.useState<ResendCooldownStatus | null>(initialStatus);
  const [timestamps, setTimestamps] = React.useState<number[]>(() => {
    const fromInitial = (initialTimestamps ?? [])
      .map(toEpochMs)
      .filter((ts): ts is number => ts !== null);
    const fromStorage = readStoredTimestamps(storageKey);
    return [...fromStorage, ...fromInitial].sort((a, b) => a - b);
  });

  React.useEffect(() => {
    if (initialStatus !== undefined) {
      setServerStatus(initialStatus);
    }
  }, [initialStatus]);

  const localStatus = React.useMemo(
    () =>
      computeResendCooldownStatus(timestamps, {
        cooldownMs,
        maxPerHour,
        windowMs,
        now,
      }),
    [timestamps, cooldownMs, maxPerHour, windowMs, now],
  );

  const status = React.useMemo<ResendCooldownStatus>(() => {
    if (!serverStatus) {
      return localStatus;
    }

    const serverBlockedUntil = serverStatus.canResendAt
      ? (toEpochMs(serverStatus.canResendAt) ?? 0)
      : 0;
    const localBlockedUntil = localStatus.canResendAt
      ? (toEpochMs(localStatus.canResendAt) ?? 0)
      : 0;

    const effectiveBlockedUntil = Math.max(serverBlockedUntil, localBlockedUntil);
    const effectiveCanResend = now >= effectiveBlockedUntil;
    const effectiveSends = Math.max(
      serverStatus.sendsInLastHour,
      localStatus.sendsInLastHour,
    );
    const effectiveMax = serverStatus.maxPerHour || maxPerHour;

    let reason: ResendCooldownStatus["reason"] = "ready";
    if (!effectiveCanResend) {
      if (effectiveSends >= effectiveMax && serverStatus.reason === "hourly_limit") {
        reason = "hourly_limit";
      } else if (localStatus.reason === "hourly_limit" && localBlockedUntil >= serverBlockedUntil) {
        reason = "hourly_limit";
      } else {
        reason = "cooldown";
      }
    }

    return {
      canResend: effectiveCanResend,
      canResendAt: effectiveCanResend
        ? null
        : new Date(effectiveBlockedUntil).toISOString(),
      maxPerHour: effectiveMax,
      sendsInLastHour: effectiveSends,
      reason,
    };
  }, [serverStatus, localStatus, now, maxPerHour]);

  React.useEffect(() => {
    if (status.canResend || !status.canResendAt) {
      return;
    }

    const targetMs = toEpochMs(status.canResendAt);
    if (targetMs === null || Date.now() >= targetMs) {
      return;
    }

    const interval = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= targetMs) {
        window.clearInterval(interval);
      }
    }, Math.max(100, tickMs));

    return () => {
      window.clearInterval(interval);
    };
  }, [status.canResend, status.canResendAt, tickMs]);

  const recordSend = React.useCallback(
    (timestamp: number = Date.now()): ResendCooldownStatus => {
      const cutoff = timestamp - windowMs;
      let computed: ResendCooldownStatus = computeResendCooldownStatus(
        [timestamp],
        { cooldownMs, maxPerHour, windowMs, now: timestamp },
      );

      setNow(timestamp);
      setTimestamps((prev) => {
        const next = [...prev.filter((ts) => ts > cutoff), timestamp].sort(
          (a, b) => a - b,
        );
        writeStoredTimestamps(storageKey, next);
        computed = computeResendCooldownStatus(next, {
          cooldownMs,
          maxPerHour,
          windowMs,
          now: timestamp,
        });
        return next;
      });
      return computed;
    },
    [cooldownMs, maxPerHour, windowMs, storageKey],
  );

  const syncServerStatus = React.useCallback(
    (nextStatus: ResendCooldownStatus) => {
      setNow(Date.now());
      setServerStatus(nextStatus);
    },
    [],
  );

  const reset = React.useCallback(() => {
    setNow(Date.now());
    setServerStatus(null);
    setTimestamps([]);
    writeStoredTimestamps(storageKey, []);
  }, [storageKey]);

  const remainingMs = getRemainingCooldownMs(status.canResendAt, now);
  const remainingSeconds =
    remainingMs > 0 ? Math.max(1, Math.ceil(remainingMs / 1000)) : 0;

  return {
    status,
    canResend: status.canResend,
    canResendAt: status.canResendAt,
    remainingMs,
    remainingSeconds,
    formattedDelay: formatResendRetryDelay(status.canResendAt, now),
    blockMessage: getResendBlockMessage(status, now),
    sendsInLastHour: status.sendsInLastHour,
    maxPerHour: status.maxPerHour,
    isHourlyLimited:
      !status.canResend &&
      (status.reason === "hourly_limit" ||
        status.sendsInLastHour >= status.maxPerHour),
    recordSend,
    syncServerStatus,
    reset,
  };
}
