// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title AccordPayeeRegistry
/// @notice Confirmation of Payee (CoP) on-chain identity registry for Accord on QDay Aevum (Chain ID 44005).
/// @dev Payees register a human-readable display name; funding enforces verifyPayee(freelancer, expectedHash).
contract AccordPayeeRegistry {
    error InvalidDisplayName();

    uint64 public constant COOLDOWN_PERIOD = 24 hours;

    struct PayeeRecord {
        bytes32 identityHash; // keccak256(bytes(displayName))
        string displayName;
        uint64 registeredAt;
        uint64 updatedAt;
        bool exists;
    }

    mapping(address => PayeeRecord) private records;

    event PayeeRegistered(address indexed account, bytes32 indexed identityHash, string displayName);
    event PayeeUpdated(
        address indexed account,
        bytes32 indexed oldHash,
        bytes32 indexed newHash,
        string newDisplayName
    );

    /// @notice Register or update caller's verified display name on-chain.
    /// @param displayName Human-readable business or freelancer name (1..80 UTF-8 bytes).
    function registerPayee(string calldata displayName) external {
        uint256 len = bytes(displayName).length;
        if (len == 0 || len > 80) revert InvalidDisplayName();

        bytes32 newHash = keccak256(bytes(displayName));
        PayeeRecord storage record = records[msg.sender];
        uint64 nowTs = uint64(block.timestamp);

        if (!record.exists) {
            record.identityHash = newHash;
            record.displayName = displayName;
            record.registeredAt = nowTs;
            record.updatedAt = nowTs;
            record.exists = true;
            emit PayeeRegistered(msg.sender, newHash, displayName);
        } else {
            bytes32 oldHash = record.identityHash;
            record.identityHash = newHash;
            record.displayName = displayName;
            record.updatedAt = nowTs;
            emit PayeeUpdated(msg.sender, oldHash, newHash, displayName);
        }
    }

    /// @notice Verify that an account is registered and matches expectedHash.
    function verifyPayee(address account, bytes32 expectedHash) external view returns (bool) {
        if (expectedHash == bytes32(0)) return false;
        PayeeRecord storage record = records[account];
        return record.exists && record.identityHash == expectedHash;
    }

    /// @notice Return full payee identity record for UI display and 24-hour cooldown checks.
    function getPayee(address account) external view returns (PayeeRecord memory) {
        return records[account];
    }

    /// @notice Returns true if payee updated their display name within the last 24 hours.
    function isInCooldown(address account) external view returns (bool) {
        PayeeRecord storage record = records[account];
        if (!record.exists || record.updatedAt <= record.registeredAt) {
            return false;
        }
        return (block.timestamp - record.updatedAt) < COOLDOWN_PERIOD;
    }

    /// @notice Compute canonical identity hash for a display name.
    function computeIdentityHash(string calldata displayName) external pure returns (bytes32) {
        return keccak256(bytes(displayName));
    }
}
