$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$migration = Join-Path $repositoryRoot 'database\migrations\20261214160000_course_requests.sql'
if (-not (Test-Path -LiteralPath $migration -PathType Leaf)) {
    throw 'Khong tim thay migration yeu cau mon hoc.'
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
    $output = @(& docker run --rm --env PGPASSWORD --env PGSSLMODE=require `
        --mount "type=bind,source=$repositoryRoot,target=/workspace,readonly" `
        postgres:17 psql -X -v ON_ERROR_STOP=1 `
        -h aws-0-ap-southeast-1.pooler.supabase.com -p 5432 `
        -U postgres.houautxgrcxyjpvcrtng -d postgres `
        -f /workspace/database/migrations/20261214160000_course_requests.sql 2>&1 |
        ForEach-Object { $_.ToString() })
    if ($LASTEXITCODE -ne 0) {
        throw "Cap nhat that bai (ma loi $LASTEXITCODE). Database khong co thay doi vi migration dung transaction."
    }
    if (-not ($output -contains 'COMMIT')) {
        throw 'Khong nhan duoc xac nhan COMMIT. Hay kiem tra database truoc khi chay lai.'
    }
    Write-Host 'Da cap nhat chuc nang Yeu cau mon hoc len Supabase.'
} finally {
    [Environment]::SetEnvironmentVariable('PGPASSWORD', $previousPassword, 'Process')
    $securePassword.Dispose()
}
