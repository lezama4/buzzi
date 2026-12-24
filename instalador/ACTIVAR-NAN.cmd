@echo off
title KabiGames - Frases de la IA
cd /d "%~dp0"
if not exist "%~dp0nan.ps1" goto falta
if not exist "%~dp0..\supervisor\index.js" goto falta
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0nan.ps1"
goto fin
:falta
echo Primero hay que descomprimir el zip entero: clic derecho sobre el zip, Extraer todo.
echo Despues abre la carpeta extraida y repite el doble clic.
:fin
echo.
echo Puedes leer el mensaje de arriba con calma. Esta ventana no se cierra sola.
pause
