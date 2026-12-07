# Dean and faculty teaching-hours access

## Existing implementation inspected

The application uses Laravel 11, Sanctum, and the existing Spatie role and permission tables. The user model deliberately combines its legacy `users.role_id` with the `model_has_roles` pivot. Requests select one active role through their Sanctum token; additional assigned roles do not silently elevate that role's session. These contracts are retained.

The database has Super Admin, System Admin, Manager, Module Chair, Timetable Manager, Lecturer, Batch Representative, and Viewer definitions. Manager is the existing Dean identity. Role Manager and Dean spellings are recognized as aliases; existing role names and database identifiers are retained. Module Chair and convenor spelling variants keep their existing meaning. Canonical constants in the existing policy describe role meanings, rather than requiring database identifiers to match them.

Before this change, Manager had no operational routes, System Admin could manage accounts and staff, and notification administration admitted both administrator roles when they had `notifications.manage`. The staff list doubled as an academic selector, exposing more information than those workflows required.

Teaching hours already separated held, not held, pending, disputed, and upcoming minutes. The database has representative attendance reports; a `published` or `conducted` status alone is insufficient evidence that teaching took place. There was no manual/DDES hours table or degree-programme catalogue to reuse.

## Authorization

| Feature | Super Admin | Dean | System Admin |
| --- | --- | --- | --- |
| Accounts, roles, Dean assignment | Full | No | No |
| General staff management | Full | No | No |
| Mail and notification administration | Full | No | No |
| Batches, phases, strands | Full | Full | Existing academic access |
| Batch-module assignments and convenors | Full | Full | Existing academic access |
| Timetables, academic lookup data | Full | Read | Existing academic access |
| Classes and holidays | Full | Read only | Existing academic access |
| Faculty teaching hours and exports | Full | Read/export | Retained |
| Manual teaching records | Full | Read in reporting | No new write access |

Permission grants use the existing Spatie tables and established hyphenated resource names, such as `batch-modules.manage` and `lecturer-hours.export`. Sensitive capabilities are also restricted to the active Super Admin role; stale or direct grants cannot restore System Admin access. Other academic roles keep their existing record scopes.

`GET /api/staff-options` supplies academic selectors with staff names, departments, and role eligibility. It does not expose authentication details, contact information, or general staff-management operations. Automated workflow notifications remain independent of permission to administer notification settings.

## Dean assignment

Dean is selectable in **User management → Add external user / assign roles**, and in an existing user's **Edit roles** dialog. Select the staff member, enter the external username/email, keep University / LDAP sign-in, and select Dean. The existing onboarding endpoint creates the external account and assigns Dean together in one transaction; no directory password is collected or saved. Existing users can receive or relinquish Dean through role editing. Only Super Admin can perform these operations.

The dedicated `/api/dean` endpoints also list, assign, replace, and remove the Dean. Assignment selects an active account linked to an active staff member. Explicit replacement and removal through this endpoint require the current Dean's user ID, so stale screens cannot overwrite a changed assignment. The Dean management page remains available for atomic replacement.

The central assignment service locks the existing Dean role row inside a database transaction, including when no user currently has that role. Concurrent requests serialize on that row. Both legacy primary roles and pivot roles count; disabled Dean accounts continue to occupy the position. A replacement removes the previous Dean role and assigns the new one atomically, preserving other roles and accounts. User Management routes Dean role changes through that same service, so direct API requests cannot bypass its checks. Unmediated model role changes remain blocked. A rejected second assignment rolls back creation of a new external account. Existing Dean assignments are preserved during upgrades.

## Teaching-hours rules

The reporting service reuses the established attendance rule: the session must have ended and all available representative reports must agree that it was held. Missing reports remain pending, disagreements remain disputed, and unanimous negative reports remain not held. Upcoming, cancelled, postponed, and deleted sessions do not contribute completed hours. Rescheduling updates the current session record; history rows are never counted as additional sessions.

Durations are integer minutes derived from end time minus start time. Each assigned lecturer receives the full session duration, matching the existing allocation rule. Faculty totals therefore represent lecturer teaching time; a two-hour session with two lecturers contributes four lecturer-hours. Unique class counts are also reported separately. Display rounding never changes stored minutes.

Dashboard and reports use the same service and filters, including lecturer, department, batch, phase, strand, module, academic year, programme, search, and date range. Phase/strand derive from module relationships and academic year derives from batch data. Timetabled entries are labelled MBBS because no programme field exists in the current timetable schema. Manual entries retain their explicitly entered programme, such as DDES. No historical programme or attendance data is invented.

Super Admin can record manual completed sessions with explicit confirmation, lecturer, programme, topic, date, and start/end time, plus optional batch/module links. Dean can include these records in reports. Manual entries should describe teaching outside the timetable; the form explicitly requires confirming the session is not already recorded there. Entries cannot prove attendance automatically or infer undocumented legacy DDES records.

Exports use real PDF and XLSX formats through Dompdf and OpenSpout. Text is escaped, spreadsheet strings remain strings, and reporting filters and totals match the dashboard.

All PDF exports (faculty summary, individual lecturer and combined programme reports) share an A4 landscape layout with the faculty crest, university/faculty header, system maroon and gold colours, reporting dates, applied filters, summary figures and page numbers. Numeric totals are right aligned; long tables repeat column headings and keep rows together. Wide programme breakdowns are divided into readable groups of up to four programmes. `TIMETABLE_UNIVERSITY_NAME` and `TIMETABLE_FACULTY_NAME` configure the institution labels. The crest is bundled locally so PDF generation needs no external image service or PHP GD extension.

XLSX session rows stream from chunked queries and include results beyond the dashboard's paginated window. PDF reports are limited to 2,000 completed lecturer-session rows; larger selections return a validation message directing the operator to XLSX or a narrower period. Export files are stored privately and deleted after sending.

