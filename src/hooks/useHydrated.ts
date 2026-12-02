"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * false during SSR and during this component's hydration pass, true afterwards.
 * Use it to gate browser-only values (localStorage counts, etc.) inside late-hydrating
 * Suspense boundaries so they never mismatch the server HTML.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
