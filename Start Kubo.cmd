@echo off
setlocal DisableDelayedExpansion
pushd "%~dp0" || goto failed
set "VERCEL="
set "SUPABASE_DB_URL="
set "KUBO_HOST_PASSWORD="
set "DB_PATH=kubo.sqlite"
set "PUBLIC_URL="
set "PORT=3000"
set "KUBO_OPEN_BROWSER=1"
if defined KUBO_TEST_PORT set "PORT=%KUBO_TEST_PORT%"
if defined KUBO_NO_BROWSER set "KUBO_OPEN_BROWSER="
if exist "runtime\node.exe" if exist "node_modules\express\package.json" (
  "runtime\node.exe" server\index.js
  if errorlevel 1 goto failed
  goto done
)
set "triedInstall="
:checkNode
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major>22 || major===22 && minor>=16 ? 0 : 1)" >nul 2>&1 && where npm.cmd >nul 2>&1 && goto packages
if defined triedInstall goto nodeHelp
set triedInstall=1
echo Installing Node.js LTS using Windows Package Manager...
winget install --id OpenJS.NodeJS.LTS --exact --source winget || goto nodeHelp
set "PATH=%ProgramFiles%\nodejs;%PATH%"
goto checkNode
:packages
echo Checking Kubo packages...
call npm.cmd ls --omit=dev --all --silent >nul 2>&1 && goto launch
call npm.cmd ci --no-audit --no-fund || goto failed
:launch
node server\index.js
if errorlevel 1 goto failed
:done
popd
exit /b 0
:nodeHelp
echo Install Node.js LTS from https://nodejs.org/ and reopen this file.
:failed
echo Kubo could not start. Extract the complete ZIP to a writable folder.
pause
exit /b 1
