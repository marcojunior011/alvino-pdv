@echo off
title Gerar instalador do Alvino PDV
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao encontrado.
  echo Instale a versao LTS em https://nodejs.org e execute este arquivo de novo.
  pause
  exit /b 1
)
echo [1/2] Instalando dependencias (pode demorar alguns minutos)...
call npm install
if errorlevel 1 goto erro
echo.
echo [2/2] Gerando o instalador...
call npm run dist
if errorlevel 1 goto erro
echo.
echo Pronto! O instalador esta na pasta "dist".
start "" "%~dp0dist"
pause
exit /b 0
:erro
echo.
echo Algo deu errado. Copie a mensagem acima e envie para analise.
pause
exit /b 1
