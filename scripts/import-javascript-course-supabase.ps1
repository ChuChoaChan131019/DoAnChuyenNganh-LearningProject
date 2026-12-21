param(
    [SecureString]$DatabasePassword
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot

if ($null -eq $DatabasePassword) {
    $DatabasePassword = Read-Host 'Nhap mat khau database Supabase' -AsSecureString
}
if ($null -eq $DatabasePassword -or $DatabasePassword.Length -eq 0) {
    throw 'Chua nhap mat khau database.'
}

$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($DatabasePassword)
$previousPassword = [Environment]::GetEnvironmentVariable('PGPASSWORD', 'Process')
try {
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    [Environment]::SetEnvironmentVariable('PGPASSWORD', $plainPassword, 'Process')
    $plainPassword = $null
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    $passwordPointer = [IntPtr]::Zero

    Push-Location $repoRoot
    try {
        & node database/seeds/validate-javascript-fundamentals.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Bo du lieu JavaScript khong vuot qua buoc kiem tra.' }

        & node database/seeds/validate-javascript-migration.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Migration JavaScript khong vuot qua buoc kiem tra.' }

        & node scripts/apply-javascript-course-migration.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Khong cap nhat duoc quy tac JavaScript trong database. Khoa hoc chua duoc import.' }

        & node database/seeds/import-javascript-fundamentals.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Import JavaScript that bai; transaction da duoc hoan tac.' }

        & node database/seeds/verify-javascript-fundamentals.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Import xong nhung buoc kiem tra du lieu tren Supabase that bai.' }
    } finally {
        Pop-Location
    }
} finally {
    if ($passwordPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    }
    [Environment]::SetEnvironmentVariable('PGPASSWORD', $previousPassword, 'Process')
}
