# Jobpilot AI

An AI-powered job application helper application consisting of:
- **`flutter_app`**: A Flutter mobile client application utilizing the BLoC pattern for state management.
- **`backend`**: A Node.js backend built with TypeScript, Express, and Prisma ORM.
- **`docs`**: Project architecture, API references, and state documentation.

## Development

### Flutter app

```bash
cd flutter_app
flutter pub get
dart analyze
flutter test
flutter run --dart-define=API_BASE_URL=http://localhost:3000/api
```

`API_BASE_URL` overrides the emulator defaults; release builds should always
set it so the app never points at a developer machine.

### Backend

```bash
cd backend
npm install
npm run prisma:generate
npm run typecheck
npm test
npm run dev
```

For deployments against an existing database, apply pending migrations with
`npm run prisma:deploy` (`prisma migrate deploy`) — the Docker image only
generates the client and never migrates, so migrations must be run explicitly
before the first request hits a fresh database.

Tests use the Node test runner with `ts-node`; no database is required for the
unit suites. The API expects a running Postgres instance (see
`backend/docker-compose.yml`) for `npm run dev`.

#### Backend environment variables

All variables are optional in development; defaults live in
`backend/src/config/index.ts`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port the API listens on. |
| `DATABASE_URL` | local Postgres URL | Prisma connection string. |
| `JWT_SECRET` | built-in dev secret | Token signing key — must be set in production. |
| `JWT_EXPIRES_IN` | `30d` | Token lifetime (any `jsonwebtoken` duration). |
| `CORS_ORIGIN` | `*` | Comma-separated list of allowed origins. |
| `API_PREFIX` | `/api` | Route prefix for all API endpoints. |
| `UPLOAD_DIR` | `./uploads` | Directory for uploaded resumes. |
| `MAX_FILE_SIZE` | `5242880` (5 MB) | Per-file upload cap in bytes. |
| `RESUME_STORAGE_LIMIT_MB` | `50` | Per-user total resume storage cap. |
| `JSON_BODY_LIMIT_MB` | `10` | JSON/urlencoded request body cap in MB. |
| `ENABLE_RATE_LIMITING` | `true` | Set to `false` to disable rate limits (tests/benchmarks only). |
| `ADMIN_USER_IDS` | empty | Comma-separated user ids allowed on `/auth/admin` routes. |
| `GEMINI_API_KEY` | empty | Google Gemini key for AI features; without it AI endpoints fail gracefully. |
| `GEMINI_MODEL` | `gemini-2.0-flash` | Gemini model id used by every AI service. |
| `GEMINI_MAX_INPUT_WORDS` | `4000` | Word budget applied to pasted resumes/job descriptions. |
| `GEMINI_TIMEOUT_MS` | `30000` | Per-request timeout for a Gemini call. |
| `GEMINI_MAX_RETRIES` | `2` | Retries for transient Gemini failures only. |

## Testing

Both suites run offline — no database, device, or network access is required.

- **Backend** (`cd backend && npm test`): Node test runner with `ts-node`.
  Covers utility helpers, Zod validators, Express middleware (auth, validation,
  error mapping, rate limiting), AI prompt/schema normalization, envelope
  formatting, and a schema↔migration sync guard that fails when a Prisma model
  has no matching migration table.
- **Flutter** (`cd flutter_app && dart analyze && flutter test`): BLoC tests
  (auth, jobs, resumes, dashboard, analytics, interview, cover letter, career
  insights, AI match/analysis), widget tests (cards, chips, filter sheet,
  kanban board, loading overlay), Dio interceptor tests (auth headers, retry
  policy, error mapping), repository behaviour (TTL cache, in-flight dedup,
  session persistence), and remote data source payload/endpoint tests backed
  by an in-memory fake client (`test/support/fake_dio_client.dart`).

CI (`.github/workflows/ci.yml`) runs `tsc --noEmit` + backend tests and
whole-project `dart analyze` + Flutter tests on every push and pull request.
