# Refactor review

The review covered application imports, routes, controllers, models, support/services, notifications, frontend pages/components/helpers, dependencies, and test entry points. A pre-edit source snapshot under `.tmp/refactor-baseline-*` preserves existing modified and untracked work.

## Changes

- Separated authentication context, provider, and consumer hook.
- Moved reusable hooks to `src/hooks`, the public shell to `src/layouts`, and timetable formatting to `src/utils`.
- Extracted calendar loading/cache lifecycle without changing requests, refresh, or role scoping.
- Shared four copies of pagination calculations, three copies of page-number generation, and identical management icons.
- Shared class validation, preserving rule order, grouped sessions, required/optional fields, and historical lecturer retention.
- Consolidated authorization through the existing role policy/class access support and shared the timetable relation list.
- Extracted public field allowlists and the public module-visibility query.
- Split API route groups while preserving route registrations and middleware.
- Removed the unreachable second module-index branch. The active name-sorted query remains; unreachable search behavior was not enabled.
- Removed unreferenced `ActionButton`, `ScheduleClass`, template `App.css`, empty `ClassStaff`, and unused local-storage authorization wrappers.
- Removed unused `react-big-calendar`/`date-fns` dependencies and unused transitive packages.
- Organized browser checks, shared their harness, and added repeatable check commands and an isolated backend runner.
- Corrected a stale test expectation for existing lecturer draft visibility and oversized test fixture codes; application permissions/schema were not changed.

## Preserved contracts

API URLs, actions, middleware, responses, messages, statuses, role restrictions, normal/group class workflows, duplicate-submit protection, calendars, authentication providers, directory linkage, laboratory locking/recovery, and notification behavior remain unchanged. The explicit-test-email exception to the automation switch is retained.

Compatibility `App\Models\NotificationLog`, referenced `UserPreference`, historical migrations, reference SQL exports, environment files, and operational records are retained. Existing React effect/dependency lint warnings are not silenced by changing request timing or lifecycle behavior. Earlier exploratory browser scripts remain under `tests/browser/legacy` for reference.

## Verification

- Before/after snapshots match all 133 registered API routes.
- Unit tests cover existing role, schedule, calendar, grouping, navigation, and pagination contracts.
- Browser checks cover all calendar roles, mobile/accessibility behavior, management confirmations, duplicate submissions, failed-save retries, and navigation.
- Management screens match the original build in rendered text, control states, geometry, and colors at desktop/mobile sizes, including search, all-row pagination, reset, and edit forms.
- Final backend suite: 191 passed, one existing skipped test, 4,529 assertions. Checks used disposable databases and in-memory mail.
- Frontend unit suite: 31 passed. The maintained browser suite and production build pass.
- Lint completes without errors. Warnings decreased from 61 to 50, with no new warning messages; 11 of the remaining warnings belong to archived exploratory scripts.
- Composer metadata validation, PHP syntax checks across 104 application/route/check files, and formatting checks on refactored PHP files pass.
