# Role access and account setup

The public homepage at `/` lists active batches and active batch modules. Their calendars show published and conducted classes. Public responses include timetable details and lecturer names, without contact details, representative records, manager assignments, or internal remarks.

Protected API routes require a valid Sanctum token and an active account. Frontend route guards and navigation use the same role identities. Assignment checks run on the server for both list queries and individual records.

| ID | Role | Current access |
| --- | --- | --- |
| 1 | Super Admin | All existing administration features |
| 2 | System Admin | All existing administration features |
| 3 | Manager | Sign in and dashboard; operational permissions pending |
| 4 | Module Chair | Sign in and dashboard; operational permissions pending |
| 5 | Timetable Manager | View assigned batch modules and their classes; add draft classes only |
| 6 | Lecturer | View classes linked through `class_staff` and their batch modules |
| 7 | Batch Representative | View published/conducted classes in assigned batch modules; confirm held/not held after the scheduled end |

The Staff login portal accepts lecturers, Student accepts batch representatives, and Convener accepts roles 1–5. Selecting a portal does not grant additional permissions.

## Link accounts to assignments

Administrators create accounts under User Management. Timetable manager and lecturer accounts select an existing active staff record. Representative accounts select an existing active representative record. Other roles do not require a person record. Existing accounts can use the account record action to create or correct their link.

Timetable manager assignments remain attached to batch modules through `co_chair_id` and `second_manager_id`, supporting two managers. Representative assignments use `batch_module_representative`. Lecturers are assigned to classes through `class_staff`. Updating these assignments changes account visibility without copying timetable data.

An identity change, account disable, or password reset revokes existing login tokens. Passwords are hashed. Each staff or representative record can link to one user account.

Representative confirmations are stored in `class_attendance_reports`, with one report per class and representative. A representative can update their own report. The API checks the current assignment, publication status, and finish time on every submission. Reporting does not change the planned class status.

## Apply this update to another existing installation

Run these commands from `mts-api` after deploying the updated code:

```powershell
php artisan migrate --path=database/migrations/2026_10_12_140000_create_class_attendance_reports_table.php --force
php artisan migrate --path=database/migrations/2026_10_12_150000_normalize_rbac_role_identities.php --force
```

The role migration preserves account meanings, including legacy `Student Representative` accounts, while assigning the canonical IDs above. It also moves Spatie role references. Unrecognized legacy roles remain outside IDs 1–7 and receive no operational access. The role migration rollback intentionally retains the normalized identities.

Class finish times use `TIMETABLE_TIMEZONE`, defaulting to `Asia/Colombo`, as configured in `config/timetable.php`.

## Verification

```powershell
php artisan test
```

From `mts-frontend`:

```powershell
npm.cmd run build
npm.cmd run lint
node public-ui-smoke.cjs
node rbac-ui-smoke.cjs
```

The browser checks use local mocked API fixtures and headless Chrome. Backend workflow tests verify actual API authorization, assignment limits, public response privacy, identity links, and class-end confirmation rules.
