@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop-pilot.ps1" %*
if errorlevel 1 pause
