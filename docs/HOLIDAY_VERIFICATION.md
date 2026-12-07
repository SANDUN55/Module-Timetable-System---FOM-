# Holiday verification — 11 November 2026

The Google public-holiday feed, raw database dates, and API responses were checked independently. The 53 synced entries matched the selected Google Sri Lanka public-holiday calendar: 29 for 2026 and 24 for 2027. The full country feed additionally contains observances; those are excluded by the selected public-holiday-only calendar.

## Corrected date serialization

The application's timezone is Asia/Colombo. The original Eloquent `date` cast serialized a holiday at local midnight into a UTC timestamp. For example, National Day's stored `2026-02-04` became `2026-02-03T18:30:00.000000Z`. Screens that take the first ten characters displayed February 3.

`Holiday.holiday_date` now uses `date:Y-m-d`. Public, authenticated list, and individual holiday endpoints return the original date without a UTC conversion. Regression checks cover Colombo, UTC, and Los Angeles, including January 1 and year boundaries.

## Approved cleanup of old entries

There were also 21 older manual public holidays (IDs 33–53) with conflicting dates or names. After explicit user approval, their complete original rows were archived and removed from the active holiday list. All records were locked and compared with the pre-audit snapshot; the private archive was written and its checksum verified before the transactional removal. Google-managed rows and faculty holidays were preserved.

Archive: `mts-api/storage/app/private/holiday-archives/manual-public-holidays-2026-20261111-110056-15392641.json`. It contains the original IDs, dates, titles, descriptions, timestamps, all source fields, archival reason, and the SHA-256 of the compared Google feed. This is a local private data artifact, not a public download or source file. Restoration can use its `records` array after checking for existing IDs and duplicate dates; do not overwrite current entries automatically.

Examples of corrected displayed dates:

| Holiday | Conflicting date | Google date used |
| --- | --- | --- |
| National Day | 3 February 2026 (API display) | 4 February 2026 |
| Good Friday | 2 April 2026 (manual record) | 3 April 2026 |
| May Day | 30 April 2026 (manual record) | 1 May 2026 |
| Christmas Day | 24 December 2026 (manual record) | 25 December 2026 |

Validation: `php scripts/test-isolated.php --filter='GoogleHoliday|HolidayDateSerialization'` and `node tests/browser/holiday-sync.cjs`. Live public API dates were compared against the database and Google feed after cleanup. Google public holidays and observances can be selected separately in [Google Calendar settings](https://support.google.com/calendar/answer/13748345?hl=en). The source is the [Sri Lanka public-holiday iCalendar feed](https://calendar.google.com/calendar/ical/en.lk.official%23holiday%40group.v.calendar.google.com/public/basic.ics).
