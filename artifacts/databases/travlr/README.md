# Travlr Getaways

Travlr Getaways is a full-stack travel application with an Express/Handlebars customer site, an Angular 17 interface, a REST API, and Mongoose/MongoDB persistence. The cumulative capstone enhancements add role-based security and validated trip management, custom min-heap top-three recommendations, and transaction-backed reservations with aggregate availability reporting.

## Application structure

`app_server/` contains customer routes, controllers, and Handlebars templates. `public/` retains the original website assets and adds scoped search/availability resources. `app_api/` contains REST controllers, validation, authentication/authorization middleware, models, algorithms, and database services. `app_admin/` contains the Angular trip-management and reservation interface. `tests/` contains backend, database, algorithm, API, and rendered-page tests. `scripts/` provides deliberate local administrator promotion and a separate disposable reservation demo. `docs/` contains design diagrams, change inventories, and verification summaries.

Public registration creates customers only. Signed JWTs and server administrator checks protect trip management and capacity reporting/updates. Reservations belong to the verified caller; customers cannot read or cancel another customer's reservation. Angular guards support navigation but never replace API authorization. Public customers can browse/search trip-name and resort text with a maximum price, retain up to three ranked matches, and view aggregate availability without signing in. DELETE, payments, real travel-date inventory, and geographic destination indexing are not implemented.

Design documentation: [Enhancement One](docs/ENHANCEMENT_ONE.md), [Enhancement Two](docs/ENHANCEMENT_TWO.md), [Enhancement Three](docs/ENHANCEMENT_THREE.md), [Source changes](docs/CHANGED_FILES.md), [Verification](docs/VERIFICATION.md), and [Angular application](app_admin/README.md).

## Local setup

Prerequisites are Node.js/npm, a reachable MongoDB instance for ordinary application use, and Google Chrome for Angular browser tests. From the backend root:

```powershell
npm.cmd ci
```

When continuing an existing installation, copy the working private `.env` locally without replacing its secret or database settings. No repeat administrator promotion is needed. For a new configuration only, copy `.env.example` to `.env`, replace the example JWT_SECRET with a strong random secret, and set the intended database URI. A local secret generator is:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Never submit or commit `.env`, passwords, or tokens. `MONGODB_URI` takes precedence over legacy `DB_HOST`; the default is `mongodb://127.0.0.1/travlr`. Existing records are used without automatic reseeding or bulk migration. **Do not run `app_api/models/seed.js`: the original script destructively resets trip data.**

Start ordinary Express from the backend root:

```powershell
npm.cmd start
```

Open `http://localhost:3000/travel`, not `/travel.html`. In a separate terminal:

```powershell
cd app_admin
npm.cmd ci
npm.cmd start
```

Open `http://localhost:4200` for the trip interface, `/reservations` for customer booking/history, or `/availability` for the protected administrator report. Stop servers with Ctrl+C in their own terminals. Use `npm` rather than `npm.cmd` in non-Windows shells; no global Angular CLI installation is required.

The inherited customer API origin is `http://localhost:3000/api/trips`. Angular API configuration is `app_admin/src/app/services/api-config.ts`; CORS allows `http://localhost:4200`, including PATCH cancellation. Customer portal links also use port 4200. Alternate ports/origins require coordinated configuration changes.

### Transaction-capable database and disposable demo

Multi-document reservation writes require a MongoDB replica set with logical sessions. There is no unsafe standalone fallback. Ordinary browsing, search, authentication, and prior trip CRUD remain compatible with a standalone local database; unsupported reservation writes return a readable 503.

For an isolated development demonstration, stop ordinary Express on port 3000, then run from the backend root:

```powershell
npm.cmd run reservations:demo
```

This deliberately starts a guarded one-member temporary replica set and Express, with fresh sample trips and publicly documented demo-only accounts. It ignores private `.env` configuration, uses a generated local database name and random MongoDB port, refuses a nonempty/unrecognized database, and does not modify or convert the normal database. The first run may download the MongoDB test binary. Angular still runs separately on port 4200. Log out of old tokens before using the demo.

- Customer: `customer-demo@example.com` / `CustomerDemo!499`
- Second customer: `other-demo@example.com` / `OtherDemo!499`
- Administrator: `admin-demo@example.com` / `AdminDemo!499`

These are published fixtures, never real or reusable production credentials. Gale Reef starts with capacity 5, Dawson's Reef with 3, and Claire's Reef unconfigured. Ctrl+C stops the temporary instance; a new run starts fresh. The printed credential-free Compass URI is only for that running demo. This one-member instance is not persistent and does not provide high availability.

### Administrator accounts

An already promoted account remains an administrator in the same database. If needed for a separate real local setup, register a customer and deliberately promote the intended existing account:

```powershell
npm.cmd run admin:set -- "your-registered-email@example.com"
```

The CLI updates only that account's role and does not reset trips. Log out and log in to the website for a fresh role-bearing JWT. There is no public promotion endpoint. Demo accounts do not need promotion.

## REST endpoints

All paths are relative to `http://localhost:3000`.

