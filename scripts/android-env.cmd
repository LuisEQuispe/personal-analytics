@echo off
rem Called by local scripts: process environment only; no setx or system changes.
where node.exe >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js must be available in this terminal.
  exit /b 1
)
if not defined JAVA_HOME if exist "%LOCALAPPDATA%\Programs\Android Studio\jbr\bin\java.exe" set "JAVA_HOME=%LOCALAPPDATA%\Programs\Android Studio\jbr"
if not defined JAVA_HOME if exist "%ProgramFiles%\Android\Android Studio\jbr\bin\java.exe" set "JAVA_HOME=%ProgramFiles%\Android\Android Studio\jbr"
if not exist "%JAVA_HOME%\bin\java.exe" (
  echo ERROR: JAVA_HOME must point to the installed Android Studio JDK.
  exit /b 1
)
if not exist "%JAVA_HOME%\bin\javac.exe" (
  echo ERROR: JAVA_HOME must contain a complete JDK, not only a runtime.
  exit /b 1
)
if not defined ANDROID_HOME if defined ANDROID_SDK_ROOT set "ANDROID_HOME=%ANDROID_SDK_ROOT%"
if not defined ANDROID_HOME if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
if not exist "%ANDROID_HOME%\platform-tools\adb.exe" (
  echo ERROR: Android SDK Platform-Tools not found. Set ANDROID_HOME in this terminal.
  exit /b 1
)
set "PATH=%JAVA_HOME%\bin;%ANDROID_HOME%\platform-tools;%PATH%"
exit /b 0
