param([string]$OutputDirectory = "backups")
$ErrorActionPreference = "Stop"
$secure = Read-Host "Paste the original Aiven PostgreSQL service URI (hidden)" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
$original = [Environment]::GetEnvironmentVariable("PGDATABASE", "Process")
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
    $env:PGDATABASE = $uri
    $uri = $null
    $resolved = Join-Path (Get-Location) $OutputDirectory
    New-Item -ItemType Directory -Path $resolved -Force | Out-Null
    $fileName = "routesphere-cloud-$(Get-Date -Format 'yyyyMMdd-HHmmss').dump"
    $mount = "type=bind,source=$resolved,target=/backup"
    docker run --rm --mount $mount -e PGDATABASE postgres:18-alpine pg_dump --format=custom --no-owner --no-acl --file "/backup/$fileName"
    if ($LASTEXITCODE -ne 0) { throw "Cloud pg_dump failed; do not count this as backup evidence." }
    docker run --rm --mount $mount postgres:18-alpine pg_restore --list "/backup/$fileName" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Backup archive validation failed." }
    $file = Get-Item (Join-Path $resolved $fileName)
    Get-FileHash -Algorithm SHA256 $file.FullName | Select-Object Algorithm,Hash
    $file | Select-Object Name,Length,LastWriteTimeUtc
    Write-Host "Cloud backup created and archive catalog validated. Restore was not performed."
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    [Environment]::SetEnvironmentVariable("PGDATABASE", $original, "Process")
}
