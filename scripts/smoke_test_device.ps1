$ErrorActionPreference = "Stop"
. "$PSScriptRoot/paths.ps1"

$packageName = "com.bijiuliu.shijianapk"
$activityName = "$packageName/.MainActivity"

if (-not (Test-Path -LiteralPath $adb)) {
    throw "ADB is missing at $adb."
}

$deviceLines = @(& $adb devices | Select-Object -Skip 1 | Where-Object { $_ -match "\sdevice$" })
if ($deviceLines.Count -ne 1) {
    throw "Connect exactly one unlocked and authorized Android device. Detected: $($deviceLines.Count)."
}

$serial = ($deviceLines[0] -split "\s+")[0]
$manufacturer = (& $adb -s $serial shell getprop ro.product.manufacturer).Trim()
$model = (& $adb -s $serial shell getprop ro.product.model).Trim()
$androidVersion = (& $adb -s $serial shell getprop ro.build.version.release).Trim()
$sdkVersion = (& $adb -s $serial shell getprop ro.build.version.sdk).Trim()

Write-Host "Device: $manufacturer $model, Android $androidVersion (API $sdkVersion), serial $serial"

& powershell -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "install_release.ps1")
if ($LASTEXITCODE -ne 0) {
    throw "Signed release installation failed."
}

$since = (& $adb -s $serial shell date "+%m-%d_%H:%M:%S.000").Trim().Replace("_"," ")
& $adb -s $serial shell am force-stop $packageName
$coldStart = & $adb -s $serial shell am start -W -n $activityName
if ($LASTEXITCODE -ne 0 -or -not ($coldStart -match "Status:\s+ok")) {
    throw "Cold launch failed:`n$($coldStart -join [Environment]::NewLine)"
}

$appProcessId = (& $adb -s $serial shell pidof $packageName).Trim()
if (-not $appProcessId) {
    throw "The app process is not running after cold launch."
}

& $adb -s $serial shell input keyevent KEYCODE_HOME
Start-Sleep -Seconds 2
$resumeStart = & $adb -s $serial shell am start -W -n $activityName
if ($LASTEXITCODE -ne 0 -or -not ($resumeStart -match "Status:\s+ok")) {
    throw "Background resume failed:`n$($resumeStart -join [Environment]::NewLine)"
}

& $adb -s $serial shell input keyevent KEYCODE_BACK
Start-Sleep -Seconds 1
$resumedActivity = & $adb -s $serial shell dumpsys activity activities |
    Select-String -Pattern "(mResumedActivity|topResumedActivity).*$([regex]::Escape($packageName))"
if ($resumedActivity) {
    throw "The system Back action did not leave the app's top-level page."
}

# Reopen through the launcher, even if the initial launch came from ADB.
$reopen = & $adb -s $serial shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -f 0x10200000 -n $activityName
if ($LASTEXITCODE -ne 0 -or -not ($reopen -match "Status:\s+ok")) {
    throw "Launcher reopen failed after Back."
}
& $adb -s $serial shell input keyevent KEYCODE_HOME

$crashLogs = & $adb -s $serial logcat -d -T $since -v brief "AndroidRuntime:E" "chromium:E" "*:S" |
    Select-String -Pattern "FATAL EXCEPTION|Process: $([regex]::Escape($packageName))|renderer process crash" -CaseSensitive:$false
if ($crashLogs) {
    throw "Crash-related log entries were found:`n$($crashLogs -join [Environment]::NewLine)"
}

$coldTotal = ($coldStart | Select-String -Pattern "TotalTime:\s+(\d+)" | Select-Object -First 1).Matches.Groups[1].Value
$resumeTotal = ($resumeStart | Select-String -Pattern "TotalTime:\s+(\d+)" | Select-Object -First 1).Matches.Groups[1].Value
$reopenTotal = ($reopen | Select-String -Pattern "TotalTime:\s+(\d+)" | Select-Object -First 1).Matches.Groups[1].Value
Write-Host "PASS: install, cold launch, background resume, system Back, launcher reopen, and crash-log checks."
Write-Host "Cold launch TotalTime: $coldTotal ms; resume: $resumeTotal ms; reopen after Back: $reopenTotal ms."
Write-Host "Manual checks still required: touch feedback, visual layout, and calculation interaction."
