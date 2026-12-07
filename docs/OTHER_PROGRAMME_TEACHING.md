# Other degree programme teaching

This is an integrated module in the existing Laravel 11 / React MTS installation. It uses the existing database, Sanctum sessions, selected account role, Spatie permission tables, staff identities, activity types, notification settings, database mail queue, and PDF/Excel libraries. No new authentication provider, database, lecturer identity or runtime package was added.

## Installation

From `mts-api`, run `php artisan migrate`. The additive migration is `2026_11_09_100000_create_other_programme_teaching.php`. It creates seven new tables and installs initial MBBS/DDES programme identities and additive permissions. MBBS classes are neither moved nor copied. The MBBS programme is reserved for the existing timetable; it cannot receive manual programme sessions.

The migration invokes the idempotent `OtherProgrammesSeeder`. On an already migrated installation, `php artisan db:seed --class=OtherProgrammesSeeder` can restore missing initial programme definitions and new permission grants. It does not reset user passwords, roles, existing programmes, email preferences or teaching records. The existing broad notification seeder is deliberately not invoked by this feature.

Build the frontend using `npm run build` in `mts-frontend`. Restart long-running PHP/queue workers after deploying updated code. Refresh the browser so `/api/auth/me` reloads the programme capabilities for the selected role. Open `/other-programmes` using the existing login.

Do not use `migrate:fresh`, `migrate:refresh`, database reset operations or destructive seeders. The new migration's rollback intentionally retains teaching history. Back up operational databases according to the installation's existing procedures before schema deployments.

## First-use configuration

1. As Super Admin, open **Other Degree Programmes → Degree Programmes**. DDES is initially named DDES; enter the institution's official programme name if desired. Additional programmes are fully data-driven.
2. Create the programme's modules and batches. Codes are unique within a programme. Inactive records remain available for historical reports; new sessions and submission require active programme/module/batch records.
3. In the programme responsibilities panel, assign existing registered accounts. A programme manager uses the existing **Timetable Manager** role; a programme coordinator uses **Module Chair**, the existing convenor role. An existing **System Admin** may hold either responsibility for an explicitly assigned programme. Users must select that exact MTS role before its programme assignment applies. No account gains a new global role from an assignment.
4. Ensure lecturers have existing active staff profiles linked to accounts with the Lecturer role. Session entry uses the existing academic staff selector and never creates staff or users.
5. Create a teaching session, enter its start/end times and select the lecturers. The full session duration is automatically credited to each selected lecturer, without deducting a break or splitting time between lecturers. Save a draft or save and submit. After the session ends, each lecturer switches to their Lecturer role and verifies their own participation. The assigned coordinator then approves the record.

Only Super Admin manages degree programme definitions and responsibilities. Assigned managers can manage modules/batches for their own programmes. Dean retains faculty-wide read/report/export access and cannot modify these teaching records. Existing System Admin restrictions on users, staff management and email administration are unchanged.

In the Lecturer role, programme navigation shows the overview, teaching sessions and personal verification queue. Degree programmes, programme modules and programme batches are hidden; direct links to these pages return to teaching sessions. Lecturers use a single **Teaching hours** page (`/lecture-hours`) for MBBS and approved other-programme teaching, including a breakdown by programme. The former programme report URL redirects there for lecturers.

## Documented policy defaults

- **Full duration per lecturer** applies to newly created or edited sessions. The server calculates end time minus start time and assigns that entire duration to every selected lecturer. A two-hour session with two lecturers credits two hours to each lecturer (four lecturer-hours in total). No break time is deducted and no shared-allocation setting is required.
- Previously recorded sessions retain their stored duration, credits and allocation-rule snapshot until explicitly edited through the existing workflow. Approved records require correction, renewed lecturer verification and approval before revised credits become official. Historical break deductions remain visible in the record history.
- Sessions must fit within one calendar day. End time must be strictly after start time. Nonzero `break_minutes` are rejected; client-supplied credited minutes are ignored in favour of the server-calculated full duration.
- A topic/title is compulsory when creating or editing any teaching session, including drafts. Empty or whitespace-only topics are rejected; topics are limited to 255 characters. The same requirement applies to normal and grouped MBBS classes.
- Verification is permitted only after the scheduled end in `config('timetable.timezone')`. It requires the assigned lecturer's own selected Lecturer identity. Neither a manager nor Super Admin can verify another person's participation. There is no verification-exception policy enabled.
- Exact programme/module/batch/date/time duplicates are rejected, regardless of lecturer-list differences. Cancelled records release the duplicate key; their history stays stored. Exact existing MBBS/legacy-manual times for an allocated lecturer cannot be re-entered. Other overlaps require explicit acknowledgement and a written reason. This is a warning/correction mechanism, not permission to misrepresent simultaneous teaching.
- Programme venues are descriptive text. This feature does not reserve a laboratory or change the existing MBBS lab-booking coordinator. A venue reservation requires the institution's existing reservation process.
- Only verified allocations on **approved** sessions with an ended schedule contribute official programme hours. Draft, submitted, lecturer-verified, rejected, cancelled and soft-deleted sessions contribute zero.
- Approved records cannot be directly edited or deleted. A manager must request a correction with a reason, which records the previous approved snapshot, increments the revision, returns the record to draft and clears every verification and approval. During correction its hours are excluded. The same record must be reverified and approved, preventing an old approved revision from also being counted.
- A coordinator or Super Admin can cancel an approved record with a reason. Cancellation removes its official credits. Unsubmitted drafts can be soft-deleted; previously submitted records must be retained and cancelled instead.
- All state changes require the current revision, use database transactions and lock the session row. Stale revision requests fail, including verification after correction. Audit logs preserve timestamps, actor, status changes, reasons and before/after values, including lecturer names and credited minutes.

