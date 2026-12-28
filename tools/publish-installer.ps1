# Builds the public installer, signs it and puts both on the release, so installers already out update themselves.
# Raise <Version> in installer\o2cord-installer.csproj first: an installer only takes a higher number than its own.
#   -DryRun   build and sign only, upload nothing
param([switch] $DryRun, [string] $Tag = "v1.9.7")

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Ready = Join-Path $Root "installer\ready"
$Exe = Join-Path $Ready "o2cord-Installer-Public.exe"
$Json = Join-Path $Ready "installer.json"
$KeyFile = Join-Path (Split-Path -Parent $Root) "keys\installer-signing.xml"
if (-not (Test-Path -LiteralPath $KeyFile)) { throw "The signing key is missing: $KeyFile" }

& (Join-Path $PSScriptRoot "build-public-installer.ps1") -Phoenix (Join-Path (Split-Path -Parent $Root) "phoenix\dist-public")

[xml] $Project = Get-Content -LiteralPath (Join-Path $Root "installer\o2cord-installer.csproj") -Raw
$Version = @($Project.Project.PropertyGroup.Version | Where-Object { $_ })[0]
$Built = (Get-Item -LiteralPath $Exe).VersionInfo.ProductVersion.Split("+")[0]
if ($Built -ne $Version) { throw "The exe says $Built, the project says $Version" }

$Sha = (Get-FileHash -LiteralPath $Exe -Algorithm SHA256).Hash.ToLowerInvariant()
$Rsa = New-Object System.Security.Cryptography.RSACryptoServiceProvider
$Rsa.PersistKeyInCsp = $false
$Rsa.FromXmlString([IO.File]::ReadAllText($KeyFile))
$Public = [Convert]::ToBase64String($Rsa.ExportParameters($false).Modulus)
if (-not (Get-Content -LiteralPath (Join-Path $Root "installer\SelfUpdate.cs") -Raw).Contains($Public)) { throw "The key doesn't match the one inside SelfUpdate.cs" }
$Signer = New-Object System.Security.Cryptography.RSACng
$Signer.ImportParameters($Rsa.ExportParameters($true))
$Signature = [Convert]::ToBase64String($Signer.SignData([Text.Encoding]::UTF8.GetBytes("$Version`n$Sha"), [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1))
[IO.File]::WriteAllText($Json, (([ordered]@{ version = $Version; sha256 = $Sha; signature = $Signature }) | ConvertTo-Json), [Text.UTF8Encoding]::new($false))
Write-Host "Signed installer $Version ($Sha)"

if ($DryRun) { Write-Host "Dry run: nothing uploaded"; return }
# the exe first: an installer only acts on installer.json
foreach ($File in $Exe, $Json) {
    gh release upload $Tag $File -R 2VTA/o2cord --clobber
    if ($LASTEXITCODE -ne 0) { throw "upload of $File failed" }
}
Write-Host "Uploaded to release $Tag"
