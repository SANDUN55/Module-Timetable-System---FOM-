# MTS supervisor review on Windows

## Developer

1. Check that the GitHub repository is private and that the supervisor has read access. The launcher trusts code and dependency scripts on main. Restrict who can push there.
2. Review `git status --short`. Include the two batch files, scripts/review.ps1, scripts/review-db.php, scripts/review-router.php, this guide and all required application changes. Include new migrations and both lockfiles. Exclude local settings, credentials, backups and university records. Check repository history before sharing access.
3. Test the application, review the staged changes with `git diff --cached`, commit and run `git push origin main`. Only pushed changes reach the review machine.
4. Give the supervisor Setup-MTS.bat from this release once. If the repository moves, update the URL in that file and the review clone's origin.

## Supervisor

Use a Windows account with Git for Windows, Composer 2, Node.js 22.12+ with npm, and XAMPP with PHP 8.2+ and MariaDB. Enable PHP extensions required by Composer including PDO MySQL and ZIP. Use C:\xampp or put php.exe and mysqldump.exe on PATH. Git, composer and npm must also be on PATH.

1. Start MySQL in XAMPP on port 3306. To have it start with Windows, install MySQL as a Windows service in the XAMPP control panel with administrator rights and set its startup type to Automatic. Apache is unnecessary.
2. If you already cloned MTS, run Setup-MTS.bat from the root of that clone. Once the developer publishes the scripts, a clean clone on main can get them with `git pull --ff-only origin main`. If you have local changes, you can instead copy just Setup-MTS.bat into the root. Setup fetches origin/main and creates a linked Git worktree on mts-review-local in %LOCALAPPDATA%\MTS-Review. Keep the original clone in place. Its files, .env and local edits stay separate. Running the installer outside a clone downloads a standalone copy instead. An existing review installation is reused.
3. Run setup as your normal Windows user. Sign in to GitHub when prompted. Enter your local MySQL root password at the first setup prompt. Press Enter only if that account has no password. Setup uses it to create a dedicated local database user and two randomly named databases. Allow several minutes for installation.
4. In the opened browser at http://127.0.0.1:8787 select **Convener login**. Use **reviewer** and the generated password shown in the window. Keep this password private. It is also saved in `%LOCALAPPDATA%\MTS-Review\.tmp\review\login.txt`. This is a local demo administrator account.
5. Leave the window open during review. Press Enter there to stop the server. Next time double-click **Start MTS Review** on the desktop or run `%LOCALAPPDATA%\MTS-Review\Start-MTS.bat`. Restart to receive changes pushed during a session.

Internet access to GitHub is required at launch. The developer's PC can be off. The app runs on this computer only. Use fictional data. Initial data includes roles, departments, batches, activity types and a demo lab. Create timetable entries locally. Live StaffMed, external laboratory records, outgoing mail, scheduled tasks and notification workers are outside this preview.

## Updates and recovery

The launcher accepts a clean fast-forward update of main. It prints the commit ID. On changed versions it backs up both databases, installs locked packages, builds React, then migrates both databases. The initial seed runs once. Backups in `%LOCALAPPDATA%\MTS-Review\.tmp\review` are local SQL files and can accumulate. Protect this folder and the generated mts-api\.env file. Never send them to GitHub.

If updates fail, read the error, check GitHub access, MySQL and disk space, then relaunch after fixing the cause. The launcher stops on failure. There is no automatic rollback. Keep the backup and contact the developer before restoring an earlier schema or changing the checkout. If port 8787 remains busy, close the earlier review session or restart Windows.

For a developer smoke test on a disposable review installation, run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\review.ps1 -Check` from that checkout. This updates the installation and tests the frontend, public API and initial login without opening a browser. It assumes a blank root password only when creating a fresh test instance.
