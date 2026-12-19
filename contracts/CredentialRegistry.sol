// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title CredentialRegistry — Part 2: base contract and permissions
/// @notice Academic Credentials Registry (use case 1).
///         This part defines the roles, data model (structs, enums, mappings),
///         university and employee management, and the modifiers that
///         Part 3 (propose / approve / suspend / revoke / verify) builds on.
/// @dev    Roles:
///         - DEFAULT_ADMIN_ROLE    : supervising authority (e.g. the ministry). Adds universities.
///         - UNIVERSITY_ADMIN_ROLE : one per university. Adds/removes that university's staff.
///         - ISSUER_ROLE           : university employee who PROPOSES a credential.
///         - APPROVER_ROLE         : university employee who APPROVES a credential.
///         - Public                : anyone can verify a credential (Part 3).
///         Business rules enforced here:
///         - One address = one function only (admin, university admin, issuer OR approver),
///           so no single person can both propose and approve a credential.
///         - An employee belongs to exactly one university.
///         - A deactivated university's admin and staff lose all write powers immediately.
///         - Managed roles can only be granted/revoked through the registry functions,
///           never through raw grantRole/revokeRole, so roles and mappings stay in sync.
contract CredentialRegistry is AccessControl {
    // ───────────────────────────── Roles ─────────────────────────────
    bytes32 public constant UNIVERSITY_ADMIN_ROLE = keccak256("UNIVERSITY_ADMIN_ROLE");
    bytes32 public constant ISSUER_ROLE = keccak256("ISSUER_ROLE");
    bytes32 public constant APPROVER_ROLE = keccak256("APPROVER_ROLE");

    /// @notice A proposed credential must be approved within this window (used in Part 3).
    uint64 public constant APPROVAL_WINDOW = 7 days;

    // ───────────────────────────── Enums ─────────────────────────────
    /// @dev None = the record does not exist (default value of the enum).
    enum Status { None, Proposed, Active, Suspended, Revoked }

    enum StaffRole { None, Issuer, Approver }

    // ──────────────────────────── Structs ────────────────────────────
    struct University {
        address admin;   // 20 bytes ┐ same storage slot
        bool active;     //  1 byte  ┘
        string name;     // university name is public information, not personal data
    }

    struct Employee {
        uint32 universityId; // 0 = not an employee
        StaffRole role;
    }

    /// @dev Privacy: no personal data on-chain. The key of the mapping is
    ///      keccak256 of the degree document, and the holder is a commitment
    ///      keccak256(studentId, salt). The document and salt stay off-chain
    ///      with the graduate, who shares them only with a verifier.
    ///      Fields ordered so the struct fits in 3 storage slots.
    struct Credential {
        bytes32 holderCommitment; // slot 1
        address proposer;         // slot 2 (20)
        uint32 universityId;      // slot 2 (4)
        uint64 proposedAt;        // slot 2 (8)
        address approver;         // slot 3 (20)
        uint64 issuedAt;          // slot 3 (8)
        Status status;            // slot 3 (1)
    }

    // ─────────────────────────── Mappings ────────────────────────────
    uint32 public universityCount;
    mapping(uint32 => University) public universities;       // universityId => University
    mapping(address => uint32) public universityOfAdmin;      // university admin => universityId
    mapping(address => Employee) public employees;            // employee => Employee
    mapping(bytes32 => Credential) public credentials;        // credentialHash => Credential (used in Part 3)

    // ─────────────────────────── Events ──────────────────────────────
    event UniversityAdded(uint32 indexed universityId, address indexed admin, string name);
    event UniversityStatusChanged(uint32 indexed universityId, bool active);
    event UniversityAdminChanged(uint32 indexed universityId, address indexed oldAdmin, address indexed newAdmin);
    event EmployeeAdded(uint32 indexed universityId, address indexed account, StaffRole role);
    event EmployeeRemoved(uint32 indexed universityId, address indexed account, StaffRole role);

    // ─────────────────────────── Errors ──────────────────────────────
    error ZeroAddress();
    error EmptyName();
    error AlreadyRegistered(address account);
    error UniversityNotFound(uint32 universityId);
    error UniversityInactive(uint32 universityId);
    error StatusUnchanged();
    error InvalidStaffRole();
    error EmployeeNotFound(address account);
    error NotSameUniversity();
    error CredentialNotFound(bytes32 credentialHash);
    error UseRegistryFunctions(bytes32 role);

    // ────────────────────────── Modifiers ────────────────────────────
    modifier onlyAdmin() {
        _checkRole(DEFAULT_ADMIN_ROLE);
        _;
    }

    /// @dev Caller is the admin of an existing, active university.
    /// @dev Gas: universityOfAdmin[msg.sender] != 0 exactly when the caller holds
    ///      UNIVERSITY_ADMIN_ROLE (the two are only changed together, and raw
    ///      grantRole is blocked), so one storage read replaces two.
    modifier onlyUniversityAdmin() {
        uint32 universityId = universityOfAdmin[msg.sender];
        if (universityId == 0) revert AccessControlUnauthorizedAccount(msg.sender, UNIVERSITY_ADMIN_ROLE);
        _requireActiveUniversity(universityId);
        _;
    }

    /// @dev Caller is an issuer of an active university. (Part 3: propose)
    modifier onlyIssuer() {
        _checkStaff(StaffRole.Issuer, ISSUER_ROLE);
        _;
    }

    /// @dev Caller is an approver of an active university. (Part 3: approve, suspend, revoke)
    modifier onlyApprover() {
        _checkStaff(StaffRole.Approver, APPROVER_ROLE);
        _;
    }

    modifier universityExists(uint32 universityId) {
        if (universityId == 0 || universityId > universityCount) revert UniversityNotFound(universityId);
        _;
    }

    /// @dev A stored credential always has a non-zero proposer.
    modifier credentialExists(bytes32 credentialHash) {
        if (credentials[credentialHash].proposer == address(0)) revert CredentialNotFound(credentialHash);
        _;
    }


    // ───────────────────────── Constructor ───────────────────────────
    constructor() {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    // ──────────────────── University management ──────────────────────
    /// @notice The supervising authority registers a university and its admin.
    function addUniversity(string calldata name, address admin)
        external
        onlyAdmin
        returns (uint32 universityId)
    {
        if (admin == address(0)) revert ZeroAddress();
        if (bytes(name).length == 0) revert EmptyName();
        if (_isRegistered(admin)) revert AlreadyRegistered(admin);

        universityId = ++universityCount;
        universities[universityId] = University({admin: admin, active: true, name: name});
        universityOfAdmin[admin] = universityId;
        _grantRole(UNIVERSITY_ADMIN_ROLE, admin);

        emit UniversityAdded(universityId, admin, name);
    }

    /// @notice Activate or deactivate a university. A deactivated university
    ///         cannot add staff, propose, approve, suspend or revoke.
    function setUniversityActive(uint32 universityId, bool active)
        external
        onlyAdmin
        universityExists(universityId)
    {
        University storage uni = universities[universityId];
        if (uni.active == active) revert StatusUnchanged();
        uni.active = active;
        emit UniversityStatusChanged(universityId, active);
    }

    /// @notice Replace a university admin (e.g. if the admin key is lost or stolen).
    function changeUniversityAdmin(uint32 universityId, address newAdmin)
        external
        onlyAdmin
        universityExists(universityId)
    {
        if (newAdmin == address(0)) revert ZeroAddress();
        if (_isRegistered(newAdmin)) revert AlreadyRegistered(newAdmin);

        University storage uni = universities[universityId];
        address oldAdmin = uni.admin;

        delete universityOfAdmin[oldAdmin];
        _revokeRole(UNIVERSITY_ADMIN_ROLE, oldAdmin);

        uni.admin = newAdmin;
        universityOfAdmin[newAdmin] = universityId;
        _grantRole(UNIVERSITY_ADMIN_ROLE, newAdmin);

        emit UniversityAdminChanged(universityId, oldAdmin, newAdmin);
    }

    // ───────────────────── Employee management ───────────────────────
    /// @notice A university admin adds an issuer or approver to their own university.
    function addEmployee(address account, StaffRole role) external onlyUniversityAdmin {
        if (account == address(0)) revert ZeroAddress();
        if (role == StaffRole.None) revert InvalidStaffRole();
        if (_isRegistered(account)) revert AlreadyRegistered(account);

        uint32 universityId = universityOfAdmin[msg.sender];
        employees[account] = Employee({universityId: universityId, role: role});
        _grantRole(_roleOf(role), account);

        emit EmployeeAdded(universityId, account, role);
    }

    /// @notice A university admin removes one of their own employees.
    function removeEmployee(address account) external onlyUniversityAdmin {
        Employee memory emp = employees[account];
        if (emp.role == StaffRole.None) revert EmployeeNotFound(account);
        if (emp.universityId != universityOfAdmin[msg.sender]) revert NotSameUniversity();

        delete employees[account];
        _revokeRole(_roleOf(emp.role), account);

        emit EmployeeRemoved(emp.universityId, account, emp.role);
    }

    // ─────────────────────────── Views ───────────────────────────────
    /// @notice True if the account is an issuer/approver of an active university.
    function isActiveStaff(address account) external view returns (bool) {
        Employee memory emp = employees[account];
        return emp.role != StaffRole.None && universities[emp.universityId].active;
    }

    // ──────────── Block raw AccessControl role management ─────────────
    /// @dev Only DEFAULT_ADMIN_ROLE may be granted directly, and never to a
    ///      university admin or employee (keeps one address = one function).
    function grantRole(bytes32 role, address account) public override {
        if (role != DEFAULT_ADMIN_ROLE) revert UseRegistryFunctions(role);
        if (account == address(0)) revert ZeroAddress();
        if (universityOfAdmin[account] != 0 || employees[account].role != StaffRole.None) {
            revert AlreadyRegistered(account);
        }
        super.grantRole(role, account);
    }

    function revokeRole(bytes32 role, address account) public override {
        if (role != DEFAULT_ADMIN_ROLE) revert UseRegistryFunctions(role);
        super.revokeRole(role, account);
    }

    function renounceRole(bytes32 role, address callerConfirmation) public override {
        if (role != DEFAULT_ADMIN_ROLE) revert UseRegistryFunctions(role);
        super.renounceRole(role, callerConfirmation);
    }

    // ────────────────────────── Internal ─────────────────────────────
    /// @dev Gas: reads employees[msg.sender] once (one storage slot) for both the
    ///      role check and the active-university check. Same error as AccessControl.
    function _checkStaff(StaffRole role, bytes32 roleId) internal view {
        Employee memory emp = employees[msg.sender];
        if (emp.role != role) revert AccessControlUnauthorizedAccount(msg.sender, roleId);
        _requireActiveUniversity(emp.universityId);
    }

    /// @dev Replaces the credentialExists + onlySameUniversity modifiers in the
    ///      lifecycle functions: the credential slot is read once and the storage
    ///      pointer is reused by the function body. Same checks, same order.
    ///      A university can never touch another university's credentials.
    function _ownCredential(bytes32 credentialHash) internal view returns (Credential storage credential) {
        credential = credentials[credentialHash];
        if (credential.proposer == address(0)) revert CredentialNotFound(credentialHash);
        if (credential.universityId != employees[msg.sender].universityId) revert NotSameUniversity();
    }

    function _requireActiveUniversity(uint32 universityId) internal view {
        if (!universities[universityId].active) revert UniversityInactive(universityId);
    }

    function _isRegistered(address account) internal view returns (bool) {
        return universityOfAdmin[account] != 0
            || employees[account].role != StaffRole.None
            || hasRole(DEFAULT_ADMIN_ROLE, account);
    }

    function _roleOf(StaffRole role) internal pure returns (bytes32) {
        return role == StaffRole.Issuer ? ISSUER_ROLE : APPROVER_ROLE;
    }

    // ═══════════ Part 3 (certificate lifecycle) goes below ═══════════
    // propose / approve / suspend / revoke / verify, with their events and errors,
    // using: onlyIssuer, onlyApprover, credentialExists, onlySameUniversity,
    //        Status, Credential, credentials, APPROVAL_WINDOW.
// ───────────────────────── Events ──────────────────────────

event CredentialProposed(
    bytes32 indexed credentialHash,
    uint32 indexed universityId,
    address indexed proposer
);

event CredentialApproved(
    bytes32 indexed credentialHash,
    address indexed approver
);

event CredentialSuspended(
    bytes32 indexed credentialHash,
    address indexed approver
);

event CredentialRevoked(
    bytes32 indexed credentialHash,
    address indexed approver
);

// ───────────────────────── Errors ──────────────────────────

error ZeroHash();
error CredentialAlreadyExists(bytes32 credentialHash);
error InvalidCredentialStatus();
error ApprovalWindowExpired();
function proposeCredential(
    bytes32 credentialHash,
    bytes32 holderCommitment
)
    external
    onlyIssuer
{
    if (credentialHash == bytes32(0) || holderCommitment == bytes32(0)) revert ZeroHash();

    if (credentials[credentialHash].proposer != address(0)) {
        revert CredentialAlreadyExists(credentialHash);
    }

    uint32 universityId = employees[msg.sender].universityId;

    credentials[credentialHash] = Credential({
        holderCommitment: holderCommitment,
        proposer: msg.sender,
        universityId: universityId,
        proposedAt: uint64(block.timestamp),
        approver: address(0),
        issuedAt: 0,
        status: Status.Proposed
    });

    emit CredentialProposed(
        credentialHash,
        universityId,
        msg.sender
    );
} function approveCredential(
    bytes32 credentialHash
)
    external
    onlyApprover
{
    Credential storage credential = _ownCredential(credentialHash);

    if (credential.status != Status.Proposed) {
        revert InvalidCredentialStatus();
    }

    if (
        block.timestamp >
        uint256(credential.proposedAt) + APPROVAL_WINDOW
    ) {
        revert ApprovalWindowExpired();
    }

    credential.approver = msg.sender;
    credential.issuedAt = uint64(block.timestamp);
    credential.status = Status.Active;

    emit CredentialApproved(
        credentialHash,
        msg.sender
    );
} function suspendCredential(
    bytes32 credentialHash
)
    external
    onlyApprover
{
    Credential storage credential = _ownCredential(credentialHash);

    if (credential.status != Status.Active) {
        revert InvalidCredentialStatus();
    }

    credential.status = Status.Suspended;

    emit CredentialSuspended(
        credentialHash,
        msg.sender
    );
} function revokeCredential(
    bytes32 credentialHash
)
    external
    onlyApprover
{
    Credential storage credential = _ownCredential(credentialHash);

    Status current = credential.status; // gas: read the status once
    if (
        current != Status.Active &&
        current != Status.Suspended
    ) {
        revert InvalidCredentialStatus();
    }

    credential.status = Status.Revoked;

    emit CredentialRevoked(
        credentialHash,
        msg.sender
    );
} function verifyCredential(
    bytes32 credentialHash
)
    external
    view
    credentialExists(credentialHash)
    returns (
        Status status,
        uint32 universityId,
        uint64 issuedAt
    )
{
    Credential storage credential =
        credentials[credentialHash];

    return (
        credential.status,
        credential.universityId,
        credential.issuedAt
    );
} 
}
