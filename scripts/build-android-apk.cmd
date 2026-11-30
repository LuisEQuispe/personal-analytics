@echo off
setlocal
cd /d "%~dp0.."

call scripts\android-env.cmd
if errorlevel 1 exit /b 1
if not defined EXPO_PUBLIC_DEMO set "EXPO_PUBLIC_DEMO=0"
if not "%EXPO_PUBLIC_DEMO%"=="0" if not "%EXPO_PUBLIC_DEMO%"=="1" (
  echo ERROR: EXPO_PUBLIC_DEMO must be 0 or 1.
  exit /b 1
)
set "PAA_APK_MODE=normal"
if "%EXPO_PUBLIC_DEMO%"=="1" set "PAA_APK_MODE=demo"
if "%PAA_INTERNAL_TEST%"=="1" set "PAA_APK_MODE=internal-test"
if not exist "%ANDROID_HOME%\platforms\android-37\android.jar" if not exist "%ANDROID_HOME%\platforms\android-37.0\android.jar" (
  echo ERROR: Install Android SDK Platform 37.0 in SDK Manager.
  exit /b 1
)
if not exist "%ANDROID_HOME%\build-tools\37.0.0\aapt2.exe" (
  echo ERROR: Install Android SDK Build-Tools 37.0.0 in SDK Manager.
  exit /b 1
)
if not exist "%ANDROID_HOME%\ndk\27.1.12297006\source.properties" (
  echo ERROR: Install NDK 27.1.12297006 in SDK Manager - Show Package Details.
  exit /b 1
)
if not exist "%ANDROID_HOME%\cmake\4.1.2\bin\ninja.exe" (
  echo ERROR: Install CMake 4.1.2 in SDK Manager - supplies Ninja 1.12.1 for Windows paths.
  exit /b 1
)
rem Generate through Expo CNG; never patch native build files manually.
if exist android\app\debug.keystore (
  if not exist .expo\native-signing-build mkdir .expo\native-signing-build
  if exist .expo\native-signing-build\debug.keystore (
    fc /b android\app\debug.keystore .expo\native-signing-build\debug.keystore >nul
    if errorlevel 1 (
      echo ERROR: Signing key differs from the preserved local key. Check before continuing.
      exit /b 1
    )
  ) else (
    copy /y android\app\debug.keystore .expo\native-signing-build\debug.keystore >nul
    if errorlevel 1 exit /b 1
  )
)
call npx.cmd expo prebuild --platform android --no-install
if errorlevel 1 exit /b 1
if exist .expo\native-signing-build\debug.keystore copy /y .expo\native-signing-build\debug.keystore android\app\debug.keystore >nul
rem Release bundles JS and assets. The generated template uses its test signing key.
rem Rerun only bundling so switching EXPO_PUBLIC_DEMO never reuses the other mode.
if not defined PAA_ANDROID_ABIS set "PAA_ANDROID_ABIS=arm64-v8a"
call android\gradlew.bat -p android :app:createBundleReleaseJsAndAssets --rerun :app:assembleRelease -PreactNativeArchitectures=%PAA_ANDROID_ABIS% --init-script ../scripts/android-cmake.init.gradle --console=plain
if errorlevel 1 exit /b 1
if not exist "android\app\build\outputs\apk\release\app-release.apk" (
  echo ERROR: Gradle finished but the expected APK was not generated.
  exit /b 1
)
echo APK: android\app\build\outputs\apk\release\app-release.apk
if not exist .expo\apk mkdir .expo\apk
copy /y android\app\build\outputs\apk\release\app-release.apk .expo\apk\personal-analytics-%PAA_APK_MODE%.apk >nul
if errorlevel 1 exit /b 1
echo Mode-specific copy: .expo\apk\personal-analytics-%PAA_APK_MODE%.apk
echo Local test signing only. Not configured for store distribution.
