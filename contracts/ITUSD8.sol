// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @title ITUSD8
/// @notice Interface for QDay Aevum Testnet tUSD8 (6 decimals, ERC-20 + EIP-3009).
/// @dev Deployed on QDay Aevum Testnet (Chain ID 44005) at 0x456569838f1d43009A91ebA4263147Afd7233483.
interface ITUSD8 is IERC20 {
    function decimals() external view returns (uint8);

    function DOMAIN_SEPARATOR() external view returns (bytes32);

    function authorizationState(address authorizer, bytes32 nonce) external view returns (bool);

    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
}
