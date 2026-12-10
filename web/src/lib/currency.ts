// The two currencies a job can pay in. Each has its own token and its own escrow contract on Aevum:
// - tusd8: QDay's test stablecoin, from the QDay faucet.
// - sandbox: Accord's sandbox dollars (sbUSD), which anyone can mint in any amount to try big contracts.
// Both are 6-decimal tokens, so amounts, parsing and formatting are the same.
import {
  ACCORD_ESCROW_ADDRESS,
  SANDBOX_ESCROW_ADDRESS,
  SANDBOX_TOKEN_ADDRESS,
  TUSD8_ADDRESS,
} from "@/lib/contracts/config";

export const CURRENCIES = ["tusd8", "sandbox"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const CURRENCY: Record<Currency, { symbol: string; name: string; token: `0x${string}`; escrow: `0x${string}` }> = {
  tusd8: { symbol: "tUSD8", name: "tUSD8 (QDay faucet)", token: TUSD8_ADDRESS, escrow: ACCORD_ESCROW_ADDRESS },
  sandbox: { symbol: "sbUSD", name: "Sandbox dollars", token: SANDBOX_TOKEN_ADDRESS, escrow: SANDBOX_ESCROW_ADDRESS },
};

export const symbolOf = (c: Currency | undefined) => CURRENCY[c ?? "tusd8"].symbol;

const ZERO = "0x0000000000000000000000000000000000000000";
export const isSandboxEnabled = () =>
  /^0x[0-9a-fA-F]{40}$/.test(SANDBOX_ESCROW_ADDRESS) && SANDBOX_ESCROW_ADDRESS.toLowerCase() !== ZERO;

/**
 * Contract ids restart at 1 in each escrow, so the app keys contracts as: tUSD8 contracts by their escrow id,
 * sandbox contracts by SANDBOX_KEY_OFFSET + escrow id. The key is what URLs and the database use.
 */
export const SANDBOX_KEY_OFFSET = 1_000_000_000;

export const contractKey = (currency: Currency, chainId: number) =>
  currency === "sandbox" ? SANDBOX_KEY_OFFSET + chainId : chainId;

export const fromContractKey = (key: number): { currency: Currency; chainId: number } =>
  key > SANDBOX_KEY_OFFSET ? { currency: "sandbox", chainId: key - SANDBOX_KEY_OFFSET } : { currency: "tusd8", chainId: key };

export const currencyOfEscrow = (address: string): Currency | null => {
  const a = address.toLowerCase();
  for (const c of CURRENCIES) if (CURRENCY[c].escrow.toLowerCase() === a && a !== ZERO) return c;
  return null;
};
