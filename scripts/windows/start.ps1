# SprintBallot - start everything on Windows (PowerShell).
# Opens three windows (test blockchain, back end, front end), deploys the contract, prepares the database.
# Run from the repository root:   powershell -ExecutionPolicy Bypass -File scripts\windows\start.ps1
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

# Environment shared by the back end (passed to its own window)
$backendEnv = "`$env:NODE_ENV='development'; `$env:DATABASE_URL='$DbUrl'; `$env:JWT_SECRET='dev-secret-change-me'; " +
              "`$env:PORT='4000'; `$env:FRONTEND_URL='$Web'; `$env:RPC_URL='$Rpc'; `$env:DEV_WALLET='true'"

# 1. Test blockchain
if (RpcOk) { Say "a Hardhat node already answers on $Rpc" }
else {
  Say "starting the test blockchain (new window)"
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$host.UI.RawUI.WindowTitle='SprintBallot - blockchain'; cd '$Root\contracts'; npm run node"
  WaitFor "the Hardhat node" 90 { RpcOk }
}

# 2. Deploy the contract (a fresh chain needs a fresh deployment, so this always runs)
Say "deploying the contract"
Push-Location "$Root\contracts"; npm run --silent deploy:local; if ($LASTEXITCODE -ne 0) { throw "deploy failed" }; Pop-Location

# 3. Database tables and demo data
Say "preparing the database (migrate + seed)"
Push-Location "$Root\backend"
Invoke-Expression "$backendEnv; npm run --silent migrate"; if ($LASTEXITCODE -ne 0) { throw "migrate failed. Is PostgreSQL running on port $PgPort? Did you run setup.ps1?" }
Pop-Location

# A restarted chain starts counting proposal ids at 1 again and deploys to the same address as before. Proposals that the
# database linked to that address would then clash with new ones ("That on-chain proposal belongs to a different proposal"),
# and they cannot exist on the new chain, so they are removed. Proposals of other contract addresses are left alone: they
# stay as history, and a chain that is still running keeps them valid.
$deployed = (Get-Content "$Root\contracts\deployments\localhost.json" -Raw | ConvertFrom-Json).address
$psqlExe = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
if ($psqlExe -and $deployed -match '^0x[0-9a-fA-F]{40}$') {
  try {
    $env:PGPASSWORD = "sprintballot"
    $sql = "DELETE FROM proposals WHERE onchain_id IS NOT NULL AND (contract_address IS NULL OR lower(contract_address) = lower('$deployed')) RETURNING title"
    $removed = @(& $psqlExe.FullName -h localhost -p $PgPort -U sprintballot -d sprintballot -qAt -c $sql)
    if ($LASTEXITCODE -ne 0) { throw "psql failed" }
    if ($removed.Count -gt 0) { Say "NOTE: removed $($removed.Count) proposal(s) that belonged to a previous chain at this address: $($removed -join ', ')" }
  } catch { Say "WARNING: could not clear old proposals ($($_.Exception.Message)). If a new proposal cannot be linked, see docs\WINDOWS.md." }
  finally { Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue }
} else { Say "WARNING: psql or the deployment address was not found, so old proposals were not cleared." }

Push-Location "$Root\backend"
Invoke-Expression "$backendEnv; npm run --silent seed";    if ($LASTEXITCODE -ne 0) { throw "seed failed" }
Pop-Location

# 4. Back end
if (HttpOk "$Api/health") { Say "a back end already answers on port 4000 (restart it if you restarted the blockchain)" }
else {
  Say "starting the back end (new window)"
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$host.UI.RawUI.WindowTitle='SprintBallot - back end'; cd '$Root\backend'; $backendEnv; npm start"
  WaitFor "the back end" 90 { HttpOk "$Api/health" }
}

# 5. Front end
if (HttpOk "$Web/login") { Say "a front end already answers on port 3000" }
else {
  Say "starting the front end (new window, the first page load takes a little while)"
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$host.UI.RawUI.WindowTitle='SprintBallot - front end'; cd '$Root\frontend'; `$env:NEXT_PUBLIC_API_URL='$Api'; npm run dev"
  WaitFor "the front end" 240 { HttpOk "$Web/login" }
}

Say "ready."
Say "  open $Web"
Say "  log in as moeez@example.com / Passw0rd!   (team: arjun, ridam, amrit, saeed @example.com, same password)"
Start-Process $Web
