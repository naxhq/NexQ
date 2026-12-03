@echo off
setlocal
rem Load MSVC for this build only. Existing developer shells already have it.
if defined VSCMD_VER goto configured
for %%R in ("%ProgramFiles(x86)%" "%ProgramFiles%") do (
  for %%V in (18 2022 2019) do (
    for %%E in (BuildTools Community Professional Enterprise) do (
      if exist "%%~R\Microsoft Visual Studio\%%V\%%E\Common7\Tools\VsDevCmd.bat" (
        call "%%~R\Microsoft Visual Studio\%%V\%%E\Common7\Tools\VsDevCmd.bat" -no_logo -arch=x64 >nul
        goto configured
      )
    )
  )
)
echo Could not find Visual Studio C++ Build Tools. Install the Desktop development with C++ workload. 1>&2
exit /b 1
:configured
if not defined LIBCLANG_PATH if exist "%LOCALAPPDATA%\NexQ\build-tools\libclang\libclang.dll" set "LIBCLANG_PATH=%LOCALAPPDATA%\NexQ\build-tools\libclang"
rem The ccache bundled with Strawberry Perl cannot handle this Windows user path.
if not defined GGML_CCACHE set "GGML_CCACHE=OFF"
cargo %*
exit /b %ERRORLEVEL%
