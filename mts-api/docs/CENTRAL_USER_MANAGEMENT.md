# Central user management — 15 October 2026

The existing application uses Laravel, Sanctum, a legacy primary `users.role_id`, and the existing Spatie role pivot for additional roles. React consumes the API through the shared Axios client. Staff Med is synchronized into local staff/department records by `StaffDirectory`; directory source IDs preserve the external relationship, while class and module relationships continue using local staff IDs. Local (`m`) and external university/LDAP (`l`) authentication remain unchanged.

The configured canonical roles are Super Admin, System Admin, Manager, Module Chair, Timetable Manager, Lecturer, and Batch Representative (the application's Student Representative). Viewer is not a configured assignable role. Manager and Module Chair currently have no operational routes; this refactor preserves those existing access decisions.

Previously, lecturer choices depended on job designation, chair/manager choices included the whole staff directory, representative writes accepted arbitrary user IDs, and role updates permitted representative/staff combinations. Account links also lacked database uniqueness guarantees.

User registration and details editing require a valid, unique email address. New staff account onboarding may use the selected staff record's email as a fallback, but cannot create an account without a valid email.

## Workflow and changed files

- `app/Http/Controllers/Api/UserController.php`: retains Staff Med onboarding and existing-account role editing. Manual local registration can atomically create an existing-style staff profile (`staff_profile`) or representative profile (`representative_profile`). Representatives are registered locally with a student ID and batch; the account and student record are created together. The former existing-representative picker and link/rebind input have been removed. Representative accounts must have exactly one role and no staff identity. User responses include `source` (`staffmed` or `manual`). Staff email/name suggestions are preserved, including a server-side email fallback. Existing staff email/code matches direct administrators toward onboarding rather than another manual staff profile.
- `app/Support/UserEligibility.php`: shared query policy and API validation for active registered lecturers, chairs, managers, and representatives, including secondary roles. Representative assignments require the same batch.
- `app/Support/RolePolicy.php`: invalid legacy representative/staff role combinations cannot gain operational permissions.
- `app/Http/Controllers/Api/StaffController.php`: preserves the staff directory for administration/onboarding. `lecturers_only=1` now means active registered Lecturer accounts; `eligibility=chair`, `manager`, or `staff` provides registered role-filtered choices. The combined chair/manager response includes `eligible_roles`. Non-administrators receive eligible lecturers rather than the full directory.
- `app/Http/Controllers/Api/ClassController.php`: validates normal and group lecturer assignments. An existing historical assignment may be retained on its original class; it cannot be assigned to a new class.
- `app/Http/Controllers/Api/BatchModuleController.php`: validates chairs, managers, and representatives on every assignment write, enforces four representatives, allows clearing assignments, and prevents batch changes that conflict with existing representatives. Existing historical chair/manager IDs can remain on their original module during unrelated edits.
- `app/Http/Controllers/Api/BatchRepresentativeController.php`: operational pickers exclude unregistered, inactive, and incompatible users. New batch relationships require an active eligible account without another batch relationship. Student IDs are validated for uniqueness. Changing a batch requires removing existing module relationships first. Existing legacy records remain listed for administration; new representative accounts are created through local registration.
- `routes/console.php`: adds the read-only `php artisan users:audit` command.
- Frontend: `src/pages/Users.jsx`, `BatchModules.jsx`, `TimetableManagers.jsx`, `EditClass.jsx`, `batch/BatchRepresentatives.jsx`, `batch-modules/CreateBatchModule.jsx`, `batch-modules/EditBatchModule.jsx`, and `src/components/StaffSelect.jsx`. These reuse the existing layout, feedback, search, form, and modal components. Representative registration links to User Management. Historical lecturers/chairs remain visible, with unavailable staff excluded from new selections. Existing class creation uses the updated lecturer API without a component rewrite. Module catalogue forms have no person relationships and remain unchanged.

## Migration and existing data

`2026_10_15_200000_enforce_account_identity_uniqueness.php` adds unique indexes to `users.staff_id`, `batch_representatives.user_id`, and `batch_representatives.student_id`. Existing foreign keys remain intact; no new tables or account IDs are introduced. All duplicate checks run before any schema changes. Duplicate legacy identifiers stop migration and require deliberate correction; the migration never merges, overwrites, or deletes people.

The migration was applied successfully to the configured MySQL database. Before and after the migration, the read-only audit found zero duplicate link/student-ID groups and zero invalid representative accounts. It found 10 unregistered representative records and 507 unregistered staff records. These records were preserved. Register desired staff through **Assign staff roles**. To register a representative, choose **Add user (local login)**, select Batch Representative, and enter their name, student ID, batch, and login credentials. Existing accounts and module assignments retain their current links. Unregistered people do not appear in operational choices.

Only the new migration was applied to the configured database. No application accounts, passwords, representative records, or timetable assignments were changed there. Tests use a separate SQLite file under `storage/framework/central-users-tests.sqlite`.

## Verification

- All migrations succeeded on a fresh isolated SQLite database; the new index migration also succeeded on the configured MySQL database.
- Backend: 55 tests / 2,717 assertions passed, including Staff Med onboarding, local creation, multi-role updates, authentication provider isolation, token revocation, direct API restriction bypasses, inactive/unregistered selectors, wrong-role/wrong-batch assignments, historical assignment edits, and duplicate-migration refusal.
- New coverage: `tests/Feature/CentralUserWorkflowTest.php`. Existing `GroupClassTest`, `LecturerDesignationTest`, `RbacWorkflowTest`, and `TimetableManagerAssignmentTest` fixtures/expectations were updated to require registered eligible people.
- Frontend production build passed. All 20 existing JavaScript utility tests passed. Oxlint completed with warnings and zero errors.
- Live LDAP credentials/provider integration and interactive browser workflows were not exercised. External authentication is covered by mocked provider tests. Staff synchronization is covered by the existing directory integration test, not a live Staff Med synchronization during this change.

For another deployment, run `php artisan users:audit`, resolve duplicate identity groups if reported, and run the new migration before serving concurrent account registrations. Invalid legacy role combinations must be corrected through an authorized administrator; historical relationships are never automatically removed.
