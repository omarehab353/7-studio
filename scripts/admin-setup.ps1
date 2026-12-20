param([Parameter(Mandatory=$true)][string]$Vercel)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$Host.UI.RawUI.WindowTitle = '7 STUDIO - Private admin setup'
Write-Host '7 STUDIO  /  Production administrator' -ForegroundColor Cyan
Write-Host 'Free setup. Save your credentials in your password manager.'
Write-Host 'Choose a unique username, 4-48 letters, digits, dots, underscores or dashes.'
do { $name = Read-Host 'Private admin username' } until ($name -cmatch '^[A-Za-z0-9._-]{4,48}$')
Write-Host 'Use 14+ characters with uppercase, lowercase, a number and a symbol.'
function Read-PrivateValue([string]$Label) {
  $secret = Read-Host $Label -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secret.Dispose() }
}
do {
  $first = Read-PrivateValue 'New admin password'
  $second = Read-PrivateValue 'Confirm password'
  $valid = $first.Length -ge 14 -and $first.Length -le 256 -and $first -cmatch '[A-Z]' -and $first -cmatch '[a-z]' -and $first -match '[0-9]' -and $first -match '[\p{S}\p{P}]' -and $first -ceq $second
  if (!$valid) { Write-Host 'Requirements not met or passwords differ. Try again.' -ForegroundColor Yellow }
} until ($valid)
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$record = $first | node -e "const c=require('node:crypto'),s=c.randomBytes(24).toString('hex'),p=require('node:fs').readFileSync(0,'utf8').replace(/\r?\n$/,'');console.log(s+':'+c.pbkdf2Sync(p,s,600000,32,'sha256').toString('hex'))"
$first=$null
$second=$null
if ($LASTEXITCODE -ne 0 -or $record -notmatch '^[a-f0-9]{48}:[a-f0-9]{64}$') { throw 'Hashing failed.' }
Write-Host 'Saving only the username and password verifier to Vercel...'
($name + ':' + $record) | & $Vercel env add STUDIO_ADMIN -e production --sensitive --yes --scope omarihab164-6447 --project 7-studio
if ($LASTEXITCODE -eq 0) { Write-Host 'Setup saved. Tell Codex it is ready. Do not share your password.' -ForegroundColor Green }
else { Write-Host 'Setup did not save. Tell Codex this step failed.' -ForegroundColor Red }
Read-Host 'Press Enter to close' | Out-Null
