# Travlr Getaways

Travlr Getaways is a full-stack travel application with an Express/Handlebars customer site, an Angular 17 administrator SPA, an Express REST API, and Mongoose/MongoDB persistence. The capstone version adds role-based administrator authorization and validated trip management, followed by customer trip filtering and up-to-three recommendations selected with a custom bounded binary min-heap.

## Application structure

`app_server/` contains customer routes, controllers, and Handlebars templates; `public/` contains the existing website assets and scoped search styles. `app_api/` contains REST endpoints, validation, authentication/authorization middleware, Mongoose models, and the new algorithms/services modules. `app_admin/` is the Angular administrator application. `tests/` contains backend, algorithm, API, and rendered-page checks. `scripts/set-admin.js` deliberately promotes one existing local account. `docs/` contains design decisions, the source change map, and verification summaries.

Public registration always creates a customer. Signed JWTs and administrator-role middleware protect trip creation and updates. Angular guards improve navigation but do not replace server authorization. Public customers can browse all trips or search trip-name/resort text and a maximum price on the customer Travel page. The search counts eligible matches and retains at most three ranked candidates without sorting all matches. DELETE, reservations, booking-capacity management, and geographic destination indexing are not implemented in this milestone.

Design documentation: [Enhancement One](docs/ENHANCEMENT_ONE.md), [Enhancement Two](docs/ENHANCEMENT_TWO.md), [Source changes](docs/CHANGED_FILES.md), [Verification](docs/VERIFICATION.md), and [Angular application](app_admin/README.md).

## Local setup

Prerequisites: Node.js/npm, a reachable local MongoDB instance, and Chrome for Angular browser tests. Install the locked dependencies from the application root:

```powershell
npm.cmd ci
```

Use an existing private `.env` when continuing from an earlier version. Do not overwrite a working configuration. For a new local configuration only, copy `.env.example` to `.env`, replace its example JWT_SECRET with a strong random secret, and set the intended database URI. A generator is:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

`.env` is private: never submit or commit secrets, passwords, or tokens. `MONGODB_URI` takes precedence over the legacy `DB_HOST` setting; without either the default is `mongodb://127.0.0.1/travlr`. The application uses existing records and does not migrate or seed data automatically. **Do not run `app_api/models/seed.js`: the original script destructively resets trip data.**

Start Express from the application root:

```powershell
npm.cmd start
```

Open `http://localhost:3000/travel` (not `/travel.html`) for customer browsing/search. In a separate terminal start Angular:

```powershell
cd app_admin
npm.cmd ci
npm.cmd start
```

Open `http://localhost:4200` for the administrator application. The new public search needs only Express and MongoDB; Angular is used for administration. Stop each server with Ctrl+C in its terminal. The customer controller retains the baseline API origin `http://localhost:3000/api/trips`; Angular API configuration is in `app_admin/src/app/services/api-config.ts`, and CORS permits `http://localhost:4200`. Alternate ports/origins require coordinated configuration changes. Use `npm` instead of `npm.cmd` in non-Windows shells; local npm scripts do not require a globally installed Angular CLI.

### Administrator accounts

An already promoted account in the same database remains an administrator; promoting it again is unnecessary. If needed, register a customer through the API and deliberately promote the intended existing account from the application root:

```powershell
npm.cmd run admin:set -- "your-registered-email@example.com"
```

The CLI updates only that account's role and does not seed or delete trips. Log out and log in to the website afterward for a fresh role-bearing JWT. There is no public promotion endpoint and no Angular registration screen.

## REST endpoints

All paths are relative to `http://localhost:3000`.

- `POST /api/register`: public JSON name/email/password; creates a customer and returns `{token}` with 200.
- `POST /api/login`: public email/password; returns `{token}` with 200.
- `GET /api/trips`: public `Trip[]`, including `[]` for an empty collection.
- `GET /api/trips/search`: public validated optional destination/maxPrice strings; returns `{criteria, matchedCount, limit: 3, trips}` with 200.
- `GET /api/trips/:tripCode`: public array for the existing Angular edit workflow; 404 when absent. The literal lowercase GET segment `search` is reserved for the new endpoint.
- `POST /api/trips`: administrator-only complete trip input; returns the created record with 201.
- `PUT /api/trips/:tripCode`: administrator-only complete trip input; returns the updated record with 200, without upsert; 404 when absent.

