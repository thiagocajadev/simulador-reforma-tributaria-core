import { describe, expect, it } from "vitest";
import { createFakeBudgetCache } from "@/shared/testing/budget.cache.fake.ts";
import {
  BUDGET_REQUEST_LIMIT,
  BUDGET_WINDOW_SECONDS,
  spendRequestBudget,
} from "./request.budget.ts";

const ORIGIN = "https://reforma.example";
const CLIENT_KEY = "203.0.113.7";
const OTHER_CLIENT_KEY = "2001:db8:85a3:1::/64";
const WINDOW_OPENED_AT = Date.UTC(2026, 10, 23, 12, 0, 0);
const MILLISECONDS_PER_SECOND = 1000;
const WINDOW_MILLISECONDS = BUDGET_WINDOW_SECONDS * MILLISECONDS_PER_SECOND;

async function spendBudget(spendCount: number, budgetRequest: { clientKey: string; now: number }) {
  const cache = createFakeBudgetCache();
  const outcomes = [];

  for (let spendNumber = 0; spendNumber < spendCount; spendNumber += 1) {
    outcomes.push(await spendRequestBudget(cache, { origin: ORIGIN, ...budgetRequest }));
  }

  const spending = { cache, outcomes };
  return spending;
}

describe("spendRequestBudget", () => {
  it("allows the budget in one window and refuses the next request until the window closes", async () => {
    const { cache, outcomes } = await spendBudget(BUDGET_REQUEST_LIMIT, {
      clientKey: CLIENT_KEY,
      now: WINDOW_OPENED_AT,
    });
    const fourMinutesLater = WINDOW_OPENED_AT + 4 * 60 * MILLISECONDS_PER_SECOND;

    const expectedAllowed = Array.from({ length: BUDGET_REQUEST_LIMIT }, () => true);
    const expectedRefusal = { isAllowed: false, retryAfterSeconds: 360 };
    const actualAllowed = outcomes.map((outcome) => outcome.isAllowed);
    const actualRefusal = await spendRequestBudget(cache, {
      origin: ORIGIN,
      clientKey: CLIENT_KEY,
      now: fourMinutesLater,
    });

    expect(actualAllowed).toStrictEqual(expectedAllowed);
    expect(actualRefusal).toStrictEqual(expectedRefusal);
  });

  it("opens a new window once the last one closed", async () => {
    const { cache } = await spendBudget(BUDGET_REQUEST_LIMIT + 1, {
      clientKey: CLIENT_KEY,
      now: WINDOW_OPENED_AT,
    });

    const expected = { isAllowed: true, retryAfterSeconds: BUDGET_WINDOW_SECONDS };
    const actual = await spendRequestBudget(cache, {
      origin: ORIGIN,
      clientKey: CLIENT_KEY,
      now: WINDOW_OPENED_AT + WINDOW_MILLISECONDS,
    });

    expect(actual).toStrictEqual(expected);
  });

  it("keeps one budget per client key", async () => {
    const { cache } = await spendBudget(BUDGET_REQUEST_LIMIT, {
      clientKey: CLIENT_KEY,
      now: WINDOW_OPENED_AT,
    });

    const expected = true;
    const actualOutcome = await spendRequestBudget(cache, {
      origin: ORIGIN,
      clientKey: OTHER_CLIENT_KEY,
      now: WINDOW_OPENED_AT,
    });
    const actual = actualOutcome.isAllowed;

    expect(actual).toBe(expected);
  });

  it("keeps the entry only until the window closes", async () => {
    const tenSecondsLater = WINDOW_OPENED_AT + 10 * MILLISECONDS_PER_SECOND;
    const cache = createFakeBudgetCache();
    await spendRequestBudget(cache, {
      origin: ORIGIN,
      clientKey: CLIENT_KEY,
      now: WINDOW_OPENED_AT,
    });
    await spendRequestBudget(cache, {
      origin: ORIGIN,
      clientKey: CLIENT_KEY,
      now: tenSecondsLater,
    });

    const expected = ["max-age=590"];
    const actual = [...cache.cacheControls.values()];

    expect(actual).toStrictEqual(expected);
  });

  it("keys the cache entry by a hash, under /api/, never by the client address", async () => {
    const cache = createFakeBudgetCache();
    await spendRequestBudget(cache, {
      origin: ORIGIN,
      clientKey: CLIENT_KEY,
      now: WINDOW_OPENED_AT,
    });

    const expectedPattern = /^https:\/\/reforma\.example\/api\/__calculation-budget\/[0-9a-f]{64}$/;
    const actualUrls = [...cache.cacheControls.keys()];
    const actualLeaksAddress = actualUrls.some((url) => url.includes(CLIENT_KEY));

    expect(actualUrls).toHaveLength(1);
    expect(actualUrls.at(0)).toMatch(expectedPattern);
    expect(actualLeaksAddress).toBe(false);
  });

  it("fails closed: a cache that throws refuses to answer", async () => {
    const cache = createFakeBudgetCache({ isFailing: true });

    const expected = "Cache unavailable.";
    const actual = spendRequestBudget(cache, {
      origin: ORIGIN,
      clientKey: CLIENT_KEY,
      now: WINDOW_OPENED_AT,
    });

    await expect(actual).rejects.toThrow(expected);
  });
});
