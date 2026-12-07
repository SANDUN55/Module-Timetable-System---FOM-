# Authentication and user management

Account, role, staff, and notification administration now require the active **Super Admin** role. System Admin retains academic administration. The existing Manager role is displayed as Dean and can be selected while adding an external staff user or editing user roles. All Dean role changes use the central service that enforces one Dean. See [Dean and faculty reporting](docs/DEAN_RBAC.md) for the updated access matrix and upgrade instructions; references below to the previous shared administrator policy describe the earlier implementation.

The Laravel API in `mts-api` and React application in `mts-frontend` are updated in place. The legacy XAMPP `ldap_auth.php` and login files are reference material and are not changed.

## Existing behavior and changes

The existing implementation already provided local login, Sanctum tokens, a single-device login policy, login portals, inactive-account checks, staff/representative relationships, admin-only user creation, password resets, and account-status controls. These paths are retained.

- `user_auth=m`: existing password verification, including the existing one-time hashing of legacy plaintext passwords. New local passwords use the model's `hashed` cast.
- `user_auth=l`: verify the stored username and supplied password through the configured external service. Neither an incorrect password nor a provider outage falls back to database authentication. No external password or external roles are saved.
- Unknown authentication flags fail closed. Unknown accounts do not contact the provider. Inactive accounts cannot authenticate.
- Successful login still replaces previous tokens and returns the existing `user` and `token` response fields. `roles`, `permissions`, `user_auth`, and `is_active` are added to login and `/auth/me` responses.
- Keep the existing `users.role_id` primary role. Additional assignments use the existing `model_has_roles` table; its composite primary key prevents repeated assignments. Existing accounts without pivot assignments retain their primary role. Roles, permissions, route guards, and record scopes remain managed within MTS.
- Role checks consider all assigned roles. Class and batch-module visibility is the union of assignments for those roles. Manager write restrictions still require the matching manager assignment. An additional administrator role grants the existing administrator capabilities.
- Role edits preserve existing sessions; removed roles lose their access. Identity-link edits revoke affected tokens and require signing in again. Name/email edits preserve sessions. Administrators cannot disable themselves or remove their own administrator access.
- Staff linking uses transactions, staff-row locks, and uniqueness validation. Staff role assignment reuses the linked account or an unlinked account with the entered username. Conflicting links are rejected. Existing account passwords, authentication methods, and enabled/disabled status are preserved.

## Database migration

The only new migration adds `users.user_auth` with default `m` if the column does not already exist. Existing authentication flags are preserved when the column is present. No role definitions, account identities, passwords, or operational data are rewritten.

From `mts-api`:

```powershell
php artisan migrate --path=database/migrations/2026_10_14_190000_add_user_authentication_method.php
```

The rollback intentionally retains the column and its values. Dropping the flags could allow external accounts to be treated as local accounts by an older application version. There are no new role or staff tables.

## Configure external authentication

The supplied `ExpLdap::user_auth` is a direct LDAP bind/search integration, rather than an HTTP endpoint. The default driver implements that contract. Historical server addresses differ across the legacy login files, so no historical address is hardcoded or automatically selected.

Confirm the current directory server and put its details in `mts-api/.env`:

```dotenv
EXTERNAL_AUTH_DRIVER=ldap
EXTERNAL_AUTH_TIMEOUT=8
LDAP_URL=ldaps://current-directory-host:636
LDAP_BASE_DN="OU=Staff,DC=Kln,DC=ac,DC=lk"
LDAP_DOMAIN=kln.ac.lk
LDAP_START_TLS=true
```

The base DN and domain above are from the supplied example; verify that they still apply. For LDAP on port 389, use `ldap://current-directory-host:389` with StartTLS. Certificate verification remains enabled. The service escapes the `sAMAccountName` search filter, rejects empty passwords, requires exactly one matching entry with `sn`, applies timeouts, and closes the connection.

Enable PHP's LDAP extension for both the CLI and the API server, then restart the relevant PHP/Apache process. Check the active configuration and extension:

```powershell
php --ini
php -m
php artisan config:clear
```

