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
  echo [ERROR] Python was not found.
  echo Install Python 3.11+ and enable "Add Python to PATH".
  echo Then run ALL_INSTALLATION_REQUIREMENTS.bat first.
  pause
  exit /b 1
)

%PY% -c "import PyQt6, sounddevice, edge_tts" >nul 2>&1
if errorlevel 1 (
  echo [INFO] Missing required packages detected. Running ALL_INSTALLATION_REQUIREMENTS.bat...
  call "%~dp0ALL_INSTALLATION_REQUIREMENTS.bat"
)

%PY% main.py
if errorlevel 1 (
  echo.
  echo [ERROR] J.A.R.V.I.S exited with an error.
  echo Check jarvis_startup_error.log for exact details.
  echo If a module is missing, run ALL_INSTALLATION_REQUIREMENTS.bat.
  pause
)