## Implementation map

| Area | New files | Main existing files updated |
| --- | --- | --- |
| Capabilities and Dean | `app/Support/AcademicPermissions.php`, `app/Services/DeanAssignment.php`, `app/Http/Middleware/PermissionMiddleware.php`, `app/Http/Controllers/Api/DeanController.php`, academic-permissions migration | `User.php`, `RolePolicy.php`, `ClassAccess.php`, `UserController.php`, academic controllers, API route files, notification authorization, `bootstrap/app.php`, role seeder, `routes/console.php` |
| Reporting and DDES | `app/Services/TeachingHoursReport.php`, `app/Services/TeachingHoursExport.php`, `app/Models/ManualTeachingHour.php`, manual-hours controller/migration, `resources/views/reports/teaching-hours.blade.php` | `LecturerHoursController.php`, `config/timetable.php`, Composer manifests |
| Frontend | `pages/DeanManagement.jsx`, `pages/Phases.jsx`, `components/FacultyTeachingHours.jsx`, `components/ManualTeachingHours.jsx`, accompanying styles and teaching-hours helpers/tests | Auth context/provider and role helpers, protected routes, dashboard, sidebar/layout, account management, batch/module/strand pages and academic staff selectors |
| Validation | `DeanAccessTest.php`, `DeanConcurrencyTest.php`, `TeachingHoursReportingTest.php`, Dean worker, `tests/browser/dean-rbac.cjs` | Existing account/role/notification/lab tests, browser mocks, `scripts/test-isolated.php`, frontend test command |

Backend paths in this table are relative to `mts-api`; frontend paths are relative to `mts-frontend/src` unless marked as browser tests. Existing CRUD controllers and UI components remain responsible for academic validation, notifications, and workflows.

| API | Purpose |
| --- | --- |
| `GET /api/dean` | Current Dean, including a disabled account |
| `POST /api/dean` | Assign using `user_id`; rejects an occupied Dean position |
| `POST /api/users/assign-staff` | Existing external/local staff onboarding; Dean selection uses the central assignment service atomically |
| `PATCH /api/users/{id}/roles` | Existing role editor; Super can add/remove Dean through the same single-Dean checks |
| `PUT /api/dean` | Replace using `user_id` and `current_user_id` atomically |
| `DELETE /api/dean` | Remove using `current_user_id` |
| `GET /api/staff-options` | Paginated, minimal staff selector with academic eligibility |
| `GET /api/lecturer-hours` | Existing response retained; adds `view=faculty`, reporting filters and pagination |
| `GET /api/lecturer-hours/options` | Scoped lecturer/academic filter choices |
| `GET /api/lecturer-hours/export` | `format=pdf\|xlsx`, `report=summary\|individual`; individual requires `lecturer_id` |
| `GET/POST /api/manual-teaching-hours` | Read manual records / create a confirmed completed record |
| `PATCH/DELETE /api/manual-teaching-hours/{id}` | Update / soft-delete manual records; Super Admin only |

## Upgrade and validation

New migrations add academic capability grants and a manual teaching-hours table. Existing accounts, role identifiers, passwords, attendance, and timetable records are preserved. The permission update is repeatable and clears Spatie's cache. It does not select or create a privileged account automatically.

The supplied database had no Super Admin assignment when inspected; the account to promote must be chosen explicitly by the operator. From `mts-api`, run `php artisan users:grant-super-admin "chosen_username"`, then `php artisan migrate --force`. The operator command requires an existing active account, rejects representatives, and preserves its password, identity, and existing roles. Repeating it is safe. It does not run automatically. Existing accounts can retain System Admin alongside Super Admin and select the appropriate active role at login.

Run backend checks with `php scripts/test-isolated.php --compact`. The runner copies schema, role definitions, and the migration ledger into a disposable database, applies pending migrations there, and removes it afterward. It never copies operational users or timetable rows. Mail is captured by the in-memory test transport. Frontend checks are `npm test`, `npm run lint`, `npm run build`, and the maintained browser suite.

The two new migrations were applied to the local database on 4 November 2026. Access-control definitions before migration are preserved in `.tmp/rbac-permissions-before-20261104.json`. Existing accounts and Dean assignments were left unchanged. At the operator's request, a new local `superadmin` account was created with the explicitly supplied email address. Login and access to users, notification settings, and reporting options were verified, and the verification session was revoked. No external Dean account was fabricated; it can be added through User Management with the actual staff member and university username.

Final focused checks include 55 backend role/account/reporting tests (545 assertions), four laboratory regressions (90 assertions), 51 frontend unit tests, and the maintained browser scripts. Eight focused reporting/notification regressions also passed (94 assertions, overlapping the reporting tests). The 55-test run includes external Dean onboarding, rejected second-account rollback, role editing, academic permissions, and a real two-process race between the User Management assignment path and dedicated Dean assignment. Frontend lint passes with existing warnings. The reporting tests inspect real PDF/XLSX output, spreadsheet text safety, dashboard/export filter parity, manual-hour restrictions, and exports exceeding 100 sessions. Browser checks cover manual-form confirmation, server validation failures, retries, successful saves, programme-filter refresh, and selecting Dean while creating an external staff login without a directory password.

Earlier broad runs were started before implementation and fixture changes finished and reported failures. Every reported affected role/reporting/staff-selector failure was covered by subsequent passing focused checks; laboratory permission fixtures were also corrected and the affected lab scenarios passed. A final complete broad run was not repeated after those fixes. Logs for the final focused runs are in `.tmp/dean-final-regression.log` and `.tmp/dean-lab-regression.log`.

The dependency audit reported existing Laravel/Symfony advisories. The new export packages have no reported advisories; upgrading the existing framework is separate from this access-control change.
