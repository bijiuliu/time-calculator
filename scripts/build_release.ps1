param([switch]$Rebuild)
$ErrorActionPreference = "Stop"
. "$PSScriptRoot/paths.ps1"
Set-Location -LiteralPath $root


$env:ANDROID_USER_HOME = Join-Path $buildHome "android-home"
$env:GRADLE_USER_HOME = Join-Path $buildHome "gradle-home"
$jdk = Get-ChildItem -LiteralPath "$toolsDir/jdk" -Directory -Filter "jdk-17*" | Select-Object -First 1
$gradle = Get-ChildItem -LiteralPath "$toolsDir/gradle" -Recurse -File -Filter "gradle.bat" | Select-Object -First 1
$sdk = Resolve-Path -LiteralPath "$toolsDir/android-sdk"
$credentials = "$signingDir/signing.properties"

if (-not $jdk -or -not $gradle -or -not $sdk) {
    throw "The local JDK 17, Gradle, or Android SDK toolchain is incomplete."
}
if (-not (Test-Path -LiteralPath $credentials)) {
    throw "Release signing credentials are missing. Use the original signing configuration."
}

$env:JAVA_HOME = $jdk.FullName
$env:ANDROID_HOME = $sdk.Path
$env:ANDROID_SDK_ROOT = $sdk.Path


$bundledPython = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
$python = if (Test-Path -LiteralPath $bundledPython) {
    $bundledPython
} else {
    (Get-Command python3, python -ErrorAction SilentlyContinue | Select-Object -First 1).Source
}
if (-not $python) {
    throw "Python 3 is required to run scripts/verify_project.py."
}

$bundledNode = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
$node = if (Test-Path -LiteralPath $bundledNode) {
    $bundledNode
} else {
    (Get-Command node -ErrorAction SilentlyContinue | Select-Object -First 1).Source
}
if (-not $node) {
    throw "Node.js is required to check JavaScript and run the core logic tests."
}

& $python scripts\verify_project.py
if ($LASTEXITCODE -ne 0) {
    throw "Project verification failed."
}

foreach ($script in Get-ChildItem -LiteralPath "web\js" -File -Filter "*.js") {
    & $node --check $script.FullName
    if ($LASTEXITCODE -ne 0) {
        throw "JavaScript syntax check failed: $($script.Name)"
    }
}

$env:APK_WEB_ROOT = $null
& $node --test tests/core.test.js
if ($LASTEXITCODE -ne 0) {
    throw "Core time/date logic tests failed."
}

# Only the Gradle process needs signing credentials. Restore the caller's environment.
$extra = @()
if ($Rebuild) { $extra = @("--rerun-tasks", "--no-build-cache") }
$previous = @{}
$signing = @{ANDROID_KEYSTORE_PATH = (Join-Path $signingDir "shijianapk-release.p12")}
foreach ($line in Get-Content -LiteralPath $credentials -Encoding UTF8) {
    if ($line -match "^(ANDROID_KEYSTORE_PASSWORD|ANDROID_KEY_ALIAS|ANDROID_KEY_PASSWORD)=(.+)$") {
        $signing[$matches[1]] = $matches[2]
    }
}
if ($signing.Count -ne 4 -or !(Test-Path -LiteralPath $signing.ANDROID_KEYSTORE_PATH)) {
    throw "Release key or signing settings are incomplete."
}
try {
    foreach ($key in $signing.Keys) {
        $previous[$key] = [Environment]::GetEnvironmentVariable($key, "Process")
        [Environment]::SetEnvironmentVariable($key, $signing[$key], "Process")
    }
    & $gradle.FullName -p android --project-cache-dir "$buildHome/project-cache" --offline --no-daemon --max-workers=4 @extra lintRelease assembleRelease
} finally {
    foreach ($key in $previous.Keys) {
        [Environment]::SetEnvironmentVariable($key, $previous[$key], "Process")
    }
}
if ($LASTEXITCODE -ne 0) {
    throw "Release build failed with exit code $LASTEXITCODE."
}

$buildFile = Get-Content -Raw -LiteralPath "web/sw.js"
$version = [regex]::Match($buildFile, 'APP_VERSION = "([^"]+)"').Groups[1].Value
$sourceApk = Resolve-Path -LiteralPath "android\app\build\outputs\apk\release\app-release.apk"
$outputDirectory = Join-Path $root "apk"
New-Item -ItemType Directory -Force -Path $outputDirectory | Out-Null
$outputApk = Join-Path $outputDirectory "time-calculator-$version-release.apk"

$apksigner = Join-Path $sdk.Path "build-tools\35.0.0\apksigner.bat"
& $apksigner verify --verbose --print-certs $sourceApk.Path
if ($LASTEXITCODE -ne 0) {
    throw "APK signature verification failed."
}

$cert = & $apksigner verify --print-certs $sourceApk.Path
if ($LASTEXITCODE -ne 0 -or -not ($cert -match 'certificate SHA-256 digest: 6c8af694b2b8d42085d167078d812e3c91e37878b9ff2ffe3e0f72a9f21f54de')) {
    throw "Release certificate differs from the pinned upgrade certificate."
}
Copy-Item -LiteralPath $sourceApk.Path -Destination $outputApk -Force
$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $outputApk).Hash
$hashFile = "$outputApk.sha256"
Set-Content -LiteralPath $hashFile -Encoding ascii -Value "$hash  $([IO.Path]::GetFileName($outputApk))"

Write-Host "Release APK: $outputApk"
Write-Host "SHA-256: $hash"
