@echo off
setlocal
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-on-clean-machine.ps1" %*
echo.
pause
