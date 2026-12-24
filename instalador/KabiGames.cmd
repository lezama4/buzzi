@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0lanzar.ps1" -Raiz "%~dp0."
if errorlevel 1 pause
