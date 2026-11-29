# SprintBallot - stop everything on Windows. Closes the three windows' processes (ports 8545, 4000, 3000).
foreach ($port in 8545, 4000, 3000) {
  Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue; Write-Host "stopped the process on port $port" }
}
Write-Host "stopped. (PostgreSQL keeps running as a Windows service.)"
