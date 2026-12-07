# Module Timetable System

MTS contains a Laravel API (`mts-api`) and a React/Vite frontend (`mts-frontend`). Existing MySQL connections supply timetable data, the staff directory, and shared laboratory reservations.

## Run locally

Use the existing `mts-api/.env` and start the configured MySQL server. Run these commands in separate terminals:

```powershell
cd mts-api
php artisan serve --host=127.0.0.1 --port=8000
```

```powershell
cd mts-frontend
npm run dev
```

The frontend uses `http://localhost:5173`; the API uses `http://127.0.0.1:8000/api`. For a new checkout, install locked dependencies with `composer install` in `mts-api` and `npm ci` in `mts-frontend`.

To check the app on a phone on the same local network, set `VITE_API_BASE_URL=/api` in the ignored `mts-frontend/.env.development.local` file and start the frontend with `npm run dev -- --host 0.0.0.0`. Keep the API running on `127.0.0.1:8000`; Vite proxies `/api` requests to it. Open `http://<computer-LAN-IP>:5173` on the phone. Windows Firewall must allow Node.js on that network. The computer and development servers must remain running. This is a local development preview.

Background services have separate entry points. The scheduler performs request expiry, laboratory recovery, notification recovery, and automatic Google public holiday sync. The notification worker delivers eligible queued emails using the saved notification settings:

```powershell
cd mts-api
php artisan schedule:work
```

```powershell
cd mts-api
php artisan queue:work database --queue=notifications --sleep=3 --tries=3 --timeout=45
```

## Checks

```powershell
powershell -ExecutionPolicy Bypass -File scripts/check-project.ps1
```

Add `-Browser` to include browser regressions. Backend checks use disposable databases with schema and access-control definitions, without operational user or timetable rows. Mail uses the in-memory test transport. The configured MySQL account needs permission to create temporary databases.

Individual frontend checks are `npm test`, `npm run lint`, `npm run build`, and `npm run test:browser`. Backend checks are `composer test` or, for a selection, `php scripts/test-isolated.php --filter=NotificationSystemTest`.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Automatic Google public holiday sync](docs/HOLIDAY_SYNC.md)
- [Refactor review and preserved contracts](docs/REFACTOR_REVIEW.md)
- [Authentication and accounts](AUTHENTICATION_USER_MANAGEMENT.md)
- [Active roles](mts-api/docs/ACTIVE_ROLE_SWITCHING.md)
- [Dean permissions and faculty teaching reports](docs/DEAN_RBAC.md)
- [Laboratory booking](mts-api/docs/LAB_BOOKING.md)
- [Email notifications](mts-api/docs/NOTIFICATIONS.md)
- [Department colors](docs/DEPARTMENT_COLORS.md)
- [Staff directory](mts-api/STAFF_DIRECTORY.md)

Database exports and demo account credentials are excluded from Git for privacy. `.tmp` holds local diagnostics and the pre-refactor source snapshot. Browser output goes to `mts-frontend/test-results`. Neither directory is application source.
