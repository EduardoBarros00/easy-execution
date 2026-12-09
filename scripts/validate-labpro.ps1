# Validation against disposable PostgreSQL only; no production credentials.
# Run from a Git clone of the integration branch, with Bun, Git and Docker Desktop.
param([switch]$SkipBuild,[switch]$BuildOnly)
$ErrorActionPreference = "Stop"
function CheckExit([string]$step) {
  if ($LASTEXITCODE -ne 0) { throw "$step failed (exit $LASTEXITCODE)" }
}
if ($SkipBuild -and $BuildOnly) { throw "Choose only one validation mode" }
$commands = @("git","tar")
if (-not $BuildOnly) { $commands += "docker" }
foreach ($cmd in $commands) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Missing prerequisite: $cmd" }
}
if (-not $SkipBuild -and -not (Get-Command bun -ErrorAction SilentlyContinue)) { throw "Missing prerequisite: bun" }
$root = (git rev-parse --show-toplevel)
CheckExit "git repository"
$branch = (git -C $root rev-parse --abbrev-ref HEAD)
CheckExit "git branch"
if ($branch -ne "integracao-preservada-20261207") { throw "Use integration branch only. Current branch: $branch" }
$stamp = [Guid]::NewGuid().ToString("N")
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("labpro-test-" + $stamp)
$archive = Join-Path $tmp "source.tar"
$work = Join-Path $tmp "source"
$container = "labpro-test-" + $stamp
$launched = $false
$pushed = $false
New-Item -ItemType Directory -Path $work -Force | Out-Null
try {
  git -C $root archive --format=tar --output=$archive HEAD
  CheckExit "archive committed source"
  tar -xf $archive -C $work
  CheckExit "extract source"
  # Only in the newly created temporary directory.
  Get-ChildItem -LiteralPath $work -Force -File | Where-Object { $_.Name -like ".env*" } | Remove-Item -Force
  if (-not $SkipBuild) {
    Push-Location $work
    $pushed = $true
    $env:VITE_SUPABASE_URL = "https://example.invalid"
    $env:VITE_SUPABASE_PUBLISHABLE_KEY = "synthetic-test-key"
    $env:SUPABASE_URL = "https://example.invalid"
    $env:SUPABASE_PUBLISHABLE_KEY = "synthetic-test-key"
    $env:SUPABASE_SERVICE_ROLE_KEY = "synthetic-test-only"
    $env:VITE_SUPABASE_PROJECT_ID = "synthetic-test-only"
    bun test tests/labpro/exports-privacy.test.mjs
    CheckExit "unit regression tests"
    bun install --frozen-lockfile
    CheckExit "install"
    bun run build
    CheckExit "build"
    bunx tsc --noEmit
    CheckExit "TypeScript"
    Pop-Location
    $pushed = $false
    Write-Host "PASS: build and TypeScript"
  }
  if ($BuildOnly) { return }
  docker run --detach --name $container --env POSTGRES_PASSWORD=synthetic-test-only --env POSTGRES_DB=labpro_test postgres:16
  CheckExit "start disposable PostgreSQL"
  $launched = $true
  $ready = $false
  for ($i=0; $i -lt 60; $i++) {
    docker exec $container pg_isready -U postgres -d labpro_test *> $null
    if ($LASTEXITCODE -eq 0) { $ready=$true; break }
    Start-Sleep -Seconds 1
  }
  if (-not $ready) { throw "Disposable PostgreSQL did not start" }
  $paths = @("tests/labpro/fixture.sql","supabase/proposals/01_access_foundation.sql","supabase/proposals/02_operations_support.sql","tests/labpro/authorization.sql")
  for ($i=0; $i -lt $paths.Count; $i++) {
    $local=Join-Path $work $paths[$i]
    $remote="/tmp/labpro-$i.sql"
    docker cp $local ("${container}:" + $remote)
    CheckExit "copy synthetic test SQL"
    docker exec $container psql -X -U postgres -d labpro_test -v ON_ERROR_STOP=1 -f $remote
    CheckExit $paths[$i]
  }
  Write-Host "PASS: synthetic database authorization tests"
} finally {
  if ($pushed) { Pop-Location }
  if ($launched) { docker rm -f $container | Out-Null }
  Remove-Item -LiteralPath $tmp -Recurse -Force
}
