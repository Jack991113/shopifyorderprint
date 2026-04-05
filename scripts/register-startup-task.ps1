param(
  [string]$TaskName = "ShopifyOrderAutoPrinter"
)

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$appDir = Split-Path -Parent $scriptDir
$nodeExe = (Get-Command node).Source
$appEntry = Join-Path $appDir "src\\index.js"

$action = New-ScheduledTaskAction -Execute $nodeExe -Argument "`"$appEntry`"" -WorkingDirectory $appDir
$trigger = New-ScheduledTaskTrigger -AtLogOn
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Force
Write-Host "Registered task: $TaskName"
