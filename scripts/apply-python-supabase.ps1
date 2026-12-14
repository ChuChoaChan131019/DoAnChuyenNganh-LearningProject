$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$backupDirectory = 'D:\Trang\DoAnChuyenNganh\SupabaseBackup-20261214-135847'
$expectedFiles = @{
    'roles.sql' = 358
    'schema.sql' = 303721
    'data.sql' = 1060746
}
foreach ($name in $expectedFiles.Keys) {
    $path = Join-Path $backupDirectory $name
    if (-not (Test-Path -LiteralPath $path -PathType Leaf) -or (Get-Item -LiteralPath $path).Length -ne $expectedFiles[$name]) {
        throw "Ban sao $name da thay doi hoac khong con. Dung cap nhat."
    }
}

$migrationFile = Join-Path $PSScriptRoot '..\database\migrations\20261214100000_python_practice.sql'
if (-not (Test-Path -LiteralPath $migrationFile -PathType Leaf)) {
    throw 'Khong tim thay file cap nhat Python.'
}

$form = New-Object System.Windows.Forms.Form
$form.Text = 'Cap nhat Python tren Supabase'
$form.StartPosition = 'CenterScreen'
$form.ClientSize = [System.Drawing.Size]::new(440, 182)
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.MinimizeBox = $false

$label = New-Object System.Windows.Forms.Label
$label.Text = 'Nhap mat khau DATABASE MOI (khong gui vao chat):'
$label.Location = [System.Drawing.Point]::new(16, 16)
$label.AutoSize = $true
$form.Controls.Add($label)

$passwordBox = New-Object System.Windows.Forms.TextBox
$passwordBox.Location = [System.Drawing.Point]::new(16, 45)
$passwordBox.Size = [System.Drawing.Size]::new(405, 25)
$passwordBox.UseSystemPasswordChar = $true
$form.Controls.Add($passwordBox)

$showPassword = New-Object System.Windows.Forms.CheckBox
$showPassword.Text = 'Hien mat khau de kiem tra truoc khi cap nhat'
$showPassword.Location = [System.Drawing.Point]::new(16, 78)
$showPassword.AutoSize = $true
$showPassword.Add_CheckedChanged({ $passwordBox.UseSystemPasswordChar = -not $showPassword.Checked })
$form.Controls.Add($showPassword)

$okButton = New-Object System.Windows.Forms.Button
$okButton.Text = 'Cap nhat'
$okButton.Location = [System.Drawing.Point]::new(251, 128)
$okButton.DialogResult = [System.Windows.Forms.DialogResult]::OK
$form.AcceptButton = $okButton
$form.Controls.Add($okButton)

$cancelButton = New-Object System.Windows.Forms.Button
$cancelButton.Text = 'Huy'
$cancelButton.Location = [System.Drawing.Point]::new(346, 128)
$cancelButton.DialogResult = [System.Windows.Forms.DialogResult]::Cancel
$form.CancelButton = $cancelButton
$form.Controls.Add($cancelButton)

function Invoke-SafeSupabaseQuery {
    param(
        [string]$Stage,
        [string[]]$QueryArguments,
        [string]$DatabaseUrl,
        [string]$DatabasePassword,
        [string]$EncodedPassword
    )

    $arguments = @('--yes', 'supabase@latest', 'db', 'query', '--yes', "--remote=$DatabaseUrl") + $QueryArguments
    $previousErrorActionPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $queryOutput = @(& npx.cmd @arguments 2>&1 | ForEach-Object { $_.ToString() })
        $queryExitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previousErrorActionPreference
    }
    if ($queryExitCode -ne 0) {
        $safeOutput = ($queryOutput -join [Environment]::NewLine)
        $safeOutput = $safeOutput.Replace($DatabaseUrl, '[dia chi ket noi da an]')
        $safeOutput = $safeOutput.Replace($DatabasePassword, '[mat khau da an]')
        $safeOutput = $safeOutput.Replace($EncodedPassword, '[mat khau da an]')
        $safeOutput = [regex]::Replace($safeOutput, 'postgres(?:ql)?://[^\s"''<>]+', '[dia chi ket noi da an]')
        $safeOutput = ($safeOutput -split '\r?\n' | Select-Object -Last 8) -join [Environment]::NewLine
        throw "$Stage that bai (ma loi $queryExitCode).`n$safeOutput"
    }
}

