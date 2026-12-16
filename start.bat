@echo off
rem Start Homebrew Tracker without Docker (Windows).
rem Double-click this file. Stop it with Ctrl+C or by closing the window.
rem The first run sets things up and takes a minute; later runs start in seconds.
setlocal
cd /d "%~dp0"

rem ---- Settings you can change ---------------------------------------------
rem Port: the address will be http://localhost:9999
set APP_PORT=9999
rem Your time zone, used for package and ship reminders. List of names:
rem https://en.wikipedia.org/wiki/List_of_tz_database_time_zones
set TZ=America/Los_Angeles
set MAX_UPLOAD_MB=15
rem 0.0.0.0 lets phones and other computers on your network connect
set HOST=127.0.0.1
rem --------------------------------------------------------------------------

rem Windows SQLite has no unix-dotfile locking; use the normal Windows one.
set SQLITE_VFS=win32

if exist ".venv\Scripts\python.exe" goto install

set PY=
where py >nul 2>nul && set PY=py -3
if not defined PY where python >nul 2>nul && set PY=python
if not defined PY goto nopython
%PY% -c "import sys; sys.exit(sys.version_info < (3, 10))" >nul 2>nul || goto nopython

echo First run: setting up (this takes a minute)...
%PY% -m venv .venv
if errorlevel 1 goto novenv

:install
echo Checking requirements...
".venv\Scripts\python.exe" -m pip install --quiet --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto pipfailed

echo.
echo Homebrew Tracker is starting at http://localhost:%APP_PORT%
echo Leave this window open while you use it. Press Ctrl+C to stop.
echo.
start "" /min cmd /c "timeout /t 3 /nobreak >nul & start "" http://localhost:%APP_PORT%"
".venv\Scripts\python.exe" -m uvicorn app.main:app --host %HOST% --port %APP_PORT%
pause
exit /b

:nopython
echo Python 3.10 or newer is needed (3.12 or newer recommended).
echo Install it from https://www.python.org/downloads/ and tick
echo "Add python.exe to PATH" in the installer, then run this file again.
pause
exit /b 1

:novenv
if exist .venv rmdir /s /q .venv
echo Could not create the Python environment. Try reinstalling Python.
pause
exit /b 1

:pipfailed
echo Installing requirements failed. Check your internet connection and try again.
pause
exit /b 1
