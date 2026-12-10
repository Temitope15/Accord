import { createPublicClient, http } from "viem";
import {
  ACCORD_ESCROW_ADDRESS,
  AEVUM_CHAIN_ID,
  AEVUM_EXPLORER_URL,
  AEVUM_RPC_URL,
  PAYEE_REGISTRY_ADDRESS,
  qdayAevumTestnet,
} from "@/lib/contracts/config";

export const ZERO_ADDRESS =
  "0x0000000000000000000000000000000000000000" as const;
export const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;
export const FAUCET_URL = "https://faucet.qday.info/en";

export function isRegistryDeployed(): boolean {
  return (
    /^0x[a-fA-F0-9]{40}$/.test(PAYEE_REGISTRY_ADDRESS) &&
    PAYEE_REGISTRY_ADDRESS.toLowerCase() !== ZERO_ADDRESS
  );
}

export function isEscrowDeployed(): boolean {
  return (
    /^0x[a-fA-F0-9]{40}$/.test(ACCORD_ESCROW_ADDRESS) &&
    ACCORD_ESCROW_ADDRESS.toLowerCase() !== ZERO_ADDRESS
  );
}

export function isContractsConfigured(): boolean {
  return isRegistryDeployed() && isEscrowDeployed();
}

export function explorerTxUrl(txHash: string): string {
  return `${AEVUM_EXPLORER_URL.replace(/\/$/, "")}/tx/${txHash}`;
}

export function explorerAddressUrl(address: string): string {
  return `${AEVUM_EXPLORER_URL.replace(/\/$/, "")}/address/${address}`;
}

export function shortenAddress(address: string, chars = 6): string {
  if (!address || address.length < chars * 2 + 2) return address;
  return `${address.slice(0, chars + 2)}...${address.slice(-4)}`;
}

export const publicClient = createPublicClient({
  chain: qdayAevumTestnet,
  transport: http(AEVUM_RPC_URL),
});
