# Starts the Hearth server for the browser.
#   .\start.ps1            id "hearth": the same tabs as the desktop app (only one of them runs it)
#   .\start.ps1 -Id dev    own id, own list of tabs (use another port too: $env:PORT=4460)
param([string]$Id = $(if ($env:HEARTH_ID) { $env:HEARTH_ID } else { 'hearth' }))
Set-Location $PSScriptRoot
$port = if ($env:PORT) { [int]$env:PORT } else { 4455 }
$url = "http://localhost:$port"
$env:HEARTH_ID = $Id

$running = $false
try {
  $c = New-Object Net.Sockets.TcpClient
  $c.Connect('127.0.0.1', $port)
  $c.Close()
  $running = $true
} catch {}

if ($running) {
  Write-Host "Hearth is already running on $url" -ForegroundColor Green
  Start-Process $url
  exit 0
}

# The UI is built once from web/ (again after changes there: npm run web:build).
if (-not (Test-Path (Join-Path $PSScriptRoot 'web/build/index.html'))) {
  Write-Host "Building the user interface (first start) ..." -ForegroundColor Cyan
  npm run web:build
  if ($LASTEXITCODE) { exit $LASTEXITCODE }
}

Write-Host "Starting Hearth on $url (id $Id) ..." -ForegroundColor Cyan
# Opens the browser once the server answers; a server that refuses to start (same id already
# running, e.g. the desktop app) opens nothing.
Start-Job -ScriptBlock {
  param($u, $p)
  for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Milliseconds 500
    try { $c = New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1', $p); $c.Close(); Start-Process $u; return } catch {}
  }
} -ArgumentList $url, $port | Out-Null
node server.js
