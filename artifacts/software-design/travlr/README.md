# Travlr Getaways — Enhancement One

Travlr Getaways combines an Express/Handlebars customer website, an Angular 17 standalone application, an Express REST API, and Mongoose/MongoDB persistence. This enhancement adds customer/admin authorization, reusable validation and error handling, role-aware navigation, and automated tests while preserving public trip browsing and existing account compatibility.

## Project structure and scope

| Directory | Responsibility |
| --- | --- |
| `app_server/`, `public/` | Customer-facing Handlebars pages and static assets |
| `app_api/` | REST routes, authentication, authorization, validation, and database models |
| `app_admin/` | Angular trip listing, login, and administrator Add/Edit workflows |
| `scripts/set-admin.js` | Deliberate local promotion of one existing account |
| `tests/` | Backend integration and configuration tests |
| `docs/` | Enhancement design, change map, and verification evidence |

Public registration always creates a customer. The API verifies signed JWTs and requires the administrator role for trip creation and updates. Angular guards and conditional buttons improve navigation; they are not the security boundary. DELETE, recommendations/min-heaps, reservations, and availability tracking are outside this enhancement.

See [Enhancement One](docs/ENHANCEMENT_ONE.md) for design decisions, [Angular application documentation](app_admin/README.md) for frontend details, and [Verification](docs/VERIFICATION.md) for results, provenance, and limits.

## Local setup

Prerequisites are Node.js/npm, a running MongoDB instance, and Chrome for ordinary headless Angular tests. Keep the application local and back up existing data before manual write checks. The commands below use Windows PowerShell; use `npm` instead of `npm.cmd` on other shells. npm scripts use the project's installed tools, so a global Angular CLI is not required.

From the enhanced project root:

```powershell
npm.cmd ci
# Only if a private .env does not already exist:
Copy-Item .env.example .env
# Generate a secret, then replace JWT_SECRET's placeholder in .env:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
npm.cmd start
```

Retain an existing private `.env` rather than overwriting it. `JWT_SECRET` must be a nonempty, strong random secret; the example value is not suitable for use. Do not commit or submit `.env`, passwords, tokens, or database credentials. `MONGODB_URI` takes precedence over legacy `DB_HOST`; without either, the database URI is `mongodb://127.0.0.1/travlr`. The example explicitly sets this default URI, so edit it if another database is intended.

The application uses existing database records. **Do not run `app_api/models/seed.js` for this enhancement: it is destructive.** A new empty database may return an empty trip listing; the application does not automatically seed it.

In a second terminal, from the project root:

```powershell
cd app_admin
npm.cmd ci
npm.cmd start
```

Open the customer page at `http://localhost:3000/travel` and Angular at `http://localhost:4200`. The backend defaults to port 3000, and the frontend defaults to port 4200. Stop each server with Ctrl+C. The frontend API address is configured in `app_admin/src/app/services/api-config.ts`; backend CORS currently permits `http://localhost:4200`.

### Administrator access

Use an existing registered account, or create a customer through `POST /api/register` with JSON `name`, `email`, and `password` fields. There is no Angular registration route. With MongoDB running, deliberately promote the intended existing account from the project root:

```powershell
npm.cmd run admin:set -- "your-registered-email@example.com"
```

The CLI updates only that account's role, does not create an account, and does not seed or delete trips. Log in again afterward to receive a new JWT containing the administrator role. There is no public promotion endpoint.

## API contract

All paths below are relative to `http://localhost:3000`. Protected writes require `Authorization: Bearer <token>` and a JSON request body.

| Endpoint | Access and response |
| --- | --- |
| `POST /api/register` | Public; `name`, `email`, `password`; always creates a customer and returns `{token}` with 200 |
| `POST /api/login` | Public; `email`, `password`; returns `{token}` with 200 |
| `GET /api/trips` | Public; returns `Trip[]` with 200, including `[]` for an empty collection |
| `GET /api/trips/:tripCode` | Public; preserves an array response for the Angular edit workflow; 404 if absent |
| `POST /api/trips` | Administrator; validated complete trip; returns the created record with 201 |
| `PUT /api/trips/:tripCode` | Administrator; validated complete trip; returns the updated record with 200; 404 if absent, without upsert |

JWTs contain identity, role, and a one-hour expiration. New registrations require passwords of at least eight characters; existing shorter passwords remain compatible at login.

Trip writes accept only `code`, `name`, `length`, `start`, `resort`, `perPerson`, `image`, and `description`. All eight are required strings. Codes use 1–32 letters, digits, hyphens, or underscores and begin with a letter or digit. `perPerson` remains a positive decimal string with at most seven integer digits and two decimal places. Start dates must be valid calendar dates or supported ISO timestamps; past dates remain allowed. Images are simple jpg/jpeg/png/gif/webp filenames without paths or URLs. Required fields have length limits. Description HTML permits basic paragraphs, emphasis, and lists while removing scripts, events, and unsafe attributes.

API errors contain a JSON `message` and, where relevant, field `errors`: 400 invalid input, 401 invalid authentication, 403 insufficient role, 404 missing resource/route, 409 duplicate unique details, 413 oversized body, and 500 unexpected server/database failure. Request bodies are limited to 32 KB. Customer-page errors retain their HTML contract.

## Automated verification

From the project root:

```powershell
npm.cmd test
npm.cmd run test:coverage
```

Backend Jest/Supertest tests use a disposable `mongodb-memory-server` database, not the configured local `travlr` database. Fixtures supply test-only secrets and check the temporary database identity before destructive cleanup. The first run may download a MongoDB binary. The scripts enable Node's experimental VM modules for the existing MongoDB driver; the warning is not a production assurance.

From `app_admin/`:

```powershell
npm.cmd run build
npm.cmd test -- --watch=false --browsers=ChromeHeadless
```

Angular Karma/Jasmine tests use the HTTP testing backend and isolated storage, not a live API/database. `npm.cmd test` starts watch mode. For Linux containers only, an available Chromium binary can be selected with `CHROME_BIN=/usr/bin/chromium npm run test:ci`; that script uses a no-sandbox launcher and is not the normal Windows command. No end-to-end test suite is configured.

The November 15, 2026 Windows evidence reports 125 backend tests passing across two suites, 82 Angular tests passing, and a completed Angular build, using Node v24.20.0, npm 11.19.0, and ChromeHeadless 157.0.0.0 with Windows 10 reported by the runner. Manual browser/Postman guide checks were also reported as successfully completed by the project owner that day. See [Verification](docs/VERIFICATION.md) for precise evidence provenance, warnings, and limits.

## Compatibility and security limitations

**Node 24 is outside Angular 17's supported Node range.** Observed passing tests/builds do not make that environment supported for production. The existing dependency baseline is retained; no upgrade or broad/breaking audit fix is part of this enhancement. Dependency audit findings remain, and test success does not resolve them. Use a supported runtime/dependency combination only after evaluating compatibility across the complete application.

Existing PBKDF2 parameters are retained for account compatibility, with constant-time comparison. The 1,000-iteration count is legacy behavior, not modern password hardening. Browser-stored tokens remain exposed to browser-side compromise, and JWT role claims are snapshots until expiry rather than immediate revocation. TLS, rate limiting, token revocation/lifecycle design, stronger password storage and migration, dependency modernization, and production security review remain future work. Do not expose this development server publicly as a production service.

## Design references

- [Angular route guards](https://angular.dev/guide/routing/route-guards): browser navigation protection does not replace server authorization.
- [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html): least privilege, deny-by-default behavior, and per-request permission checks.
