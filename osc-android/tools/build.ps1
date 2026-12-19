# OpenStarCloud Android —— 一键构建脚本（0.3.0：单 APK，arm64+armv7 同时打包）
#
# 用法：
#   .\tools\build.ps1                  # 编译后端(arm64+armv7) + 出单个 APK
#   .\tools\build.ps1 -SkipBackend     # 跳过 Go 交叉编译（复用 jniLibs）
#   .\tools\build.ps1 -Clean           # 先 clean
#
# 产物：app/build/outputs/apk/debug/OpenStarCloud-<版本>-android.apk
# 依赖：JDK 17、Go 1.23+、Android SDK（platform 34 / build-tools 34.0.0）

[CmdletBinding()]
param(
    [switch]$SkipBackend,
    [switch]$Clean
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$backendVersion = 'v4.2.10'
$backendLdflags = "-s -w -X github.com/OpenListTeam/OpenList/v4/internal/conf.Version=$backendVersion"

function Find-Go {
    $cmd = Get-Command go -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    foreach ($p in @('C:\tools\go\bin\go.exe', "$env:LOCALAPPDATA\Programs\Go\bin\go.exe")) {
        if (Test-Path $p) { return $p }
    }
    throw '未找到 go.exe，请安装 Go 或放到 C:\tools\go\bin\go.exe'
}

$go = Find-Go
if (-not $env:JAVA_HOME -or -not (Test-Path (Join-Path $env:JAVA_HOME 'bin\java.exe'))) {
    $candidate = 'C:\Program Files\Java\jdk-17'
    if (Test-Path (Join-Path $candidate 'bin\java.exe')) { $env:JAVA_HOME = $candidate }
}
if (-not $env:ANDROID_HOME) {
    if (Test-Path 'C:\Android') { $env:ANDROID_HOME = 'C:\Android' }
}
if (-not $env:ANDROID_HOME) { throw '未设置 ANDROID_HOME' }
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME

Write-Host "== Go         : $go"
Write-Host "== JAVA_HOME  : $env:JAVA_HOME"
Write-Host "== ANDROID_HOME: $env:ANDROID_HOME"

if (-not $SkipBackend) {
    Write-Host '== 交叉编译后端（android/arm64 + linux/armv7）'
    Push-Location (Join-Path $Root 'backend')
    try {
        New-Item -ItemType Directory -Force out | Out-Null
        $env:CGO_ENABLED = '0'
        $env:GOFLAGS = '-buildvcs=false'

        $env:GOOS = 'android'; $env:GOARCH = 'arm64'; Remove-Item Env:GOARM -ErrorAction SilentlyContinue
        & $go build -trimpath -ldflags $backendLdflags -o out/openlist-arm64 .
        if ($LASTEXITCODE -ne 0) { throw 'arm64 编译失败' }

        # Go 的 android/arm 端口要求 cgo 外部链接；纯 Go 静态二进制用 linux/arm 等价
        $env:GOOS = 'linux'; $env:GOARCH = 'arm'; $env:GOARM = '7'
        & $go build -trimpath -ldflags $backendLdflags -o out/openlist-arm .
        if ($LASTEXITCODE -ne 0) { throw 'armv7 编译失败' }
    } finally {
        Pop-Location
    }

    Copy-Item (Join-Path $Root 'backend\out\openlist-arm64') `
        (Join-Path $Root 'app\src\main\jniLibs\arm64-v8a\libopenlist.so') -Force
    Copy-Item (Join-Path $Root 'backend\out\openlist-arm') `
        (Join-Path $Root 'app\src\main\jniLibs\armeabi-v7a\libopenlist.so') -Force
    Write-Host '== jniLibs 已更新（两个 ABI 同时进同一个 APK）'
}

$tasks = @()
if ($Clean) { $tasks += 'clean' }
$tasks += 'assembleDebug'

Write-Host "== Gradle: $($tasks -join ' ')"
Push-Location $Root
try {
    & .\gradlew.bat --no-daemon @tasks
    if ($LASTEXITCODE -ne 0) { throw 'Gradle 构建失败' }
} finally {
    Pop-Location
}

Write-Host ''
Write-Host '== 产物 =='
Get-ChildItem (Join-Path $Root 'app\build\outputs\apk') -Recurse -Filter 'OpenStarCloud-*-android.apk' |
    Sort-Object FullName |
    ForEach-Object { '{0,8:N2} MB  {1}' -f ($_.Length / 1MB), $_.FullName }
