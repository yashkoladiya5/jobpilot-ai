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
dart analyze lib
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

Tests use the Node test runner with `ts-node`; no database is required for the
unit suites. The API expects a running Postgres instance (see
`backend/docker-compose.yml`) for `npm run dev`.
