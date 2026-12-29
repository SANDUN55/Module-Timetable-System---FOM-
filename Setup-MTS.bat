@echo off
setlocal
set "target=%LOCALAPPDATA%\MTS-Review"
if exist "%target%\.git" goto launch
if exist "%~dp0.git" goto existing
git clone --single-branch --branch main https://github.com/SANDUN55/Module-Timetable-System---FOM-.git "%target%"
if errorlevel 1 goto failed
goto launch
:existing
echo Using the existing Git repository. Your current files and settings stay in place.
git -C "%~dp0." fetch origin main
if errorlevel 1 goto failed
git -C "%~dp0." worktree add -b mts-review-local "%target%" FETCH_HEAD
if errorlevel 1 goto failed
:launch
if not exist "%target%\Start-MTS.bat" goto failed
powershell.exe -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'),'Start MTS Review.lnk')); $s.TargetPath=Join-Path $env:target 'Start-MTS.bat'; $s.WorkingDirectory=$env:target; $s.Save()"
call "%target%\Start-MTS.bat"
exit /b %errorlevel%
:failed
echo Cannot install MTS. Check Git, repository access and the published main branch.
pause
exit /b 1
