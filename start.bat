@echo off
rem Double-click to start KeyTint and open it in your browser.
cd /d "%~dp0"
node serve.mjs --open
if errorlevel 1 pause
