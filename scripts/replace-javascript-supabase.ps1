$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$form = New-Object Windows.Forms.Form; $form.Text = 'Thay du lieu JavaScript Supabase'; $form.ClientSize = [Drawing.Size]::new(460,160); $form.StartPosition='CenterScreen'; $form.FormBorderStyle='FixedDialog'
$label = New-Object Windows.Forms.Label; $label.Text = 'Nhap mat khau database. Script se xoa bai JS cu, sao luu va tao bo moi.'; $label.Left=12; $label.Top=12; $label.AutoSize=$true; $form.Controls.Add($label)
$box = New-Object Windows.Forms.TextBox; $box.Left=12; $box.Top=42; $box.Width=420; $box.UseSystemPasswordChar=$true; $form.Controls.Add($box)
$ok = New-Object Windows.Forms.Button; $ok.Text='Thuc hien'; $ok.Left=330; $ok.Top=92; $ok.DialogResult=[Windows.Forms.DialogResult]::OK; $form.Controls.Add($ok); $form.AcceptButton=$ok
if ($form.ShowDialog() -ne [Windows.Forms.DialogResult]::OK) { Write-Output 'Da huy. Database chua thay doi.'; exit 0 }
$password=$box.Text; $box.Clear(); $form.Dispose(); if ([string]::IsNullOrWhiteSpace($password)) { throw 'Chua nhap mat khau.' }
$previous=[Environment]::GetEnvironmentVariable('PGPASSWORD','Process')
try { [Environment]::SetEnvironmentVariable('PGPASSWORD',$password,'Process'); rtk node (Join-Path (Resolve-Path (Join-Path $PSScriptRoot '..')).Path 'database\seeds\replace-javascript-exercises.mjs') } finally { [Environment]::SetEnvironmentVariable('PGPASSWORD',$previous,'Process'); Remove-Variable password -ErrorAction SilentlyContinue }
