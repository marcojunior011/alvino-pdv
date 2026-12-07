@echo off
title Testar o Alvino PDV (sem instalar)
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao encontrado. Instale a versao LTS em https://nodejs.org
  pause
  exit /b 1
)
call npm install
if errorlevel 1 goto erro
call npm start
exit /b 0
:erro
echo.
echo Algo deu errado. Copie a mensagem acima e envie para analise.
pause
exit /b 1