function Invoke-PythonMigration {
    param([string]$DatabasePassword)

    $repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
    $previousPgPassword = [Environment]::GetEnvironmentVariable('PGPASSWORD', 'Process')
    [Environment]::SetEnvironmentVariable('PGPASSWORD', $DatabasePassword, 'Process')
    $previousErrorActionPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $migrationOutput = @(& docker run --rm --env PGPASSWORD --env PGSSLMODE=require --mount "type=bind,source=$repositoryRoot,target=/workspace,readonly" postgres:17 psql -X -v ON_ERROR_STOP=1 -h aws-0-ap-southeast-1.pooler.supabase.com -p 5432 -U postgres.houautxgrcxyjpvcrtng -d postgres -f /workspace/database/migrations/20261214100000_python_practice.sql 2>&1 | ForEach-Object { $_.ToString() })
        $migrationExitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previousErrorActionPreference
        [Environment]::SetEnvironmentVariable('PGPASSWORD', $previousPgPassword, 'Process')
    }
    if ($migrationExitCode -ne 0) {
        $safeOutput = ($migrationOutput -join [Environment]::NewLine).Replace($DatabasePassword, '[mat khau da an]')
        $safeOutput = [regex]::Replace($safeOutput, 'postgres(?:ql)?://[^\s"''<>]+', '[dia chi ket noi da an]')
        $safeOutput = ($safeOutput -split '\r?\n' | Select-Object -Last 12) -join [Environment]::NewLine
        throw "Cap nhat Python that bai (ma loi $migrationExitCode).`n$safeOutput"
    }
}

$preflightSql = @'
SELECT 1 / CASE WHEN
  to_regclass('public.courses') IS NOT NULL
  AND to_regclass('public.code_exercises') IS NOT NULL
  AND to_regclass('public.code_exercise_revisions') IS NOT NULL
  AND (SELECT count(*) FROM pg_constraint WHERE conname IN
    ('courses_programming_language_check','code_exercises_language_check',
     'code_revisions_programming_language_check')) = 3
  AND to_regprocedure('private.phase2_execution_language(uuid)') IS NOT NULL
  AND to_regprocedure('private.phase2_language_row_guard()') IS NOT NULL
  AND to_regprocedure('private.phase2_prepare_draft_payload(jsonb,uuid,integer)') IS NOT NULL
  AND to_regprocedure('public.save_code_exercise_draft(uuid,jsonb,uuid,integer)') IS NOT NULL
  AND to_regprocedure('public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text)') IS NOT NULL
  AND to_regprocedure('public.content_catalog_page_languages(text,uuid,jsonb,integer,integer)') IS NOT NULL
  THEN 1 ELSE 0 END AS preflight_ok;
'@

$postflightSql = @'
SELECT 1 / CASE WHEN
  (SELECT count(*) FROM pg_constraint WHERE conname IN
    ('courses_programming_language_check','code_exercises_language_check',
     'code_revisions_programming_language_check')
    AND pg_get_constraintdef(oid) LIKE '%python%') = 3
  AND (SELECT count(*) FROM pg_proc WHERE oid IN (
      to_regprocedure('private.phase2_execution_language(uuid)'),
      to_regprocedure('private.phase2_language_row_guard()'),
      to_regprocedure('private.phase2_prepare_draft_payload(jsonb,uuid,integer)'),
      to_regprocedure('public.save_code_exercise_draft(uuid,jsonb,uuid,integer)'),
      to_regprocedure('public.list_learner_code_exercises_languages(uuid,text,uuid,uuid,uuid,text,text,timestamptz,uuid,integer,text,text)'),
      to_regprocedure('public.content_catalog_page_languages(text,uuid,jsonb,integer,integer)'))
    AND prosrc LIKE '%python%') = 6
  THEN 1 ELSE 0 END AS postflight_ok;
'@

$preflightFile = Join-Path ([IO.Path]::GetTempPath()) ('python-preflight-' + [guid]::NewGuid().ToString('N') + '.sql')
$postflightFile = Join-Path ([IO.Path]::GetTempPath()) ('python-postflight-' + [guid]::NewGuid().ToString('N') + '.sql')
[IO.File]::WriteAllText($preflightFile, $preflightSql, [Text.UTF8Encoding]::new($false))
[IO.File]::WriteAllText($postflightFile, $postflightSql, [Text.UTF8Encoding]::new($false))

try {
    if ($form.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) {
        Write-Output 'Da huy. Database chua thay doi.'
        exit 0
    }

    $databasePassword = $passwordBox.Text
    $passwordBox.Clear()
    if ($databasePassword.Length -lt 8) {
        throw 'Mat khau qua ngan. Hay nhap mat khau database moi, khong nhap dau *.'
    }
    $encodedPassword = [Uri]::EscapeDataString($databasePassword)
    $databaseUrl = "postgresql://postgres.houautxgrcxyjpvcrtng:${encodedPassword}@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"

    Write-Output 'Dang kiem tra database ...'
    Invoke-SafeSupabaseQuery 'Kiem tra truoc cap nhat' @('--read-only', '--file', $preflightFile) $databaseUrl $databasePassword $encodedPassword

    Write-Output 'Dang cap nhat Python tren Supabase ...'
    Invoke-PythonMigration $databasePassword

    Write-Output 'Dang kiem tra ket qua ...'
    Invoke-SafeSupabaseQuery 'Kiem tra sau cap nhat' @('--read-only', '--file', $postflightFile) $databaseUrl $databasePassword $encodedPassword

    Write-Output 'HOAN TAT: Supabase da duoc cap nhat Python va kiem tra thanh cong.'
} finally {
    Remove-Item -LiteralPath $preflightFile, $postflightFile -ErrorAction SilentlyContinue
    $passwordBox.Clear()
    $form.Dispose()
    Remove-Variable databasePassword, encodedPassword, databaseUrl -ErrorAction SilentlyContinue
}
