param([string]$OutputDirectory = "backups")
$ErrorActionPreference = "Stop"
$resolved = Join-Path (Get-Location) $OutputDirectory
New-Item -ItemType Directory -Path $resolved -Force | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$fileName = "routesphere-$stamp.dump"
$container = (docker compose ps -q postgres).Trim()
if (-not $container) { throw "PostgreSQL Compose container is not running." }
docker exec $container pg_dump -U routesphere -d routesphere -Fc -f "/tmp/$fileName"
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed." }
docker cp "${container}:/tmp/$fileName" (Join-Path $resolved $fileName)
if ($LASTEXITCODE -ne 0) { throw "Copying the database dump failed." }
Get-Item (Join-Path $resolved $fileName) | Select-Object FullName,Length,LastWriteTimeUtc
