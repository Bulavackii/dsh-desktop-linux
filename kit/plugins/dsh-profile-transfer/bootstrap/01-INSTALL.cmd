@echo off
setlocal
rem Root launcher for a clean DSH machine (ASCII name so Windows tar extracts it safely).
rem The PowerShell script auto-detects the bundled plugin copy in bootstrap-plugin\.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-on-clean-machine.ps1" %*
echo.
pause
