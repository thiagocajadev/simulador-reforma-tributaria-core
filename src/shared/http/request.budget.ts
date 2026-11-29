// A calculation budget per client: a fixed 10-minute window that opens on the first calculation,
// then refuses the client until it closes. Kept in the Cache API of the location that served the
// request, which costs no D1 read and no request quota (docs/rate-limiting.md, Calculation budget).

// why: the Cache API shape, restated so the node project compiles this with a fake.
interface BudgetCache {
  match(request: string): Promise<Response | undefined>;
  put(request: string, response: Response): Promise<void>;
}

interface BudgetRequest {
  origin: string;
  clientKey: string;
  now: number;
}

interface BudgetWindow {
  closesAt: number;
  spent: number;
}

interface BudgetOutcome {
  isAllowed: boolean;
  retryAfterSeconds: number;
}

const BUDGET_REQUEST_LIMIT = 10;
const BUDGET_WINDOW_SECONDS = 600;
const MILLISECONDS_PER_SECOND = 1000;
// why: under /api/, which the Worker always answers, so no visitor request reads an entry.
const BUDGET_CACHE_PATH = "/api/__calculation-budget/";
const HEXADECIMAL_RADIX = 16;
const HEXADECIMAL_BYTE_WIDTH = 2;

async function spendRequestBudget(cache: BudgetCache, request: BudgetRequest) {
  const { origin, clientKey, now } = request;
  const entryUrl = `${origin}${BUDGET_CACHE_PATH}${await hashClientKey(clientKey)}`;
  const openWindow = await readOpenWindow(cache, { entryUrl, now });
  const budgetWindow = openWindow ?? openBudgetWindow(now);
  const retryAfterSeconds = Math.ceil((budgetWindow.closesAt - now) / MILLISECONDS_PER_SECOND);

  if (budgetWindow.spent >= BUDGET_REQUEST_LIMIT) {
    const refusal: BudgetOutcome = { isAllowed: false, retryAfterSeconds };
    return refusal;
  }

  const spentWindow: BudgetWindow = { ...budgetWindow, spent: budgetWindow.spent + 1 };
  await cache.put(entryUrl, createWindowEntry(spentWindow, retryAfterSeconds));

  const allowance: BudgetOutcome = { isAllowed: true, retryAfterSeconds };
  return allowance;
}

// why: the cache keeps no client address, as the logs keep none (docs/observability.md).
async function hashClientKey(clientKey: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(clientKey));
  const hexadecimalDigest = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(HEXADECIMAL_RADIX).padStart(HEXADECIMAL_BYTE_WIDTH, "0"))
    .join("");
  return hexadecimalDigest;
}

async function readOpenWindow(cache: BudgetCache, lookup: { entryUrl: string; now: number }) {
  const { entryUrl, now } = lookup;
  const entry = await cache.match(entryUrl);

  if (!entry) {
    return null;
  }

  const storedWindow = (await entry.json()) as BudgetWindow;
  const isOpen = storedWindow.closesAt > now;
  const openWindow = isOpen ? storedWindow : null;
  return openWindow;
}

function openBudgetWindow(now: number) {
  const newWindow: BudgetWindow = {
    closesAt: now + BUDGET_WINDOW_SECONDS * MILLISECONDS_PER_SECOND,
    spent: 0,
  };
  return newWindow;
}

function createWindowEntry(budgetWindow: BudgetWindow, secondsLeft: number) {
  const headers = { "Cache-Control": `max-age=${secondsLeft}`, "Content-Type": "application/json" };
  const entry = new Response(JSON.stringify(budgetWindow), { headers });
  return entry;
}

export type { BudgetCache, BudgetOutcome };
export { BUDGET_REQUEST_LIMIT, BUDGET_WINDOW_SECONDS, spendRequestBudget };
