param([ValidateSet('publish','inventory','fetch','restore')] [string]$Action='publish',[ValidateSet('snapshot','archive','synthetic')] [string]$Kind='snapshot',[string]$Work)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$vc=$env:STUDIO_VERCEL_CLI
if(!$vc){$vc=(Get-Command vercel.cmd -ErrorAction SilentlyContinue).Source}
if(!$vc){$vc=(Get-ChildItem .cache/npm/_npx/*/node_modules/.bin/vercel.cmd|Select-Object -First 1).FullName}
if(!$vc){throw 'Install Vercel CLI'}
$dir=Join-Path $env:LOCALAPPDATA '7-STUDIO\Portable'
$store=if($Action -eq 'restore'){'drill'}else{'vault'}
$project="studio7-recovery-$store-164"
$ErrorActionPreference='Continue'
$s=& $vc blob list-stores --scope omarihab164-6447 --all --json 2>$null|ConvertFrom-Json
$id=($s.stores|Where-Object name -eq "studio7-$store").id
if(!$id){throw 'Store missing'}
$m=(& $vc api ('/storage/stores/'+$id) --scope omarihab164-6447 2>$null|ConvertFrom-Json).store
$ErrorActionPreference='Stop'
if($m.id -ne $id -or $m.access -ne 'private' -or $m.totalConnectedProjects -ne 1 -or $m.projectsMetadata[0].name -ne $project -or ($m.projectsMetadata[0].environments -join ',') -ne 'development'){throw 'Isolation failed'}
$env:EXPECTED_STORE=$id
$env:DRILL_DIR=$Work
$mutex=New-Object Threading.Mutex($false,'Local\Studio7Portable')
if(!$mutex.WaitOne(0)){throw 'Job already active'}
try {
 if($Action -ne 'fetch'){
 $k=if($Action -eq 'restore'){'reentry'}else{'phrase'}
 $protected=Get-Content "$dir\$k.sec" |ConvertTo-SecureString
 $env:RECOVERY_SECRET=[Net.NetworkCredential]::new('operator',$protected).Password
 }
 $script=if($Action -eq 'restore'){'scripts/recovery.cjs'}else{'scripts/offsite.cjs'}
 $ErrorActionPreference='Continue'
 & $vc env run -e development -p $project --scope omarihab164-6447 -- node $script $Action $Kind
 if($LASTEXITCODE){throw 'Recovery operation failed'}
}finally{
 Remove-Item Env:RECOVERY_SECRET -ErrorAction SilentlyContinue
 $mutex.ReleaseMutex()
 $mutex.Dispose()
}