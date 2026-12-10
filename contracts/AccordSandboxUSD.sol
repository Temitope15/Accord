// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title AccordSandboxUSD
/// @notice Play money for trying Accord at real-world scale on testnet. Anyone can mint up to 10,000,000 per
///         call to any wallet. It has no value and is not tUSD8: Accord runs a separate escrow for it.
contract AccordSandboxUSD is ERC20 {
    uint256 public constant MAX_MINT = 10_000_000 * 1e6;

    error MintTooLarge();

    constructor() ERC20("Accord Sandbox USD", "sbUSD") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        if (amount == 0 || amount > MAX_MINT) revert MintTooLarge();
        _mint(to, amount);
    }
}