The installed PHP CLI initially had LDAP disabled. During login troubleshooting, the installed extension was enabled in `D:\Program Files\xampp\php\php.ini` and the Laravel development server reloaded successfully. Missing configuration or an unavailable provider returns HTTP 503.

The user supplied the current `myApp/login.php` integration and selected its legacy plain LDAP transport. The local `mts-api/.env` is now configured as follows:

```dotenv
EXTERNAL_AUTH_DRIVER=ldap
EXTERNAL_AUTH_TIMEOUT=8
LDAP_URL=ldap://172.18.209.212:389
LDAP_BASE_DN="OU=Staff,DC=Kln,DC=ac,DC=lk"
LDAP_DOMAIN=kln.ac.lk
LDAP_START_TLS=false
```

The directory was reachable on ports 389 and 636. Its TLS certificate chain was not trusted on this machine, so StartTLS is disabled for this installation at the user's explicit request to match the legacy connection. The secure default in `.env.example` remains enabled. One bind with a generated, nonexistent diagnostic username returned a normal credential rejection rather than a provider outage; no real credentials or database records were used. A backup of the original PHP configuration is retained at `mts-api/storage/framework/php.ini.before-ldap-20261014`.

If authentication is already exposed through an HTTP API, select its adapter instead:

```dotenv
EXTERNAL_AUTH_DRIVER=http
EXTERNAL_AUTH_URL=https://identity.example.org/login
EXTERNAL_AUTH_TIMEOUT=8
EXTERNAL_AUTH_USERNAME_FIELD=username
EXTERNAL_AUTH_PASSWORD_FIELD=password
EXTERNAL_AUTH_AS_FORM=false
EXTERNAL_AUTH_TOKEN=
```

The HTTP adapter sends a POST with the configured username/password fields, using JSON by default or form fields when `EXTERNAL_AUTH_AS_FORM=true`. An optional bearer token is server-side only. It accepts a JSON response with boolean `loginStatus=true`; `loginStatus=false` or the legacy `state=false` is a credential rejection. Non-boolean or missing status fields and invalid JSON are provider errors. Responses with HTTP 401/403 reject credentials; other unsuccessful status codes and connection errors return 503. Redirects are disabled. HTTPS is required except for localhost development endpoints. No request retries resend credentials.

