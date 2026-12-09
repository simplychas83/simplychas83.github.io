# Travlr Angular Application

Angular 17 standalone frontend for public trip browsing, sign-in, customer-owned reservations, and administrator trip/capacity management. It communicates with the Express API; it does not connect directly to MongoDB. For configuration and the separate disposable reservation demo, see the [project README](../README.md). Design decisions are documented in [Enhancement One](../docs/ENHANCEMENT_ONE.md) and [Enhancement Three](../docs/ENHANCEMENT_THREE.md); results are in [Verification](../docs/VERIFICATION.md).

## Local development

Start MongoDB and the Express backend as described in the project README. Then, from this `app_admin/` directory:

```powershell
npm.cmd ci
npm.cmd start
```

Open `http://localhost:4200`; source changes trigger development reloads. Stop the server with Ctrl+C. These PowerShell examples use `npm.cmd`; other shells can use `npm`. The scripts invoke the locally installed Angular CLI, so a global `ng` installation is unnecessary.

`src/app/services/api-config.ts` defines the injectable `API_BASE_URL`, defaulting to `http://localhost:3000/api`. `TripDataService` and the JWT interceptor share this setting. Backend CORS currently allows `http://localhost:4200`; changing the frontend origin or API location requires corresponding backend configuration review. Never place `JWT_SECRET` or database credentials in frontend source or browser storage.

## Architecture

`src/main.ts` bootstraps the standalone `AppComponent`. `app.config.ts` supplies routing, `HttpClient`, and the JWT interceptor; `app.routes.ts` defines navigation.

| Component or module | Responsibility |
| --- | --- |
| `app.component`, `navbar/` | Application shell and sign-in/sign-out navigation |
| `trip-listing/`, `trip-card/` | Fetch and display public trips; show administrator actions when appropriate |
| `login/` | Submit credentials, handle the actual Observable result, and display errors |
| `add-trip/`, `edit-trip/` | Reactive forms, validation, loading/saving states, and API error feedback |
| `forbidden/` | Explain denial of an administrator-only route |
| `services/trip-data.service.ts` | Typed Observable requests for login, registration, and trip GET/POST/PUT |
| `services/authentication.service.ts` | Token storage, logout, safe display-claim decoding, expiry checks, and role state |
| `utils/admin.guard.ts` | Redirect anonymous users to login and nonadministrators to the forbidden page |
| `utils/jwt.interceptor.ts` | Attach a valid Bearer token only to the configured API origin/path, excluding login/registration |
| `utils/trip-form.ts`, `utils/api-error.ts` | Shared trip form/date conversion and readable API errors |
| `reservations/`, `utils/reservation-form.ts` | Public auth shell, own history, strict traveler input, booking/cancellation, and transient retry UUIDs |
| `availability/` | Administrator aggregate report, consistency warnings, and deliberate capacity changes |
| `services/reservation-data.service.ts`, `models/reservation.ts` | Typed availability/reservation HTTP contracts using the shared API origin/interceptor |
| `models/`, `storage.ts` | API types and injectable browser storage for runtime use/test isolation |

### Routes

| Route | Behavior |
| --- | --- |
| `/` | Public trip listing |
| `/login` | Sign-in form |
| `/add-trip` | Administrator-only Add form |
| `/edit-trip` | Administrator-only Edit form for the selected trip |
| `/reservations` | Public sign-in/customer-registration shell; authenticated own booking/history/cancellation |
| `/availability` | Administrator-only aggregate report and capacity management |
| `/forbidden` | Authorization-denial explanation |
| Unknown route | Redirect to the listing |

The guard preserves a requested URL when redirecting an anonymous user to login. Edit selection retains the saved `tripCode` browser-storage workflow: choose Edit on a trip card before opening the edit form. The form reads the first item of the single-trip API array, converts the saved start date for the date picker, and disables code editing to preserve the PUT identifier.

There is no separate registration route, DELETE workflow, or configured end-to-end suite. The Reservations page includes customer registration using the existing API/service; administrator promotion remains a deliberate backend CLI operation followed by a fresh login. Optional validated tripId query preselection connects the customer Travel page to the portal. Full/unconfigured/inconsistent trips cannot be selected for booking. Availability is a snapshot; the server transaction is authoritative. Retry UUIDs live only in component memory and do not survive reload/navigation. Reservation history uses fixed 20-row bounded offset pages.

Multi-document reservation writes need a transaction-capable MongoDB deployment. The project provides an explicitly started disposable replica-set demo without converting the normal course database. A safe503 explains unsupported topology; no inconsistent standalone fallback is used.

## API and authorization boundaries

Public trip reads return arrays, including the single-trip lookup. Trip creation and updates submit all eight original fields: `code`, `name`, `length`, `start`, `resort`, `perPerson`, `image`, and `description`. Prices remain strings, valid past dates remain allowed, and the server validates and sanitizes writes. See the project README for full endpoint/status contracts.

The application stores `travlr-token` through the browser-storage abstraction. Browser decoding is for navigation/display only and does **not** verify the JWT signature. Users can alter browser state; the API independently verifies signature and expiry and requires the administrator role for every protected write. A hidden button or guard is not authorization. Role changes require a new token, and stored tokens/role snapshots remain a security limitation.

## Build and tests

From this directory:

```powershell
npm.cmd run build
npm.cmd test -- --watch=false --browsers=ChromeHeadless
```

The build defaults to the production configuration and writes under `dist/travlr-admin/`. `npm.cmd run watch` runs a development build in watch mode; `npm.cmd test` runs Karma/Jasmine in watch mode. Chrome must be installed for the ordinary headless command; set `CHROME_BIN` to its executable if automatic detection fails.

For Linux containers with Chromium available:

```bash
CHROME_BIN=/usr/bin/chromium npm run test:ci
```

`test:ci` uses `ChromeHeadlessNoSandbox` for container compatibility, not as a Windows or production recommendation. Tests cover components, services, guards, the interceptor, form utilities, and model/storage behavior. HTTP tests use Angular's testing backend and isolated storage; they are not live API/database checks. No e2e runner or e2e command is configured.

The November 15, 2026 Windows evidence records 82 passing Angular tests and a completed build on Node v24.20.0/npm 11.19.0 with ChromeHeadless 157.0.0.0 (Windows 10 reported). **Node 24 is outside Angular 17's supported range; passing results do not establish supported production compatibility.** See [Verification](../docs/VERIFICATION.md) for evidence provenance, reported manual checks, warnings, and limits. Dependencies were not upgraded; audit findings and the broader security limitations in the project README remain unresolved.
