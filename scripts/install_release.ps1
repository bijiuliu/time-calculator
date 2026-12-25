$ErrorActionPreference = "Stop"
. "$PSScriptRoot/paths.ps1"

$buildFile = Get-Content -Raw -LiteralPath (Join-Path $root "web/sw.js")
$versionMatch = [regex]::Match($buildFile, 'APP_VERSION = "([^"]+)"')
if (-not $versionMatch.Success) {
    throw "Unable to read versionName from web/sw.js."
}
$version = $versionMatch.Groups[1].Value
$apk = Join-Path $root "apk\time-calculator-$version-release.apk"

if (-not (Test-Path -LiteralPath $adb)) {
    throw "ADB is missing at $adb."
}
if (-not (Test-Path -LiteralPath $apk)) {
    throw "Release APK is missing. Run scripts/build_release.ps1 first."
}

$deviceLines = & $adb devices | Select-Object -Skip 1 | Where-Object { $_ -match "\sdevice$" }
if ($deviceLines.Count -ne 1) {
    throw "Connect exactly one authorized Android device. Detected: $($deviceLines.Count)."
}

& $adb install -r $apk
if ($LASTEXITCODE -ne 0) {
    throw @"
Installation failed. If Android reports INSTALL_FAILED_UPDATE_INCOMPATIBLE,
the old debug-signed app must be uninstalled once before installing this first
formal release. Uninstalling removes its local history, so confirm that action
manually on the phone. Future formal releases can then use in-place upgrades.
"@
}

$packagePath = & $adb shell pm path com.bijiuliu.shijianapk
if ($LASTEXITCODE -ne 0 -or -not ($packagePath -match "^package:")) {
    throw "APK installation returned success, but Android cannot find com.bijiuliu.shijianapk."
}

& $adb shell am start -W -n com.bijiuliu.shijianapk/.MainActivity
if ($LASTEXITCODE -ne 0) {
    throw "APK installed, but the main activity did not start successfully."
}

Write-Host "Installed and launched signed personal release $version successfully."