Protected writes require `Authorization: Bearer <token>`. JWTs contain identity, role, and a one-hour expiry. New passwords require at least eight characters; shorter legacy passwords remain compatible at login. Trip writes whitelist eight required String fields: code, name, length, start, resort, perPerson, image, description. Price remains a positive decimal String; image is a filename without directories or URLs; dates require valid calendar/ISO values, with past course sample dates allowed. Description HTML allows minimal safe formatting. Search re-sanitizes descriptions for customer display without altering stored legacy records.

API errors use a JSON message and field errors where relevant: 400 invalid input, 401 invalid authentication, 403 insufficient role, 404 missing resource/route, 409 duplicate unique details, 413 oversized request body, 500 server/database failure. Request bodies are limited to 32 KB. The customer Travel page renders readable HTML400 validation messages and HTML503 unavailable/timeout messages without internal exception details.

Example public search:

```text
http://localhost:3000/api/trips/search?destination=reef&maxPrice=1200
```

Matching is case-insensitive literal text in trip names/resorts, not a geographical lookup. At an exact budget boundary the trip remains eligible. Empty results are successful responses, not errors. Scores favor exact name/resort matches and budget savings, then lower-price/code/identifier tie-breaks. Explicit legacy `active: false` is excluded; absent active remains eligible, and old sample dates are not removed from search. The algorithm and price rules are documented in [Enhancement Two](docs/ENHANCEMENT_TWO.md).

## Automated checks

From the backend root:

```powershell
npm.cmd test
npm.cmd run test:coverage
```

The Jest/Supertest database suites use guarded disposable `mongodb-memory-server` databases, not the configured course database. A first run may download a test binary. Tests provide fixture-only secrets before app import and verify the temporary database identity before fixture cleanup. The new customer-page suite mocks fetch and restores it after tests; it never connects to a real API/database. Existing test sources and model/auth contracts are preserved.

From `app_admin/`:

```powershell
npm.cmd run build
npm.cmd test -- --watch=false --browsers=ChromeHeadless
```

Angular Karma/Jasmine tests use mocked HTTP and isolated storage. For Linux containers, `CHROME_BIN=/usr/bin/chromium npm run test:ci` uses the existing no-sandbox launcher; ordinary Windows checks use ChromeHeadless. There is no configured automated browser E2E runner. The completed connected-browser smoke check is recorded separately from unit/integration counts in [Verification](docs/VERIFICATION.md).

## Compatibility and security boundaries

The locked Angular 17 and backend dependencies are retained; no framework upgrade or breaking audit fix is part of this enhancement. Angular 17.3's historical Node range is `^18.13.0 || ^20.9.0`. Recorded development results on Node 22/Linux and earlier Node 24/Windows are observed passing runs, not proof of a supported production combination. Angular 17 is also out of current long-term support. Evaluate a compatible runtime/dependency modernization plan before production use; do not blindly run `npm audit fix --force` in this artifact.

Legacy PBKDF2 parameters, browser-stored tokens, and snapshot JWT role claims remain compatibility limits. TLS, rate limiting, stronger password-storage migration, token revocation/lifecycle management, dependency audit remediation, and production security review are future work. The inherited fixed-width customer shell is not a full responsive redesign; original shared template assets/partials remain. Passing tests are not a penetration test or production security certification. Do not expose the development servers as a production service.

## References

- [Princeton Algorithms: Priority queues](https://algs4.cs.princeton.edu/24pq/): heap operations and bounded top-k selection.
- [Angular version compatibility](https://angular.dev/reference/versions): historical and currently supported runtime ranges.
- [Angular route guards](https://angular.dev/guide/routing/route-guards): client navigation versus server access control.
- [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html): least privilege and per-request authorization.
