// Deploys CredentialRegistry and sends three write transactions.
// Run: npx hardhat run scripts/deploy.js --network sepolia
const hre = require("hardhat");

async function main() {
  const [ministry] = await hre.ethers.getSigners();
  console.log("Deployer (ministry):", ministry.address);

  const registry = await hre.ethers.deployContract("CredentialRegistry");
  await registry.waitForDeployment();
  const address = await registry.getAddress();
  console.log("CredentialRegistry deployed to:", address);
  console.log("Deployment tx:", registry.deploymentTransaction().hash);

  // Demo university admins: fresh addresses (no funds needed, they only receive a role)
  const admin1 = hre.ethers.Wallet.createRandom().address;
  const admin2 = hre.ethers.Wallet.createRandom().address;

  // Write transaction 1: register a university
  let tx = await registry.addUniversity("Taibah University", admin1);
  await tx.wait();
  console.log("Tx 1 addUniversity:", tx.hash);

  // Write transaction 2: replace the university admin (e.g. after a lost key)
  tx = await registry.changeUniversityAdmin(1, admin2);
  await tx.wait();
  console.log("Tx 2 changeUniversityAdmin:", tx.hash);

  // Write transaction 3: deactivate the university
  tx = await registry.setUniversityActive(1, false);
  await tx.wait();
  console.log("Tx 3 setUniversityActive:", tx.hash);

  if (hre.network.name === "sepolia") {
    console.log("Etherscan:", `https://sepolia.etherscan.io/address/${address}`);
    console.log("Verify with: npx hardhat verify --network sepolia", address);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
