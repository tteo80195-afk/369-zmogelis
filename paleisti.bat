@echo off
chcp 65001 >nul
title Skalpelis
cd /d "%~dp0"

echo ================================================
echo   Skalpelis - 3D operaciju zaidimas
echo ================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [!] Nerastas Node.js - be jo zaidimas nepasileis.
  echo.
  echo     1. Atsidarys puslapis https://nodejs.org
  echo     2. Atsisiuskite ir idiekite versija "LTS" ^(spauskite "Next" iki galo^).
  echo     3. Uzdarykite si langa ir vel dukart spustelekite paleisti.bat
  echo.
  start "" https://nodejs.org/
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%v in ('node -v') do set NODEVER=%%v
set NODEVER=%NODEVER:v=%
if %NODEVER% LSS 20 (
  echo [!] Jusu Node.js per senas ^(reikia 20 ar naujesnio^). Idiekite nauja "LTS" is https://nodejs.org
  start "" https://nodejs.org/
  pause
  exit /b 1
)

if not exist node_modules (
  echo Pirma karta diegiamos reikalingos dalys. Tai gali uztrukti kelias minutes...
  call npm install
  if errorlevel 1 (
    echo.
    echo [!] Diegimas nepavyko. Patikrinkite interneto rysi ir bandykite dar karta.
    pause
    exit /b 1
  )
)

echo.
echo Zaidimas paleidziamas. Narsykle atsidarys po keliu sekundziu: http://localhost:8080
echo Noredami isjungti, uzdarykite si langa.
echo.
start "" cmd /c "timeout /t 10 >nul & start http://localhost:8080"
call npm start
pause
