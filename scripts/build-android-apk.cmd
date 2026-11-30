@echo off
setlocal
cd /d "%~dp0.."
call scripts\android-env.cmd
if errorlevel 1 exit /b 1
node scripts\android-run.mjs release
exit /b %errorlevel%
