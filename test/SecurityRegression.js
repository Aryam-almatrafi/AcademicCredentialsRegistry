const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("CredentialRegistry security regression", function () {
  let registry, admin, university, issuer, approver, docHash, commitment;
  beforeEach(async function () {
    [admin, university, issuer, approver] = await ethers.getSigners();
    registry = await ethers.deployContract("CredentialRegistry");
    await registry.waitForDeployment();
    await registry.addUniversity("Taibah University", university.address);
    await registry.connect(university).addEmployee(issuer.address,1);
    await registry.connect(university).addEmployee(approver.address,2);
    docHash = ethers.id("demo credential");
    commitment = ethers.id("demo commitment");
  });
  it("accepts a valid proposal and preserves the credential lifecycle", async function () {
    await registry.connect(issuer).proposeCredential(docHash, commitment);
    expect((await registry.verifyCredential(docHash))[0]).to.equal(1n);
    await registry.connect(approver).approveCredential(docHash);
    expect((await registry.verifyCredential(docHash))[0]).to.equal(2n);
    await registry.connect(approver).suspendCredential(docHash);
    expect((await registry.verifyCredential(docHash))[0]).to.equal(3n);
    await registry.connect(approver).revokeCredential(docHash);
    expect((await registry.verifyCredential(docHash))[0]).to.equal(4n);
  });
  it("reports a missing credential", async function () {
    await expect(registry.verifyCredential(docHash)).to.be.revertedWithCustomError(registry,"CredentialNotFound");
  });
  it("keeps duplicate credential rejection", async function () {
    await registry.connect(issuer).proposeCredential(docHash, commitment);
    await expect(registry.connect(issuer).proposeCredential(docHash, commitment)).to.be.revertedWithCustomError(registry,"CredentialAlreadyExists");
  });
  it("validates credential inputs", async function () {
    await expect(registry.connect(issuer).proposeCredential(ethers.ZeroHash, commitment)).to.be.revertedWithCustomError(registry,"ZeroHash");
    await expect(registry.connect(issuer).proposeCredential(docHash, ethers.ZeroHash)).to.be.revertedWithCustomError(registry,"ZeroHash");
  });
  it("validates an admin role recipient", async function () {
    await expect(registry.grantRole(ethers.ZeroHash, ethers.ZeroAddress)).to.be.revertedWithCustomError(registry,"ZeroAddress");
  });
});
