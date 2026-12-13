param([string]$Exe)
$ErrorActionPreference='Stop'
$base=Join-Path $env:TEMP ('ma-sync-'+[guid]::NewGuid().ToString('N'))
$null=New-Item -ItemType Directory $base
$asm=[Reflection.Assembly]::LoadFrom((Resolve-Path $Exe).Path)
$method=$asm.GetType('MagicArchive.Setup.LibraryTransferForm').GetMethod('LatestCopy',[Reflection.BindingFlags]'Static,NonPublic')
if($method.Invoke($null,[object[]]@([string]$base))){throw 'Unexpected copy'}
foreach($n in 1,2,3){
 $path=Join-Path $base ("MA-2026121300000000$n-1234abcd")
 $null=New-Item -ItemType Directory $path
 Set-Content (Join-Path $path 'bundle-manifest.json') '{}'
 if($n -lt 3){Set-Content (Join-Path $path 'library-manifest.json') '{}';$expected=$path}
}
if($method.Invoke($null,[object[]]@([string]$base)) -ne $expected){throw 'Incomplete copy selected'}
Write-Output 'PASS: empty folder, ordering and incomplete copy'
