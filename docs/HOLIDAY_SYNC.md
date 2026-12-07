# Automatic public holidays

MTS imports Sri Lankan public holidays from Google's public `en.lk.official#holiday@group.v.calendar.google.com` calendar. No Google account, OAuth consent, API key, spreadsheet upload, or annual user action is required. Google's public-holiday-only feed excludes observances such as Mother's Day. Faculty holidays can still be maintained manually.

## How it works

The `holidays:sync` command downloads Google's public iCalendar feed. It imports the current Colombo year and the following year when published. A successful refresh is reused for 24 hours. The command is scheduled hourly so failed attempts retry after an hour, and the year selection advances automatically on January 1. It never invents future dates that Google has not published.

Each imported day is identified by calendar ID, event UID, and date. Repeated refreshes update existing rows. Date/title corrections, cancellations, and removed entries are reconciled for years with published active dates. A missing or empty year is preserved rather than treated as a request to erase its holidays. Past years and manual entries are retained. A matching manually entered public holiday (same title ignoring case and outer whitespace, same date) is kept instead of adding a duplicate. Existing manual entries are never converted into Google-managed entries.

Downloads and parsing finish before the database transaction starts. Failed HTTP requests, malformed or incomplete feeds, invalid dates, and unsupported recurrence leave previously saved holidays intact. Google's current holiday feed expands events into individual all-day dates; the parser also handles folded lines, escaped text, and exclusive multi-day end dates. Recurring custom calendars are not supported. A shared cache lock prevents concurrent refreshes.

Google-managed entries are read-only in the Holidays screen and API because local edits would be replaced by the next sync. The screen shows the last successful refresh and a retry notice on failures. Reading calendars does not make outbound HTTP requests or depend on Google being available. Changes appear after reloading the screen.

Holiday dates are serialized as `YYYY-MM-DD`, retaining the stored calendar day in every timezone. They must not be serialized as midnight timestamps: converting Colombo midnight to UTC moves the timestamp to the previous date, which causes incorrect date labels in the frontend. Both public and authenticated holiday endpoints share this date-only model cast. See [verification and cleanup](HOLIDAY_VERIFICATION.md) for the November 2026 audit.

## Setup and operation

Apply the migration and make the initial import once during deployment:

```powershell
cd mts-api
php artisan migrate --path=database/migrations/2026_11_11_100000_add_google_holiday_sync.php --force
php artisan holidays:sync
```

Existing Laravel scheduler installations automatically run the new hourly command. In production the scheduler must continue running (`schedule:run` every minute via cron/task scheduler, or the existing `schedule:work` process).

For this Windows development installation, run from the project root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/install-holiday-sync.ps1
```

This installs a project-specific `MTS-GoogleHolidays-<path hash>` Windows task under the current user. It runs hourly and at login, launching only the holiday command in a hidden PowerShell window. It does not invoke the other application schedules. The task uses the resolved PHP executable and project path; rerun the installer after moving the project or PHP. It runs while the user is logged in and the computer is on; `StartWhenAvailable` lets missed runs catch up. MySQL and internet access must be available. Check Task Scheduler's last result and `mts-api/storage/logs/google-holidays-task.log`; Laravel also logs failed syncs. Remove that project-specific task in Task Scheduler to stop the development automation. Avoid installing a second runner if a production scheduler already handles this application.

Optional environment settings (defaults work without additions to `.env`):

```dotenv
GOOGLE_HOLIDAYS_ENABLED=true
GOOGLE_HOLIDAYS_CALENDAR_ID="en.lk.official#holiday@group.v.calendar.google.com"
GOOGLE_HOLIDAYS_LABEL="Sri Lankan public holidays"
```

The `#` in the calendar ID must be inside quotes. These settings select a public expanded all-day Google calendar, not a private personal calendar. Clear/rebuild Laravel's configuration cache after environment changes. Disabling sync stops downloads but retains saved holidays. `php artisan holidays:sync --force` is available for troubleshooting, and failures return a nonzero exit code. The automatic path needs no one to run it manually each year.

Validation: `php scripts/test-isolated.php --filter=GoogleHoliday` uses mocked Google responses against disposable databases, covering repeat syncs, updates/removals, manual preservation, offline retention, read-only API enforcement, lock contention, and Colombo New Year rollover.

Sources: [Google Calendar holiday settings](https://support.google.com/calendar/answer/13748345?hl=en), [public iCalendar addresses](https://support.google.com/calendar/answer/37111?hl=en), [Laravel scheduling](https://laravel.com/docs/11.x/scheduling), [iCalendar specification](https://www.rfc-editor.org/rfc/rfc5545).
