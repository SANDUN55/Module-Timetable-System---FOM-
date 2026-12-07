# MTS API

Laravel 11 API with Sanctum authentication, active roles, and the existing MySQL timetable, staff-directory, and laboratory connections. Use the existing .env for this installation. Install dependencies with composer install and start with php artisan serve --host=127.0.0.1 --port=8000.

Run composer test, or php scripts/test-isolated.php --filter=NotificationSystemTest. The runner creates disposable schema copies, uses in-memory mail, and removes its temporary primary database. Laboratory tests create their own disposable databases. Avoid running the default framework test command against operational data.

See the [project README](../README.md), [architecture](../docs/ARCHITECTURE.md), and documentation for [accounts](docs/CENTRAL_USER_MANAGEMENT.md), [roles](docs/ACTIVE_ROLE_SWITCHING.md), [laboratories](docs/LAB_BOOKING.md), [notifications](docs/NOTIFICATIONS.md), and the [directory](STAFF_DIRECTORY.md).

[Demo accounts](docs/DEMO_ACCOUNTS.md) lists the local sample logins and their departments/batches. Create missing samples explicitly with `php artisan db:seed --class=DemoUserSeeder`; they are separate from the normal database seeder.
