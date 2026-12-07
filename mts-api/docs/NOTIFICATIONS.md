# MTS email notifications

The notification system is implemented in `app/Notifications/` and `mts-frontend/src/features/notifications/`. Email views are fixed Blade files in `resources/views/emails/`. It uses the existing Sanctum authentication, active-role policy, Spatie-backed permissions, mail configuration, and database connection.

The repository currently uses Laravel 11. The module uses event, mailable, service-provider, queue, and transaction conventions also available in Laravel 10. It has been executed against this repository's Laravel 11 runtime; the framework was not downgraded. The MySQL migration uses native SQL to widen the existing log status enum. SQLite test migrations use the installed framework's schema alteration support.

## Install or upgrade

From `mts-api/`:

```powershell
php artisan migrate --path=database/migrations/2026_10_27_140000_create_email_notification_module.php --force
php artisan db:seed --class=NotificationSeeder --force
php artisan queue:restart
```

The migration adds settings, templates, user preferences, and a transactional event outbox. It extends the existing `notification_logs` table without deleting historical entries. Standard `jobs` and `failed_jobs` tables are created only if absent. Existing classes, staff, assignments, roles, and authentication methods are preserved.

The seeder adds `notifications.manage` to the existing System Admin and Super Admin roles. It registers the eleven events and default templates without overwriting saved settings or template edits. The global automation switch starts **disabled**. Installation does not send historical notifications.

Reload the frontend or refresh the authenticated account so the new permission is loaded. Open **System Admin → Notifications**, or `/notifications`, while working in an administrator role. An administrator working as Lecturer cannot access this panel.

## SMTP and application links

Use the existing server `.env`; never put SMTP credentials in React:

```dotenv
MTS_FRONTEND_URL=https://mts.your-university.example
NOTIFICATION_QUEUE_CONNECTION=database
QUEUE_CONNECTION=database
DB_QUEUE_RETRY_AFTER=180

MAIL_MAILER=smtp
MAIL_HOST=smtp.your-provider.example
MAIL_PORT=587
MAIL_USERNAME=your-provider-username
MAIL_PASSWORD=your-provider-password
MAIL_FROM_ADDRESS=mts@your-university.example
MAIL_FROM_NAME="MTS - Faculty of Medicine"
MAIL_TIMEOUT=30
```

Use your mail provider's approved sender and TLS settings. On this Laravel 11 installation, port 587 normally uses `MAIL_SCHEME=smtp` with STARTTLS, and port 465 uses `MAIL_SCHEME=smtps`. Laravel 10 installations commonly configure `MAIL_ENCRYPTION=tls` or `ssl` instead. Follow the actual installed mail transport's configuration. Host and port presence is only a configuration check, not an SMTP connectivity test.

After changing environment settings:

```powershell
php artisan config:clear
php artisan queue:restart
```

For production deployments using configuration caching, rebuild it with `php artisan config:cache` before restarting workers.

Email Configuration shows only safe status fields, sender details, queue counts, and the last delivery attempt. It never returns usernames, passwords, mail URLs, or environment contents. Send an explicit test email and inspect its log before enabling automated delivery.

## Local testing

Use `MAIL_MAILER=log` to write rendered messages to Laravel's configured log, `array` for an in-memory mail transport, or SMTP pointed at a local Mailpit/MailHog service. For a local SMTP catcher, use its host/port and credentials, if required. These modes do not establish real inbox delivery.

The UI labels log/array mailers as local testing. A **sent** log means the configured mailer accepted the message; it does not prove a recipient opened it or that an external provider delivered it to an inbox.

The administrator's **Send test email** action is explicit and separately logged as `test_email`. It can run while automated email is globally disabled, without changing that switch. Test and retry endpoints share a six-request-per-minute, per-administrator limit.

## Queue workers and recovery

Run a dedicated worker:

```powershell
php artisan queue:work database --queue=notifications --sleep=3 --tries=3 --timeout=45 --max-time=3600
```

The notification connection must use Laravel's database queue driver. A sync connection is rejected so SMTP never runs inside a timetable HTTP request. SMTP has a bounded timeout. The recommended database retry interval of 180 seconds exceeds the worker timeout and the 120-second delivery lease.

Run the normal scheduler:

```powershell
php artisan schedule:work
```

Production should run `php artisan schedule:run` every minute through cron or the host's scheduler. The registered `notifications:dispatch` command recovers committed but unprocessed events, requeues pending logs whose initial queue push failed, and marks abandoned delivery claims as uncertain. Run it manually if needed:

