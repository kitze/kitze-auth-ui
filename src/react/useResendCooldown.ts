import * as React from "react";

import {
  DEFAULT_RESEND_COOLDOWN_MS,
  DEFAULT_RESEND_MAX_PER_HOUR,
  DEFAULT_RESEND_WINDOW_MS,
  computeResendCooldownStatus,
  formatResendRetryDelay,
  getRecentResendTimestamps,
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

interface ServerStatusSnapshot {
  status: ResendCooldownStatus;
  receivedAt: number;
}

interface KeyedTimestamps {
  key: string | undefined;
  timestamps: number[];
}

const EMPTY_TIMESTAMPS: readonly number[] = [];
const MAX_TIMEOUT_MS = 2_147_483_647;
const MAX_DATE_MS = 8_640_000_000_000_000;

const storageCache = new Map<string, { raw: string | null; parsed: number[] }>();
const storageListeners = new Map<string, Set<() => void>>();

function subscribeNoop(): () => void {
  return () => {};
}

function getHydratedClient(): boolean {
  return true;
}

function getHydratedServer(): boolean {
  return false;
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

function parseTimestampList(
  list: readonly (string | number)[] | undefined,
): number[] {
  if (!list || list.length === 0) {
    return [];
  }
  return list
    .map(toEpochMs)
    .filter((ts): ts is number => ts !== null)
    .sort((a, b) => a - b);
}

function parseStoredRaw(raw: string | null): number[] {
  if (!raw) {
    return [];
  }
  try {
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
      .filter((ts): ts is number => ts !== null)
      .sort((a, b) => a - b);
  } catch {
    return [];
  }
}

/**
 * Multiset union of two timestamp lists: preserves duplicates within a single
 * source while avoiding double-counting events present in both sources.
 */
function mergeTimestampLists(
  first: readonly number[],
  second: readonly number[],
): number[] {
  if (first.length === 0) {
    return second.length === 0 ? [] : [...second].sort((a, b) => a - b);
  }
  if (second.length === 0) {
    return [...first].sort((a, b) => a - b);
  }

  const countsFirst = new Map<number, number>();
  for (const ts of first) {
    countsFirst.set(ts, (countsFirst.get(ts) ?? 0) + 1);
  }

  const countsSecond = new Map<number, number>();
  for (const ts of second) {
    countsSecond.set(ts, (countsSecond.get(ts) ?? 0) + 1);
  }

  const merged: number[] = [];
  const allKeys = new Set<number>([...countsFirst.keys(), ...countsSecond.keys()]);
  for (const ts of allKeys) {
    const count = Math.max(countsFirst.get(ts) ?? 0, countsSecond.get(ts) ?? 0);
    for (let i = 0; i < count; i += 1) {
      merged.push(ts);
    }
  }
  return merged.sort((a, b) => a - b);
}

function notifyStorageKey(storageKey: string): void {
  const listeners = storageListeners.get(storageKey);
  if (!listeners) {
    return;
  }
  for (const listener of listeners) {
    listener();
  }
}

function readStoredTimestamps(storageKey: string | undefined): number[] {
  if (!storageKey || typeof window === "undefined") {
    return [];
  }
  try {
    return parseStoredRaw(window.localStorage.getItem(storageKey));
  } catch {
    return [];
  }
}

function getStoredTimestampsSnapshot(
  storageKey: string | undefined,
): readonly number[] {
  if (!storageKey || typeof window === "undefined") {
    return EMPTY_TIMESTAMPS;
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    const cached = storageCache.get(storageKey);
    if (cached && cached.raw === raw) {
      return cached.parsed;
    }
    const parsed = parseStoredRaw(raw);
    storageCache.set(storageKey, { raw, parsed });
    return parsed;
  } catch {
    return EMPTY_TIMESTAMPS;
  }
}

function getServerStoredTimestampsSnapshot(): readonly number[] {
  return EMPTY_TIMESTAMPS;
}

function subscribeStoredTimestamps(
  storageKey: string | undefined,
  listener: () => void,
): () => void {
  if (!storageKey || typeof window === "undefined") {
    return () => {};
  }

  let listeners = storageListeners.get(storageKey);
  if (!listeners) {
    listeners = new Set();
    storageListeners.set(storageKey, listeners);
  }
  listeners.add(listener);

  return () => {
    const current = storageListeners.get(storageKey);
    if (!current) {
      return;
    }
    current.delete(listener);
    if (current.size === 0) {
      storageListeners.delete(storageKey);
    }
  };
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
      storageCache.set(storageKey, { raw: null, parsed: [] });
    } else {
      const serialized = JSON.stringify(timestamps);
      window.localStorage.setItem(storageKey, serialized);
      storageCache.set(storageKey, { raw: serialized, parsed: [...timestamps] });
    }
    notifyStorageKey(storageKey);
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

function isSameResendStatus(
  a: ResendCooldownStatus | null,
  b: ResendCooldownStatus | null,
): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b) {
    return false;
  }
  return (
    a.canResend === b.canResend &&
    a.canResendAt === b.canResendAt &&
    a.maxPerHour === b.maxPerHour &&
    a.sendsInLastHour === b.sendsInLastHour &&
    a.reason === b.reason
  );
}

