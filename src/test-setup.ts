import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

function ensureLocalStorage(): void {
  if (typeof window === "undefined") {
    return;
  }

  let existing: Storage | undefined;
  try {
    existing = window.localStorage;
  } catch {
    existing = undefined;
  }

  if (
    existing &&
    typeof existing.getItem === "function" &&
    typeof existing.setItem === "function" &&
    typeof existing.removeItem === "function" &&
    typeof existing.clear === "function"
  ) {
    return;
  }

  const store = new Map<string, string>();
  const storageImpl: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(String(key)) ? (store.get(String(key)) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(String(key));
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value));
    },
  };

  Object.defineProperty(window, "localStorage", {
    configurable: true,
    enumerable: true,
    value: storageImpl,
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    enumerable: true,
    value: storageImpl,
  });
}

ensureLocalStorage();

afterEach(() => {
  cleanup();
  if (
    typeof window !== "undefined" &&
    typeof window.localStorage?.clear === "function"
  ) {
    window.localStorage.clear();
  }
});
