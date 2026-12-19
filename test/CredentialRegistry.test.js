const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { anyValue } = require("@nomicfoundation/hardhat-chai-matchers/withArgs");
const { expect } = require("chai");
const { ethers } = require("hardhat");

// Same order as the enums in the contract
const Status = { None: 0, Proposed: 1, Active: 2, Suspended: 3, Revoked: 4 };
const Role = { None: 0, Issuer: 1, Approver: 2 };
const SEVEN_DAYS = 7 * 24 * 60 * 60;

const HASH = ethers.id("degree-document-1");
const HOLDER = ethers.id("studentId-1:salt");

// Each test deploys a fresh contract instead of using Hardhat snapshots (loadFixture).
// This avoids FixtureSnapshotError / InvalidSnapshotError when the whole suite runs together.
const loadFixture = (fixture) => fixture();

describe("CredentialRegistry", function () {
  // Two universities, each with an admin; university 1 and 2 have an approver
  async function deployFixture() {
    const [ministry, uniAdmin, issuer, approver, uniAdmin2, approver2, outsider] =
      await ethers.getSigners();
    const registry = await ethers.deployContract("CredentialRegistry");

    await registry.addUniversity("Taibah University", uniAdmin.address);
    await registry.addUniversity("Second University", uniAdmin2.address);
    await registry.connect(uniAdmin).addEmployee(issuer.address, Role.Issuer);
    await registry.connect(uniAdmin).addEmployee(approver.address, Role.Approver);
    await registry.connect(uniAdmin2).addEmployee(approver2.address, Role.Approver);

    return { registry, ministry, uniAdmin, issuer, approver, uniAdmin2, approver2, outsider };
  }

  async function proposedFixture() {
    const data = await deployFixture();
    await data.registry.connect(data.issuer).proposeCredential(HASH, HOLDER);
    return data;
  }

  async function activeFixture() {
    const data = await proposedFixture();
    await data.registry.connect(data.approver).approveCredential(HASH);
    return data;
  }

  describe("Universities", function () {
    it("lets the ministry add a university and emits an event", async function () {
      const { registry, outsider } = await loadFixture(deployFixture);
      await expect(registry.addUniversity("Third", outsider.address))
        .to.emit(registry, "UniversityAdded")
        .withArgs(3, outsider.address, "Third");
    });

    it("rejects a non-admin adding a university", async function () {
      const { registry, outsider } = await loadFixture(deployFixture);
      await expect(registry.connect(outsider).addUniversity("Fake", outsider.address))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    });

    it("rejects zero address, empty name and duplicate admin", async function () {
      const { registry, uniAdmin, outsider } = await loadFixture(deployFixture);
      await expect(registry.addUniversity("X", ethers.ZeroAddress))
        .to.be.revertedWithCustomError(registry, "ZeroAddress");
      await expect(registry.addUniversity("", outsider.address))
        .to.be.revertedWithCustomError(registry, "EmptyName");
      await expect(registry.addUniversity("X", uniAdmin.address))
        .to.be.revertedWithCustomError(registry, "AlreadyRegistered");
    });

    it("deactivates and reactivates a university", async function () {
      const { registry, issuer } = await loadFixture(deployFixture);
      await expect(registry.setUniversityActive(1, false))
        .to.emit(registry, "UniversityStatusChanged").withArgs(1, false);
      expect(await registry.isActiveStaff(issuer.address)).to.equal(false);
      await registry.setUniversityActive(1, true);
      expect(await registry.isActiveStaff(issuer.address)).to.equal(true);
    });

    it("rejects unknown university and unchanged status", async function () {
      const { registry } = await loadFixture(deployFixture);
      await expect(registry.setUniversityActive(0, false))
        .to.be.revertedWithCustomError(registry, "UniversityNotFound");
      await expect(registry.setUniversityActive(99, false))
        .to.be.revertedWithCustomError(registry, "UniversityNotFound");
      await expect(registry.setUniversityActive(1, true))
        .to.be.revertedWithCustomError(registry, "StatusUnchanged");
    });

    it("replaces a university admin and removes the old one's powers", async function () {
      const { registry, uniAdmin, outsider } = await loadFixture(deployFixture);
      await expect(registry.changeUniversityAdmin(1, outsider.address))
        .to.emit(registry, "UniversityAdminChanged")
        .withArgs(1, uniAdmin.address, outsider.address);
      await expect(registry.connect(uniAdmin).addEmployee(uniAdmin.address, Role.Issuer))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    });

    it("rejects an invalid new admin", async function () {
      const { registry, issuer } = await loadFixture(deployFixture);
      await expect(registry.changeUniversityAdmin(1, ethers.ZeroAddress))
        .to.be.revertedWithCustomError(registry, "ZeroAddress");
      await expect(registry.changeUniversityAdmin(1, issuer.address))
        .to.be.revertedWithCustomError(registry, "AlreadyRegistered");
    });
  });

  describe("Employees", function () {
    it("rejects invalid employee input", async function () {
      const { registry, uniAdmin, issuer, outsider } = await loadFixture(deployFixture);
      const asAdmin = registry.connect(uniAdmin);
      await expect(asAdmin.addEmployee(ethers.ZeroAddress, Role.Issuer))
        .to.be.revertedWithCustomError(registry, "ZeroAddress");
      await expect(asAdmin.addEmployee(outsider.address, Role.None))
        .to.be.revertedWithCustomError(registry, "InvalidStaffRole");
      await expect(asAdmin.addEmployee(issuer.address, Role.Approver))
        .to.be.revertedWithCustomError(registry, "AlreadyRegistered");
    });

    it("removes an employee, who can no longer propose", async function () {
      const { registry, uniAdmin, issuer } = await loadFixture(deployFixture);
      await expect(registry.connect(uniAdmin).removeEmployee(issuer.address))
        .to.emit(registry, "EmployeeRemoved").withArgs(1, issuer.address, Role.Issuer);
      await expect(registry.connect(issuer).proposeCredential(HASH, HOLDER))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    });

    it("rejects removing a non-employee or another university's employee", async function () {
      const { registry, uniAdmin, approver2, outsider } = await loadFixture(deployFixture);
      await expect(registry.connect(uniAdmin).removeEmployee(outsider.address))
        .to.be.revertedWithCustomError(registry, "EmployeeNotFound");
      await expect(registry.connect(uniAdmin).removeEmployee(approver2.address))
        .to.be.revertedWithCustomError(registry, "NotSameUniversity");
    });

    it("blocks raw role management for managed roles", async function () {
      const { registry, ministry, outsider } = await loadFixture(deployFixture);
      const role = await registry.ISSUER_ROLE();
      await expect(registry.grantRole(role, outsider.address))
        .to.be.revertedWithCustomError(registry, "UseRegistryFunctions");
      await expect(registry.revokeRole(role, outsider.address))
        .to.be.revertedWithCustomError(registry, "UseRegistryFunctions");
      await expect(registry.renounceRole(role, ministry.address))
        .to.be.revertedWithCustomError(registry, "UseRegistryFunctions");
    });

    it("manages the ministry role but never gives it to staff", async function () {
      const { registry, issuer, outsider } = await loadFixture(deployFixture);
      const adminRole = await registry.DEFAULT_ADMIN_ROLE();
      await expect(registry.grantRole(adminRole, issuer.address))
        .to.be.revertedWithCustomError(registry, "AlreadyRegistered");
      await registry.grantRole(adminRole, outsider.address);
      await registry.revokeRole(adminRole, outsider.address);
      await registry.grantRole(adminRole, outsider.address);
      await registry.connect(outsider).renounceRole(adminRole, outsider.address);
      expect(await registry.hasRole(adminRole, outsider.address)).to.equal(false);
    });
  });

  describe("Propose and approve", function () {
    it("lets an issuer propose a credential", async function () {
      const { registry, issuer } = await loadFixture(deployFixture);
      await expect(registry.connect(issuer).proposeCredential(HASH, HOLDER))
        .to.emit(registry, "CredentialProposed").withArgs(HASH, 1, issuer.address);
      expect((await registry.credentials(HASH)).status).to.equal(Status.Proposed);
    });

    it("rejects a duplicate proposal", async function () {
      const { registry, issuer } = await loadFixture(proposedFixture);
      await expect(registry.connect(issuer).proposeCredential(HASH, HOLDER))
        .to.be.revertedWithCustomError(registry, "CredentialAlreadyExists");
    });

    it("rejects proposing or approving with the wrong role", async function () {
      const { registry, issuer, approver } = await loadFixture(proposedFixture);
      await expect(registry.connect(approver).proposeCredential(ethers.id("x"), HOLDER))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
      await expect(registry.connect(issuer).approveCredential(HASH))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    });

    it("lets an approver activate a proposed credential", async function () {
      const { registry, approver } = await loadFixture(proposedFixture);
      await expect(registry.connect(approver).approveCredential(HASH))
        .to.emit(registry, "CredentialApproved").withArgs(HASH, approver.address);
      const [status, universityId, issuedAt] = await registry.verifyCredential(HASH);
      expect(status).to.equal(Status.Active);
      expect(universityId).to.equal(1);
      expect(issuedAt).to.equal(await time.latest());
    });

    it("allows approval exactly at the 7-day limit", async function () {
      const { registry, approver } = await loadFixture(proposedFixture);
      const { proposedAt } = await registry.credentials(HASH);
      await time.setNextBlockTimestamp(proposedAt + BigInt(SEVEN_DAYS));
      await expect(registry.connect(approver).approveCredential(HASH))
        .to.emit(registry, "CredentialApproved").withArgs(HASH, anyValue);
    });

    it("rejects approval after the 7-day window", async function () {
      const { registry, approver } = await loadFixture(proposedFixture);
      await time.increase(SEVEN_DAYS + 1);
      await expect(registry.connect(approver).approveCredential(HASH))
        .to.be.revertedWithCustomError(registry, "ApprovalWindowExpired");
    });

    it("rejects approving twice", async function () {
      const { registry, approver } = await loadFixture(activeFixture);
      await expect(registry.connect(approver).approveCredential(HASH))
        .to.be.revertedWithCustomError(registry, "InvalidCredentialStatus");
    });

    it("blocks staff of a deactivated university", async function () {
      const { registry, issuer, approver } = await loadFixture(proposedFixture);
      await registry.setUniversityActive(1, false);
      await expect(registry.connect(issuer).proposeCredential(ethers.id("x"), HOLDER))
        .to.be.revertedWithCustomError(registry, "UniversityInactive");
      await expect(registry.connect(approver).approveCredential(HASH))
        .to.be.revertedWithCustomError(registry, "UniversityInactive");
    });
  });

  describe("Suspend, revoke and verify", function () {
    it("suspends an active credential", async function () {
      const { registry, approver } = await loadFixture(activeFixture);
      await expect(registry.connect(approver).suspendCredential(HASH))
        .to.emit(registry, "CredentialSuspended").withArgs(HASH, approver.address);
      expect((await registry.verifyCredential(HASH)).status).to.equal(Status.Suspended);
    });

    it("rejects suspending a credential that is not active", async function () {
      const { registry, approver } = await loadFixture(proposedFixture);
      await expect(registry.connect(approver).suspendCredential(HASH))
        .to.be.revertedWithCustomError(registry, "InvalidCredentialStatus");
    });

    it("revokes an active credential", async function () {
      const { registry, approver } = await loadFixture(activeFixture);
      await expect(registry.connect(approver).revokeCredential(HASH))
        .to.emit(registry, "CredentialRevoked").withArgs(HASH, approver.address);
      expect((await registry.verifyCredential(HASH)).status).to.equal(Status.Revoked);
    });

    it("revokes a suspended credential", async function () {
      const { registry, approver } = await loadFixture(activeFixture);
      await registry.connect(approver).suspendCredential(HASH);
      await registry.connect(approver).revokeCredential(HASH);
      expect((await registry.verifyCredential(HASH)).status).to.equal(Status.Revoked);
    });

    it("rejects revoking a proposed or already revoked credential", async function () {
      const { registry, approver } = await loadFixture(proposedFixture);
      const asApprover = registry.connect(approver);
      await expect(asApprover.revokeCredential(HASH))
        .to.be.revertedWithCustomError(registry, "InvalidCredentialStatus");
      await asApprover.approveCredential(HASH);
      await asApprover.revokeCredential(HASH);
      await expect(asApprover.revokeCredential(HASH))
        .to.be.revertedWithCustomError(registry, "InvalidCredentialStatus");
    });

    it("stops another university from changing the credential", async function () {
      const { registry, approver2 } = await loadFixture(activeFixture);
      await expect(registry.connect(approver2).suspendCredential(HASH))
        .to.be.revertedWithCustomError(registry, "NotSameUniversity");
      await expect(registry.connect(approver2).revokeCredential(HASH))
        .to.be.revertedWithCustomError(registry, "NotSameUniversity");
    });

    it("rejects a non-existent credential", async function () {
      const { registry, approver } = await loadFixture(deployFixture);
      await expect(registry.verifyCredential(HASH))
        .to.be.revertedWithCustomError(registry, "CredentialNotFound");
      await expect(registry.connect(approver).approveCredential(HASH))
        .to.be.revertedWithCustomError(registry, "CredentialNotFound");
    });
  });
});
