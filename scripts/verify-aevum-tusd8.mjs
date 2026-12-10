import { createPublicClient, http } from "viem";

const RPC_URL = process.env.AEVUM_RPC_URL || "https://rpc-test.qday.info";
const TUSD8_ADDRESS = (process.env.TUSD8_ADDRESS ||
  "0x456569838f1d43009A91ebA4263147Afd7233483");

const ABI = [
  {
    name: "decimals",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint8" }],
  },
  {
    name: "symbol",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
  {
    name: "DOMAIN_SEPARATOR",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "bytes32" }],
  },
];

async function main() {
  const client = createPublicClient({
    transport: http(RPC_URL),
  });

  const chainId = await client.getChainId();
  const blockNumber = await client.getBlockNumber();
  const decimals = await client.readContract({
    address: TUSD8_ADDRESS,
    abi: ABI,
    functionName: "decimals",
  });
  const symbol = await client.readContract({
    address: TUSD8_ADDRESS,
    abi: ABI,
    functionName: "symbol",
  });
  const domainSeparator = await client.readContract({
    address: TUSD8_ADDRESS,
    abi: ABI,
    functionName: "DOMAIN_SEPARATOR",
  });

  console.log(`Connected RPC: ${RPC_URL}`);
  console.log(`Chain ID: ${chainId}`);
  console.log(`Latest Block: ${blockNumber}`);
  console.log(`tUSD8 (${TUSD8_ADDRESS}) symbol=${symbol} decimals=${decimals}`);
  console.log(`tUSD8 DOMAIN_SEPARATOR=${domainSeparator}`);

  if (chainId !== 44005) {
    throw new Error(`Expected chain ID 44005, got ${chainId}`);
  }
  if (Number(decimals) !== 6) {
    throw new Error(`Expected tUSD8 decimals == 6, got ${decimals}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
