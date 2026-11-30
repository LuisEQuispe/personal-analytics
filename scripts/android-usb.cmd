@echo off
setlocal
cd /d "%~dp0.."
call scripts\android-env.cmd
if errorlevel 1 exit /b 1
adb -d get-state
if errorlevel 1 exit /b 1
adb -d reverse tcp:8081 tcp:8081
if errorlevel 1 exit /b 1
rem CNG keeps app.json/plugins authoritative. No Expo Go or extra dev-client dependency.
if not exist android\gradlew.bat (
  call npx.cmd expo prebuild --platform android --no-install
  if errorlevel 1 exit /b 1
)
if not defined PAA_ANDROID_ABIS set "PAA_ANDROID_ABIS=arm64-v8a"
call android\gradlew.bat -p android :app:assembleDebug -PreactNativeArchitectures=%PAA_ANDROID_ABIS% --init-script ../scripts/android-cmake.init.gradle --console=plain
if errorlevel 1 exit /b 1
adb -d install -r android\app\build\outputs\apk\debug\app-debug.apk
if errorlevel 1 exit /b 1
adb -d shell am start -n com.personalanalytics.app/.MainActivity
if errorlevel 1 exit /b 1
echo Native debug installed without clearing storage. Keep Metro on port 8081 in another terminal.
exit /b 0
