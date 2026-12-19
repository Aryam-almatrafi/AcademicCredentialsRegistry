# Academic Credentials Registry

## Project Description

Academic Credentials Registry is a blockchain-based system developed using Solidity and Hardhat.

The project aims to provide a secure and transparent way to manage and verify academic credentials using Ethereum blockchain technology.

The system allows authorized universities and employees to propose, approve, suspend, revoke, and verify academic credentials.

Role-based access control is implemented to ensure that only authorized users can perform specific operations.

## Project Objectives

- Develop a secure smart contract for managing academic credentials.
- Implement role-based access control.
- Allow authorized universities to manage academic credentials.
- Support credential proposal, approval, suspension, and revocation.
- Provide a mechanism for verifying credential status.
- Test the smart contract using Hardhat.
- Deploy and verify the smart contract on Ethereum Sepolia Testnet.

## Technologies Used

- Solidity 0.8.24
- Hardhat
- JavaScript
- OpenZeppelin
- Ethereum Sepolia Testnet
- MetaMask
- Etherscan
- GitHub

## Team Members

1. أريام عبدالكريم المطرفي - 4455853
2. منار دخيل الصبحي - 4455541
3. بشرى عبدالرحمن الجهني - 4456061
4. غفران ابراهيم محمد - 4453282
5. نادين حسن الرحيلي - 4454980
6. مياسه رامي خوج - 4454577

## Project Structure

- contracts/ : Contains the Solidity smart contracts.
- scripts/ : Contains the deployment script.
- test/ : Contains the smart contract tests.
- audit/ : Contains security analysis files.
- gas/ : Contains gas analysis files.
- hardhat.config.js : Hardhat configuration.
- package.json : Project dependencies and scripts.
- .env.example : Example environment variables.

## Installation

Clone the repository:

```bash
git clone https://github.com/Aryam-almatrafi/AcademicCredentialsRegistry.git
```

Navigate to the project directory:

```bash
cd AcademicCredentialsRegistry
```

Install the required dependencies:

```bash
npm install
```

## Environment Configuration

Create a `.env` file in the project directory.

Add the following environment variables:

```env
SEPOLIA_RPC_URL=
PRIVATE_KEY=
ETHERSCAN_API_KEY=
```

Do not upload private keys or sensitive information to GitHub.

## Compile Smart Contracts

```bash
npx hardhat compile
```

## Run Tests

```bash
npx hardhat test
```

## Test Coverage

```bash
npx hardhat coverage
```

## Deployment

The smart contract will be deployed to Ethereum Sepolia Testnet.

Deployment command:

```bash
npx hardhat run scripts/deploy.js --network sepolia
```

## Contract Verification

After deployment, verify the smart contract using Hardhat and Etherscan.

```bash
npx hardhat verify --network sepolia CONTRACT_ADDRESS
```

## Contract Address

Pending final deployment.

## Etherscan Link

Pending contract verification.

## GitHub Repository

https://github.com/Aryam-almatrafi/AcademicCredentialsRegistry

## Security Analysis

The project includes security analysis using Slither.

Security findings and improvements will be documented in the final project report.

## Gas Analysis

Gas consumption will be measured and compared before and after optimization.

The results will be included in the final project report.

## Project Status

The smart contract has been successfully compiled and deployed locally using Hardhat.

Final testing, security review, and Sepolia deployment are pending.