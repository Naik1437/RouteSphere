# Verifies the hosted signed-webhook path (valid signature accepted once, tampered/stale rejected, replay blocked).
# The production WEBHOOK_HMAC_SECRET is read through a hidden prompt, kept only in this process and never written to disk or logs.
# Creates one synthetic webhook event record; deletes nothing.
# Optional -SecretFile: a DPAPI-protected SecureString file (ConvertFrom-SecureString), readable only by the same Windows user.
param([string]$BaseUrl = "https://routesphere-cloud.vercel.app", [string]$SecretFile = "")
$ErrorActionPreference = "Stop"
$secure = if ($SecretFile) { Get-Content -Raw $SecretFile | ConvertTo-SecureString } else { Read-Host "Paste the production WEBHOOK_HMAC_SECRET (hidden)" -AsSecureString }
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $env:WEBHOOK_HMAC_SECRET = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    if ([string]::IsNullOrWhiteSpace($env:WEBHOOK_HMAC_SECRET)) { throw "No secret entered." }
    $env:ROUTESPHERE_API_URL = $BaseUrl
    node --test --test-name-pattern=webhooks tests/phase2-api.test.mjs
    if ($LASTEXITCODE -ne 0) { throw "Hosted webhook verification failed; do not record it as passing." }
    Write-Host "Hosted signed-webhook verification passed against $BaseUrl at $((Get-Date).ToUniversalTime().ToString('o'))"
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    Remove-Item Env:WEBHOOK_HMAC_SECRET -ErrorAction SilentlyContinue
}
