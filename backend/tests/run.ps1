# Run from PowerShell with a locally built backend image and postgres:16-alpine.
param([string]$Image = 'skillswap-test-api:local',
  [switch]$ExpandedPilot,
  [ValidateSet('on_verification','on_first_completed_session')]
  [string]$Trigger = 'on_verification')
$ErrorActionPreference = 'Stop'
$init = (Resolve-Path "$PSScriptRoot/../../db/init").Path
$queries = (Resolve-Path "$PSScriptRoot/../../db/queries").Path
$source = (Resolve-Path "$PSScriptRoot/../src").Path
$root = (Resolve-Path "$PSScriptRoot/../..").Path
# Render only. No interaction with Compose-managed containers or the real .env.
$config = docker compose --env-file "$root/.env.example" -f "$root/docker-compose.yml" config --format json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'Invalid Compose configuration' }
$backendEnv = $config.services.backend.environment
$checked = 0
foreach ($line in Get-Content "$root/.env.example") {
  if ($line -notmatch '^[A-Z_]+=' -or $line.StartsWith('POSTGRES_PORT=')) { continue }
  $key, $expected = $line.Split('=',2)
  $override = [Environment]::GetEnvironmentVariable($key)
  if ($override) { $expected = $override }
  if ($key -eq 'BIND_HOST') {
    $ports = $config.services.backend.ports
    if ($ports.Count -ne 1 -or $ports[0].host_ip -cne $expected -or
        $ports[0].target -ne 4000 -or $ports[0].published -ne '4000') {
      throw 'Compose backend port mismatch'
    }
    continue
  }
  if ($backendEnv.PSObject.Properties.Name -notcontains $key -or $backendEnv.$key -cne $expected) {
    throw "Compose backend environment mismatch for $key"
  }
  $checked++
}
Write-Output "Compose backend environment checked ($checked values)"
$name = 'skillswap-test-' + [guid]::NewGuid().ToString('N')
$database = docker run --pull never --rm -d --name $name --network none `
  --tmpfs /var/lib/postgresql/data --mount "type=bind,source=$init,target=/docker-entrypoint-initdb.d,readonly" `
  --mount "type=bind,source=$queries,target=/checks,readonly" `
  -e POSTGRES_DB=skillswap_test -e POSTGRES_USER=tester -e POSTGRES_PASSWORD=test-only postgres:16-alpine
if ($LASTEXITCODE -ne 0) { throw 'Test database did not start' }
try {
  for ($attempt = 0; $attempt -lt 60; $attempt++) {
    Start-Sleep -Seconds 1
    docker exec $database pg_isready -h 127.0.0.1 -U tester -d skillswap_test -q
    if ($LASTEXITCODE -eq 0) { break }
  }
  if ($LASTEXITCODE -ne 0) { throw 'Test database unavailable' }
  docker exec $database psql -U tester -d skillswap_test -v ON_ERROR_STOP=1 -f /checks/01_verify_seed.sql -f /checks/02_negative_tests.sql -f /checks/03_phase3_tests.sql -f /checks/04_demo_seed_tests.sql
  if ($LASTEXITCODE -ne 0) { throw 'SQL checks failed' }
  $pilotEnv = @()
  if ($ExpandedPilot) { $pilotEnv = @('-e','PILOT_ELIGIBLE_INSTITUTION_IDS=1,2') }
  docker run --rm --pull never --network "container:$database" @pilotEnv `
    --mount "type=bind,source=$source,target=/app/src,readonly" `
    --mount "type=bind,source=$PSScriptRoot,target=/app/tests,readonly" `
    -e NODE_ENV=test -e PGHOST=127.0.0.1 -e POSTGRES_DB=skillswap_test -e POSTGRES_USER=tester `
    -e POSTGRES_PASSWORD=test-only -e "REFERRAL_TRIGGER=$Trigger" $Image npm test
  if ($LASTEXITCODE -ne 0) { throw 'Integration tests failed' }
} finally {
  docker stop $database | Out-Null
}
