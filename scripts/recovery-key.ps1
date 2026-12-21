param([switch]$Recover)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
$dir=Join-Path $env:LOCALAPPDATA '7-STUDIO\Portable'
[void](New-Item -ItemType Directory -Force -Path $dir)
$form=New-Object Windows.Forms.Form
$form.Text='7 STUDIO - Recovery passphrase'
$form.Width=610
$form.Height=490
$form.StartPosition='CenterScreen'
$form.TopMost=$true
$fields=@()
$labels=@('Recovery passphrase (24+ characters, save outside this PC)','Repeat recovery passphrase')
if($Recover){$labels=@('Re-enter passphrase from your independent vault')}
$y=12
foreach($label in $labels){
$l=New-Object Windows.Forms.Label
$l.Text=$label
$l.SetBounds(16,$y,550,22)
$form.Controls.Add($l)
$t=New-Object Windows.Forms.TextBox
$t.UseSystemPasswordChar=$true
$t.SetBounds(16,($y+24),550,28)
$form.Controls.Add($t)
$fields+=$t
$y+=78
}
$b=New-Object Windows.Forms.Button
$b.Text='Save privately'
$b.SetBounds(16,$y,180,32)
$form.Controls.Add($b)
$b.Add_Click({
if($fields[0].Text.Length -lt 24 -or (!$Recover -and $fields[0].Text -cne $fields[1].Text)){[void][Windows.Forms.MessageBox]::Show('Use matching long passphrases.');return}
$name=if($Recover){'reentry'}else{'phrase'}
if(!$Recover -and (Test-Path "$dir\phrase.sec")){[void][Windows.Forms.MessageBox]::Show('Existing key preserved.');return}
ConvertFrom-SecureString (ConvertTo-SecureString $fields[0].Text -AsPlainText -Force)|Set-Content -Encoding ASCII "$dir\$name.sec"
$form.Close()
})
$form.Add_Shown({$form.Activate();$fields[0].Focus()}); [void]$form.ShowDialog()