## Reports and existing MBBS behaviour

`TeachingHoursReport` remains the authoritative source for MBBS eligibility: eligible scheduled/published/conducted classes must have ended and their representative attendance reports must unanimously say held. Existing full-duration-per-MBBS-lecturer semantics are unchanged.

Approved programme allocations are appended as a distinct `external` source, so the existing teaching-hours dashboard automatically includes authorized programme hours. The new combined dashboard adds programme columns, per-lecturer MBBS/non-MBBS totals, department aggregates and monthly trends. It supports lecturer, department, degree programme, dates, month, academic year, activity and approval-status filters. Selecting an unapproved status yields no official programme credits; workflow counts remain separate.

Existing Super-Admin-confirmed `manual_teaching_hours` retain their historical eligibility and visibility. They are not silently migrated, reapproved or duplicated. Their source remains `manual`; exact overlapping manual records are blocked from re-entry into the new workflow. They may therefore appear alongside new approved allocations in authorized historical totals, under their existing programme label.

Source-prefixed session and module keys prevent collisions between identically numbered MBBS, legacy-manual and external records. Totals use integer minutes. Excel includes a programme-breakdown worksheet; PDF includes the same programme breakdown. Both use the same scoped report builder and integer-minute-to-hours formatter. Spreadsheet values remain explicit strings to prevent formula injection. PDF limits from the existing exporter remain in force; use Excel or a narrower reporting interval for large exports.

Programme PDFs use the shared university report layout: faculty crest, maroon/gold branding, reporting period and filters, summary totals, repeating table headings and numbered pages. When many programmes are selected, their columns are grouped into readable tables without omitting programme totals.

## API

All routes use the existing authenticated/active-account middleware and `other-programmes.view` capability. Write/report services enforce programme assignments again; React visibility is not the authorization boundary.

| Resource | Routes |
| --- | --- |
| Lookups and overview | `GET /api/other-programmes/options`, `GET /api/other-programmes/overview` |
| Programmes | `GET/POST /api/degree-programs`, `GET/PUT /api/degree-programs/{id}` |
| Modules and batches | `GET/POST /api/program-modules`, `PUT /api/program-modules/{id}`; corresponding `program-batches` routes |
| Responsibilities | `GET/POST /api/program-assignments`, `GET /api/program-assignments/options` (Super Admin only) |
| Sessions | `GET/POST /api/external-teaching-sessions`, `GET/PUT/DELETE /api/external-teaching-sessions/{id}` |
| Duration/conflicts | `POST /api/external-teaching-sessions/check` |
| Workflow | `POST /api/external-teaching-sessions/{id}/{submit,verify,approve,reject,return-to-draft,correct,cancel}` |
| Reports | `GET /api/teaching-hours/combined`, `GET /api/teaching-hours/lecturers/{staff_id}`, `GET /api/teaching-hours/export?format=pdf|xlsx` |

Write and action payloads use `revision` on existing records. Session payloads use `allocations: [{staff_id}]`; the server calculates each lecturer's credited minutes from the session times and stores zero break minutes. Omit `break_minutes` or send zero. Client-calculated durations, credits and verification/approval identities are not authoritative. Lecturer-list filters support remote staff search. Lists paginate on the backend; reports aggregate all matching records before pagination.

## Notifications

