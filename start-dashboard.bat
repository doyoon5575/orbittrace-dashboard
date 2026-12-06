@echo off
cd /d "%~dp0"
echo Starting orbittrace // POLYMARKET BOT dashboard at http://127.0.0.1:8787 ...
start "" "http://127.0.0.1:8787"
node server.mjs
pause
