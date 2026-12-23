@echo off
rem Double-click to start KandiCUT and open it in your browser.
cd /d "%~dp0"
title KandiCUT
set "NODE=node"
if exist "tools\node\node.exe" set "NODE=tools\node\node.exe"
"%NODE%" server\index.js --open
if errorlevel 1 pause
