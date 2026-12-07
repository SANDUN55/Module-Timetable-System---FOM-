> Current implementation (5 November 2026): availability and class booking use only the existing external lab catalogue and `reserve` table. Do not run the historical labls migrations below. No auxiliary reservation, lock, or operation tables are required. Class creation reserves the selected slot; deletion, cancellation and postponement deactivate only the class's marked reservation. Rescheduling releases the old slot and reserves the new slot. No venue creates no reservation. Shared writes hold the existing reserve table lock and compensate on caught save failures. The external MyISAM table and MTS database cannot provide an atomic commit across a process or database crash; no durable recovery journal is maintained. The historical implementation and verification notes below describe the superseded journal design.

# Laboratory booking

The local installation uses the existing **`labs`** database, as confirmed during implementation. The connection is named `labls` so installations using the originally specified database name can set `LAB_DB_DATABASE=labls` without changing code. The primary connection remains unchanged (`mts` locally).

## Configuration and schema

The inspected live schema and `lab.sql` use **`lab`**, not `labs`, as the master table:

| Purpose | Actual columns |
| --- | --- |
| Identity and name | `lab.lab_code`, `lab.lab_nm` |
| Capacity | `lab.lab_seat` |
| Enabled | `lab.lab_status = '1'` |
| Daily hours | `lab.lab_st_tm`, `lab.lab_en_tm` |
| Legacy occupied slots | `reserve.lab_code`, `res_date`, `st_tm`, `en_time`, `res_st = 1` |

`LAB_DB_HOST`, `LAB_DB_PORT`, `LAB_DB_USERNAME`, `LAB_DB_PASSWORD`, `LAB_DB_SOCKET`, and `LAB_MYSQL_ATTR_SSL_CA` configure the separate connection. Host/port/credentials default to existing DB environment settings. No credentials appear in frontend code. `LAB_MASTER_TABLE` and `LAB_LEGACY_RESERVATIONS_TABLE` default to the inspected names above. Set the latter to an empty value only on a new installation without legacy reservations.

MTS writes its bookings into the shared **`reserve`** table so the other laboratory reservation system can see them. Rows use the existing `res_source = 'T'` and `res_st = 1` conventions. `LAB_LEGACY_PROGRAMME` defaults to `1` (`M.B.B.S.` in `labs.pos`). `laboratories.legacy_department_map` maps known module codes to the external `dep` catalogue; unmapped modules use the laboratory's owning department. MTS module/activity IDs must not be used as external department/programme IDs. Module, topic, batch and group information is included in the shared booking.

Calendar free time is the intersection of `TIMETABLE_OPERATING_START` / `TIMETABLE_OPERATING_END` (defaults `07:00` / `18:00`) and the selected laboratory's own hours, in `TIMETABLE_TIMEZONE` (`Asia/Colombo`). Inactive labs remain readable for history but cannot receive new reservations.

Run these migrations separately:

```powershell
php artisan migrate --path=database/migrations/2026_10_21_000001_add_external_lab_references_to_classes.php
php artisan migrate --database=labls --path=database/migrations/labls
php artisan labs:sync-legacy
```

The primary migration removes the old `classes.laboratory_id` FK to the unused local master and adds a stable UUID reference and a commit marker. It neither copies nor deletes laboratory masters. Existing local `laboratories` and `lab_reservations` tables are retained for compatibility and receive no writes from this feature. Before deploying to another installation, audit non-null legacy `classes.laboratory_id` values and explicitly map them to external `lab_code` values; this local installation had none.

Only the separate database receives new booking tables:

- `mts_lab_reservations`: slot records, indexes for lab/date/time, unique `(class_reference, operation_id)`, and a foreign key to the operation journal.
- `mts_lab_operations`: durable operation payload and `prepared` / `committed` / `rolled_back` outcome.
- `mts_lab_locks`: lab IDs used for InnoDB row locks, without duplicated laboratory master fields.

The secondary migration repository also resides in the separate database because migration execution uses `--database=labls`.

The 22 October migration adds `legacy_reservation_id` and a durable `legacy_payload` snapshot to `mts_lab_reservations`. It does not alter the other system's tables. Each shared `reserve.remarks` value ends with an MTS class/operation UUID marker. The marker establishes ownership and lets recovery find a MyISAM insert even if execution stopped before recording its `res_id`. Other applications also use source `T`; that flag alone never permits MTS to modify their bookings.

