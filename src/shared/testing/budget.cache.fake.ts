// A stand-in for the Cache API in unit tests: it keeps each entry's body and Cache-Control by URL,
// or throws on every call when it is told to fail.

import type { BudgetCache } from "@/shared/http/request.budget.ts";

interface FakeBudgetCache extends BudgetCache {
  cacheControls: Map<string, string>;
}

const CACHE_FAILURE_MESSAGE = "Cache unavailable.";

function createFakeBudgetCache(options: { isFailing?: boolean } = {}) {
  const { isFailing = false } = options;
  const bodies = new Map<string, string>();
  const cacheControls = new Map<string, string>();
  const cache: FakeBudgetCache = {
    cacheControls,
    match: async (request) => {
      if (isFailing) {
        throw new Error(CACHE_FAILURE_MESSAGE);
      }

      const body = bodies.get(request);
      const entry = body === undefined ? undefined : new Response(body);
      return entry;
    },
    put: async (request, response) => {
      bodies.set(request, await response.text());
      cacheControls.set(request, response.headers.get("Cache-Control") ?? "");
    },
  };
  return cache;
}

export type { FakeBudgetCache };
export { createFakeBudgetCache };
