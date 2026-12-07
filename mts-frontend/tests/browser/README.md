# Browser checks

Run `npm run build` then `npm run test:browser` from `mts-frontend`. Checks use headless Chrome/Edge and mocked API requests, without creating operational records or sending emails. Set `MTS_BROWSER` to the executable if needed.

- `calendar-popups.cjs`: public/batch/module and all signed-in roles; mobile bounds; accessibility; management actions and confirmations; finished classes and direct edit/reschedule URLs remain read-only.
- `calendar-list.cjs`: authenticated/public weekly lists; chronological date grouping and full class details; desktop/phone layouts; saved view and week; next/previous navigation, empty weeks, keyboard access, and existing management permissions.
- `calendar-drag.cjs`: real mouse and touch drags; delayed-save stability; validation rollback; occupied slots; stale refreshes and edits; month moves preserve class times. All API responses are mocked.
- `class-creation.cjs`: rapid submits, grouped sessions, delayed refresh, failed-save retry, navigation, and past-date rejection in both the date picker and submit handler.
- `management-lists.cjs`: modules, strands, batches, assignments; list sizes, search/reset, edit dialogs. `MTS_BASELINE_DIST` optionally selects a previous build for screen comparison.
- `department-colors.cjs`: all 19 convener department colors on public module cards, both calendars, and light/dark mobile popups.
- `sidebar-navigation.cjs`: sidebar scroll position survives navigation between programme and timetable pages, including mobile navigation and browser history.

The shared harness uses loopback-only servers and closes its processes. Output goes to ignored `test-results`. `legacy` preserves exploratory scripts that may need fixture/selector updates before reuse and are not part of the maintained suite.

- `dean-rbac.cjs`: direct URL and sidebar restrictions for Dean/System Admin, report filters/sorting/details, Super manual-hours form and disabled Dean display.

If a restricted Windows execution environment prevents Chromium renderers from starting (`Runtime.enable` timeout), opt into `$env:MTS_BROWSER_NO_SANDBOX='1'` for the headless, mock-only checks. The default harness retains Chromium sandboxing.