```powershell
php artisan notifications:dispatch --limit=200
```

On Linux, supervise workers with Supervisor or systemd. Example Supervisor configuration:

```ini
[program:mts-notifications]
directory=/var/www/mts/mts-api
command=/usr/bin/php artisan queue:work database --queue=notifications --sleep=3 --tries=3 --timeout=45 --max-time=3600
autostart=true
autorestart=true
user=www-data
redirect_stderr=true
stdout_logfile=/var/log/mts-notifications.log
stopasgroup=true
killasgroup=true
stopwaitsecs=120
```

On Windows, use a service manager or Task Scheduler with the PHP executable, the command above, and the API directory as the working directory. Configure automatic restart after failure or the max-time limit. Keep workers and the scheduler running, and restart workers after code or configuration deployments.

## Events and recipients

| Event | Default recipients |
| --- | --- |
| Module chair assigned / removed | Affected chair |
| Representative assigned / removed | Affected representative |
| Timetable manager assigned / removed | Affected manager |
| Class drafted | Assigned lecturers |
| Class published | Representatives assigned to that batch module |
| Class rescheduled | Assigned lecturers and module representatives |
| Class cancelled | Assigned lecturers and module representatives |
| Class attendance confirmed | Assigned lecturers |

Optional recipient categories are constrained by the event catalogue. They include the relevant chair, timetable managers, and administrator copies. There is no arbitrary distribution list. Lecturer and representative roles are never used as whole-system mailing lists. Contacts are captured from actual class/module relationships, with registered-account, active-profile, batch, and required-role checks.

Assignment removals retain the old person's context and address rather than resolving the replacement. Manager slots are compared as sets, so moving someone between the first and second slot does not generate assignment/removal emails. A person qualifying through multiple enabled categories receives one delivery.

Class drafting notifications distinguish drafts from published classes. A newly added lecturer on an existing draft receives the draft notification; editorial saves and unchanged rosters do not duplicate it. Group classes produce one event for each created class. Bulk publication is captured for each class only when the existing operation succeeds.

Schedule changes include old/new date, time, venue, and the recorded reason where available. A lecturer's reschedule request does not trigger a schedule email until an administrator approves it. Cancellation is tied to the actual cancelled state; postponement, deletion, and scheduling confirmation are not silently renamed as cancellation or attendance confirmation.

**Student confirmation** is the existing `ClassAttendanceReport` workflow, including Held/Not held, the representative's name, report time, and note. It does not use the draft-to-scheduled confirmation endpoint. Re-submitting an unchanged attendance answer and note does not generate another email.

Deleting a batch module, academic module, or batch captures affected responsibility removals before the relationships disappear.

## Eligibility precedence

Automated delivery checks, in order:

1. Global automation enabled.
2. The individual event enabled.
3. At least one enabled supported recipient category, resolved through actual relationships.
4. User-wide, category, and event preferences.

A disabled parent always wins. For example, enabling a user's Class Published preference cannot bypass a disabled global switch or disabled Classes category. Preferences, account eligibility, and recipient rules are checked again immediately before a queued message is sent. Settings changes do not replay historical skipped deliveries or add new recipients to already materialized events.

User preference keys are `*` (all email), `assignments`, `classes`, `confirmations`, and individual event keys. Missing preferences mean enabled. Missing or invalid account emails and unregistered/inactive profiles are logged as skipped.

## Templates and escaping

Subject, heading, and body are editable **plain text**. Supported `{{placeholder}}` tokens are replaced by a fixed parser, never evaluated as Blade/PHP. Unknown tokens and subject/heading newlines are rejected. The final fixed Blade view escapes dynamic content and preserves body line breaks.

The editor can insert all supported placeholders, preview unsaved changes in a sandboxed iframe, save/reset changes, and restore defaults. Templates are resolved at delivery time and the rendered content is retained in the delivery log.

Email views use a reusable table-based white layout, maroon `#7A0019` branding, academic footer, and links derived from the configured frontend URL. No user-controlled template HTML is executed.

## Delivery reliability and audit

Successful relevant actions create UUID outbox records in the same primary transaction. Typed Laravel events dispatch only after commit; the listener creates deduplicated delivery logs and queues individual jobs. Existing class controllers contain no email business logic.

`CaptureNotifications` is the narrow HTTP integration layer. It snapshots supported MTS workflows and compares their completed state. Its outer transaction includes the existing laboratory coordinator's nested transaction, allowing both reservation finalization and email dispatch to wait for the actual commit. Failed or rolled-back actions emit no email. Queue/transport failures never undo a successful timetable action.

