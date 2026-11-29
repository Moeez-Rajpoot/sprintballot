# SprintBallot - one-time setup on Windows (PowerShell).
# Installs the packages of every folder, builds the logic module, compiles the contract
# and creates the database user and databases in PostgreSQL.
#
# Run from the repository root:   powershell -ExecutionPolicy Bypass -File scripts\windows\setup.ps1
# You need: Node.js 22, and PostgreSQL 16 installed with the port set to 5433.
param(
  [string]$PgAdminPassword = "postgres",   # the password you typed for the "postgres" user in the PostgreSQL installer
  [string]$PgPort = "5433"
)
$ErrorActionPreference = "Stop"
$Root = (Resolve-Path "$PSScriptRoot\..\..").Path

function Step($t) { Write-Host "[setup] $t" -ForegroundColor Cyan }
function InFolder($dir, $cmd) {
  Push-Location "$Root\$dir"
  try { Invoke-Expression $cmd; if ($LASTEXITCODE -ne 0) { throw "'$cmd' failed in $dir" } } finally { Pop-Location }
}

# 1. Check the tools --------------------------------------------------------
Step "checking Node.js"
$nodeVersion = (node -v) 2>$null
if (-not $nodeVersion) { throw "Node.js is not installed. Install Node 22 LTS from https://nodejs.org and run this again." }
Write-Host "  Node $nodeVersion"
if ([int]($nodeVersion.TrimStart('v').Split('.')[0]) -lt 20) { throw "Node 20 or newer is needed (22 recommended)." }

$psql = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $psql) { throw "PostgreSQL was not found in C:\Program Files\PostgreSQL. Install PostgreSQL 16 (port 5433) and run this again." }
$psql = $psql.FullName
Write-Host "  psql: $psql"

# 2. Database ---------------------------------------------------------------
Step "creating the database user and databases (port $PgPort)"
$env:PGPASSWORD = $PgAdminPassword
$admin = @("-h", "localhost", "-p", $PgPort, "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-q")
$roleExists = & $psql @admin -tA -c "SELECT 1 FROM pg_roles WHERE rolname='sprintballot'"
if ($LASTEXITCODE -ne 0) { throw "Could not connect to PostgreSQL on port $PgPort as 'postgres'. Check the port and the password (use -PgAdminPassword)." }
if (-not $roleExists) { & $psql @admin -c "CREATE ROLE sprintballot LOGIN PASSWORD 'sprintballot' CREATEDB" }
foreach ($db in @("sprintballot", "sprintballot_test")) {
  $exists = & $psql @admin -tA -c "SELECT 1 FROM pg_database WHERE datname='$db'"
  if (-not $exists) { & $psql @admin -c "CREATE DATABASE $db OWNER sprintballot" }
}
Remove-Item Env:\PGPASSWORD

# 3. Packages (logic first: the back end and front end install it from ..\logic) ---
Step "logic: install and build";     InFolder "logic"     "npm install --no-audit --no-fund; if (`$LASTEXITCODE -eq 0) { npm run build }"
Step "contracts: install and compile"; InFolder "contracts" "npm install --no-audit --no-fund; if (`$LASTEXITCODE -eq 0) { npm run compile }"
Step "backend: install";             InFolder "backend"   "npm install --no-audit --no-fund"
Step "frontend: install";            InFolder "frontend"  "npm install --no-audit --no-fund"

Step "done. Next: powershell -ExecutionPolicy Bypass -File scripts\windows\start.ps1"
