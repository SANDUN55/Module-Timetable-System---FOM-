@echo off
setlocal
cd /d "%LOCALAPPDATA%\MTS-Review" || goto failed
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\review.ps1"
if not errorlevel 1 exit /b 0
:failed
echo Review stopped. Check the message above. Run Setup-MTS.bat first.
pause
exit /b 1
