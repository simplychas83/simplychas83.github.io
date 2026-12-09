# Enhancement One — Software Design and Engineering

## Baseline and scope

This enhancement extends the CS465 Travlr Getaways MEAN-stack application without replacing its Express/Handlebars customer website, Angular standalone frontend, REST API, or MongoDB data model. It separates authentication from authorization, adds reusable middleware and validation, protects administrator navigation, improves error handling, and adds automated verification. The original source is preserved separately in the submission package.

Public trip browsing remains available. Public registration creates customers only; trip POST and PUT require an administrator. Recommendations/min-heaps, reservations, availability tracking, and DELETE are outside this enhancement.

## Implementation map

| Area | Design and behavior |
| --- | --- |
| `app_api/models/user.js` | Customer/admin role, compatible password verification with constant-time comparison, and HS256 JWTs containing identity, role, and a one-hour expiration |
| `app_api/controllers/authentication.js`, `validation/authentication.js` | Validate credentials/registration and select accepted fields; public input cannot assign administrator roles, hashes, salts, or IDs |
| `app_api/middleware/authentication.js` | Verify exact Bearer formatting, signature, algorithm, and expiration; expose reusable `requireRole(...)` checks |
| `app_api/routes/index.js` | Place authentication and administrator authorization before trip POST/PUT; retain public GET routes |
| `app_api/validation/trips.js` | Whitelist the eight original trip fields, validate complete writes, and sanitize description HTML |
| `app_api/middleware/errors.js` | Forward rejected async operations under Express 4 and provide consistent API JSON errors without disclosing stacks or connection details |
| Angular `services/authentication.service.ts` | Decode claims safely for display/navigation, check expiration, and provide `isAdmin()`; browser decoding is not signature verification |
| Angular `utils/admin.guard.ts`, `app.routes.ts`, listing/card templates | Protect Add/Edit navigation and action visibility; show login or forbidden routes as appropriate |
| Angular `utils/jwt.interceptor.ts`, `services/api-config.ts` | Centralize the API location and restrict token attachment to that API origin/path, excluding login/registration |
| Angular forms and shared utilities | Handle actual Observable results, show returned errors, prevent duplicate submissions, share validation, and retain date-picker conversion |
| `scripts/set-admin.js` | Promote one existing account through a deliberate local operation, without a public promotion endpoint or account upsert |

The security boundary is the API: a direct request cannot bypass administrator checks merely by altering frontend guards, buttons, or stored claims. Input whitelisting prevents request bodies from being passed directly into database writes. Negative authorization tests also compare database snapshots to check that rejected writes leave data unchanged.

## Compatibility decisions

- **Existing data and pages:** Public GET responses, original images/templates, and the customer website remain. `GET /api/trips` returns an empty array with 200 for an empty collection. The single-trip lookup retains an array for the existing Angular edit workflow, but a missing trip now returns 404.
- **Trip values:** All eight original fields remain required for writes. `perPerson` stays a positive decimal string; valid past dates remain allowed. Image values are simple filenames, and description markup is limited to basic paragraphs, emphasis, and lists. The Angular edit form disables code changes to preserve its route identifier, although the validated API can accept a deliberate code change in a full PUT body.
- **Accounts:** Public registration requires an eight-character minimum password, but existing shorter passwords remain compatible at login. The original PBKDF2 parameters are preserved; that is compatibility, not modern password hardening. Missing or unknown account roles do not create administrator claims, and old roleless tokens do not gain write access.
- **Promotion and token lifecycle:** `npm run admin:set -- "registered@example.com"` updates only a matching existing account. It neither registers users nor seeds/deletes trips. A fresh login is required to obtain the new role claim; issued JWTs remain snapshots until expiry.
- **Database configuration:** `MONGODB_URI` takes precedence, with legacy `DB_HOST` fallback and a default of `mongodb://127.0.0.1/travlr`. The application does not automatically seed data. The preserved `app_api/models/seed.js` is destructive and is not an enhancement setup step.

See the [project README](../README.md) for environment setup, commands, and endpoint/status contracts, and the [Angular README](../app_admin/README.md) for frontend components and routes.

## Verification approach and results

Backend Jest/Supertest tests run against a disposable MongoDB instance provided by `mongodb-memory-server`. Fixtures set `NODE_ENV=test`, test-only signing/configuration values, and an isolated connection. Before destructive cleanup, the suite checks the expected temporary database identity. It exercises authentication/authorization, input validation, response contracts, configuration, and rejected-write persistence checks without connecting to the real local `travlr` database. The first run may require a MongoDB binary download.

Angular Karma/Jasmine tests cover components, authentication/trip services, guards, the interceptor, form utilities, and model/storage behavior. They use Angular's HTTP testing backend and isolated storage rather than a live Express/MongoDB service. A completed build checks compilation and bundling, not production security. No end-to-end suite is configured.

The November 15, 2026 Windows evidence reports **125 passing backend tests across two suites**, **82 passing Angular tests**, and a **completed Angular build**, with Node v24.20.0, npm 11.19.0, and ChromeHeadless 157.0.0.0 (Windows 10 reported by the runner). The project owner also confirmed personally completing all manual browser/Postman guide steps successfully on that date.

[Verification](VERIFICATION.md) records the precise evidence provenance, warnings, manual-check scope, and limits. Reproduction commands are in the project and Angular READMEs; automated fixtures do not replace manual connected checks, and neither establishes a comprehensive end-to-end or penetration-testing claim.

## Security limitations and trade-offs

**Node 24 is outside Angular 17's supported Node range.** An observed successful build/test run does not turn that runtime into a supported production environment. The dependency baseline is retained, with no upgrade or broad/breaking audit fix in this enhancement. Dependency audit findings remain unresolved; exact evidence and scope belong in the verification record rather than a stale vulnerability count.

Password compatibility retains PBKDF2 at 1,000 iterations, a legacy work factor. Tokens remain in browser storage, and JWT role snapshots do not provide immediate revocation. TLS, rate limiting, stronger password storage and migration, token lifecycle/revocation design, dependency modernization, and a production security review remain future work. Keep this development application local instead of exposing it publicly.

The sanitizer is pinned to CommonJS-compatible `sanitize-html` 2.17.0. Backend test scripts enable Node's experimental VM modules for the existing MongoDB driver's Jest compatibility. The container-specific Angular test script uses a no-sandbox Chrome launcher; ordinary Windows headless tests do not require it. These tooling choices and passing tests do not eliminate warnings, audit findings, or deployment risks.

## Design references and source map

- [Angular route guards](https://angular.dev/guide/routing/route-guards): guards improve navigation; authorization must be enforced by the server.
- [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html): least privilege, deny-by-default behavior, and per-request permission checks.

See [CHANGED_FILES.md](CHANGED_FILES.md) for the original-versus-enhanced source map.
