@echo off
rem Double-click to start MNL VODs and open it in your browser.
cd /d "%~dp0"
title MNL VODs
node server\index.js --open
if errorlevel 1 pause
