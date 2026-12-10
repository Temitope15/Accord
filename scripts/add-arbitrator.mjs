// Makes a wallet an Accord arbitrator on both escrows (tUSD8 and sandbox dollars), and sends it a little tQDAY
// for fees if it has none. Usage: npm run arbitrator:add -- 0xWALLET
// Only the escrow owner (DEPLOYER_PRIVATE_KEY) can do this. An arbitrator can never rule on its own contracts.
import { createPublicClient, createWalletClient, defineChain, http, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const RPC = process.env.AEVUM_RPC_URL || "https://rpc-test.qday.info";
const chain = defineChain({ id: 44005, name: "QDay Aevum Testnet", nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const ABI = [
  { type: "function", name: "setArbitrator", stateMutability: "nonpayable", inputs: [{ name: "arbitrator", type: "address" }, { name: "allowed", type: "bool" }], outputs: [] },
  { type: "function", name: "isArbitrator", stateMutability: "view", inputs: [{ name: "", type: "address" }], outputs: [{ type: "bool" }] },
];

const who = process.argv[2];
if (!/^0x[0-9a-fA-F]{40}$/.test(who ?? "")) throw new Error("Usage: npm run arbitrator:add -- 0xWALLET");
const escrows = [process.env.ACCORD_ESCROW_ADDRESS, process.env.NEXT_PUBLIC_SANDBOX_ESCROW_ADDRESS].filter(Boolean);
const account = privateKeyToAccount(process.env.DEPLOYER_PRIVATE_KEY);
const pub = createPublicClient({ chain, transport: http(RPC) });
const wallet = createWalletClient({ account, chain, transport: http(RPC) });

for (const escrow of escrows) {
  if (await pub.readContract({ address: escrow, abi: ABI, functionName: "isArbitrator", args: [who] })) {
    console.log(`${escrow}: already an arbitrator`);
    continue;
  }
  const hash = await wallet.writeContract({ address: escrow, abi: ABI, functionName: "setArbitrator", args: [who, true] });
  await pub.waitForTransactionReceipt({ hash });
  console.log(`${escrow}: arbitrator added (${hash})`);
}
if ((await pub.getBalance({ address: who })) === 0n) {
  const hash = await wallet.sendTransaction({ to: who, value: parseEther("0.05") });
  await pub.waitForTransactionReceipt({ hash });
  console.log("Sent 0.05 tQDAY for fees");
}
