require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

// Keys come only from .env (never commit .env)
const { SEPOLIA_RPC_URL, PRIVATE_KEY, ETHERSCAN_API_KEY } = process.env;

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.24",
    // Gas: the optimizer removes repeated storage reads and shrinks the bytecode
    settings: { optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    sepolia: {
      url: SEPOLIA_RPC_URL || "",
      accounts: PRIVATE_KEY ? [PRIVATE_KEY] : [],
    },
  },
  etherscan: { apiKey: ETHERSCAN_API_KEY || "" },
  sourcify: { enabled: false },
  // REPORT_GAS=true npx hardhat test
  gasReporter: {
    enabled: process.env.REPORT_GAS === "true",
    excludeContracts: ["Lock"],
    noColors: true,
    outputFile: process.env.GAS_OUTPUT || undefined,
  },
};
