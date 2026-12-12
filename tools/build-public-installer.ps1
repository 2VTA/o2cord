# Builds installer\ready\o2cord-Installer-Public.exe from the files that are already published in
# update-package\public\files, so the exe and the updater can never hold two different o2cords.
# Only what o2cord needs goes in: no source maps, no Vesktop files, no Vencord installer.
#   -Phoenix <folder>   also puts o2cord-phoenix.exe, o2cord.dll and plugins\*.js in (the Phoenix row in the window)
param([string] $Phoenix = "")

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Installer = Join-Path $Root "installer"
$Dist = Join-Path $Root "build-artifacts\dist-public"
$Files = Join-Path $Root "update-package\public\files"
$Payload = Join-Path $Installer "payload\dist.zip"
$PhoenixZip = Join-Path $Installer "payload\phoenix.zip"
$Out = Join-Path $Installer "out-public-github"
$Ready = Join-Path $Installer "ready"

$Stage = Join-Path ([IO.Path]::GetTempPath()) ("o2cord-payload-" + [guid]::NewGuid().ToString("N"))
try {
    $Koffi = Join-Path $Stage "node_modules\koffi"
    $Native = Join-Path $Stage "node_modules\@koromix\koffi-win32-x64"
    New-Item -ItemType Directory -Force -Path $Koffi, (Join-Path $Native "win32_x64"), (Split-Path -Parent $Payload), $Ready | Out-Null
    foreach ($Name in "patcher.js", "preload.js", "renderer.js", "renderer.css") { Copy-Item -LiteralPath (Join-Path $Files $Name) -Destination $Stage }
    foreach ($Name in "patcher.js.LEGAL.txt", "renderer.js.LEGAL.txt", "package.json") { Copy-Item -LiteralPath (Join-Path $Dist $Name) -Destination $Stage }
    Copy-Item -Path (Join-Path $Dist "node_modules\koffi\*") -Destination $Koffi -Include "*.js", "*.cjs", "package.json", "LICENSE.txt"
    # its loader lives in src\koffi; the C++ beside it is only for building koffi itself
    New-Item -ItemType Directory -Force -Path (Join-Path $Koffi "src\koffi\src") | Out-Null
    Copy-Item -Path (Join-Path $Dist "node_modules\koffi\src\koffi\*") -Destination (Join-Path $Koffi "src\koffi") -Include "*.js", "*.cjs"
    Copy-Item -Path (Join-Path $Dist "node_modules\koffi\src\koffi\src\*") -Destination (Join-Path $Koffi "src\koffi\src") -Include "*.js", "*.cjs"
    Copy-Item -Path (Join-Path $Dist "node_modules\@koromix\koffi-win32-x64\*") -Destination $Native -Include "package.json", "index.js"
    Copy-Item -LiteralPath (Join-Path $Dist "node_modules\@koromix\koffi-win32-x64\win32_x64\koffi.node") -Destination (Join-Path $Native "win32_x64")

    # o2cord's only outside module must really load from what was packed.
    node -e "require(process.argv[1]).load('user32.dll')" $Koffi
    if ($LASTEXITCODE -ne 0) { throw "koffi doesn't load from the packed files" }

    foreach ($Zip in $Payload, $PhoenixZip) { if (Test-Path -LiteralPath $Zip) { Remove-Item -LiteralPath $Zip -Force } }
    Compress-Archive -Path (Join-Path $Stage "*") -DestinationPath $Payload
    if ($Phoenix) {
        foreach ($Name in "o2cord-phoenix.exe", "o2cord.dll", "README.txt", "LICENSE.txt", "plugins") { if (-not (Test-Path -LiteralPath (Join-Path $Phoenix $Name))) { throw "$Name is missing in $Phoenix" } }
        Compress-Archive -Path (Join-Path $Phoenix "o2cord-phoenix.exe"), (Join-Path $Phoenix "o2cord.dll"), (Join-Path $Phoenix "README.txt"), (Join-Path $Phoenix "LICENSE.txt"), (Join-Path $Phoenix "plugins") -DestinationPath $PhoenixZip
    }
} finally {
    if (Test-Path -LiteralPath $Stage) { Remove-Item -LiteralPath $Stage -Recurse -Force }
}

dotnet build $Installer -c Release --no-incremental -o $Out
if ($LASTEXITCODE -ne 0) { throw "Public installer build failed with exit code $LASTEXITCODE" }
Copy-Item -LiteralPath (Join-Path $Out "o2cord-Installer.exe") -Destination (Join-Path $Ready "o2cord-Installer-Public.exe") -Force
Write-Host "Installer: $(Join-Path $Ready "o2cord-Installer-Public.exe") ($([math]::Round((Get-Item (Join-Path $Ready "o2cord-Installer-Public.exe")).Length / 1MB, 1)) MB)"
