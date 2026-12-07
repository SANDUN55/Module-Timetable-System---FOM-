# Existing staff directory

`staffmed.staff` and `staffmed.divisions` are the directory source. The application only reads that database. Records are synchronized into the timetable database with stable `directory_source_id` mappings so existing class and user foreign keys remain valid.

Enable with `STAFF_DIRECTORY_ENABLED=true`. The `staffmed` connection defaults to the main MySQL host and credentials, with database `staffmed`. Override with `STAFFMED_DB_HOST`, `STAFFMED_DB_PORT`, `STAFFMED_DB_USERNAME`, `STAFFMED_DB_PASSWORD`, or `STAFFMED_DB_DATABASE`.

Run `php artisan migrate` and `php artisan directory:sync` for initial setup. Directory endpoints check for changes at most once per minute. Run the sync command for an immediate refresh. Update imported profiles in the source database; the application prevents editing and deleting them locally. Removed source records are deactivated instead of deleting timetable history.

Mapping: `st_id` is the source identifier; `firstname`, `surname`, `st_em` and `title.t_nm` provide profile fields. `staff.dep_code` joins `divisions.div_id`; `div_nm` is the department name. `st_sts=1` means active. Unique non-empty staff codes can match pre-existing local records. Blank or duplicate source codes remain nullable. Existing IDs are never overwritten.

The timetable employment categories map visiting category 4 to `visiting`, contract categories 7/8 to `temporary`, and other source categories to `permanent`. Source categories describe staff roles as well as contracts, so this mapping may require adjustment for institution-specific employment rules.

Staff lists sort by department name, surname, and first name. Department filters use the synchronized relationships. Legacy local records are retained for timetable history, but directory lists show source records when integration is enabled.

Designations are read using `staff.desig_id = designation.des_id`; `designation.desig` is synchronized to the staff profile's `designation` field. Missing designations stay null. The directory displays and searches this field.
