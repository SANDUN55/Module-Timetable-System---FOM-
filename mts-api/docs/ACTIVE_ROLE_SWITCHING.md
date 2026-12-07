# Active role switching

Implemented on 15 October 2026. This replaces the combined-role authorization described in the earlier user-management report.

## Architecture and workflow

The existing `users.role_id` and Spatie `model_has_roles` relationship remain the source of assigned roles. No schema migration, duplicate account, new password, or new authentication provider is required. Local/password and external university/LDAP credential verification remain unchanged, as does single-device login.

Login now returns `roles`, `active_role`, `requires_role_selection`, and permissions belonging to the active role. Exactly one valid role is automatically activated. Multiple valid roles produce an authenticated token with the `role-selection` ability; this token can retrieve account information, choose a role, and log out, but cannot access operational APIs. Accounts without a valid configured role cannot log in.

`POST /api/auth/active-role` accepts the database `role_id`. It locks the account and token, checks current account status and assigned roles, and saves `active-role:<role_id>` in the existing Sanctum token abilities JSON. The token itself stays unchanged. No role is accepted from a request header, query parameter, localStorage permission list, or arbitrary request body on operational endpoints.

The active-account middleware reloads role relationships and resolves the selected role for each request. Both route middleware and existing controller/record-level checks use that request context. Assigned roles remain separately available for administration and eligibility queries. API permission metadata uses only active-role permissions, without merging other assigned roles or direct user permission grants.

An existing single-role token continues to work. An existing multi-role token must select a role. A token whose selected role has been revoked receives `403` with `code: ACTIVE_ROLE_REQUIRED` on operational requests. `/auth/me` still works and returns a null active role and the remaining valid choices. The user can choose another role with the same token. Role edits therefore preserve authentication tokens; disabling accounts, password resets, identity changes, logout, and a fresh login retain their existing revocation behavior.

Student Representatives remain exclusive: a representative account with another assigned role or a staff identity cannot obtain or activate an operational role. Unknown or non-web roles are not available choices. The roles table currently has no independent active/inactive flag; eligibility uses configured canonical role identities and the existing web guard.

The new login screen is shared by existing public login links. Legacy API clients can still supply a portal for compatibility checks, but portal choice never selects or broadens the active role.

## Frontend and chair responsibilities

With Module Chair selected, chairs can open Tentative classes and publish individual or selected draft, scheduled, and postponed classes for batch modules whose `chair_id` matches their staff identity. Completed module assignments cannot be published. Bulk publication validates every selected class before making changes, and rejects the entire selection if any class is outside the chair's assignment or is no longer eligible.

Module chairs can edit, delete, and postpone classes in their own batch modules. Timetable managers have those same actions where their staff identity matches the assignment's primary or second manager. These actions reuse the administrator's editor and confirmation dialogs in class lists, module timetables, and calendar details; the same assignment scope is enforced on PUT/PATCH, DELETE, and postpone requests. Conducted/cancelled classes and completed module assignments remain locked for these roles. The active role determines access; lecturer assignments do not grant these actions. Rescheduling, cancellation, restoration, and other administrative class actions retain their existing restrictions.

Multi-role login redirects to `/select-role`. Single-role users go straight to `/dashboard`. A **Working as** selector in the header switches between assigned roles. Protected routes, navigation, dashboards, and calendar actions use the active role. Switching hides the previous page while the server responds, clears page component state, and redirects to the new dashboard. Direct URLs and background modal routes retain role guards.

`AuthContext` restores role state through `/auth/me` on refresh, refreshes on window focus/cross-tab storage changes, and responds to role-required and unauthenticated API errors. It separates assigned-role checks from active-role checks. Stale account refreshes cannot overwrite a role switch. localStorage is a display/cache mechanism; the server remains authoritative.

Module Chair now has scoped access to module/class lists and calendars for modules whose `chair_id` matches their staff identity. Chairs can edit the dates/status/primary manager of their own module assignments and manage timetable-manager and representative assignments through the existing pages. Batch/module/chair identities and master-data operations remain administrator-controlled. Existing Lecturer and Timetable Manager record restrictions remain in force, with no union of their assignments when another role is active. Manager retains its existing public-oriented dashboard and does not acquire administrative privileges.

## Changed implementation files

Backend:

- New `app/Support/ActiveRole.php`.
- `app/Models/User.php`, `app/Support/RolePolicy.php`, `app/Support/ClassAccess.php`.
- `app/Http/Middleware/EnsureActiveAccount.php`, `RoleMiddleware.php`.
- `app/Http/Controllers/Api/AuthController.php`, `UserController.php`, `BatchRepresentativeController.php`.
- `routes/api.php`.

Frontend:

- New `src/pages/SelectRole.jsx` and `src/components/RoleSwitcher.jsx`.
- `src/context/AuthContext.jsx`, `src/api/axios.js`, `src/utils/auth.js`.
- `src/App.jsx`, `src/components/Layout.jsx`, `src/pages/Login.jsx`.
- `src/pages/Users.jsx`, `BatchModules.jsx`, `batch-modules/EditBatchModule.jsx`.
- `src/utils/dashboard.js` and related auth/dashboard tests.

## Verification

- All 62 backend tests passed, with 2,802 assertions, against the isolated SQLite test database.
- `tests/Feature/ActiveRoleTest.php` covers single/multi-role login, selection, switching without token replacement, role removal through the administrator API, immediate denial of revoked privileges, disabled accounts, request tampering, logout, separate lecturer/manager/chair record scopes, chair ownership checks, invalid student combinations, and legacy tokens.
- Existing authentication, centralized-registration, and RBAC tests were retained and updated where they previously expected combined permissions or token revocation for role edits.
- All 21 JavaScript utility tests passed. The production build passed. Oxlint completed with warnings and zero errors.
- `active-role-smoke.cjs` provides a browser smoke scenario using mocked APIs for selection, switching, navigation, refresh, revocation, and logout at desktop/mobile widths. It could not complete here: Chrome's debugging connection timed out at `Runtime.enable`; an Edge fallback also failed to start debugging. Browser/back-navigation/layout behavior therefore remains unverified interactively.
- Live LDAP credentials/provider calls were not exercised; existing mocked authentication tests pass. No configured application database records or schema were changed for this feature.

To repeat backend verification, use the isolated test database rather than the configured application database. For frontend verification, run `node --test src/utils/*.test.js`, `npm.cmd run build`, and `npm.cmd run lint`. Run `node active-role-smoke.cjs` where headless Chrome debugging is available; `MTS_BROWSER` can override the browser executable path.
