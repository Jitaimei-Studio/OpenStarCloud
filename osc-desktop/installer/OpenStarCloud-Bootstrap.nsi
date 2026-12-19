Unicode true
!include LogicLib.nsh

Name "OpenStarCloud 桌面版 0.1.6"
OutFile "..\dist\OpenStarCloud-Setup-0.1.6.exe"
InstallDir "$LOCALAPPDATA\OpenStarCloud\setup"
RequestExecutionLevel admin
SilentInstall silent
SetCompressor zlib
Icon "..\src\app.ico"
VIProductVersion "0.1.6.0"
VIAddVersionKey "ProductName" "OpenStarCloud 桌面版"
VIAddVersionKey "FileDescription" "OpenStarCloud 桌面版安装程序（自解压引导）"
VIAddVersionKey "FileVersion" "0.1.6.0"
VIAddVersionKey "ProductVersion" "0.1.6"

Section
  ; 外层只负责解压内层到 LocalAppData；内层用 /TEMP 指向同目录 tmp。
  SetOutPath "$INSTDIR"
  File "..\dist\OpenStarCloud-Setup-0.1.6-inner.exe"
  File "..\dist\OpenStarCloud-Setup-0.1.6-inner-*.bin"
  CreateDirectory "$INSTDIR\tmp"

  ; 引导目录自检：失败时给出具体路径，而不是 Inno 的“错误 5”。
  FileOpen $2 "$INSTDIR\write-test.tmp" w
  IfErrors write_failed write_ok
  write_failed:
    MessageBox MB_ICONSTOP "无法写入自解压目录：$INSTDIR$\r$\n$\r$\n请检查安全软件（杀毒/勒索防护）、磁盘权限或换一个用户目录。"
    Abort
  write_ok:
  FileWrite $2 "ok"
  FileClose $2
  Delete "$INSTDIR\write-test.tmp"

  ; 内层启动脚本：核心是同时设置 TEMP/TMP 并传 /TEMP。
  FileOpen $0 "$INSTDIR\run-inner.cmd" w
  FileWrite $0 "@echo off$\r$\n"
  FileWrite $0 "set $\"TEMP=$INSTDIR\tmp$\"$\r$\n"
  FileWrite $0 "set $\"TMP=$INSTDIR\tmp$\"$\r$\n"
  FileWrite $0 "$\"$INSTDIR\OpenStarCloud-Setup-0.1.6-inner.exe$\" $\"/TEMP=$INSTDIR\tmp$\"$\r$\n"
  FileWrite $0 "exit /b %ERRORLEVEL%$\r$\n"
  FileClose $0

  FileOpen $0 "$LOCALAPPDATA\OpenStarCloud\install.log" w
  FileWrite $0 "bootstrap=$INSTDIR$\r$\n"
  FileWrite $0 "temp=$INSTDIR\tmp$\r$\n"
  FileWrite $0 "setup=$INSTDIR\OpenStarCloud-Setup-0.1.6-inner.exe$\r$\n"
  FileClose $0

  ExecWait '"$SYSDIR\cmd.exe" /d /c call "$INSTDIR\run-inner.cmd"' $1

  FileOpen $0 "$LOCALAPPDATA\OpenStarCloud\install.log" a
  FileWrite $0 "innerExit=$1$\r$\n"
  FileClose $0

  ${If} $1 == 0
    RMDir /r "$INSTDIR"
  ${ElseIf} $1 == 1
    ; 用户在 Inno 向导中取消，不算安装失败。
    RMDir /r "$INSTDIR"
  ${Else}
    MessageBox MB_ICONSTOP "安装失败，内层 setup 退出码：$1$\r$\n$\r$\n日志：$LOCALAPPDATA\OpenStarCloud\install.log$\r$\n自解压目录：$INSTDIR$\r$\n$\r$\n请检查安全软件/磁盘权限，或把日志发给开发者。"
  ${EndIf}
SectionEnd
