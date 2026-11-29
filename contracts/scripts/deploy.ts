// Deploys BacklogGovernance with Hardhat account #0 as the Project Manager
// and writes the contract address into contracts/deployments/localhost.json.
// The back end reads that file to find the contract.
import { ethers, network } from "hardhat";
import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";

async function main() {
  // Hardhat's first test account (#0) becomes the Project Manager of the contract.
  const [projectManager] = await ethers.getSigners();

  // Deploy the contract and wait until it is on the chain.
  const factory = await ethers.getContractFactory("BacklogGovernance");
  const contract = await factory.deploy(projectManager.address);
  await contract.waitForDeployment();
  const address = await contract.getAddress();

  // What we save for the back end and the front end.
  const networkInfo = await ethers.provider.getNetwork();
  const deployment = {
    address: address,
    chainId: Number(networkInfo.chainId),
    projectManager: projectManager.address,
    deployedAt: new Date().toISOString(),
  };

  // The file is called "hardhat.json" when running on Hardhat's in-process network, otherwise "localhost.json".
  let fileName = "localhost.json";
  if (network.name === "hardhat") {
    fileName = "hardhat.json";
  }

  const folder = join(__dirname, "..", "deployments");
  mkdirSync(folder, { recursive: true });
  const file = join(folder, fileName);
  writeFileSync(file, JSON.stringify(deployment, null, 2) + "\n");

  console.log(`BacklogGovernance deployed to ${address} (Project Manager ${projectManager.address})`);
  console.log(`Wrote ${file}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
