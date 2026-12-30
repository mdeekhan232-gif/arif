@echo off
setlocal
cd /d "%~dp0"

set "PY="
where py >nul 2>&1
if %errorlevel%==0 set "PY=py -3"
if not defined PY (
  where python >nul 2>&1
  if %errorlevel%==0 set "PY=python"
)
if not defined PY (
  echo Python was not found.
  echo Install Python 3.11+ and enable Add Python to PATH.
  pause
  exit /b 1
)

echo Checking JARVIS2-OS dependencies (including edge-tts for Bengali fallback)...
%PY% -c "import PyQt6" >nul 2>&1
if errorlevel 1 (
  %PY% -m pip install -r requirements.txt
)
%PY% -c "import edge_tts" >nul 2>&1
if errorlevel 1 (
  echo Installing edge-tts for natural Bengali neural voice fallback...
  %PY% -m pip install edge-tts
)

echo Launching JARVIS2-OS with Dynamic Island HUD and Bengali Voice...
%PY% main.py
if errorlevel 1 (
  echo.
  echo JARVIS exited with an error. Check jarvis_startup_error.log for details.
  pause
)
