# Removes everything that setup.ps1 and the demo scripts generate, so the folder is back to its clean state.
# Stop the demo windows (Hardhat, back end, front end) first.
# It keeps backend\.env and does not touch the PostgreSQL database.
$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..\..")

$paths = @(
  "backend\node_modules", "contracts\node_modules", "frontend\node_modules", "logic\node_modules",
  "logic\dist",
  "contracts\deployments", "contracts\artifacts", "contracts\cache", "contracts\typechain-types",
  "frontend\.next", "frontend\.next-mock", "frontend\tsconfig.tsbuildinfo",
  "Testing\frontend\node_modules", "Testing\frontend\test-results", "Testing\frontend\playwright-report",
  "Testing\backend\node_modules", "Testing\logic\node_modules",
  "Testing\contract\node_modules", "Testing\contract\cache", "Testing\contract\artifacts",
  "Testing\system\node_modules", "Testing\system\.run", "Testing\system\test-results", "Testing\system\playwright-report",
  "frontend\.next-e2e",
  ".run"
)

foreach ($p in $paths) {
  $full = Join-Path $Root $p
  if (Test-Path $full) {
    Write-Host "removing $p"
    Remove-Item $full -Recurse -Force
  }
}

Write-Host "done."