Run `labs:sync-legacy` once after upgrading to publish existing MTS bookings. It is safe to repeat. It checks for conflicting external bookings under the shared table lock and reports a conflict instead of overwriting another system's reservation.

## Reservation workflow and failure recovery

All class mutation routes and approved lecturer reschedule requests run through `CoordinateLabBookings`. Route-bound class rows are locked and refreshed before authorization conditions and edits are evaluated. The class observer tracks lab changes, generates the stable reference, and uses the canonical laboratory name for the venue. Batch, batch-module, and module deletions track affected classes before database cascades remove them. Direct ORM writes to lab classes outside the coordinator are rejected; maintenance code must use the coordinator as well. Raw SQL and bulk query-builder mutations bypass model events and must not be used for lab scheduling.

1. Begin the primary transaction, including class records, lecturer assignments, request review, and history.
2. Recover any previous unresolved operation for these class references.
3. Acquire a write lock on shared `reserve`, then lock affected laboratory identities in ascending order on the journal connection. Validate active status, operating hours, existing external reservations, other committed reservations, and prepared holds. The overlap predicate is `existing_start < requested_end AND existing_end > requested_start`. The class's own shared copies are excluded when editing.
4. Commit a durable journal entry, pending new holds and shared-row payloads in the separate database. Record the journal UUID in the uncommitted primary class rows. Insert the new holds into shared `reserve` before attempting the primary commit. Existing reservations remain active during this preparation.
5. Commit the primary database. Finalize the pending holds, deactivate superseded shared rows (`res_st = 0`) and release previous MTS slots. Keep shared rows as audit history. Release the table lock in all outcomes.

This is a coordinated recovery protocol, not a distributed SQL transaction. A prepared hold conservatively blocks the new slot until the primary outcome is known. Once inserted in `reserve`, that hold is also visible to the other system. A crash after preparation but before primary commit leaves the old reservation intact. A crash after primary commit leaves the new slot held. Recovery locks primary class rows (waiting for live transactions), checks committed operation markers, then either finalizes the new reservation or deactivates only the uncommitted shared hold. Missing classes in a cascade deletion prove the committed release; soft-deleted classes retain their marker. Recovery is idempotent, including a crash between a shared insert and recording its ID.

If lab access or validation fails before the primary commit, the class change rolls back. If finalization fails after the primary commit, the API returns the saved class with `lab_sync_pending: true` and an explicit synchronization message. The reservation remains protected and the failure is logged. Callers should refresh the saved record rather than blindly create a duplicate after an uncertain network/commit failure.

Draft, scheduled, published, confirmed, and conducted classes retain reservations. Confirm/publish/metadata-only edits keep the same reservation row when the slot is unchanged. Cancelled, postponed, and deleted classes release it. Restoring a cancelled/postponed class creates a draft and validates availability again. A conflicting group makes the whole group submission roll back.

Lecturer reschedule requests retain their assigned laboratory. The request snapshot includes the lab identity, preventing approval after the lab changes. Changing to another laboratory uses the class editor, available to administrators and the assigned module chair or timetable manager; arbitrary free-text venue changes cannot silently bypass a reservation. The new slot is checked on approval, while the original slot remains reserved until then.

Run the normal Laravel scheduler, including in local development:

```powershell
php artisan schedule:work
```

`labs:reconcile` runs every minute. For immediate recovery:

```powershell
php artisan labs:reconcile
```

Both databases must be reachable to reconcile. During an outage unresolved holds remain occupied, preserving safety. Journal records are retained for diagnosis; reservation rows are removed when released, while class history and journal payload preserve the audit trail.

The supplied legacy `lab` and `reserve` tables use MyISAM. `lab` is read only; `reserve` receives active MTS holds and cancellation status updates. Because MyISAM changes cannot roll back, failed primary saves explicitly deactivate new shared holds while preserving old ones. The operation journal and ownership markers allow scheduled recovery after an interruption.

