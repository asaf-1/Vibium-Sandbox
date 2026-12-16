@echo off
cd /d "%~dp0"
node scripts\center.mjs --open
if errorlevel 1 pause
