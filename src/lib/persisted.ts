import { useSyncExternalStore } from "react";

/**
 * A value kept in this browser. Components read it with `use()`; every reader, in this tab and in
 * others, sees a change at once. If storage is full or switched off, it still works until reload.
 */
export function persisted<T>(
  key: string,
  empty: T,
  isValid: (value: unknown) => value is T,
) {
  const listeners = new Set<() => void>();
  let value = load();

  function load(): T {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
      return isValid(saved) ? saved : empty;
    } catch {
      return empty;
    }
  }

  function set(next: T) {
    value = next;
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Kept in memory only.
    }
    listeners.forEach((listener) => listener());
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  window.addEventListener("storage", (event) => {
    if (event.key !== key && event.key !== null) return;
    value = load();
    listeners.forEach((listener) => listener());
  });

  const get = () => value;
  return { get, set, use: () => useSyncExternalStore(subscribe, get) };
}
