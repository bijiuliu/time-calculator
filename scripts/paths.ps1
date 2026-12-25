$root = Split-Path -Parent $PSScriptRoot
$local = Join-Path $root "local.paths.json"
$homePath = "../time-calculator-local"
if (Test-Path -LiteralPath $local) {
    $homePath = (Get-Content -LiteralPath $local -Raw -Encoding UTF8 | ConvertFrom-Json).home
    if ([string]::IsNullOrWhiteSpace($homePath)) { throw "Set home in local.paths.json." }
}
if (![IO.Path]::IsPathRooted($homePath)) { $homePath = Join-Path $root $homePath }
$buildHome = [IO.Path]::GetFullPath($homePath)
$toolsDir = Join-Path $buildHome "tools"
$signingDir = Join-Path $buildHome "private"
$adb = Join-Path $toolsDir "android-sdk/platform-tools/adb.exe"
