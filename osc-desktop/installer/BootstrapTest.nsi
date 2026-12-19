Unicode true
Name "OpenStarCloud Bootstrap Test"
OutFile "..\dist\BootstrapTest.exe"
InstallDir "[workspace]\osc_desktop\build\bootstrap_test"
RequestExecutionLevel user
SilentInstall silent
SetCompress off
Icon "..\src\app.ico"

Section
  SetOutPath "$INSTDIR"
  File "..\dist\WizardDemo.exe"
  File "..\dist\WizardDemo-*.bin"
  CreateDirectory "$INSTDIR\tmp"

  ; 自检：引导目录可写
  FileOpen $2 "$INSTDIR\write-test.tmp" w
  IfErrors 0 write_ok
    MessageBox MB_ICONSTOP "无法写入 $INSTDIR。请检查安全软件/磁盘权限。"
    Abort
  write_ok:
  FileWrite $2 "ok"
  FileClose $2
  Delete "$INSTDIR\write-test.tmp"

  ; 引导脚本：先设 TEMP/TMP，再以 /TEMP 启动内层 setup
  FileOpen $0 "$INSTDIR\run-inner.cmd" w
  FileWrite $0 "@echo off$\r$\n"
  FileWrite $0 "set $\"TEMP=$INSTDIR\tmp$\"$\r$\n"
  FileWrite $0 "set $\"TMP=$INSTDIR\tmp$\"$\r$\n"
  FileWrite $0 "$\"$INSTDIR\WizardDemo.exe$\" $\"/TEMP=$INSTDIR\tmp$\"$\r$\n"
  FileWrite $0 "exit /b %ERRORLEVEL%$\r$\n"
  FileClose $0

  FileOpen $0 "$INSTDIR\install.log" w
  FileWrite $0 "bootstrap=$INSTDIR$\r$\n"
  FileWrite $0 "temp=$INSTDIR\tmp$\r$\n"
  FileClose $0

  ExecWait '"$SYSDIR\cmd.exe" /d /c call "$INSTDIR\run-inner.cmd"' $1

  FileOpen $0 "$INSTDIR\install.log" a
  FileWrite $0 "innerExit=$1$\r$\n"
  FileClose $0

  MessageBox MB_OK "Bootstrap test done. innerExit=$1"
SectionEnd