For future CLI/import workflows, explicitly call `NotificationService::record()` with a `WorkflowSnapshot` inside the workflow's transaction. Raw model imports and seeders are intentionally not treated as user actions.

Logs retain event/entity, recipient, deduplication identifier, pending/sending/sent/failed/skipped status, lifetime attempt count, rendered content, sanitized errors, and per-attempt audit entries. Initial queue unavailability leaves a recoverable pending log. Transport failures use up to three attempts, with 30/120/300-second backoff configuration; manual retry starts another bounded cycle while preserving the lifetime audit.

Delivery jobs claim rows transactionally. Duplicate or concurrent jobs cannot resend a completed delivery. Each email also has a stable Message-ID. If a worker dies during SMTP delivery, recovery marks its outcome uncertain and blocks automatic/manual resend through the retry endpoint. Verify it with the mail provider.

SMTP cannot provide a distributed exactly-once guarantee: an acknowledgement can be lost after acceptance, and Message-ID is not a provider idempotency API. Known transport failures can be retried, while interrupted claims are treated conservatively. A mailer-accepted message whose audit update fails is kept uncertain rather than resent.

## API

All endpoints require Sanctum authentication, an active administrator role, and `notifications.manage` permission.

- `GET /api/notification-settings`: overview, global setting, rules, statistics.
- `PUT /api/notification-settings/global`: `{is_enabled: boolean}`.
- `GET /api/notification-settings/events`.
- `PUT /api/notification-settings/events/{key}`: event toggle and supported recipient-rule booleans.
- `GET /api/notification-settings/users`: paginated user search.
- `PUT /api/notification-settings/users/{id}`: user-wide toggle and category/event preference map.
- `GET /api/notification-templates` and `GET /api/notification-templates/{key}`.
- `PUT /api/notification-templates/{key}`: subject, heading, body.
- `POST /api/notification-templates/{key}/preview`.
- `POST /api/notification-templates/{key}/restore`.
- `GET /api/notification-logs`: paginated event/status/user/email/date filters.
- `GET /api/notification-logs/{id}`.
- `POST /api/notification-logs/{id}/retry`: failed, known-outcome deliveries only.
- `GET /api/notification-mail-status`: sanitized configuration health.
- `POST /api/notification-test-email`: explicit queued test.

## Tests

Never run test migrations against the normal MTS database. Use a disposable, migrated SQLite database with canonical roles seeded. The notification suite includes a real commit test, so its database must be disposable.

Example in a **separate PowerShell terminal**, from the API directory:

```powershell
New-Item -ItemType Directory -Path '..\.tmp' -Force | Out-Null
$notificationTestDatabase = Join-Path (Resolve-Path '..\.tmp') ('notifications-tests-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.sqlite')
New-Item -ItemType File -Path $notificationTestDatabase | Out-Null
$env:APP_ENV='testing'
$env:DB_CONNECTION='sqlite'
$env:DB_DATABASE=$notificationTestDatabase
$env:DB_URL=''
$env:CACHE_STORE='array'
$env:SESSION_DRIVER='array'
$env:STAFF_DIRECTORY_ENABLED='false'
$env:LAB_DB_DATABASE='mts_unused_notification_tests'
php artisan migrate --force
php artisan db:seed --class=RolesAndPermissionsSeeder --force
php artisan test --filter=NotificationSystemTest
php tests/Fixtures/notification_queue_smoke.php
```

The queue smoke check uses Laravel's real database queue and in-memory mail transport. It explicitly refuses a non-testing/non-disposable database.

For laboratory regression, use another fresh terminal with the normal MySQL connection configuration and `APP_ENV=testing`, then run `php artisan test --filter=NotificationLabBookingTest`. The inherited suite creates and deletes only uniquely named disposable MySQL schemas and tests real reservation coordination with notifications installed; mail and queues are faked.

With Vite running, execute the frontend smoke check from `mts-frontend`:

```powershell
node notifications-ui-smoke.cjs
npm.cmd run build
```

It uses PHP-generated notification fixtures, headless Chrome (override `CHROME_PATH` if needed), and intercepts every API request. It verifies all seven tabs on desktop/mobile, saves, recipient choices, user preferences/history, template preview/default restore, failure retries, explicit test emails, loading recovery, and lecturer denial. No real settings are changed or external email sent.
