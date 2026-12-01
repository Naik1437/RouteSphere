# Applies pending Prisma migrations to the dedicated RouteSphere cloud database (prisma migrate deploy).
# Take a fresh backup first (scripts/backup-cloud.ps1). The URI is read through a hidden prompt, passed to
# Prisma only through the DATABASE_URL process environment variable, and never printed or written to disk.
# With -TargetUrl you can instead point it at a local restored copy to rehearse the migration.
param([switch]$Rehearsal, [string]$TargetUrl = "")
$ErrorActionPreference = "Stop"
$originalUrl = $env:DATABASE_URL
$ptr = [IntPtr]::Zero
try {
    if ($Rehearsal) {
        if (-not $TargetUrl -or $TargetUrl -notmatch "@(localhost|127\.0\.0\.1):") { throw "Rehearsal requires a local -TargetUrl." }
        $env:DATABASE_URL = $TargetUrl
    } else {
        $secure = Read-Host "Paste the original Aiven PostgreSQL service URI (hidden)" -AsSecureString
        $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        $uri = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
        $parsed = [Uri]$uri
        if ($parsed.Host -notlike "*.aivencloud.com" -or $parsed.AbsolutePath -ne "/defaultdb" -or $parsed.Query -ne "?sslmode=require") {
            throw "Use the original dedicated RouteSphere Aiven service URI, with sslmode=require only."
        }
        $confirmation = Read-Host "A fresh backup must exist. Type MIGRATE to apply pending migrations to the cloud database"
        if ($confirmation -cne "MIGRATE") { throw "Migration cancelled." }
        $env:DATABASE_URL = $uri
        $uri = $null; $parsed = $null
    }
    Push-Location (Join-Path $PSScriptRoot "..\services\api")
    try {
        npx prisma migrate deploy
        if ($LASTEXITCODE -ne 0) { throw "prisma migrate deploy failed; the database is unchanged for any failed migration." }
        npx prisma migrate status
        if ($LASTEXITCODE -ne 0) { throw "Migration status check failed." }
    } finally { Pop-Location }
    Write-Host "Migrations applied and status verified at $((Get-Date).ToUniversalTime().ToString('o'))."
} finally {
    if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
    $env:DATABASE_URL = $originalUrl
}
