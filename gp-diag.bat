@echo off
chcp 65001 >nul
setlocal
set "OUT=%USERPROFILE%\Desktop\gp-diag.txt"

echo === GranatovPlayer diagnostics === > "%OUT%"
echo Date: %DATE% %TIME% >> "%OUT%"
echo User: %USERPROFILE% >> "%OUT%"
echo. >> "%OUT%"

echo --- OS --- >> "%OUT%"
powershell -NoProfile -Command "(Get-CimInstance Win32_OperatingSystem).Caption + ' | ' + (Get-CimInstance Win32_OperatingSystem).Version" >> "%OUT%" 2>&1
echo. >> "%OUT%"

echo --- Installed app dir: %LOCALAPPDATA%\Programs\GranatovPlayer --- >> "%OUT%"
dir /a "%LOCALAPPDATA%\Programs\GranatovPlayer" >> "%OUT%" 2>&1
echo. >> "%OUT%"

echo --- User data dir: %APPDATA%\GranatovPlayer --- >> "%OUT%"
dir /a /s "%APPDATA%\GranatovPlayer" >> "%OUT%" 2>&1
echo. >> "%OUT%"

echo --- Setup files (Downloads and Desktop) --- >> "%OUT%"
dir /a "%USERPROFILE%\Downloads\GranatovPlayer*" >> "%OUT%" 2>&1
dir /a "%USERPROFILE%\Desktop\GranatovPlayer*" >> "%OUT%" 2>&1
echo. >> "%OUT%"

echo --- Launch test --- >> "%OUT%"
if not exist "%LOCALAPPDATA%\Programs\GranatovPlayer\GranatovPlayer.exe" goto noexe
echo Starting app now. If a window appears - just look at it, then close it. >> "%OUT%"
start "" "%LOCALAPPDATA%\Programs\GranatovPlayer\GranatovPlayer.exe"
timeout /t 12 /nobreak >nul
tasklist /fi "imagename eq GranatovPlayer.exe" >> "%OUT%" 2>&1
echo (if "No tasks" above - process died within 12 seconds) >> "%OUT%"
goto afterexe
:noexe
echo EXE NOT FOUND - app was never installed >> "%OUT%"
:afterexe
echo. >> "%OUT%"

echo --- Last 30 application errors from Event Log --- >> "%OUT%"
powershell -NoProfile -Command "try { Get-WinEvent -FilterHashtable @{LogName='Application';Level=2} -MaxEvents 30 | ForEach-Object { '=== ' + $_.TimeCreated + ' | ' + $_.ProviderName; $_.Message } } catch { 'ERROR: ' + $_.Exception.Message }" >> "%OUT%" 2>&1
echo. >> "%OUT%"

echo --- Windows Defender threats --- >> "%OUT%"
powershell -NoProfile -Command "try { $t = @(Get-MpThreatDetection); if ($t.Count -eq 0) { 'none detected' } else { $t | Select-Object -First 10 | ForEach-Object { $_.ThreatID.ToString() + ' ' + $_.InitialDetectionTime } } } catch { 'check unavailable: ' + $_.Exception.Message }" >> "%OUT%" 2>&1
echo. >> "%OUT%"

echo === DONE === >> "%OUT%"
echo.
echo Saved to: %OUT%
echo Send this file (gp-diag.txt) to the developer.
pause
