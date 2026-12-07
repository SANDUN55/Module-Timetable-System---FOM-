# Codebase structure

## Frontend

| Directory | Responsibility |
| --- | --- |
| `src/pages` | Route screens and workflow-specific UI |
| `src/layouts` | Shared public application shell |
| `src/components` | Shared application components, authenticated layout, and calendar detail card |
| `src/components/ui` | Controls, tables, filters, and pagination presentation |
| `src/components/icons` | Identical management icons shared between screens |
| `src/hooks` | React state/lifecycle helpers: authentication, calendar loading, filtering, pagination |
| `src/context` | Authentication context and its provider |
| `src/utils` | Pure role, schedule, date, pagination, and display functions and their tests |
| `src/features/notifications` | Notification screens, components, styles, and API adapter |
| `src/api` | Shared HTTP client and authentication/feedback behavior |
| `tests/browser` | Maintained browser regressions using mocked API calls |

Keep pure helpers independent of pages. Extract shared presentation when markup and behavior match; retain different workflow rules in their owning screens.

`utils/timetable.js` provides date-key/display helpers. `utils/publicClassSchedule.js` handles timetable timezone conversion and live timing. Their date contracts differ. `AuthContext` holds the context object, `AuthProvider` owns authentication lifecycle, and `useAuth` reads it. Authorization continues to use the active role. `useCalendarClasses` scopes its cache by user, active role, draft visibility, and module.

Both calendars offer Month, Week, Day and List views. List displays one week grouped by date using the matching FullCalendar list plugin. `CalendarListContent` shares the module, topic, group, venue and lecturer presentation. Rows open the existing class-details dialog with the same access rules. The selected view and date are saved through the existing calendar-position keys. Calendar height follows its content in every view.

Holiday dates use filled amber circles in month cells and dated week/day headers. `HolidayMarker` shares hover, keyboard-focus, and touch-tap name popups across the public and authenticated calendars and laboratory headers. Popups show every holiday on the date, stay within the viewport, and close on outside interaction, Escape, scrolling, or navigation. Month weekday headings do not represent individual dates and are left unmarked. Holiday markers do not create class events or change calendar drag/drop behavior. Browser coverage is in `tests/browser/calendar-holidays.cjs`.

## Backend

| Directory | Responsibility |
| --- | --- |
| `routes/api.php` | Public/protected boundary and middleware ordering |
| `routes/api/public.php` | Public timetable and login routes |
| `routes/api/timetable.php` | Protected session, timetable, assignment, and laboratory routes |
| `routes/api/administration.php` | Administrative operations and catalogue resources |
| `app/Http/Controllers/Api` | HTTP validation, authorization orchestration, response contracts |
| `app/Http/Middleware` | Account/role checks and laboratory coordination |
| `app/Models` | Academic, account, staff, and laboratory entities/relationships |
| `app/Support` | Shared role/eligibility rules, class validation, public data allowlists |
| `app/Services` | Directory/authentication integrations, laboratory booking/availability, request cleanup |
| `app/Notifications` | Settings, outbox, recipients, templates, delivery jobs, management API |
| `database/migrations` | Historical primary schema changes |
| `database/migrations/labls` | Shared laboratory journal migrations |
| `tests` | Unit/feature regressions and disposable-database concurrency tests |
| `scripts` | Explicit maintenance/check entry points |

`ClassAccess` centralizes class authorization. `ClassValidationRules` retains create/update differences and historical lecturer eligibility. `PublicTimetableData` explicitly allowlists public fields.

Class dates are submitted as `YYYY-MM-DD` and cannot precede today in `config/timetable.php`'s timezone (Asia/Colombo by default), including every grouped session and reschedule. `ClassModel::hasFinished()` identifies conducted classes and classes whose scheduled end has passed, including earlier dates without an end time. These classes are read-only for every role except that authorized users may edit, reschedule, or delete drafts after their planned time has passed. Publication, including bulk publication, still rejects expired drafts until their schedule is corrected. Assignment and completed-module restrictions remain in force. Parent deletion protects finished records, while attendance reporting remains available after a class ends. The frontend mirrors these restrictions in date inputs, calendar moves, lock indicators, and class management controls.

Calendar moves keep their pending position and apply the confirmed class response without reloading the calendar catalogues. A refresh started before a confirmed move cannot replace that result. Drops include their original schedule and venue; stale submissions receive HTTP 409 with the current class. `ClassRescheduleAvailability` checks future times and batch/group, lecturer and legacy-venue conflicts across modules. It locks batch and lecturer rows before individual class rows to serialize competing moves. Different groups may run concurrently when their lecturers and venues are available. Laboratory reservation, active-status and operating-hours checks still run under the existing cross-database coordinator locks before commit. Repeating an unchanged schedule does not add another history entry.

Middleware ordering and transaction boundaries are intentional: notifications capture workflow changes and dispatch after commit; laboratory coordination protects reservations across databases. These integration paths are not duplicate CRUD.

## Contribution rules

1. Preserve API paths, payloads, statuses, response fields, permissions, and UI behavior unless a behavior change is requested.
2. Keep historical migrations and compatibility aliases used by integrations.
3. Run backend checks through `scripts/test-isolated.php`; default framework database settings can point at operational data.
4. Use mocked browser checks for UI workflows.
5. Exclude credentials, dependencies, generated builds, and test artifacts from source control.
