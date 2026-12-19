const hre = require("hardhat");

async function main() {
  const registry = await hre.ethers.deployContract("CredentialRegistry");

  await registry.waitForDeployment();

  const address = await registry.getAddress();
  const deploymentTx = registry.deploymentTransaction();

  console.log("CredentialRegistry deployed to:", address);
  console.log("Transaction Hash:", deploymentTx.hash);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
