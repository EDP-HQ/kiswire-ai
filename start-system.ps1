$ErrorActionPreference = 'Stop'

function Wait-ForApp($Process, [string]$Url) {
    $deadline = (Get-Date).AddSeconds(75)
    do {
        if ($Process.HasExited) { throw "Process for $Url exited with code $($Process.ExitCode)." }
        try {
            $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 4
            if ($response.StatusCode -eq 200) { return }
        } catch {
            Start-Sleep -Milliseconds 500
        }
    } while ((Get-Date) -lt $deadline)
    throw "Timed out waiting for $Url."
}

$logDir = Join-Path $PSScriptRoot 'logs\windows'
$services = @(
    @{ Name = 'api'; Port = 9000; Entry = 'node_modules\ts-node\register\index.js'; Arguments = '-r ./dev-env.cjs -r ts-node/register src/index.ts'; Url = 'http://127.0.0.1:9000/health' }
    @{ Name = 'web'; Port = 4000; Entry = 'node_modules\next\dist\bin\next'; Arguments = 'scripts/dev-web.mjs 4000'; Url = 'http://127.0.0.1:4000/' }
)

$started = @()
try {
    $node = (Get-Command node.exe -ErrorAction Stop).Source
    $listeners = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue
    foreach ($service in $services) {
        $listener = $listeners | Where-Object LocalPort -eq $service.Port | Select-Object -First 1
        if ($listener) { throw "Port $($service.Port) is already in use (PID $($listener.OwningProcess))." }
        $service.Directory = Join-Path $PSScriptRoot "apps\$($service.Name)"
        if (-not (Test-Path -LiteralPath (Join-Path $service.Directory $service.Entry))) {
            & npm.cmd --prefix $service.Directory ci --no-audit --no-fund
            if ($LASTEXITCODE -ne 0) { throw "npm ci failed for $($service.Name)." }
        }
    }

    New-Item -ItemType Directory -Path $logDir -Force | Out-Null
    $env:HOST = '127.0.0.1'
    $env:PORT = '9000'
    $env:PAPA_API_URL = 'http://127.0.0.1:9000'

    if (-not $env:DATABASE_URL) {
        $pgRoot = Join-Path $env:LOCALAPPDATA 'PapaBuilder\PostgreSQL'
        $apiEnv = Join-Path $pgRoot 'api.env'
        if (Test-Path -LiteralPath $apiEnv) {
            $pgCtl = Join-Path $pgRoot 'pgsql\bin\pg_ctl.exe'
            $pgData = Join-Path $pgRoot 'data'
            if (-not (Test-Path -LiteralPath $pgCtl) -or
                -not (Test-Path -LiteralPath (Join-Path $pgData 'PG_VERSION'))) {
                throw "PostgreSQL installation is incomplete in $pgRoot."
            }
            & $pgCtl status -D $pgData | Out-Null
            if ($LASTEXITCODE -ne 0) {
                & $pgCtl start -D $pgData -l (Join-Path $pgRoot 'postgresql.log') -w -t 30
                if ($LASTEXITCODE -ne 0) { throw "PostgreSQL could not start. See $pgRoot\postgresql.log." }
            }
            $services[0].Arguments = "--env-file=`"$apiEnv`" " + $services[0].Arguments
        } else {
            throw 'Set DATABASE_URL or configure the local PostgreSQL installation before starting Kiswire Factory AI Hub.'
        }
    }

    foreach ($service in $services) {
        $process = Start-Process -FilePath $node -ArgumentList $service.Arguments -WorkingDirectory $service.Directory `
            -RedirectStandardOutput (Join-Path $logDir "$($service.Name).out.log") `
            -RedirectStandardError (Join-Path $logDir "$($service.Name).err.log") `
            -WindowStyle Hidden -PassThru
        $started += $process
        Wait-ForApp $process $service.Url
        Write-Host "HTTP 200  $($service.Url)  (PID $($process.Id))"
    }
    Write-Host "Logs in $logDir"
} catch {
    foreach ($process in $started) {
        if (-not $process.HasExited) { & taskkill.exe /PID $process.Id /T /F | Out-Null }
    }
    [Console]::Error.WriteLine($_.Exception.Message)
    [Console]::Error.WriteLine("Logs in $logDir")
    exit 1
}
