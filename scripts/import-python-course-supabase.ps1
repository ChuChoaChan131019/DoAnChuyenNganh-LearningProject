param([switch]$VerifyOnly)

$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$form = New-Object System.Windows.Forms.Form
$form.Text = if ($VerifyOnly) { 'Kiem tra khoa hoc Python tren Supabase' } else { 'Tao khoa hoc Python tren Supabase' }
$form.StartPosition = 'CenterScreen'
$form.ClientSize = [System.Drawing.Size]::new(440, 182)
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.MinimizeBox = $false

$label = New-Object System.Windows.Forms.Label
$label.Text = 'Nhap mat khau DATABASE da dung luc sao luu:'
$label.Location = [System.Drawing.Point]::new(16, 16)
$label.AutoSize = $true
$form.Controls.Add($label)

$passwordBox = New-Object System.Windows.Forms.TextBox
$passwordBox.Location = [System.Drawing.Point]::new(16, 45)
$passwordBox.Size = [System.Drawing.Size]::new(405, 25)
$passwordBox.UseSystemPasswordChar = $true
$form.Controls.Add($passwordBox)

$showPassword = New-Object System.Windows.Forms.CheckBox
$showPassword.Text = 'Hien mat khau de kiem tra'
$showPassword.Location = [System.Drawing.Point]::new(16, 78)
$showPassword.AutoSize = $true
$showPassword.Add_CheckedChanged({ $passwordBox.UseSystemPasswordChar = -not $showPassword.Checked })
$form.Controls.Add($showPassword)

$okButton = New-Object System.Windows.Forms.Button
$okButton.Text = if ($VerifyOnly) { 'Kiem tra' } else { 'Tao khoa hoc' }
$okButton.Location = [System.Drawing.Point]::new(251, 128)
$okButton.Size = [System.Drawing.Size]::new(90, 25)
$okButton.DialogResult = [System.Windows.Forms.DialogResult]::OK
$form.AcceptButton = $okButton
$form.Controls.Add($okButton)

$cancelButton = New-Object System.Windows.Forms.Button
$cancelButton.Text = 'Huy'
$cancelButton.Location = [System.Drawing.Point]::new(346, 128)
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
        throw 'Mat khau qua ngan. Khong nhap dau *.'
    }

    $previousPgPassword = [Environment]::GetEnvironmentVariable('PGPASSWORD', 'Process')
    [Environment]::SetEnvironmentVariable('PGPASSWORD', $databasePassword, 'Process')
    $repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
    $targetScript = if ($VerifyOnly) { 'verify-python-fundamentals.mjs' } else { 'import-python-fundamentals.mjs' }
    $previousErrorActionPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        Write-Output $(if ($VerifyOnly) { 'Dang kiem tra khoa hoc Python tren Supabase ...' } else { 'Dang nhap khoa hoc Python vao Supabase ...' })
        $importOutput = @(& node (Join-Path $repositoryRoot "database\seeds\$targetScript") 2>&1 | ForEach-Object { $_.ToString() })
        $importExitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previousErrorActionPreference
        [Environment]::SetEnvironmentVariable('PGPASSWORD', $previousPgPassword, 'Process')
    }
    if ($importExitCode -ne 0) {
        $safeOutput = ($importOutput -join [Environment]::NewLine).Replace($databasePassword, '[mat khau da an]')
        $safeOutput = [regex]::Replace($safeOutput, 'postgres(?:ql)?://[^\s"''<>]+', '[dia chi ket noi da an]')
        $safeOutput = ($safeOutput -split '\r?\n' | Select-Object -Last 12) -join [Environment]::NewLine
        throw "Nhap khoa hoc that bai (ma loi $importExitCode). Neu giao dich chua COMMIT, du lieu duoc hoan tac.`n$safeOutput"
    }
    $importOutput | ForEach-Object { Write-Output $_ }
} finally {
    $passwordBox.Clear()
    $form.Dispose()
    Remove-Variable databasePassword -ErrorAction SilentlyContinue
}
