$ErrorActionPreference='Stop'
docker compose ps
$checks=@('http://localhost:3010','http://localhost:4010/health/ready','http://localhost:8010/health/ready','http://localhost:8011/health/ready')
foreach($url in $checks){try{$r=Invoke-WebRequest -Uri $url -TimeoutSec 4;Write-Host "$url $($r.StatusCode)"}catch{Write-Error "$url unavailable: $($_.Exception.Message)"}}
