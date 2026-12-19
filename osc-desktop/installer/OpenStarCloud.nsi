; OpenStarCloud Desktop installer (NSIS 3.x, Unicode)
; Builds one setup exe containing: WPF shell, both OpenList architectures,
; and the offline .NET Framework 4.0 installer.

Unicode true
SetCompressor /SOLID lzma
SetCompressorDictSize 16
SetDatablockOptimize off
CRCCheck on
XPStyle on
ManifestDPIAware true
RequestExecutionLevel admin
AllowRootDirInstall false

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
!include "FileFunc.nsh"

!define APPNAME "OpenStarCloud"
!define APPVERSION "0.1.0"
!define APPVER4 "0.1.0.0"
!define PUBLISHER "OpenStarCloud"
!define APPEXE "OpenStarCloud.exe"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\OpenStarCloud"
!define SRCDIR ".."
!define BUILDDIR "..\build"
!define DLGDIR "..\backend\_dl"

Name "OpenStarCloud 桌面版"
Caption "OpenStarCloud 桌面版 ${APPVERSION} 安装程序"
OutFile "..\dist\OpenStarCloud-Setup-${APPVERSION}.exe"
InstallDir "$PROGRAMFILES\OpenStarCloud"
InstallDirRegKey HKLM "${UNINSTKEY}" "InstallLocation"
BrandingText "OpenStarCloud 桌面版 ${APPVERSION}"

VIProductVersion "${APPVER4}"
VIAddVersionKey /LANG=2052 "ProductName" "OpenStarCloud 桌面版"
VIAddVersionKey /LANG=2052 "FileDescription" "OpenStarCloud 桌面版安装程序"
VIAddVersionKey /LANG=2052 "FileVersion" "${APPVERSION}"
VIAddVersionKey /LANG=2052 "ProductVersion" "${APPVERSION}"
VIAddVersionKey /LANG=2052 "CompanyName" "${PUBLISHER}"
VIAddVersionKey /LANG=2052 "LegalCopyright" "${PUBLISHER}"

!define MUI_ABORTWARNING
!define MUI_ICON "${SRCDIR}\src\app.ico"
!define MUI_UNICON "${SRCDIR}\src\app.ico"
!define MUI_WELCOMEPAGE_TITLE "安装 OpenStarCloud 桌面版"
!define MUI_WELCOMEPAGE_TEXT "OpenStarCloud 桌面版把 OpenList 文件服务装进一个轻量桌面窗口，从 Windows 7 到 Windows 11 都能使用。$\r$\n$\r$\n安装包已内置：$\r$\n  · OpenList 后端（自动匹配 32 / 64 位）$\r$\n  · 兼容 IE 的前端页面（无需联网下载）$\r$\n  · .NET Framework 4.0 离线安装程序（缺少时自动安装）$\r$\n$\r$\n数据保存在当前用户的 LOCALAPPDATA\OpenStarCloud，卸载时会一并删除。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APPEXE}"
!define MUI_FINISHPAGE_RUN_TEXT "立即启动 OpenStarCloud"
!define MUI_FINISHPAGE_LINK "查看使用说明"
!define MUI_FINISHPAGE_LINK_LOCATION "$INSTDIR\使用说明.txt"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"

; ---------------------------------------------------------------------------

Function .onInit
  ${IfNot} ${AtLeastWinXP}
    MessageBox MB_ICONSTOP|MB_OK "OpenStarCloud 需要 Windows XP SP3 或更高版本。"
    Abort
  ${EndIf}

  ${If} ${RunningX64}
    SetRegView 64
    StrCpy $INSTDIR "$PROGRAMFILES64\OpenStarCloud"
  ${Else}
    SetRegView 32
    StrCpy $INSTDIR "$PROGRAMFILES\OpenStarCloud"
  ${EndIf}
  SetShellVarContext all
FunctionEnd

; Returns 1 in $R0 when .NET Framework 4.0 or newer is present.
Function CheckDotNet
  StrCpy $R0 0
  SetRegView 32
  ReadRegDWORD $R1 HKLM "SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full" "Install"
  ReadRegStr $R2 HKLM "SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full" "Release"
  ${If} $R1 == 1
  ${OrIf} $R2 != ""
    StrCpy $R0 1
  ${EndIf}
  ${If} ${RunningX64}
    SetRegView 64
    ReadRegDWORD $R1 HKLM "SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full" "Install"
    ReadRegStr $R2 HKLM "SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full" "Release"
    ${If} $R1 == 1
    ${OrIf} $R2 != ""
      StrCpy $R0 1
    ${EndIf}
    SetRegView 64
  ${Else}
    SetRegView 32
  ${EndIf}
FunctionEnd

