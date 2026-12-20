# Build OpenStarCloud.exe with the .NET Framework 4.0 csc compiler (no Visual Studio required).
# C# language level: 4.0-compatible syntax only.

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$src = Join-Path $root 'src'
$build = Join-Path $root 'build'
$fw = 'C:\Windows\Microsoft.NET\Framework\v4.0.30319'
$csc = Join-Path $fw 'csc.exe'

New-Item -ItemType Directory -Force -Path $build | Out-Null

# 1) Rebuild embedded web bundle + icon
python (Join-Path $root 'tools\pack_web.py')
if ($LASTEXITCODE -ne 0) { throw 'pack_web.py failed' }

# 2) Compile
$sources = Get-ChildItem (Join-Path $src '*.cs') | ForEach-Object { $_.FullName }
$out = Join-Path $build 'OpenStarCloud.exe'

$args = @(
    '/nologo', '/target:winexe', '/platform:anycpu', '/optimize+', '/debug-', '/codepage:65001',
    ('/out:' + $out),
    ('/win32icon:' + (Join-Path $src 'app.ico')),
    ('/win32manifest:' + (Join-Path $src 'app.manifest')),
    ('/resource:' + (Join-Path $build 'web.oscpack') + ',OpenStarCloud.Resources.web.oscpack'),
    ('/resource:' + (Join-Path $src 'app.ico') + ',OpenStarCloud.Resources.app.ico'),
    ('/resource:' + (Join-Path $src 'brand.png') + ',OpenStarCloud.Resources.brand.png'),
    ('/resource:' + (Join-Path $src 'update-anim.mp4') + ',OpenStarCloud.Resources.update-anim.mp4'),
    ('/r:' + (Join-Path $fw 'WPF\PresentationFramework.dll')),
    ('/r:' + (Join-Path $fw 'WPF\PresentationCore.dll')),
    ('/r:' + (Join-Path $fw 'WPF\WindowsBase.dll')),
    ('/r:' + (Join-Path $fw 'System.Xaml.dll')),
    ('/r:' + (Join-Path $fw 'System.Web.Extensions.dll')),
    ('/r:' + (Join-Path $fw 'System.Windows.Forms.dll')),
    ('/r:' + (Join-Path $fw 'System.Drawing.dll')),
    ('/r:' + (Join-Path $fw 'System.Core.dll'))
) + $sources

& $csc @args
if ($LASTEXITCODE -ne 0) { throw "csc failed with exit code $LASTEXITCODE" }

Write-Host ("Built: {0} ({1:N0} bytes)" -f $out, (Get-Item $out).Length)
