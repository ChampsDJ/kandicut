# Puts a "KandiCUT" shortcut with its icon on your desktop.
# Usage: powershell -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1
$root = Split-Path -Parent $PSScriptRoot
$desktop = [Environment]::GetFolderPath('Desktop')
$link = Join-Path $desktop 'KandiCUT.lnk'

$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($link)
$s.TargetPath = Join-Path $PSScriptRoot 'start.cmd'
$s.WorkingDirectory = $root
$s.IconLocation = (Join-Path $root 'assets\kandicut.ico') + ',0'
$s.Description = 'Record a live stream and cut it into sets'
$s.WindowStyle = 7 # start the console minimized; the app opens in your browser
$s.Save()
Write-Output "Created $link"
