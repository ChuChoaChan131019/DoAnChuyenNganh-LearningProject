$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$form = New-Object System.Windows.Forms.Form
$form.Text = 'Sao luu Supabase truoc khi them Python'
$form.StartPosition = 'CenterScreen'
$form.ClientSize = [System.Drawing.Size]::new(440, 150)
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

$okButton = New-Object System.Windows.Forms.Button
$okButton.Text = 'Sao luu'
$okButton.Location = [System.Drawing.Point]::new(251, 96)
$okButton.DialogResult = [System.Windows.Forms.DialogResult]::OK
$form.AcceptButton = $okButton
$form.Controls.Add($okButton)

$cancelButton = New-Object System.Windows.Forms.Button
$cancelButton.Text = 'Huy'
$cancelButton.Location = [System.Drawing.Point]::new(346, 96)
$cancelButton.DialogResult = [System.Windows.Forms.DialogResult]::Cancel
$form.CancelButton = $cancelButton
$form.Controls.Add($cancelButton)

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
    $repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
    $backupParent = Split-Path -Parent $repositoryRoot
    $backupDirectory = Join-Path $backupParent ('SupabaseBackup-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
    New-Item -ItemType Directory -Path $backupDirectory | Out-Null

    $dumpSteps = @(
        @{ Name = 'roles.sql'; Flags = @('--role-only') },
        @{ Name = 'schema.sql'; Flags = @() },
        @{ Name = 'data.sql'; Flags = @('--use-copy', '--data-only', '-x', 'storage.buckets_vectors', '-x', 'storage.vector_indexes') }
    )

    foreach ($step in $dumpSteps) {
        $outputFile = Join-Path $backupDirectory $step.Name
        Write-Output ("Dang tao " + $step.Name + ' ...')
        $arguments = @('--yes', 'supabase@latest', 'db', 'dump', "--remote=$databaseUrl", '-f', $outputFile) + $step.Flags
        $previousErrorActionPreference = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            $dumpOutput = @(& npx.cmd @arguments 2>&1 | ForEach-Object { $_.ToString() })
            $dumpExitCode = $LASTEXITCODE
        } finally {
            $ErrorActionPreference = $previousErrorActionPreference
        }
        if ($dumpExitCode -ne 0 -or -not (Test-Path -LiteralPath $outputFile) -or (Get-Item -LiteralPath $outputFile).Length -eq 0) {
            $safeOutput = ($dumpOutput -join [Environment]::NewLine)
            $safeOutput = $safeOutput.Replace($databaseUrl, '[dia chi ket noi da an]')
            $safeOutput = $safeOutput.Replace($databasePassword, '[mat khau da an]')
            $safeOutput = $safeOutput.Replace($encodedPassword, '[mat khau da an]')
            $safeOutput = [regex]::Replace($safeOutput, 'postgres(?:ql)?://[^\s"''<>]+', '[dia chi ket noi da an]')
            $safeOutput = ($safeOutput -split '\r?\n' | Select-Object -Last 8) -join [Environment]::NewLine
            throw ("Khong tao duoc " + $step.Name + " (ma loi $dumpExitCode). Database chua thay doi.`n" + $safeOutput)
        }
    }

    Write-Output ("Da luu ban sao tai: " + $backupDirectory)
    Get-ChildItem -LiteralPath $backupDirectory -Filter '*.sql' |
        Select-Object Name, Length
} finally {
    $passwordBox.Clear()
    $form.Dispose()
    Remove-Variable databasePassword, encodedPassword, databaseUrl -ErrorAction SilentlyContinue
}
