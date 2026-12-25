param([switch]$Apk)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
$previous = $env:APK_WEB_ROOT
try {
    New-Item -ItemType Directory -Force reports | Out-Null
    $target = "web"
    $env:APK_WEB_ROOT = $null
    $checks = @("core","layout","filled-layout","browser","regression")
    if ($Apk) {
        $target = "apk"
        $python = "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe"
        if (!(Test-Path $python)) { $python = "python" }
        & $python scripts/check_package.py
        if ($LASTEXITCODE) { throw "APK validation failed" }
        $env:APK_WEB_ROOT = (Resolve-Path reports/packaged/assets/www).Path
        $checks += "bridges"
    }
    foreach($check in $checks){
        node "tests/$check.test.js" *> "reports/$target-$check.log"
        if($LASTEXITCODE){Get-Content "reports/$target-$check.log" -Tail 14; throw "$target $check failed"}
        Write-Host "PASS $target $check"
    }
} finally {
    $env:APK_WEB_ROOT = $previous
    Pop-Location
}