`LOCK TABLES` uses a dedicated connection named `lab_legacy`, configured from the same credentials as `labls`, because table locking implicitly commits active transactions. Never acquire that lock on the primary or journal connection. The lab DB account needs `SELECT`, `INSERT`, `UPDATE` and `LOCK TABLES` access on `reserve`, plus access to MTS journal tables. Lock order is primary class rows, shared table, then journal rows. See the [MariaDB table-lock documentation](https://mariadb.com/docs/server/reference/sql-statements/transactions/lock-tables).

Shared rows fix the other system's inability to see MTS bookings. MTS checks availability and inserts its holds under one write lock, serializing against direct writes during that interval. **Cross-system race protection still requires the other application to check and insert under a lock, or recheck before inserting.** Its booking handler was unavailable on 22 October 2026, so its concurrency protocol could not be verified. A client that reads availability, waits, then inserts without rechecking can still insert a stale booking; MTS alone cannot make that external code atomic.

## API and permissions

All new read routes require authentication, an active account/role, and an existing timetable role (IDs `1,2,4,5,6,7`). Administrators and assigned timetable managers can create classes. Administrators, assigned module chairs, and assigned primary or second timetable managers can edit, delete, and postpone classes. Cancelling and restoring retain administrator access. The admin-style edit dialog and availability lookup share the same class ownership policy. Non-administrators cannot exclude reservations for unrelated, conducted/cancelled, or completed-module classes.

| Method and URL | Parameters / behavior |
| --- | --- |
| `GET /api/laboratories` | Laboratory names, capacities, active flags, and hours |
| `GET /api/laboratories/available` | `class_date`, `start_time`, `end_time`, optional `exclude_class_id` for a class the active role may edit |
| `GET /api/laboratories/{id}/availability` | `date`, `view=day\|week`; bookings, merged occupied periods, free intervals, timezone |
| `POST /api/classes/{id}/cancel` | Optional `reason`; releases the slot |
| `POST /api/classes/{id}/restore` | Restores cancelled/postponed class as draft if its slot is available |

Existing create/edit/reschedule endpoints accept nullable `laboratory_id`, including each `groups[]` row. Backend validation is authoritative. Booking details are visible only when the requesting role can already view the associated class through `ClassAccess`. Other reservations show generic occupied labels; legacy reason, account, and department fields are never exposed.

Availability errors use validation status `422`; a lab database failure uses `503` with `LAB_SERVICE_UNAVAILABLE`, without exposing SQL or credentials. Adjacent bookings are allowed. Calendar free intervals clip to operating hours and merge adjacent/overlapping occupied periods without negative intervals.

Calendar responses omit shared copies of MTS reservations to avoid displaying each class twice. Shared bookings belonging to other applications, including rows with source `T`, remain visible and block availability.

## Frontend

`/lab-availability` is available in Overview navigation. It uses the existing layout, reusable controls, FullCalendar, authentication utilities, and maroon theme. Daily and weekly calendars show free and booked periods, plus accessible time-slot lists and permitted class/module details. Laboratory/date/view changes cancel stale requests. Mobile layouts retain a daily view and allow the weekly calendar to scroll inside its card.

`LaboratoryField` is reused by normal/group creation, editing, and rescheduling. The field is labelled **Venue** and shows `Lab Name — Capacity: XX`, checks availability after date/time changes, retains a current selection while rechecking, and blocks saving an unavailable selection. Manual venue entry has been removed from these forms. Availability is checked again on the backend under a database lock.

**No venue** uses a null `laboratory_id` and null venue. It still saves the class in MTS, but creates no laboratory reservation, operation journal entry or shared `reserve` row. The external catalogue's `No Venue` placeholder (ID 62 locally) is omitted from bookable lists. The observer also normalizes that placeholder to null for older clients. Changing an existing lab class to No venue releases its previous reservation using the normal recovery workflow; its historical shared row remains inactive.

Group creation starts with the calendar-selected date/time, including when switching from normal to group mode. Added groups inherit the first group's current schedule. Editing the first group updates the corresponding fields in other groups until those fields have been customized individually. Each group's venue and lecturer remain independent.

These changes were checked with 20 backend tests (244 assertions), 25 frontend utility tests, a production build, and the desktop/mobile browser smoke check. The browser check covers calendar defaults, later-added groups, independent schedule overrides, null No venue submission values, and removal of manual venue fields.

## Verification

```powershell
php artisan test --filter=LabBookingTest
node --test src/utils/*.test.js  # run in mts-frontend
npm run build                  # run in mts-frontend
node lab-availability-smoke.cjs # run in mts-frontend; uses headless Chrome
```

The booking suite creates two uniquely named disposable MySQL databases, copies schema without user data, exercises actual route middleware, and removes the sandboxes afterward. The concurrent booking case launches independent PHP processes with a synchronized start and asserts one accepted request and one validation rejection. Database-outage and interrupted-operation cases verify rollback and recovery. Existing backend workflow tests and browser checks provide additional regression coverage.

Previous verification on 21 October 2026 (before shared writes were added):

- 42 backend tests / 1,197 assertions passed (`LabBookingTest`, `LaboratoryIntervalsTest`, `GroupClassTest`, `RbacWorkflowTest`, `RoleAccessTest`, `ActiveRoleTest`).
- 22 existing frontend utility tests passed; production build passed.
- Headless Chrome passed at 1440px and 390px: daily/weekly calendars, capacity labels, date/time refresh, stale-selection submission prevention, error/retry states, edit self-exclusion, and lecturer lab retention.
- All three laboratory GET endpoints returned HTTP 200 against the running API and actual database.
- The existing 60 laboratory masters and 26,966 legacy reservation rows remain intact. Local MTS lab master/reservation tables remain empty; no unresolved booking operations remain.
- The local scheduler is running; scheduled `labs:reconcile` execution completed successfully.

Verified locally on 22 October 2026 after shared writes were added:

- 48 relevant backend tests / 1,259 assertions passed, covering the lab workflow and existing group, role and timetable workflows.
- Shared-table checks cover create, time/lab changes, cancellation, restore, deletion, external conflicts (including other source-`T` bookings), calendar deduplication, backfill, a shared-table outage with an available journal, and recovery after an insert succeeds before its ID is recorded.
- Both existing MTS lab bookings were published to shared `reserve` rows 27374 and 27375. The legacy calendar's department/programme joins return both, and no active MTS reservation is missing its active shared row.
- All 26,966 pre-existing external reservation rows remain intact. No operation is awaiting recovery. API and frontend HTTP checks passed.

Additional verification on 22 October 2026 for group venue availability:

- The availability response includes configured booking hours in `meta.booking_hours`. The venue field explains when a complete time range exceeds those hours, instead of showing only an unexplained empty list. With the current 07:00–18:00 configuration, 21 July 2027 at 09:30–20:31 cannot reserve a venue.
- Full backend suite against an isolated database: 93 passed, 3,302 assertions; one SQLite-only DDL rollback test skipped on MySQL.
- All 25 frontend utility tests and the production build passed. Browser regression checks passed for group defaults, invalid/missing times, the exact evening range, calendar dragging, No venue payloads, edits and rescheduling.
- Read-only checks against real venue data at 1440px and 390px verified ten groups, 51 available venues for 09:30–10:30, dropdown selection, the evening-hours explanation, and recovery after correcting the end time.

## Implementation files

| Area | Files |
| --- | --- |
| Connection/config | `config/database.php`, `config/laboratories.php`, `config/timetable.php`, `.env.example`, local `.env` |
| Primary schema | `database/migrations/2026_10_21_000001_add_external_lab_references_to_classes.php` |
| Separate booking schema | `database/migrations/labls/2026_10_21_000001_create_mts_lab_booking_tables.php` |
| Models | `Laboratory.php`, `LabReservation.php`, `ClassModel.php`; `LocalLaboratory.php` and `Department.php` preserve historical department details |
| Coordination | `Services/LabBookingCoordinator.php`, `Services/LaboratoryAvailability.php`, `Observers/LabClassObserver.php`, `Http/Middleware/CoordinateLabBookings.php`, `Providers/AppServiceProvider.php` |
| Shared-system integration | `Services/LegacyLabReservations.php`, `database/migrations/labls/2026_10_22_000001_link_shared_lab_reservations.php`, `labs:sync-legacy` |
| API/recovery | `Http/Controllers/Api/LaboratoryController.php`, `ClassController.php`, `ClassRescheduleRequestController.php`, `bootstrap/app.php`, `routes/api.php`, `routes/console.php`, `Exceptions/LabBookingUnavailable.php` |
| Frontend | `components/LaboratoryField.jsx`, `utils/laboratories.js`, `pages/LabAvailability.jsx`, `pages/LabAvailability.css`, `pages/CreateClass.jsx`, `pages/EditClass.jsx`, `pages/RescheduleClass.jsx`, `pages/RescheduleRequests.jsx`, `pages/Classes.jsx`, `components/ui/ActionIcon.jsx`, `components/Layout.jsx`, `App.jsx` |
| Tests | `tests/Feature/LabBookingTest.php`, `tests/Support/lab_booking_worker.php`, `tests/Unit/LaboratoryIntervalsTest.php`, `lab-availability-smoke.cjs`; existing RBAC cancellation expectation and active-role batch fixture adjusted |
