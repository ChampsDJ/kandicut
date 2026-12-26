@echo off
rem Double-click to start KandiCUT and open it in your browser.
cd /d "%~dp0.."
title KandiCUT
node server\index.js --open
if errorlevel 1 pause
