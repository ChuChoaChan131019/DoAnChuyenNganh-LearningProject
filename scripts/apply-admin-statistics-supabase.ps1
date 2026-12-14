$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$migration = Join-Path $repositoryRoot 'database\migrations\20261214170000_admin_learning_statistics.sql'
if (-not (Test-Path -LiteralPath $migration -PathType Leaf)) {
    throw 'Khong tim thay migration thong ke admin.'
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw 'Khong tim thay Docker. Hay mo Docker Desktop.'
}

$securePassword = Read-Host 'Nhap mat khau DATABASE Supabase (khong gui vao chat)' -AsSecureString
$plainPassword = [System.Net.NetworkCredential]::new('', $securePassword).Password
if ([string]::IsNullOrWhiteSpace($plainPassword)) {
    throw 'Chua nhap mat khau. Database chua thay doi.'
}

$previousPassword = [Environment]::GetEnvironmentVariable('PGPASSWORD', 'Process')
try {
    [Environment]::SetEnvironmentVariable('PGPASSWORD', $plainPassword, 'Process')
    $plainPassword = $null
    # Windows PowerShell turns native stderr NOTICE output into an exception
    # when ErrorActionPreference is Stop, even if psql exits successfully.
    $previousErrorAction = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
    $output = @(& docker run --rm --env PGPASSWORD --env PGSSLMODE=require `
        --mount "type=bind,source=$repositoryRoot,target=/workspace,readonly" `
        postgres:17 psql -X -v ON_ERROR_STOP=1 `
        -h aws-0-ap-southeast-1.pooler.supabase.com -p 5432 `
        -U postgres.houautxgrcxyjpvcrtng -d postgres `
        -f /workspace/database/migrations/20261214170000_admin_learning_statistics.sql 2>&1 |
        ForEach-Object { $_.ToString() })
    $psqlExitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previousErrorAction
    }
    if ($psqlExitCode -ne 0) {
        throw "Cap nhat that bai (ma loi $psqlExitCode): $($output -join [Environment]::NewLine)"
    }
    if (-not ($output -contains 'COMMIT')) {
        throw 'Khong nhan duoc xac nhan COMMIT. Hay kiem tra database truoc khi chay lai.'
    }
    Write-Host 'Da cap nhat thong ke hoc tap admin len Supabase.'
} finally {
    [Environment]::SetEnvironmentVariable('PGPASSWORD', $previousPassword, 'Process')
    $securePassword.Dispose()
}
