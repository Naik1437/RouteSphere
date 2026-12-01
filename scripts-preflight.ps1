param([switch]$SkipDocker)
$ErrorActionPreference = 'Stop'
Write-Host "Node: $(node --version)"
Write-Host "npm: $(npm.cmd --version)"
if (Get-Command py -ErrorAction SilentlyContinue) { py -0p } else { Write-Warning 'Python launcher unavailable' }
if (Get-Command docker -ErrorAction SilentlyContinue) { docker compose version; if (-not $SkipDocker) { docker info --format '{{.ServerVersion}}' } } else { Write-Warning 'Docker CLI unavailable' }
$ports = 3010,4010,8010,8011,8090,5432,6379
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object LocalPort -in $ports | Select-Object LocalAddress,LocalPort,OwningProcess
