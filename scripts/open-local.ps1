param([switch]$Check)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$api = 'http://127.0.0.1:8000/api/public/home'
$site = 'http://localhost:5173/'
$env:Path += ';C:\xampp\php;C:\Program Files\nodejs'
$lock = [Threading.Mutex]::new($false, 'Local\MTSLocalLauncher')
if (!$lock.WaitOne(0)) { return }

function Test-MtsPage($url) {
    try {
        $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 4
        if ($url -eq $api) { return ($response.Content | ConvertFrom-Json).success -eq $true }
        return $response.Content -match 'Module Timetable System'
    } catch { return $false }
}

function Start-MtsComponent($url, $port, $folder, $exe, $arguments) {
    if (Test-MtsPage $url) { return }
    if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
        throw "Port $port is in use but MTS did not respond correctly. Check XAMPP MySQL and $url."
    }
    Write-Host "Starting $folder..."
    $process = Start-Process -FilePath $exe -WorkingDirectory "$root\$folder" -ArgumentList $arguments -WindowStyle Hidden -PassThru
    for ($attempt=0; $attempt -lt 30; $attempt++) {
        Start-Sleep -Milliseconds 500
        if (Test-MtsPage $url) { return }
        if ($process.HasExited) { break }
    }
    throw "Could not start $folder. Check MySQL, dependencies and $url."
}

try {
    $env:BROWSER = 'none'
    Start-MtsComponent $api 8000 'mts-api' 'php.exe' 'artisan serve --host=127.0.0.1 --port=8000 --tries=1'
    Start-MtsComponent $site 5173 'mts-frontend' 'npm.cmd' 'run dev -- --strictPort'
    Write-Host "MTS ready at $site"
    if (!$Check) { Start-Process $site }
} finally {
    $lock.ReleaseMutex()
    $lock.Dispose()
}