- `POST /api/register` and `POST /api/login`: public authentication; return `{token}` with 200. Registration creates a customer.
- `GET /api/trips`: public trip array, including an empty array.
- `GET /api/trips/search`: public validated destination/maxPrice strings; returns `{criteria, matchedCount, limit:3, trips}`. The literal lowercase GET segment `search` is reserved.
- `GET /api/trips/:tripCode`: public array retained for the Angular edit workflow; absent trip404.
- `POST /api/trips`: administrator-only eight-field trip input; created record201.
- `PUT /api/trips/:tripCode`: administrator-only eight-field update without upsert; updated record200 or absent trip404. Existing availability fields are not overwritten.
- `GET /api/availability`: public aggregate rows with capacity, confirmed booked seats, remaining seats, and consistency indicators.
- `GET /api/reports/availability`: administrator-only aggregate trip report and totals.
- `PUT /api/trips/:tripId/capacity`: administrator-only `{capacity}`; deliberately changes one trip using its ObjectId, not its trip code.
- `POST /api/reservations`: authenticated own booking with `{tripId, travelers, requestId}`; first creation201, identical retry200, conflicting identifier reuse409.
- `GET /api/reservations?page=1`: authenticated own newest-first history; bounded offset pagination, pageSize 20 and hasMore.
- `PATCH /api/reservations/:reservationId`: authenticated own cancellation with exactly `{status:"cancelled"}`; first/repeated cancellation200, missing/non-owned reservation404.

Protected requests use `Authorization: Bearer <token>`. JWTs contain identity, role, and one-hour expiry. New passwords require at least eight characters; legacy shorter passwords remain compatible at login. Trip writes retain eight String fields: code, name, length, start, resort, perPerson, image, description. Prices remain positive decimal Strings; images are filenames rather than paths/URLs; valid past sample dates remain allowed. Minimal description formatting is sanitized on writes and on customer display.

Reservation inputs require 24-hex ObjectIds, traveler JSON integers 1..100, UUID request identifiers, and whitelisted body/query keys. Capacity is a JSON integer 0..100000; zero is unconfigured. The server owns customer identity, counters, dates, and status. Create/cancel transactions keep reservation persistence and seat-counter updates together. An independent aggregation excludes cancelled travelers and flags counter inconsistencies rather than repairing them. See [Enhancement Three](docs/ENHANCEMENT_THREE.md) for full DTOs, indexes, concurrency behavior, and limits.

Errors use safe JSON messages:400 invalid input,401 authentication,403 role denial,404 missing/non-owned resource,409 conflicting capacity/state/unique details,413 oversized body,500 unexpected failure, and503 unsupported transaction topology. Bodies are limited to 32 KB. The customer Travel page retains readable HTML400 validation and HTML503 unavailable states; async availability failure does not remove original trip cards.

Search example: `http://localhost:3000/api/trips/search?destination=reef&maxPrice=1200`. Matching is case-insensitive literal name/resort text, not geographical lookup. Exact-budget trips remain eligible. Scores and deterministic price/code/identifier tie-breaks are unchanged. Explicit legacy `active:false` is excluded; absent active and old sample dates remain eligible. Search's O(k) memory claim concerns retained ranking state, not the whole application.

## Automated checks

From the backend root:

```powershell
npm.cmd test
npm.cmd run test:coverage
```

Database tests use guarded disposable `mongodb-memory-server` instances and replica sets, fixture-only secrets, and exact temporary database identity checks before cleanup. They never clean up the normal course database. Customer tests restore fetch mocks and do not use a real customer database. All previous regression cases remain; one page-security test helper was updated to allow exactly the fixed empty external availability script while rejecting other script tags case-insensitively. Other prior test sources remain unchanged.

From `app_admin/`:

```powershell
npm.cmd run build
npm.cmd test -- --watch=false --browsers=ChromeHeadless
```

Karma/Jasmine uses mocked HTTP and isolated storage. Linux containers can use `CHROME_BIN=/usr/bin/chromium npm run test:ci` with the existing no-sandbox launcher; Windows uses ordinary ChromeHeadless. No automated browser E2E runner is configured. Connected browser observations are separate from automated counts in [Verification](docs/VERIFICATION.md).

## Compatibility and security boundaries

The locked Angular 17/backend dependencies are retained; no breaking audit fix or runtime upgrade is part of this enhancement. Angular 17.3's historical Node range is `^18.13.0 || ^20.9.0`. Observed Node 22/Linux and earlier Node 24/Windows passes do not establish supported production compatibility; Angular 17 is outside current long-term support. Plan compatible dependency/runtime modernization before production use rather than blindly running `npm audit fix --force`.

Legacy PBKDF2 parameters, browser-stored tokens, and snapshot JWT roles remain compatibility limits. TLS, rate limiting, password-storage migration, token lifecycle/revocation, audit remediation, production transaction deployment, and security review remain future work. Offset history pagination and aggregate report tuning are classroom-scale choices. Manual database changes bypass application integrity rules. Passing tests are not a penetration test, throughput benchmark, responsive redesign, or production certification. Do not expose development servers as a production service.

## References

- [Princeton Algorithms: Priority queues](https://algs4.cs.princeton.edu/24pq/)
- [Angular version compatibility](https://angular.dev/reference/versions)
- [Angular route guards](https://angular.dev/guide/routing/route-guards)
- [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)
- [MongoDB atomicity and transactions](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/)
- [Mongoose transactions](https://mongoosejs.com/docs/transactions.html)
