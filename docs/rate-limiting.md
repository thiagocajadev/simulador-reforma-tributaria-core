# Rate limiting

The API has no login, and every search or calculation spends D1 reads from the Free plan's 5 million
a day. Two Workers Rate Limiting bindings cap how fast one client address spends them, and a budget
per 10 minutes caps how much it calculates. This page covers what is limited, what a refused client
receives, how the code is wired, and what the limiter does not protect.

## Fundamental concepts

| Concept | What it is |
| --- | --- |
| **Binding** | A Cloudflare resource the Worker reaches through `env`. Each rate limit binding holds one limit and one window, declared in `wrangler.jsonc`. |
| **Window** | The period a counter covers. Both bindings use 60 seconds, one of the two values Cloudflare allows (10 or 60). |
| **Client key** | What a counter is kept for. Here, the address in the `cf-connecting-ip` header: an IPv4 address as it comes, an IPv6 address by its /64 network (`2001:db8:85a3:1::/64`). |
| **Charge** | How much one request adds to its counter (the `delta` of the binding's `limit()` call). |
| **Budget** | A fixed window of 10 minutes per client key that opens on its first calculation and allows 10 calculation requests. Past them, the client is refused until the window closes. Kept in the Cache API, since no binding allows a window longer than 60 seconds. |

## Limits

| Group | Routes | Limit per address | Charge |
| --- | --- | --- | --- |
| Searches | `GET /api/ncm`, `/api/nbs`, `/api/classifications`, `/api/cst`, `/api/municipalities`, `/api/rates`, `/api/simples-nacional-activities`, `/api/classifications/selective-tax` | 60 a minute | 1 per request |
| Calculations | `POST /api/calculations`, `POST /api/simples-nacional-calculations`, `GET /api/operation-indicators` | 60 a minute | One per item of a calculation; 1 per indicators lookup |
| Calculation budget | The same three routes | 10 in a window of 10 minutes | 1 per request, whatever its items |

- `/api/health` and unknown routes are not limited.
- A side-by-side simulation posts to both calculation routes, so its items count twice: 20 items
  charge 40, and a second 20-item comparison within the minute is refused at the Simples column.
- A request is allowed while its counter is below the limit, even when the charge takes the counter
  past it. Three 20-item calculations pass and the fourth request is refused. A refused request adds
  nothing to the counter.
- A calculation is charged after its body passes validation. A `400` for a malformed body charges
  nothing. A `400` that a D1 lookup finds (an unknown document type, a municipality outside the
  state) was already charged, since it read D1.
- A search is charged before its parameters are validated: the limiter answers first.
- The budget is spent after the per-minute binding allows the request, so a burst the binding refuses
  spends none of it. A simulation that posts both regimes and looks up the indicators spends 3, so the
  budget covers about three such simulations, then refuses until the window closes.
- The searches have no budget: typing in a picker sends several in a row, and one reads about 41
  rows.
- The indicators lookup spends the budget before its query is validated, like the binding: a `400`
  lookup costs one of the 10.
- A front end that sends a simulation as several requests can see the 10th or 11th fall in the middle
  of one: the first request answers and the next is refused.

## What a refused client receives

`429 Too Many Requests` with `Retry-After` and the error envelope. `Retry-After` is 60 when the
per-minute binding refused, and the seconds left in the window when the budget did:

```json
{
  "ok": false,
  "meta": { "action": "request.throttle", "traceId": "...", "timestamp": "2026-11-21T16:50:00.000Z" },
  "error": {
    "type": "/problems/rate-limited",
    "title": "Too many requests",
    "status": 429,
    "detail": "Too many requests from this address. Retry in 60 seconds.",
    "instance": "/api/calculations",
    "code": "RATE_LIMITED"
  }
}
```

A client reads the `429` envelope and waits the `Retry-After` seconds; a front end says so and offers
the retry (the playground shows the API's answer as it is).

## How it is wired

- `wrangler.jsonc` declares `SEARCH_RATE_LIMITER` (namespace `1001`) and `CALCULATION_RATE_LIMITER`
  (namespace `1002`), both 60 per 60 seconds. Run `npm run cf-typegen` after editing them.
- `src/shared/http/rate.limit.ts` holds the logic. `limitRequests` is the middleware for the
  flat-charge routes, mounted in `src/worker/index.ts` on each limited path. `throttleRequest` is
  what the two calculation routes call once the body is valid, with the item count as the charge.
- `src/shared/http/request.budget.ts` holds the budget (`spendRequestBudget`). The calculation routes
  and the indicators middleware hand `throttleRequest` a selector of `caches.default`, which it calls
  only once the binding allowed the request. Each client key gets one cache entry under the API's
  own origin (`/api/__calculation-budget/<SHA-256 of the key>`, so the cache keeps no address),
  holding when the window closes and how much of it was spent, with a `max-age` of the seconds left.
  The Worker answers every `/api/` path, so no visitor request reads an entry.
- The limiter sits on the limited paths only, never on `/api/*` as a whole, so `/api/health`
  answers without the bindings.
- A request without `cf-connecting-ip` uses the key `local`. In practice that is a test that sends
  none: the local dev server (Miniflare) fills the header with the client's address.
- An IPv6 address is keyed by its first four groups, whatever its notation (`deriveClientKey`); an
  IPv4-mapped address (`::ffff:203.0.113.7`) is keyed by its IPv4 address.
- Each refusal writes one `api.rate_limited` warning, with the limiter name and the charge and never
  the address (`docs/observability.md`).
- It fails closed: a missing binding, a failing `limit()` call or a failing cache throws, and the
  request answers `500 INTERNAL`.
- The budget fails open, silently, wherever the cache keeps nothing: on `workers.dev` and preview
  URLs, where `caches.default` stores nothing (so set `workers_dev: false` once a custom domain
  answers), when the cache evicts an entry early, and after a "Purge Everything" on the zone, which
  resets every budget. The per-minute binding still holds then.

To change a limit, edit `simple.limit` in `wrangler.jsonc`. If the window changes, change
`WINDOW_SECONDS` in `rate.limit.ts` too, since the binding does not expose its window and the
`Retry-After` header repeats it. The budget's size and window are `BUDGET_REQUEST_LIMIT` and
`BUDGET_WINDOW_SECONDS` in `request.budget.ts`.

## What it does not protect

1. **The daily total.** 5 million rows a day is about 3,470 a minute. One address at the limits
   reads more, averaged over a budget window:

   | Path | Rows per unit charged | Rows a minute at the limit | Spends the day in |
   | --- | --- | --- | --- |
   | Calculations | up to 1,302 per item (`docs/calculation.md`), 20 items a request | 26,040 (260,400 per 10-minute budget) | about 3 hours 12 minutes |
   | Searches | up to 500 per search, 41 usually | 30,000, or 2,460 usually | about 2 hours 47 minutes |
   | `GET /api/operation-indicators` | up to 102 per lookup (`docs/nfse.md`) | 102 (1,020 per budget, which it shares with the calculations) | over a month |

   - These figures need the calculation indexes (`docs/open-data.md`, Lean D1).
   - The calculation figures assume the 10 requests of a budget, each with 20 items. Before the
     budget (2026-11-23) one address could calculate 60 items a minute, 78,120 rows, and spend the
     day in about 64 minutes.
   - A data load reads from the same daily cap (`docs/open-data.md`, Load cost).
   - The search limiter counts apart from the calculation limiter, so the two add up.
   - Once the reads run out, D1 fails every query until the daily reset. The developer accepted
     this on 2026-11-21: it costs no money, and a daily guard needs a counter the Worker can write.
2. **A worldwide count.** Cloudflare keeps the counters per location, and describes them as
   approximate and eventually consistent (Cloudflare's rate limit page, read on 2026-11-21). A client
   whose requests reach two locations gets two counters. The budget lives in the Cache API, which is
   also kept per location.
3. **People behind one address.** Cloudflare advises against keys by IP address, because an office or
   a school shares one. Those visitors share one counter here. The API has no other identity to key
   on.
4. **A client that changes address.** An IPv4 client that changes address gets a new counter. IPv6
   clients are keyed by their /64 network (developer, 2026-11-21), since a subscriber usually holds a
   whole /64; a client with a larger block can still present several networks, and the households of
   a provider that hands out smaller blocks share one counter.
5. **A client that opens a new connection per request.** Measured on the deployed Worker on 2026-11-21,
   from one address in one location (GIG): 213 searches, each on its own connection and 10 at a
   time, over about two minutes, were all served. 150 searches on one kept-alive connection were
   served 45 times and refused 105 times within 8 seconds. Each check reads a count cached where
   the request lands and the counts sync in the background, so spreading requests across
   connections spreads them across counters. A strict limit needs a Durable Object (Cloudflare's
   rate limit page) or a WAF rule.

   The budget does not depend on the connection: every request of one location reads the same cache
   entry. It reads, then writes, with no lock, so requests sent in parallel can read the same count
   and pass it by as many as arrive together; the per-minute binding and the zone's rule bound that.

   **Accepted (developer, 2026-11-21, Epic 7).** A WAF rate limiting rule applies to a zone, and the
   API lived on `workers.dev`, which is no zone of this account. A Durable Object counter would add
   a call and its latency to every limited request, and its own daily request budget on the Free
   plan. What the gap risks is the daily D1 read cap, which the developer already accepted as the
   last line (item 1): D1 fails until the daily reset, and the deploy costs nothing.

   **Closed where the host owns a zone.** A deploy on a domain of your own can add a WAF rate
   limiting rule, which counts at the edge, whatever the connection (below).

Verified on the first deploy (2026-11-21):

- The Free plan accepts the binding: the deploy succeeded, the dashboard lists both rate limiters
  under the Worker's bindings, and the deployed Worker answered `429` with this envelope.
- The namespace ids `1001` and `1002` were free: no other Worker of the account has a rate limiting
  binding (checked in the dashboard).

## WAF rule

A backstop above the Worker's limiters, for a deploy on a Cloudflare zone of your own (Security, WAF,
Rate limiting rules). The Free plan offers one rate limiting rule, counted by IP over 10 seconds; the
dashboard shows what the plan allows when the rule is created. A rule like this one stops the client
that spreads requests across connections (item 5):

| Field | Value |
| --- | --- |
| If incoming requests match | `(http.host eq "<your host>" and starts_with(http.request.uri.path, "/api/"))` |
| With the same characteristics | IP |
| When rate exceeds | 30 requests per 10 seconds |
| Then take action | Block, for 10 seconds |

30 in 10 seconds sits above the Worker's 60 a minute, so a person typing a search never meets it. A
zone may already hold a broader rule on every path that covers `/api/*` too; one rule is enough.

A zone's rules do not reach `workers.dev`, so set `workers_dev: false` in `wrangler.jsonc` once the
custom domain answers, or anyone can reach the Worker around them.

## Tests

- `src/shared/http/rate.limit.test.ts` covers the client key, the charge, the `429` envelope and the
  failing limiter, with a fake limiter, and the budget's wiring: a budget refusal logged as
  `calculation-budget`, no budget spent on a request the binding refused, and a failing cache.
- `src/shared/http/request.budget.test.ts` covers the window: 10 allowed, the 11th refused with the
  seconds left, a new window once it closed, one budget per key, the entry's `max-age` and a
  failing cache, with a fake cache (`src/shared/testing/budget.cache.fake.ts`).
- `src/worker/worker.test.ts` checks, path by path, that each of the eight searches charges the
  search limiter, that the indicators lookup charges the calculation limiter, and that
  `/api/health` charges neither.
- The route tests run against the limiter the Workers test runtime simulates: the 61st search
  (`ncm.route.test.ts`), 60 items and the body validation order (`calculations.route.test.ts`), the
  shared limit across both regimes (`simples-nacional.route.test.ts`), the indicators lookup
  (`operation-indicators.route.test.ts`) and the exempt health route (`health.route.test.ts`). The
  budget runs on the runtime's Cache API: the 11th calculation of an address is refused with a
  `Retry-After` above 60 (`calculations.route.test.ts`), and the Simples and the indicators lookup
  spend the same budget (`postBudgetCalculations` in `src/shared/testing/calculation.limit.ts`).
- The route test helper sends each request from its own address, because the simulated counters
  outlive a test. The simulator starts a new window at every full minute of the wall clock, so a
  limit scenario runs through `completeWithinOneWindow` (`src/shared/testing/rate.window.ts`), which
  repeats it when it crossed a minute.