Six event types integrate with the existing notification settings, templates, preferences, outbox and database queue: submission, verification requested, verified, approved, rejected and correction requested. The coordinator uses the existing `module_chair` recipient category and manager uses `timetable_managers`; notifications preserve user and global preferences. No mail setting is enabled globally by this migration. Delivery uses the existing queue worker and `notifications:dispatch` recovery command. Mail or notification-capture failures do not roll back a valid teaching action.

## Validation

- `php scripts/test-isolated.php --filter=OtherProgrammeTeachingTest` tests creation, memberships, programme isolation, full-duration credits for one or several lecturers, rejection of break deductions, time edits, status transitions, own-participation verification, approvals, preservation and correction of historical credits, report inclusion/exclusion, export contents, cancellation and protected deletion.
- `php scripts/test-isolated.php --filter=TeachingHoursReportingTest` verifies the pre-existing MBBS and legacy manual report contract.
- `php scripts/test-isolated.php` runs the full backend suite against disposable schema copies. It does not copy operational teaching rows.
- `npm test` includes duration/format tests and all existing frontend unit tests.
- `node tests/browser/other-programmes.cjs` uses the existing Chrome harness with intercepted test fixtures. It exercises real UI navigation, dependent dropdown clearing, automatic full-duration credits and time changes for multiple lecturers, save/submit, separate verification, approval, totals, authorization-specific navigation and desktop/mobile layouts. It never creates operational teaching records.
- `npm run test:browser` includes this test after the existing browser regression suite.

## File map

- Database: the new migration, `OtherProgrammesSeeder`, and seven Eloquent models (`DegreeProgram`, `ProgramModule`, `ProgramBatch`, `ProgramUserAssignment`, `ExternalTeachingSession`, `ExternalSessionLecturer`, `TeachingApprovalLog`).
- Authorization and workflow: `OtherProgrammePermissions`, `ProgramAccess`, `ExternalTeachingWorkflow`, `ExternalTeachingHours`, `ExternalTeachingSessionRequest`, `ExternalTeachingSessionResource`.
- API: `ProgramCatalogController`, `ProgramAssignmentController`, `ExternalTeachingSessionController`, `CombinedTeachingHoursController`, and `routes/api/other-programmes.php`.
- Integration: additive changes to `AuthController`, `AcademicPermissions`, `TeachingHoursReport`, `TeachingHoursExport`, the existing PDF view, notification event types, and six notification event classes. `ExternalTeachingNotifications` adapts the existing outbox.
- React: `src/features/other-programmes/` contains the feature pages, common controls/hooks, scoped blue styling and unit tests. `App.jsx` and `Layout.jsx` integrate protected routes and role-specific navigation.
- Tests: `OtherProgrammeTeachingTest.php`, frontend utility tests and `tests/browser/other-programmes.cjs`.
- Notification integration also extends `EmailTemplateService.php` and the existing frontend `NotificationSettings.jsx` preferences category. `NotificationSystemTest.php` now checks the registered event catalogue rather than a hardcoded event count.
- Test wiring: `mts-frontend/package.json` appends the new browser workflow to the existing regression command. No dependencies were added.

## Installation and verification record

The additive migration was applied to this workspace's existing database as migration batch 24. A before/after check confirmed unchanged row counts for existing classes, class/staff allocations, MBBS batch-module assignments, modules, batches, staff, users, attendance reports and legacy manual hours. Role definitions and the global automated-email setting also remained unchanged. Two initial degree programme identities were installed and no operational external teaching sessions were created during validation.

Validation included 13 new backend feature tests, the six existing teaching-hours tests, 53 frontend unit tests, the existing browser regression command, and the new programme browser workflow. The broader backend regression run excluding `LabBookingTest` and its subclass `NotificationLabBookingTest` passed 218 tests with one skipped (4,906 assertions).

The unrestricted backend run identified 32 failures across those two pre-existing lab-journal suites. Those tests assert writes to an auxiliary `mts_lab_reservations` journal and recovery/backfill operations; the current, unchanged `LabBookingCoordinator` explicitly uses only the shared `reserve` table and its compatibility `recover` / `synchronizeLegacy` methods return zero. These failures were not hidden by changing the test runner or by changing laboratory booking code. The same run also exposed an event-count assertion hardcoded to 11 events; that assertion now follows the registered notification catalogue, including the six new programme events, and passes in the subsequent regression run.

To reproduce the passing non-journal regression selection without changing the default suite, use `php scripts/test-isolated.php --filter='^(?!.*LabBookingTest).*$'`. The normal full-suite command remains available and continues to expose the older journal-test mismatch.
