param(
  [Parameter(Mandatory=$true)][string]$BackupFile,
  [string]$TargetDatabase = ("routesphere_restore_" + (Get-Date -Format "yyyyMMddHHmmss"))
)
$ErrorActionPreference = "Stop"
$dump = (Resolve-Path -LiteralPath $BackupFile).Path
if ($TargetDatabase -notmatch '^routesphere_restore_[a-zA-Z0-9_]+$') { throw "Restore target must be a new routesphere_restore_* database." }
$container = (docker compose ps -q postgres).Trim()
if (-not $container) { throw "PostgreSQL Compose container is not running." }
$fileName = [IO.Path]::GetFileName($dump)
docker cp $dump "${container}:/tmp/$fileName"
if ($LASTEXITCODE -ne 0) { throw "Copying the backup into PostgreSQL failed." }
docker exec $container createdb -U routesphere $TargetDatabase
if ($LASTEXITCODE -ne 0) { throw "Target database creation failed; existing databases were not changed." }
docker exec $container pg_restore --exit-on-error --no-owner --no-privileges -U routesphere -d $TargetDatabase "/tmp/$fileName"
if ($LASTEXITCODE -ne 0) { throw "Restore failed into the new target database. Existing databases were not changed." }
docker exec $container pg_restore --list "/tmp/$fileName" | Select-String 'TABLE DATA.*Shipment'
if ($LASTEXITCODE -ne 0) { throw "Restored archive does not contain shipment table data." }
docker exec $container psql -U routesphere -d $TargetDatabase -Atc "SELECT current_database()"
if ($LASTEXITCODE -ne 0) { throw "Restored database verification query failed." }
