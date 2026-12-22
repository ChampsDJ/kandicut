# Puts an "MNL VODs" shortcut with the MNL icon on your desktop.
# Usage: powershell -ExecutionPolicy Bypass -File scripts\install-shortcut.ps1
$root = Split-Path -Parent $PSScriptRoot
$desktop = [Environment]::GetFolderPath('Desktop')
$link = Join-Path $desktop 'MNL VODs.lnk'

$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($link)
$s.TargetPath = Join-Path $root 'start.cmd'
$s.WorkingDirectory = $root
$s.IconLocation = (Join-Path $root 'assets\mnl-vods.ico') + ',0'
$s.Description = 'Capture the MNL stream and cut it into DJ sets'
$s.WindowStyle = 7 # start the console minimized; the app opens in your browser
$s.Save()
Write-Output "Created $link"
