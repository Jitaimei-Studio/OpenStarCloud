# Build OpenStarCloud Desktop for Linux (.deb) from Windows.
# Requires: Python 3 with Pillow (icon generation).
#
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File linux\build.ps1
#   powershell -NoProfile -ExecutionPolicy Bypass -File linux\build.ps1 -Version 0.1.13-1
#   powershell -NoProfile -ExecutionPolicy Bypass -File linux\build.ps1 -Arch amd64
param(
    [string]$Version = '0.1.13-1',
    [ValidateSet('amd64', 'i386', 'all')]
    [string]$Arch = 'all'
)

$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$python = (Get-Command python -ErrorAction SilentlyContinue)
if (-not $python) { $python = (Get-Command python3 -ErrorAction SilentlyContinue) }
if (-not $python) { throw '未找到 Python 3（需要 python 或 python3 在 PATH 中）' }

$binaries = @{
    'amd64' = Join-Path $here 'vendor\openlist-linux-musl-amd64-v4.2.10\openlist'
    'i386'  = Join-Path $here 'vendor\openlist-linux-386-v4.2.10\openlist'
}
$wanted = if ($Arch -eq 'all') { @('amd64', 'i386') } else { @($Arch) }
foreach ($a in $wanted) {
    if (-not (Test-Path $binaries[$a])) {
        throw "缺少官方 OpenList Linux 二进制（$a）：$($binaries[$a])（见 linux\README.md）"
    }
}

Write-Host "=== OpenStarCloud Desktop for Linux $Version ($Arch) ==="
foreach ($a in $wanted) {
    Write-Host ("后端[{0}]: {1} ({2:N0} 字节)" -f $a, $binaries[$a], (Get-Item $binaries[$a]).Length)
}

& $python.Source (Join-Path $here 'build-deb.py') --version $Version --arch $Arch
if ($LASTEXITCODE -ne 0) { throw "build-deb.py 失败，退出码 $LASTEXITCODE" }

Write-Host ''
Write-Host '=== 结构自检 ==='
$debs = $wanted | ForEach-Object { Join-Path $here ("dist\" + "openstarcloud-desktop_" + $Version + "_" + $_ + ".deb") }
foreach ($deb in $debs) {
    if (-not (Test-Path $deb)) { throw "缺少产物：$deb" }
    Write-Host ''
    Write-Host ("--- {0} ---" -f (Split-Path $deb -Leaf))
    & $python.Source (Join-Path $here 'build-deb.py') --inspect $deb
    if ($LASTEXITCODE -ne 0) { throw "自检失败：$deb" }
}

Write-Host ''
Write-Host '=== 产物汇总 ==='
foreach ($deb in $debs) {
    $item = Get-Item $deb
    $sha = (Get-FileHash $deb -Algorithm SHA256).Hash.ToLowerInvariant()
    Write-Host ("{0}`n  {1:N0} 字节  SHA256 {2}" -f $item.FullName, $item.Length, $sha)
}