Implementation references: [Laravel HTTP client](https://laravel.com/docs/11.x/http-client), [PHP LDAP bind](https://www.php.net/manual/en/function.ldap-bind.php), and [LDAP filter escaping](https://www.php.net/manual/en/function.ldap-escape.php).

## Administrator workflows

Open **User management** with an active Super Admin account.

1. **Create local user**: enter the name, unique username, required email, password and confirmation, and one or more roles. Authentication is automatically Local. Select an existing staff record where appropriate. Lecturer and Timetable Manager roles require a staff record. For a representative, select only Batch Representative and enter a student ID and batch. Registration creates the student record and local login together; there is no existing-representative picker or link/rebind input.
2. **Assign staff roles**: search and select an existing active staff member. A linked account is loaded automatically. For an existing unlinked account, enter its username; the backend reuses that account. For a new account, enter its required email and external username and choose External, or choose Local and supply a password. The selected staff record's email is suggested in the form and can also be used by the API as a fallback. Select roles and save.
3. **Edit roles**: use the assignment action in the account row. Modify the roles and required identity links, then save. At least one role is required. Existing representative accounts keep only the Batch Representative role; their role action is locked. The API also rejects changing their position through role editing or staff onboarding, including requests that explicitly clear the representative link.
4. **Edit user details**: use the pencil action to update the account's name and required email address. Email addresses must be valid and cannot be cleared; multiple people may share an email address. Usernames remain unique and identify accounts at sign-in. This action preserves roles, staff/student links, authentication method, username, password, and sessions. Editing your own details refreshes the signed-in account without logging out.
5. **Link account record**, **Reset password**, and **Enable/Disable** retain the existing modal layout and controls. Local password reset is shown only for Local accounts; External passwords must be managed in the directory.
6. The table displays all roles and Local/External authentication. Search includes names, usernames, emails, roles, staff labels, and authentication labels. Role, authentication, and status filters are available; role filters include secondary roles.

The Timetable managers screen still filters accounts with that role and can create local manager accounts. Staff role assignment and role editing use the same existing management screen and admin-only API routes.

Lecturers can view their assigned draft classes in their class list, calendar, and dashboard. Future draft, scheduled, and published classes in open modules can receive reschedule requests. An administrator must approve the request before the timetable changes, and approving a draft request keeps the class as a draft. Other lecturers, representatives, and public calendars do not gain access to those drafts.

## API requests

Local users can open **Settings** from the header or the Account section of the sidebar to change their own password. Enter the current password and a different new password of at least 8 characters, then confirm it. The current session and selected role are preserved; other API sessions are revoked. Settings is hidden for External accounts, and the API rejects password changes for them. Password change attempts are limited to six per minute per account and IP address.

All account-management routes require an active administrator's existing bearer token. Existing single-role `role_id` creation requests continue to work; new clients can use `role_ids`.

| Method and route | Purpose |
| --- | --- |
| `POST /api/auth/login` | Existing username/password/portal login; provider chosen from the account flag |
| `PUT /api/auth/password` | Change the signed-in Local user's password; current password and confirmation required |
| `GET /api/auth/me` | Current account with primary role, assigned roles, and system permissions |
| `GET /api/users?search=...&role=...` | Existing user list with search and all-role filtering |
| `POST /api/users` | Create Local account with credentials and role/identity links |
| `POST /api/users/assign-staff` | Reuse a staff-linked/unlinked account or create a staff account and assign roles |
| `PATCH /api/users/{id}/roles` | Replace assigned roles and optional identity links |
| `PATCH /api/users/{id}` | Update account name and required email; administrator only |
| `PATCH /api/users/{id}/identity` | Staff identity-link action; existing representative links cannot be reassigned |
| `PATCH /api/users/{id}/status` | Existing enabled/disabled action |
| `POST /api/users/{id}/reset-password` | Existing Local password reset |

Example local creation payload (use actual database role/staff IDs):

```json
{
  "username": "local_user",
  "name": "Local User",
  "email": "local.user@example.org",
  "password": "a-unique-password",
  "password_confirmation": "a-unique-password",
  "role_ids": [5, 6],
  "staff_id": 17
}
```

Example new External staff account:

```json
{
  "staff_id": 17,
  "username": "directory_user",
  "email": "directory.user@example.org",
  "user_auth": "l",
  "role_ids": [5, 6]
}
```

For an already linked account, `staff_id` and `role_ids` are sufficient. Existing accounts keep their authentication settings; assignment does not convert authentication methods. Username, staff, and email conflicts return validation errors rather than creating duplicate accounts.

## Automated testing without touching application data

The backend suite uses transactions but expects a migrated, seeded test database. Use a dedicated SQLite file rather than the application's configured database:

```powershell
Set-Location mts-api
$env:APP_ENV='testing'
$env:DB_CONNECTION='sqlite'
$env:DB_DATABASE=Join-Path (Get-Location) 'storage\framework\auth-management-tests.sqlite'
$env:CACHE_STORE='array'
$env:STAFF_DIRECTORY_ENABLED='false'
if (!(Test-Path -LiteralPath $env:DB_DATABASE)) {
  New-Item -ItemType File -Path $env:DB_DATABASE | Out-Null
}
php artisan migrate --force
php artisan db:seed --class=RolesAndPermissionsSeeder --force
php artisan test
```

Run these commands in a dedicated terminal so its test environment variables do not affect later API-server commands. Provider requests in the authentication suite are mocked. No real directory credentials are needed.

From `mts-frontend`:

```powershell
node --test src/utils/*.test.js
npx.cmd oxlint src/pages/Users.jsx src/utils/auth.js src/utils/auth.test.js src/utils/useListFilters.js rbac-ui-smoke.cjs
npm.cmd run build
node rbac-ui-smoke.cjs --quick
```

The browser script uses an isolated headless Chrome profile, compiled frontend, and mock API responses; it does not create real accounts. It checks the three login portals, local representative registration, staff account creation/reuse, role edits, and external-password reset visibility. Omit `--quick` to also exercise navigation and protected routes for all seven roles at mobile and desktop widths. Its Chrome path is currently `C:/Program Files/Google/Chrome/Application/chrome.exe`.

## Manual acceptance scenarios

| Scenario | Expected result |
| --- | --- |
| Existing Local user, correct password and correct portal | Login succeeds; previous tokens are replaced; existing privileges remain |
| Local user, incorrect password | Validation error; external service is never called |
| External user, valid directory credentials | Login succeeds with MTS roles and permissions; stored password is unchanged |
| External user, wrong directory password equal to its stored local password | Login fails; no local fallback and no new token |
| Provider unavailable, malformed response, or missing configuration | 503 message; no token and no local fallback |
| Inactive account | 403; no external authentication request |
| Unknown username or unknown authentication flag | Login denied; no token |
| User without roles, or wrong portal | Login denied; existing token handling remains unchanged for rejected logins |
| New Local user with staff link and several roles | Password is hashed; login and all assigned-role capabilities work |
| Assign roles to staff with existing account, then repeat | Same account ID; no duplicate account or pivot assignment; credentials/status preserved |
| Enter an unlinked existing username for selected staff | Existing account is linked and roles updated |
| Username belongs to another staff member, duplicate username/email, or already linked staff during local creation | Validation error; records are not overwritten |
| Remove a role from another user | Existing tokens revoked; removed capability denied after next login |
| Manager + Lecturer account | Reads union of its assigned modules/classes; creates classes only in managed modules |
| Non-admin tries user creation, staff assignment, role edits, or status changes | 403 (unauthenticated requests receive 401) |
| Administrator tries to remove own admin roles or disable self | Validation error |
| Password reset on Local / External account | Local hash replaced and tokens revoked / External reset rejected |
| Search/filter by secondary role or authentication method | Matching accounts remain visible; responsive table and modal remain usable |

Directory connectivity and normal invalid-credential handling have been verified against the configured server. Successful authentication and directory searching with a real account still require the user's valid credentials. TLS can be enabled after installing the university's trusted CA certificate.

## Complete updated source files

- [Authentication controller](mts-api/app/Http/Controllers/Api/AuthController.php)
- [User-management controller](mts-api/app/Http/Controllers/Api/UserController.php)
- [External authentication service](mts-api/app/Services/ExternalAuthentication.php)
- [External configuration](mts-api/config/external_auth.php) and [.env example](mts-api/.env.example)
- [User model](mts-api/app/Models/User.php), [Role model](mts-api/app/Models/Role.php), [role policy](mts-api/app/Support/RolePolicy.php), and [role middleware](mts-api/app/Http/Middleware/RoleMiddleware.php)
- [Record access scopes](mts-api/app/Support/ClassAccess.php), [class controller](mts-api/app/Http/Controllers/Api/ClassController.php), [attendance controller](mts-api/app/Http/Controllers/Api/ClassAttendanceController.php), [batch-module controller](mts-api/app/Http/Controllers/Api/BatchModuleController.php), and [staff picker](mts-api/app/Http/Controllers/Api/StaffController.php)
- [API routes](mts-api/routes/api.php) and [additive migration](mts-api/database/migrations/2026_10_14_190000_add_user_authentication_method.php)
- [User management interface](mts-frontend/src/pages/Users.jsx), [frontend role checks](mts-frontend/src/utils/auth.js), and [list filters](mts-frontend/src/utils/useListFilters.js)
- [Authentication tests](mts-api/tests/Feature/AuthenticationMethodsTest.php), [staff/account tests](mts-api/tests/Feature/StaffAccountRolesTest.php), [scope regression tests](mts-api/tests/Feature/RbacWorkflowTest.php), [frontend role tests](mts-frontend/src/utils/auth.test.js), and [browser checks](mts-frontend/rbac-ui-smoke.cjs)
