param([switch]$Check)
$ErrorActionPreference = 'Stop'
function Invoke-ReviewCommand {
    $exe, $parameters = $args
    & $exe @parameters
    if ($LASTEXITCODE -ne 0) { throw "$exe failed ($LASTEXITCODE)." }
}
$root = Split-Path $PSScriptRoot
if ($root -ne "$env:LOCALAPPDATA\MTS-Review") { throw 'Run Setup-MTS.bat in your Windows account first.' }
Set-Location $root
$state = "$root\.tmp\review"
New-Item -ItemType Directory -Force $state | Out-Null
$lock = [IO.File]::Open("$state\run.lock",'OpenOrCreate','ReadWrite','None')
try {
    $env:Path += ';C:\xampp\php;C:\xampp\mysql\bin'
    foreach ($exe in 'git','php','composer','node','npm.cmd','mysqldump.exe') {
        Get-Command $exe | Out-Null
    }
    if (Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue) {
        throw 'Close the previous review server on port 8787.'
    }
    if ((git branch --show-current) -notin @('main','mts-review-local') -or (git status --porcelain)) {
        throw 'Use a clean review checkout. Save local edits elsewhere first.'
    }
    Invoke-ReviewCommand git pull --ff-only origin main
    $version = git rev-parse HEAD
    if (!$version -or $version -ne (git rev-parse FETCH_HEAD)) { throw 'Local copy differs from GitHub.' }
    Write-Host "Review version $version"
    Get-ChildItem Env: | Where-Object Name -Match '^(DB_|LAB_|STAFFMED_|STAFF_DIRECTORY_|APP_|MAIL_|VITE_)' |
        ForEach-Object { Remove-Item -LiteralPath "Env:$($_.Name)" }
    Set-Location "$root\mts-api"
    if (Test-Path bootstrap/cache/config.php) { throw 'Unexpected cached configuration in review copy.' }
    if (!(Test-Path .env) -and !$Check) {
        $secret = Read-Host 'Local MySQL root password (Enter if blank)' -AsSecureString
        $env:MTS_SETUP_PASSWORD = [Net.NetworkCredential]::new('', $secret).Password
    }
    try { Invoke-ReviewCommand php ../scripts/review-db.php check }
    finally { $env:MTS_SETUP_PASSWORD = $null }
    if (!(Test-Path "$state\version") -or (Get-Content "$state\version") -ne $version -or
        !(Test-Path vendor/autoload.php) -or !(Test-Path ../mts-frontend/dist/index.html)) {
        Invoke-ReviewCommand php ../scripts/review-db.php backup
        Invoke-ReviewCommand composer install --no-interaction --prefer-dist --no-progress
        Set-Location "$root\mts-frontend"
        $env:VITE_API_BASE_URL = '/api'
        Invoke-ReviewCommand npm.cmd ci --no-audit
        Invoke-ReviewCommand npm.cmd run build
        Set-Location "$root\mts-api"
        Invoke-ReviewCommand php artisan migrate --force
        Invoke-ReviewCommand php artisan migrate --database=labls --path=database/migrations/labls --force
        if (!(Test-Path "$state\seeded")) {
            Invoke-ReviewCommand php artisan db:seed --force
            Invoke-ReviewCommand php artisan db:seed --class=MasterDataSeeder --force
            Invoke-ReviewCommand php ../scripts/review-db.php seed
            Set-Content "$state\seeded" done
        }
        Set-Content "$state\version" $version
    }
    Set-Location $root
    $url = 'http://127.0.0.1:8787'
    $server = Start-Process php -ArgumentList '-S 127.0.0.1:8787 -t mts-frontend/dist scripts/review-router.php' -WindowStyle Hidden -PassThru
    Start-Sleep -Seconds 2
    if ($server.HasExited -or !(Invoke-RestMethod "$url/api/public/home" -TimeoutSec 30).success) {
        throw 'Review API did not start.'
    }
    if ($Check) {
        $body = @{username='reviewer'; password=(Get-Content "$state\login.txt"); portal='convener'}
        $login = Invoke-RestMethod "$url/api/auth/login" -Method Post -Body $body -Headers @{Accept='application/json'}
        if (!$login.success -or (Invoke-WebRequest $url -UseBasicParsing).Content -notmatch 'id="root"') {
            throw 'Review check failed.'
        }
        Write-Host 'Frontend, public API and reviewer login passed.'
    } else {
        Write-Host "Convener login: reviewer / $(Get-Content "$state\login.txt")"
        Write-Host "Open $url and keep this window open."
        Start-Process $url
        Read-Host 'Press Enter to stop MTS'
    }
} finally {
    if ($server -and !$server.HasExited) { $server.Kill() }
    $lock.Dispose()
}
