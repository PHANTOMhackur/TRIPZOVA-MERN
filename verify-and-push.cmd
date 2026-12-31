@echo off
rem Tests and builds TRIPZOVA on this PC, then commits and pushes the
rem development branch. Stops at the first failure. Never touches main,
rem so it cannot change the live site.
setlocal
cd /d "%~dp0"

for /f %%b in ('git branch --show-current') do set BRANCH=%%b
if not "%BRANCH%"=="tripzova-v2-rebuild" (
  echo Current branch is "%BRANCH%". Switch to tripzova-v2-rebuild first.
  exit /b 1
)

echo.
echo [1/4] Server tests, using a throwaway database
set NODE_ENV=test
pushd server
call node --test --test-concurrency=3 "test/*.test.js" > "%TEMP%\tripzova-tests.log" 2>&1
set RESULT=%ERRORLEVEL%
popd
set NODE_ENV=
findstr /b /c:"# tests" /c:"# pass" /c:"# fail" "%TEMP%\tripzova-tests.log"
if not "%RESULT%"=="0" (
  findstr /b /c:"not ok" "%TEMP%\tripzova-tests.log"
  echo Tests failed. Nothing was pushed. Full log: %TEMP%\tripzova-tests.log
  exit /b 1
)

echo.
echo [2/4] Production build check
set TRIPZOVA_DEPLOY_TARGET=local
call npm --prefix client run build
if errorlevel 1 (
  echo Build failed. Nothing was pushed.
  exit /b 1
)
set TRIPZOVA_DEPLOY_TARGET=

echo.
echo [3/4] Commit
git add -A
if errorlevel 1 exit /b 1
git diff --cached --name-only | findstr /r /c:"\.env$" >nul
if not errorlevel 1 (
  echo An .env file is staged. Stopping so no secret is published.
  git reset >nul
  exit /b 1
)
git diff --cached --quiet
if errorlevel 1 (
  git commit -m "TRIPZOVA V2: booking engine, dashboards, payment fixes and 3D redesign"
  if errorlevel 1 exit /b 1
)

echo.
echo [4/4] Push to GitHub
git push origin tripzova-v2-rebuild
if errorlevel 1 (
  echo Push failed. Your work is safely committed on this PC.
  exit /b 1
)
echo.
echo Done. Branch tripzova-v2-rebuild is on GitHub. The live site is unchanged.
