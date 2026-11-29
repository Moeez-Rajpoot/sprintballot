# Running SprintBallot on Windows

The `.sh` scripts in `scripts/` are for Linux. On Windows use the PowerShell scripts in `scripts/windows/`, which run the same steps.

## 1. Install (once)

1. **Node.js 22 LTS** from https://nodejs.org (keep the default options). Check with `node -v` in a new PowerShell window.
2. **PostgreSQL 16** from https://www.postgresql.org/download/windows/ (the EDB installer).
   - Change the **port to 5433** when the installer asks (default is 5432).
   - Choose a password for the `postgres` user and remember it. The scripts assume `postgres`; if you pick another one, pass it in step 3.
   - You do not need Stack Builder.
3. **MetaMask is optional.** The app has a "Dev wallet" that signs with the public Hardhat test keys.

## 2. Open PowerShell in the project folder

Unzip `SprintBallot_Project.zip`, open the `sprintballot` folder in File Explorer, click the address bar, type `powershell` and press Enter.

If PowerShell refuses to run scripts, the commands below already include `-ExecutionPolicy Bypass`, which only applies to that one command.

## 3. Set up (once, takes a few minutes)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\setup.ps1
# if your postgres password is not "postgres":
powershell -ExecutionPolicy Bypass -File scripts\windows\setup.ps1 -PgAdminPassword "YourPassword"
```

This checks Node and PostgreSQL, creates the database user and databases, installs the packages of each folder, builds the logic module and compiles the contract.

## 4. Start

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\start.ps1
```

Three windows open (blockchain, back end, front end). When it says "ready", the browser opens `http://localhost:3000`.

Log in as `moeez@example.com` with `Passw0rd!`. The team members are `arjun@example.com`, `ridam@example.com`, `amrit@example.com` and `saeed@example.com`, same password.

## 5. Use the demo

Follow "Demo walkthrough" in README.md. In short:
1. As the Project Manager, open the E-Commerce project, go to **Proposals**, connect **Dev wallet #0**, create a proposal, then **Create on chain** and **Open voting**.
2. In a separate private window per person, log in as arjun, ridam, amrit and saeed, connect Dev wallet #1 to #4 and vote.
3. Back as the Project Manager, use **Dev tools** to fast-forward the chain clock, close voting, then finalise. The result, sprint backlog and transaction references appear.

## 6. Stop

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\stop.ps1
```

## Important: restarting

The test blockchain forgets everything when it stops. `start.ps1` always deploys the contract again and re-seeds the database. Proposals made before a restart can no longer be finished on the new chain (that is normal for a test chain), and a restarted chain would clash with them, so `start.ps1` removes the proposals that the database linked to the contract address it has just deployed to, and lists them when it does. Proposals of other contract addresses are left alone as history. If you only restart the blockchain, also restart the back end so it reads the new contract address.

## Problems

| Message | Fix |
|---|---|
| `Could not connect to PostgreSQL on port 5433` | PostgreSQL is not installed on 5433, or the service is stopped (Services, "postgresql-x64-16", Start), or the password differs (use `-PgAdminPassword`). |
| `EADDRINUSE` / port in use | Run `stop.ps1`, or close the old windows. Ports used: 8545, 4000, 3000. |
| `npm install` fails on `bcrypt` | Use Node 22 LTS (it ships a ready-made build). If it still fails, install the "Desktop development with C++" tools from Visual Studio Build Tools. |
| Wallet shows the wrong network | Use the Dev wallet, or add a MetaMask network: RPC `http://127.0.0.1:8545`, chain id `31337`. |
| First page is slow | The Next.js dev server compiles each page the first time. Wait a few seconds. |

The automatic tests (`scripts/test-all.sh`) and the screenshot script are Linux-only. Use WSL if you want to run them.
