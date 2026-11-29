# SprintBallot - one command for a clean demo start on Windows (PowerShell).
# Wipes the database, so there are NO accounts, projects or proposals. You sign up and build everything live.
# Starts the test blockchain, deploys the contract, creates the tables, then starts the back end and front end.
#
# Run from the repository root:   powershell -ExecutionPolicy Bypass -File scripts\windows\demo.ps1
# Stop everything:                powershell -ExecutionPolicy Bypass -File scripts\windows\stop.ps1
param([string]$PgPort = "5433")
$ErrorActionPreference = "Stop"
$Root = (Resolve-Path "$PSScriptRoot\..\..").Path
$Rpc = "http://127.0.0.1:8545"
$Api = "http://localhost:4000/api"
$Web = "http://localhost:3000"
$DbUrl = "postgres://sprintballot:sprintballot@localhost:$PgPort/sprintballot"

function Say($t) { Write-Host "[sprintballot] $t" -ForegroundColor Green }
function WaitFor($name, $seconds, [scriptblock]$test) {
  for ($i = 0; $i -lt $seconds; $i++) { if (& $test) { return }; Start-Sleep -Seconds 1 }
  throw "$name did not become ready in $seconds seconds. Look at its window for the error."
}
function RpcOk {
  try { (Invoke-RestMethod -Uri $Rpc -Method Post -ContentType "application/json" -TimeoutSec 2 `
      -Body '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}').result -eq "0x7a69" } catch { $false }
}
function HttpOk($url) { try { (Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 5).StatusCode -eq 200 } catch { $false } }

# Node 22 (the system Node 24 makes Hardhat crash on exit). Child windows inherit this PATH.
$node22 = "$env:USERPROFILE\node22"
if (Test-Path "$node22\node.exe") { $env:Path = "$node22;" + $env:Path }
Say "using Node $(node -v)"

# 1. Stop anything left over from an earlier run, so the chain and the database both start fresh
Say "stopping old processes on ports 8545, 4000, 3000"
foreach ($port in 8545, 4000, 3000) {
  Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
}
Start-Sleep -Seconds 2

# 2. Empty database
$psql = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $psql) { throw "psql was not found in C:\Program Files\PostgreSQL. Is PostgreSQL installed?" }
Say "wiping and re-creating the database"
$env:PGPASSWORD = "sprintballot"
try {
  & $psql.FullName -h localhost -p $PgPort -U sprintballot -d postgres -v ON_ERROR_STOP=1 -q `
    -c "DROP DATABASE IF EXISTS sprintballot WITH (FORCE)" -c "CREATE DATABASE sprintballot"
  if ($LASTEXITCODE -ne 0) { throw "could not reset the database. Is PostgreSQL running on port $PgPort? Did you run setup.ps1?" }
} finally { Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue }

# 3. Test blockchain
Say "starting the test blockchain (new window)"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$host.UI.RawUI.WindowTitle='SprintBallot - blockchain'; cd '$Root\contracts'; npm run node"
WaitFor "the Hardhat node" 90 { RpcOk }

# 4. Contract
Say "deploying the contract"
Push-Location "$Root\contracts"; npm run --silent deploy:local; if ($LASTEXITCODE -ne 0) { throw "deploy failed" }; Pop-Location

# 5. Tables (empty, no demo data)
$backendEnv = "`$env:NODE_ENV='development'; `$env:DATABASE_URL='$DbUrl'; `$env:JWT_SECRET='dev-secret-change-me'; " +
              "`$env:PORT='4000'; `$env:FRONTEND_URL='$Web'; `$env:RPC_URL='$Rpc'; `$env:DEV_WALLET='true'"
Say "creating the database tables"
Push-Location "$Root\backend"
Invoke-Expression "$backendEnv; npm run --silent migrate"; if ($LASTEXITCODE -ne 0) { throw "migrate failed" }
Pop-Location

# 6. Back end
Say "starting the back end (new window)"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$host.UI.RawUI.WindowTitle='SprintBallot - back end'; cd '$Root\backend'; $backendEnv; npm start"
WaitFor "the back end" 90 { HttpOk "$Api/health" }

# 7. Front end
Say "starting the front end (new window, the first page load takes a little while)"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$host.UI.RawUI.WindowTitle='SprintBallot - front end'; cd '$Root\frontend'; `$env:NEXT_PUBLIC_API_URL='$Api'; npm run dev"
WaitFor "the front end" 240 { HttpOk "$Web/login" }

Say "ready, with an empty database. Open $Web and use Sign up to create the first (Project Manager) account."
Start-Process $Web
