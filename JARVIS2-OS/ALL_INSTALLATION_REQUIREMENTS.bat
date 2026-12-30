@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "LOG=%~dp0installation_log.txt"
echo =============================================================== > "%LOG%"
echo JARVIS2-OS Installation Log — %DATE% %TIME% >> "%LOG%"
echo =============================================================== >> "%LOG%"

echo.
echo ===============================================================
echo   JARVIS2-OS — ALL INSTALLATION REQUIREMENTS
echo ===============================================================
echo   Log file: %LOG%
echo.

REM ── 1. Detect Python ──
set "PY="
where py >nul 2>&1
if %errorlevel%==0 set "PY=py -3"
if not defined PY (
  where python >nul 2>&1
  if %errorlevel%==0 set "PY=python"
)
if not defined PY (
  echo [ERROR] Python was NOT found on PATH.
  echo         Install Python 3.11 or 3.12 from https://www.python.org/downloads/
  echo         and check "Add Python to PATH" during setup.
  echo [ERROR] Python not found >> "%LOG%"
  pause
  exit /b 1
)

for /f "tokens=*" %%v in ('%PY% -c "import sys; print(f\"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}\")"') do set "PYVER=%%v"
echo [OK] Detected Python %PYVER% (%PY%)
echo [OK] Python %PYVER% (%PY%) >> "%LOG%"

%PY% -c "import sys; sys.exit(0 if (3,10) <= sys.version_info[:2] <= (3,13) else 1)"
if errorlevel 1 (
  echo [WARNING] Python %PYVER% is outside the tested 3.10-3.13 range. Some wheels may fail.
  echo [WARNING] Untested Python version %PYVER% >> "%LOG%"
)

REM ── 2. Check / upgrade pip ──
echo.
echo [1/5] Checking pip...
%PY% -m pip --version >> "%LOG%" 2>&1
if errorlevel 1 (
  echo [INFO] pip missing — bootstrapping with ensurepip...
  %PY% -m ensurepip --upgrade >> "%LOG%" 2>&1
  if errorlevel 1 (
    echo [ERROR] Failed to install pip. See %LOG%
    pause
    exit /b 1
  )
)
%PY% -m pip install --upgrade pip wheel >> "%LOG%" 2>&1
echo [OK] pip is ready.

REM ── 3. Install primary project dependencies from requirements.txt ──
echo.
echo [2/5] Installing JARVIS2-OS dependencies from requirements.txt...
if not exist "requirements.txt" (
  echo [ERROR] requirements.txt not found in %CD%
  echo [ERROR] requirements.txt missing >> "%LOG%"
  pause
  exit /b 1
)
%PY% -m pip install -r requirements.txt --upgrade-strategy only-if-needed >> "%LOG%" 2>&1
if errorlevel 1 (
  echo [WARNING] Bulk install reported an error. Retrying packages individually...
  echo [WARNING] Bulk install failed — retrying line by line >> "%LOG%"
  for /f "usebackq eol=# tokens=1 delims=#" %%p in ("requirements.txt") do (
    set "PKG=%%p"
    set "PKG=!PKG: =!"
    if not "!PKG!"=="" (
      echo   - Installing %%p
      %PY% -m pip install "%%p" >> "%LOG%" 2>&1
      if errorlevel 1 (
        echo   [FAILED] %%p — see %LOG% for exact reason
        echo   [FAILED] %%p >> "%LOG%"
      )
    )
  )
) else (
  echo [OK] requirements.txt installed successfully.
)

REM ── 4. Ensure Bengali TTS, microphone audio, and AI provider SDKs ──
echo.
echo [3/5] Ensuring Bengali TTS, microphone audio, and AI provider SDKs...
for %%P in (edge-tts sounddevice numpy google-genai requests pyttsx3 onnxruntime piper-tts PyQt6) do (
  echo   - Checking %%P
  %PY% -m pip install --upgrade-strategy only-if-needed "%%P" >> "%LOG%" 2>&1
  if errorlevel 1 (
    echo   [FAILED] %%P — check %LOG%
    echo   [FAILED] Extra check %%P >> "%LOG%"
  )
)

REM ── 5. Verify key Python imports ──
echo.
echo [4/5] Verifying installed Python modules...
%PY% -c "import sys; mods=[('PyQt6','PyQt6 (Notch HUD & Settings UI)'),('sounddevice','sounddevice (Microphone & Audio)'),('numpy','numpy (Audio resampling & metering)'),('google.genai','google-genai (Gemini AI)'),('edge_tts','edge-tts (Bengali neural TTS)'),('requests','requests (Grok / Custom AI APIs)'),('pyttsx3','pyttsx3 (Windows SAPI5 offline TTS)'),('onnxruntime','onnxruntime (Local ONNX voice)'),('PIL','Pillow (Images / avatars)')]; bad=[]; [print('  [OK]     ',l) if (__import__(m) or True) else None for m,l in []];" 2>nul
%PY% -c "import sys; mods=[('PyQt6','PyQt6 (Notch HUD & Settings UI)'),('sounddevice','sounddevice (Microphone & Audio)'),('numpy','numpy (Audio resampling & metering)'),('google.genai','google-genai (Gemini AI)'),('edge_tts','edge-tts (Bengali neural TTS)'),('requests','requests (Grok / Custom AI APIs)'),('pyttsx3','pyttsx3 (Windows SAPI5 offline TTS)'),('onnxruntime','onnxruntime (Local ONNX voice)'),('PIL','Pillow (Images / avatars)')]; failed=[]
for m,l in mods:
    try:
        __import__(m); print('  [OK]     ', l)
    except Exception as e:
        print('  [MISSING]', l, '->', e); failed.append((m, str(e)))
if failed:
    print('\n[ACTION REQUIRED] Failed imports:'); [print('  -', m, ':', e) for m,e in failed]; sys.exit(2)
"
if errorlevel 1 (
  echo [WARNING] One or more imports failed. Check %LOG% for details.
  echo [WARNING] Import verification failed >> "%LOG%"
) else (
  echo [OK] All core imports verified!
  echo [OK] All core imports verified >> "%LOG%"
)

REM ── 6. Check optional external binaries & microphone devices ──
echo.
echo [5/5] Checking optional external tools and microphone input...
where ffmpeg >nul 2>&1
if %errorlevel%==0 (
  echo   [OK] ffmpeg found on PATH
  echo   [OK] ffmpeg found >> "%LOG%"
) else (
  echo   [INFO] ffmpeg not found (optional — audio playback works via miniaudio/sounddevice)
  echo   [INFO] ffmpeg missing (optional) >> "%LOG%"
)

%PY% -c "import sounddevice as sd; devs=[d for d in sd.query_devices() if d.get('max_input_channels',0)>0]; print(f'  [OK] Detected {len(devs)} microphone input device(s).')"
if errorlevel 1 (
  echo   [WARNING] Could not probe microphone devices. Check Windows Privacy - Microphone.
)

echo.
echo ===============================================================
echo   Installation complete. Log saved to: %LOG%
echo   Start JARVIS with: run_jarvis.bat
echo ===============================================================
pause