Function EnsureDotNet
  Call CheckDotNet
  ${If} $R0 == 1
    DetailPrint ".NET Framework 4.0 已安装，跳过。"
    Return
  ${EndIf}

  DetailPrint "未检测到 .NET Framework 4.0，正在安装（约 2–5 分钟，请勿关闭窗口）…"
  SetOutPath "$PLUGINSDIR"
  File "${DLGDIR}\dotNetFx40_Full_x86_x64.exe"
  ExecWait '"$PLUGINSDIR\dotNetFx40_Full_x86_x64.exe" /q /norestart' $R3
  DetailPrint ".NET Framework 安装程序退出码：$R3"
  Call CheckDotNet
  ${If} $R0 != 1
    MessageBox MB_ICONSTOP|MB_OK "未能安装 .NET Framework 4.0。$\r$\n$\r$\n请先安装 .NET Framework 4.0（安装包内已附带 ndp40-x86-x64.exe），然后重新运行本安装程序。"
    Abort
  ${EndIf}
  ${If} $R3 == 3010
    MessageBox MB_ICONINFORMATION|MB_OK "已安装 .NET Framework 4.0。部分系统需要重启后才会生效。"
  ${EndIf}
FunctionEnd

; ---------------------------------------------------------------------------

Section "OpenStarCloud 主程序（必需）" SecMain
  SectionIn RO
  SetShellVarContext all

  ; Stop an existing installation before replacing files.
  IfFileExists "$INSTDIR\${APPEXE}" 0 no_old
    ExecWait '"$INSTDIR\${APPEXE}" --uninstall-clean' $R0
    Sleep 600
    ExecWait '"$SYSDIR\taskkill.exe" /IM ${APPEXE} /F' $R0
    Sleep 400
  no_old:

  SetOutPath "$INSTDIR"
  File "${BUILDDIR}\OpenStarCloud.exe"
  File "${SRCDIR}\installer\使用说明.txt"

  RMDir /r "$INSTDIR\backend"
  SetOutPath "$INSTDIR\backend"
  ${If} ${RunningX64}
    File /oname=openlist.exe "${BUILDDIR}\openlist-amd64.exe"
  ${Else}
    File /oname=openlist.exe "${BUILDDIR}\openlist-386.exe"
  ${EndIf}

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\OpenStarCloud"
  CreateShortCut "$SMPROGRAMS\OpenStarCloud\OpenStarCloud.lnk" "$INSTDIR\${APPEXE}" "" "$INSTDIR\${APPEXE}" 0
  CreateShortCut "$SMPROGRAMS\OpenStarCloud\卸载 OpenStarCloud.lnk" "$INSTDIR\Uninstall.exe"

  ${If} ${RunningX64}
    SetRegView 64
  ${Else}
    SetRegView 32
  ${EndIf}

  WriteRegStr HKLM "${UNINSTKEY}" "DisplayName" "OpenStarCloud 桌面版"
  WriteRegStr HKLM "${UNINSTKEY}" "DisplayVersion" "${APPVERSION}"
  WriteRegStr HKLM "${UNINSTKEY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKLM "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\${APPEXE},0"
  WriteRegStr HKLM "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKLM "${UNINSTKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKLM "${UNINSTKEY}" "UserLocalAppData" "$LOCALAPPDATA\OpenStarCloud"
  WriteRegDWORD HKLM "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINSTKEY}" "NoRepair" 1
  WriteRegDWORD HKLM "${UNINSTKEY}" "EstimatedSize" 230000
SectionEnd

Section ".NET Framework 4.0（缺少时自动安装）" SecDotNet
  Call EnsureDotNet
SectionEnd

Section "创建桌面快捷方式" SecDesktop
  SetShellVarContext all
  CreateShortCut "$DESKTOP\OpenStarCloud.lnk" "$INSTDIR\${APPEXE}" "" "$INSTDIR\${APPEXE}" 0
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecMain} "桌面外壳与 OpenList 后端（按系统位数自动选择 64 位或 32 位版本）。"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDotNet} "安装包已内置 .NET Framework 4.0 离线安装程序；已安装的系统会自动跳过。"
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "在桌面创建 OpenStarCloud 快捷方式。"
!insertmacro MUI_FUNCTION_DESCRIPTION_END

; ---------------------------------------------------------------------------

Section "Uninstall"
  SetShellVarContext all

  ; Stop backend, close UI, remove the HKCU Run entry.
  IfFileExists "$INSTDIR\${APPEXE}" 0 no_app
    ExecWait '"$INSTDIR\${APPEXE}" --uninstall-clean' $R0
    Sleep 700
    ExecWait '"$SYSDIR\taskkill.exe" /IM ${APPEXE} /F' $R0
    Sleep 400
  no_app:

  Delete "$DESKTOP\OpenStarCloud.lnk"
  Delete "$SMPROGRAMS\OpenStarCloud\OpenStarCloud.lnk"
  Delete "$SMPROGRAMS\OpenStarCloud\卸载 OpenStarCloud.lnk"
  RMDir "$SMPROGRAMS\OpenStarCloud"

  RMDir /r "$INSTDIR"

  ; Remove per-user data. Prefer the path recorded at install time.
  StrCpy $R1 "$LOCALAPPDATA\OpenStarCloud"
  ReadRegStr $R2 HKLM "${UNINSTKEY}" "UserLocalAppData"
  ${If} $R2 != ""
    StrCpy $R1 $R2
  ${EndIf}
  RMDir /r "$R1"

  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "OpenStarCloud"
  DeleteRegKey HKLM "${UNINSTKEY}"
  DeleteRegKey HKCU "${UNINSTKEY}"

  SetAutoClose true
SectionEnd
