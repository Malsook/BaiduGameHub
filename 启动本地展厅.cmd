@echo off
setlocal
cd /d "%~dp0"
python "%~dp0tools\local-hub.py" --open
if errorlevel 1 pause
