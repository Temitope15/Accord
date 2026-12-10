import { defineChain } from "viem";

export const AEVUM_CHAIN_ID = 44005;
export const AEVUM_RPC_URL =
  process.env.NEXT_PUBLIC_RPC_URL || "https://rpc-test.qday.info";
export const AEVUM_EXPLORER_URL =
  process.env.NEXT_PUBLIC_EXPLORER_URL || "https://explorer-test.qday.info";

export const TUSD8_ADDRESS = (process.env.NEXT_PUBLIC_TUSD8_ADDRESS ||
  "0x456569838f1d43009A91ebA4263147Afd7233483") as `0x${string}`;

export const PAYEE_REGISTRY_ADDRESS = (process.env
  .NEXT_PUBLIC_PAYEE_REGISTRY_ADDRESS ||
  "0x0000000000000000000000000000000000000000") as `0x${string}`;

export const ACCORD_ESCROW_ADDRESS = (process.env
  .NEXT_PUBLIC_ACCORD_ESCROW_ADDRESS ||
  "0x0000000000000000000000000000000000000000") as `0x${string}`;

/** Sandbox dollars: a mintable test token with its own escrow, for trying Accord with big numbers. */
export const SANDBOX_TOKEN_ADDRESS = (process.env.NEXT_PUBLIC_SANDBOX_TOKEN_ADDRESS ||
  "0x0000000000000000000000000000000000000000") as `0x${string}`;
export const SANDBOX_ESCROW_ADDRESS = (process.env.NEXT_PUBLIC_SANDBOX_ESCROW_ADDRESS ||
  "0x0000000000000000000000000000000000000000") as `0x${string}`;

export const DEPLOY_BLOCK = BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK || "0");

export const qdayAevumTestnet = defineChain({
  id: AEVUM_CHAIN_ID,
  name: "QDay Aevum Testnet",
  nativeCurrency: {
    name: "Test QDAY",
    symbol: "tQDAY",
    decimals: 18,
  },
  rpcUrls: {
    default: {
      http: [AEVUM_RPC_URL],
    },
  },
  blockExplorers: {
    default: {
      name: "QDay Aevum Explorer",
      url: AEVUM_EXPLORER_URL,
    },
  },
  testnet: true,
});

export { CONTRACT_ERROR_MESSAGES, formatContractError } from "@/lib/errors";
