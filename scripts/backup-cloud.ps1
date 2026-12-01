param([string]$OutputDirectory = "backups")
$ErrorActionPreference = "Stop"
$secure = Read-Host "Paste the original Aiven PostgreSQL service URI (hidden)" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
# libpq only expands a URI passed as the dbname argument, not via PGDATABASE, so split it into
# standard PG* variables. Docker forwards them by name (-e NAME), keeping values off every command line.
$pgVars = @("PGHOST", "PGPORT", "PGUSER", "PGPASSWORD", "PGDATABASE", "PGSSLMODE")
$original = @{}
foreach ($name in $pgVars) { $original[$name] = [Environment]::GetEnvironmentVariable($name, "Process") }
try {
    $uri = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    $parsed = [Uri]$uri
    if ($parsed.Host -notlike "*.aivencloud.com" -or
        $parsed.Port -le 0 -or $parsed.AbsolutePath -ne "/defaultdb" -or
        $parsed.Scheme -notin @("postgres", "postgresql") -or
        $parsed.Query -ne "?sslmode=require") {
        throw "Use the original dedicated RouteSphere Aiven service URI, with sslmode=require only."
    }
    $confirmation = Read-Host "Confirm this is the dedicated RouteSphere synthetic cloud database. Type BACKUP to continue"
    if ($confirmation -cne "BACKUP") { throw "Backup cancelled." }
    $userInfo = $parsed.UserInfo.Split(":", 2)
    if ($userInfo.Count -ne 2 -or -not $userInfo[0] -or -not $userInfo[1]) { throw "The URI must include a user name and password." }
    $env:PGHOST = $parsed.Host
    $env:PGPORT = [string]$parsed.Port
    $env:PGUSER = [Uri]::UnescapeDataString($userInfo[0])
    $env:PGPASSWORD = [Uri]::UnescapeDataString($userInfo[1])
    $env:PGDATABASE = $parsed.AbsolutePath.TrimStart("/")
    $env:PGSSLMODE = "require"
    $uri = $null; $parsed = $null; $userInfo = $null
    $resolved = Join-Path (Get-Location) $OutputDirectory
    New-Item -ItemType Directory -Path $resolved -Force | Out-Null
    $fileName = "routesphere-cloud-$(Get-Date -Format 'yyyyMMdd-HHmmss').dump"
    $mount = "type=bind,source=$resolved,target=/backup"
    $envArgs = foreach ($name in $pgVars) { "-e"; $name }
    # pg_dump only reads (one consistent snapshot); it never modifies cloud records.
    docker run --rm --mount $mount @envArgs postgres:18-alpine pg_dump --format=custom --no-owner --no-acl --file "/backup/$fileName"
    if ($LASTEXITCODE -ne 0) { throw "Cloud pg_dump failed; do not count this as backup evidence." }
    $catalog = docker run --rm --mount $mount postgres:18-alpine pg_restore --list "/backup/$fileName"
    if ($LASTEXITCODE -ne 0 -or -not $catalog) { throw "Backup archive validation failed." }
    $tables = @($catalog | Where-Object { $_ -match " TABLE DATA " }).Count
    if ($tables -lt 1) { throw "Backup archive contains no table data; do not count it as evidence." }
    $file = Get-Item (Join-Path $resolved $fileName)
    Get-FileHash -Algorithm SHA256 $file.FullName | Select-Object Algorithm,Hash
    $file | Select-Object Name,Length,LastWriteTimeUtc
    $header = $catalog | Where-Object { $_ -match "^;\s+(Dumped from database version|Dumped by pg_dump version|TOC Entries)" }
    $header | ForEach-Object { Write-Host $_ }
    Write-Host "Table data entries in archive: $tables"
    Write-Host "Cloud backup created and archive catalog validated with pg_restore --list. Restore was not performed."
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    foreach ($name in $pgVars) { [Environment]::SetEnvironmentVariable($name, $original[$name], "Process") }
}
