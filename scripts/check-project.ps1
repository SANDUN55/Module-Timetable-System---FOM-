param([switch]$Browser)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot

function Invoke-ProjectCheck {
    param([string]$Command, [string[]]$CheckArguments)
    & $Command @CheckArguments
    if ($LASTEXITCODE -ne 0) {
        throw "Check failed: $Command $($CheckArguments -join ' ')"
    }
}

Push-Location (Join-Path $projectRoot 'mts-frontend')
try {
    Invoke-ProjectCheck -Command 'npm.cmd' -CheckArguments @('test')
    Invoke-ProjectCheck -Command 'npm.cmd' -CheckArguments @('run', 'lint')
    Invoke-ProjectCheck -Command 'npm.cmd' -CheckArguments @('run', 'build')
    if ($Browser) {
        Invoke-ProjectCheck -Command 'npm.cmd' -CheckArguments @('run', 'test:browser')
    }
} finally {
    Pop-Location
}

Push-Location (Join-Path $projectRoot 'mts-api')
try {
    Invoke-ProjectCheck -Command 'php' -CheckArguments @('scripts/test-isolated.php')
} finally {
    Pop-Location
}
