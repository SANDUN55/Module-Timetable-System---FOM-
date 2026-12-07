param([string]$PhpPath = 'php')

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$apiRoot = Join-Path $projectRoot 'mts-api'
$logPath = Join-Path $apiRoot 'storage/logs/google-holidays-task.log'
Push-Location -LiteralPath $apiRoot
try {
    & $PhpPath artisan holidays:sync >> $logPath 2>&1
    exit $LASTEXITCODE
} finally {
    Pop-Location
}