function mergeCooldownStatus(
  serverSnapshot: ServerStatusSnapshot | null,
  localStatus: ResendCooldownStatus,
  localSendsSinceSync: readonly number[],
  now: number,
  fallbackMaxPerHour: number,
  windowMs: number,
): ResendCooldownStatus {
  if (!serverSnapshot) {
    return localStatus;
  }

  const server = serverSnapshot.status;
  const effectiveMax =
    Number.isFinite(server.maxPerHour) && server.maxPerHour >= 1
      ? Math.floor(server.maxPerHour)
      : fallbackMaxPerHour;

  const serverBlockedUntil = server.canResendAt
    ? (toEpochMs(server.canResendAt) ?? 0)
    : 0;
  const localBlockedUntil = localStatus.canResendAt
    ? (toEpochMs(localStatus.canResendAt) ?? 0)
    : 0;

  const serverBlockedIndefinitely = !server.canResend && !server.canResendAt;
  const serverSnapshotExpired =
    !serverBlockedIndefinitely &&
    windowMs > 0 &&
    now >= serverSnapshot.receivedAt + windowMs &&
    now >= serverBlockedUntil;

  if (serverSnapshotExpired) {
    return localStatus;
  }

  let serverSends = Number.isFinite(server.sendsInLastHour)
    ? Math.max(0, Math.floor(server.sendsInLastHour))
    : 0;

  if (
    !serverBlockedIndefinitely &&
    serverBlockedUntil > 0 &&
    now >= serverBlockedUntil &&
    server.reason === "hourly_limit"
  ) {
    serverSends = Math.min(serverSends, Math.max(0, effectiveMax - 1));
  }

  const recentLocalSinceSync = getRecentResendTimestamps(
    localSendsSinceSync,
    now,
    windowMs,
  ).length;
  const effectiveSends = serverSends + recentLocalSinceSync;

  if (serverBlockedIndefinitely) {
    const canResendAt =
      localBlockedUntil > now ? toSafeIsoString(localBlockedUntil) : null;
    const reason: ResendCooldownStatus["reason"] =
      server.reason && server.reason !== "ready"
        ? server.reason
        : effectiveSends >= effectiveMax
          ? "hourly_limit"
          : "cooldown";

    return {
      canResend: false,
      canResendAt,
      maxPerHour: effectiveMax,
      sendsInLastHour: effectiveSends,
      reason,
    };
  }

  const effectiveBlockedUntil = Math.max(serverBlockedUntil, localBlockedUntil);
  const effectiveCanResend = now >= effectiveBlockedUntil;

  let reason: ResendCooldownStatus["reason"] = "ready";
  if (!effectiveCanResend) {
    if (
      localStatus.reason === "hourly_limit" &&
      localBlockedUntil >= serverBlockedUntil
    ) {
      reason = "hourly_limit";
    } else if (
      server.reason === "hourly_limit" &&
      serverBlockedUntil >= localBlockedUntil &&
      serverBlockedUntil > now
    ) {
      reason = "hourly_limit";
    } else if (
      effectiveSends >= effectiveMax &&
      server.reason === "hourly_limit"
    ) {
      reason = "hourly_limit";
    } else {
      reason = "cooldown";
    }
  }

  return {
    canResend: effectiveCanResend,
    canResendAt: effectiveCanResend
      ? null
      : toSafeIsoString(effectiveBlockedUntil),
    maxPerHour: effectiveMax,
    sendsInLastHour: effectiveSends,
    reason,
  };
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

  const safeCooldownMs = normalizeNonNegativeMs(
    cooldownMs,
    DEFAULT_RESEND_COOLDOWN_MS,
  );
  const safeMaxPerHour = normalizeMaxPerHour(maxPerHour);
  const safeWindowMs = normalizeNonNegativeMs(
    windowMs,
    DEFAULT_RESEND_WINDOW_MS,
  );
  const retentionWindowMs = Math.max(safeCooldownMs, safeWindowMs);
  const safeTickMs = Math.max(
    100,
    normalizeNonNegativeMs(tickMs, 1000),
  );

  const isHydrated = React.useSyncExternalStore(
    subscribeNoop,
    getHydratedClient,
    getHydratedServer,
  );

  const subscribeStorage = React.useCallback(
    (listener: () => void) => subscribeStoredTimestamps(storageKey, listener),
    [storageKey],
  );
  const getClientStorage = React.useCallback(
    () => getStoredTimestampsSnapshot(storageKey),
    [storageKey],
  );
  const storedTimestamps = React.useSyncExternalStore(
    subscribeStorage,
    getClientStorage,
    getServerStoredTimestampsSnapshot,
  );

  const [now, setNow] = React.useState(() => Date.now());
  const [serverSnapshot, setServerSnapshot] =
    React.useState<ServerStatusSnapshot | null>(() =>
      initialStatus ? { status: initialStatus, receivedAt: Date.now() } : null,
    );
  const [localSendsSinceSync, setLocalSendsSinceSync] = React.useState<
    number[]
  >([]);
  const [memoryState, setMemoryState] = React.useState<KeyedTimestamps>(() => ({
    key: storageKey,
    timestamps: parseTimestampList(initialTimestamps),
  }));
  const [externalStorageState, setExternalStorageState] =
    React.useState<KeyedTimestamps | null>(null);

  const prevInitialStatusRef = React.useRef<ResendCooldownStatus | null>(
    initialStatus,
  );
  const prevStorageKeyRef = React.useRef<string | undefined>(storageKey);

  // Scope memory & external state to the active storageKey without leaking
  // timestamps across keys.
  const activeMemoryTimestamps =
    memoryState.key === storageKey
      ? memoryState.timestamps
      : parseTimestampList(initialTimestamps);

  const activeExternalTimestamps =
    externalStorageState && externalStorageState.key === storageKey
      ? externalStorageState.timestamps
      : EMPTY_TIMESTAMPS;

  const effectiveTimestamps = React.useMemo(() => {
    if (!isHydrated) {
      return EMPTY_TIMESTAMPS;
    }
    const mergedStored = mergeTimestampLists(
      storedTimestamps,
      activeExternalTimestamps,
    );
    return mergeTimestampLists(mergedStored, activeMemoryTimestamps);
  }, [
    isHydrated,
    storedTimestamps,
    activeExternalTimestamps,
    activeMemoryTimestamps,
  ]);

  // Keep refs synchronized for synchronous recordSend() calculations.
  const effectiveTimestampsRef = React.useRef<readonly number[]>(
    effectiveTimestamps,
  );
  effectiveTimestampsRef.current = effectiveTimestamps;

  const serverSnapshotRef = React.useRef<ServerStatusSnapshot | null>(
    serverSnapshot,
  );
  serverSnapshotRef.current = serverSnapshot;

  const localSendsSinceSyncRef = React.useRef<readonly number[]>(
    localSendsSinceSync,
  );
  localSendsSinceSyncRef.current = localSendsSinceSync;

  // Synchronize state when storageKey changes.
  React.useEffect(() => {
    if (prevStorageKeyRef.current === storageKey) {
      return;
    }
    prevStorageKeyRef.current = storageKey;
    const nextInitial = parseTimestampList(initialTimestamps);
    setMemoryState({ key: storageKey, timestamps: nextInitial });
    setExternalStorageState(null);
    setNow(Date.now());
  }, [storageKey, initialTimestamps]);

  // Keep local clock synchronized if another consumer in the same tab writes a
  // newer timestamp to the shared storageKey.
  React.useEffect(() => {
    if (!isHydrated || storedTimestamps.length === 0) {
      return;
    }
    const latest = storedTimestamps[storedTimestamps.length - 1];
    if (latest !== undefined && latest > now) {
      setNow(Math.max(Date.now(), latest));
    }
  }, [isHydrated, storedTimestamps, now]);

  // Synchronize server status when initialStatus prop changes.
  React.useEffect(() => {
    if (isSameResendStatus(prevInitialStatusRef.current, initialStatus)) {
      return;
    }
    prevInitialStatusRef.current = initialStatus;
    const current = Date.now();
    setNow(current);
    setLocalSendsSinceSync([]);
    localSendsSinceSyncRef.current = [];
    const nextSnapshot = initialStatus
      ? { status: initialStatus, receivedAt: current }
      : null;
    setServerSnapshot(nextSnapshot);
    serverSnapshotRef.current = nextSnapshot;
  }, [initialStatus]);

  // Subscribe to cross-tab storage events for the active storageKey.
  React.useEffect(() => {
    if (!storageKey || typeof window === "undefined") {
      return;
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== storageKey) {
        return;
      }

      if (event.newValue === null) {
        storageCache.delete(storageKey);
        setMemoryState({ key: storageKey, timestamps: [] });
        setExternalStorageState({ key: storageKey, timestamps: [] });
        notifyStorageKey(storageKey);
        setNow(Date.now());
        return;
      }

      const incoming = parseStoredRaw(event.newValue);
      storageCache.delete(storageKey);
      setExternalStorageState({ key: storageKey, timestamps: incoming });
      notifyStorageKey(storageKey);
      setNow(Date.now());
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
    };
  }, [storageKey]);

  const localStatus = React.useMemo(
    () =>
      computeResendCooldownStatus(effectiveTimestamps, {
        cooldownMs: safeCooldownMs,
        maxPerHour: safeMaxPerHour,
        windowMs: safeWindowMs,
        now,
      }),
    [effectiveTimestamps, safeCooldownMs, safeMaxPerHour, safeWindowMs, now],
  );

  const status = React.useMemo<ResendCooldownStatus>(() => {
    if (!isHydrated) {
      if (initialStatus) {
        return initialStatus;
      }
      return {
        canResend: true,
        canResendAt: null,
        maxPerHour: safeMaxPerHour,
        sendsInLastHour: 0,
        reason: "ready",
      };
    }

    return mergeCooldownStatus(
      serverSnapshot,
      localStatus,
      localSendsSinceSync,
      now,
      safeMaxPerHour,
      safeWindowMs,
    );
  }, [
    isHydrated,
    initialStatus,
    serverSnapshot,
    localStatus,
    localSendsSinceSync,
    now,
    safeMaxPerHour,
    safeWindowMs,
  ]);

  // Drive active countdown ticks and immediately advance stale clocks when a
  // deadline has already passed.
  React.useEffect(() => {
    if (!isHydrated || status.canResend || !status.canResendAt) {
      return;
    }

    const targetMs = toEpochMs(status.canResendAt);
    if (targetMs === null) {
      return;
    }

    const current = Date.now();
    if (current >= targetMs) {
      setNow(current);
      return;
    }

    const interval = window.setInterval(() => {
      const nextNow = Date.now();
      setNow(nextNow);
      if (nextNow >= targetMs) {
        window.clearInterval(interval);
      }
    }, safeTickMs);

    return () => {
      window.clearInterval(interval);
    };
  }, [isHydrated, status.canResend, status.canResendAt, safeTickMs]);

  // Schedule a one-shot timeout to expire historical send counts and server
  // snapshots even while the hook is in the ready state.
  React.useEffect(() => {
    if (!isHydrated || safeWindowMs <= 0) {
      return;
    }

    const candidates: number[] = [];

    const recentInWindow = getRecentResendTimestamps(
      effectiveTimestamps,
      now,
      safeWindowMs,
    );
    if (recentInWindow.length > 0 && recentInWindow[0] !== undefined) {
      candidates.push(recentInWindow[0] + safeWindowMs);
    }

    if (serverSnapshot) {
      const server = serverSnapshot.status;
      const serverBlockedIndefinitely =
        !server.canResend && !server.canResendAt;
      if (!serverBlockedIndefinitely) {
        const serverBlockedUntil = server.canResendAt
          ? (toEpochMs(server.canResendAt) ?? 0)
          : 0;
        const snapshotExpiresAt = Math.max(
          serverSnapshot.receivedAt + safeWindowMs,
          serverBlockedUntil,
        );
        if (now < snapshotExpiresAt) {
          candidates.push(snapshotExpiresAt);
        }
      }
    }

    if (candidates.length === 0) {
      return;
    }

    const nextExpiry = Math.min(...candidates);
    const current = Date.now();
    if (current >= nextExpiry) {
      setNow(current);
      return;
    }

    const delay = Math.min(nextExpiry - current, MAX_TIMEOUT_MS);
    const timeout = window.setTimeout(() => {
      setNow(Date.now());
    }, delay);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [isHydrated, effectiveTimestamps, serverSnapshot, safeWindowMs, now]);

  const recordSend = React.useCallback(
    (timestamp: number = Date.now()): ResendCooldownStatus => {
      const safeTimestamp = Number.isFinite(timestamp) ? timestamp : Date.now();
      const latestStored = readStoredTimestamps(storageKey);
      const base = mergeTimestampLists(
        latestStored,
        effectiveTimestampsRef.current,
      );
      const pruned =
        retentionWindowMs > 0
          ? base.filter(
              (ts) =>
                ts <= safeTimestamp + 5_000 &&
                safeTimestamp - ts < retentionWindowMs,
            )
          : [];
      const next = [...pruned, safeTimestamp].sort((a, b) => a - b);

      effectiveTimestampsRef.current = next;
      writeStoredTimestamps(storageKey, next);
      setMemoryState({ key: storageKey, timestamps: next });
      if (storageKey) {
        setExternalStorageState(null);
      }
      setNow(safeTimestamp);

      const nextLocalSinceSync = serverSnapshotRef.current
        ? [
            ...localSendsSinceSyncRef.current.filter(
              (ts) =>
                safeWindowMs > 0 &&
                ts <= safeTimestamp + 5_000 &&
                safeTimestamp - ts < safeWindowMs,
            ),
            safeTimestamp,
          ]
        : [];
      localSendsSinceSyncRef.current = nextLocalSinceSync;
      setLocalSendsSinceSync(nextLocalSinceSync);

      const nextLocalStatus = computeResendCooldownStatus(next, {
        cooldownMs: safeCooldownMs,
        maxPerHour: safeMaxPerHour,
        windowMs: safeWindowMs,
        now: safeTimestamp,
      });

      return mergeCooldownStatus(
        serverSnapshotRef.current,
        nextLocalStatus,
        nextLocalSinceSync,
        safeTimestamp,
        safeMaxPerHour,
        safeWindowMs,
      );
    },
    [
      storageKey,
      retentionWindowMs,
      safeCooldownMs,
      safeMaxPerHour,
      safeWindowMs,
    ],
  );

  const syncServerStatus = React.useCallback(
    (nextStatus: ResendCooldownStatus) => {
      const current = Date.now();
      const nextSnapshot: ServerStatusSnapshot = {
        status: nextStatus,
        receivedAt: current,
      };
      serverSnapshotRef.current = nextSnapshot;
      localSendsSinceSyncRef.current = [];
      setNow(current);
      setServerSnapshot(nextSnapshot);
      setLocalSendsSinceSync([]);
    },
    [],
  );

  const reset = React.useCallback(() => {
    const current = Date.now();
    effectiveTimestampsRef.current = [];
    serverSnapshotRef.current = null;
    localSendsSinceSyncRef.current = [];
    setNow(current);
    setServerSnapshot(null);
    setLocalSendsSinceSync([]);
    setMemoryState({ key: storageKey, timestamps: [] });
    setExternalStorageState(null);
    writeStoredTimestamps(storageKey, []);
  }, [storageKey]);

  const remainingMs = isHydrated
    ? getRemainingCooldownMs(status.canResendAt, now)
    : 0;
  const remainingSeconds =
    remainingMs > 0 ? Math.max(1, Math.ceil(remainingMs / 1000)) : 0;

  const formattedDelay = isHydrated
    ? formatResendRetryDelay(status.canResendAt, now)
    : "0s";

  const blockMessage = isHydrated
    ? getResendBlockMessage(status, now)
    : status.canResend
      ? "You can resend the verification email now."
      : status.reason === "hourly_limit"
        ? "Hourly resend limit reached. Please try again later."
        : "Please wait before requesting another verification email.";

  return {
    status,
    canResend: status.canResend,
    canResendAt: status.canResendAt,
    remainingMs,
    remainingSeconds,
    formattedDelay,
    blockMessage,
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
