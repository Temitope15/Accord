// Smoke run against the deployed AccordEscrow on QDay Aevum testnet.
// The deployer acts as the client; a throwaway freelancer wallet is created (and kept in .env as
// SMOKE_FREELANCER_PRIVATE_KEY so reruns reuse it). Flow: register name → hire 2 × 1 tUSD8 →
// accept → submit → approve (paid) → submit → approve (Completed). Prints an explorer link per step.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  erc20Abi,
  formatUnits,
  http,
  keccak256,
  parseEther,
  parseEventLogs,
  stringToHex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RPC_URL = process.env.AEVUM_RPC_URL || "https://rpc-test.qday.info";
const EXPLORER = process.env.AEVUM_EXPLORER_URL || "https://explorer-test.qday.info";
const TUSD8 = process.env.TUSD8_ADDRESS || "0x456569838f1d43009A91ebA4263147Afd7233483";
const ESCROW = process.env.ACCORD_ESCROW_ADDRESS;
const REGISTRY = process.env.PAYEE_REGISTRY_ADDRESS;
const FREELANCER_NAME = "Smoke Test Studio";

const chain = defineChain({
  id: 44005,
  name: "QDay Aevum Testnet",
  nativeCurrency: { name: "Test QDAY", symbol: "tQDAY", decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
});
const art = (name) => JSON.parse(fs.readFileSync(path.join(rootDir, "out", `${name}.json`), "utf8"));
const hash = (s) => keccak256(stringToHex(s));

function freelancerKey() {
  if (process.env.SMOKE_FREELANCER_PRIVATE_KEY) return process.env.SMOKE_FREELANCER_PRIVATE_KEY;
  const key = generatePrivateKey();
  fs.appendFileSync(path.join(rootDir, ".env"), `\nSMOKE_FREELANCER_PRIVATE_KEY=${key}\n`);
  console.log("Created a throwaway freelancer wallet (key saved to .env as SMOKE_FREELANCER_PRIVATE_KEY).");
  return key;
}

async function main() {
  if (!ESCROW || !REGISTRY || /^0x0{40}$/i.test(ESCROW)) {
    throw new Error("ACCORD_ESCROW_ADDRESS / PAYEE_REGISTRY_ADDRESS missing. Run npm run contracts:deploy first.");
  }
  const client = privateKeyToAccount(process.env.DEPLOYER_PRIVATE_KEY);
  const freelancer = privateKeyToAccount(freelancerKey());
  const pub = createPublicClient({ chain, transport: http(RPC_URL) });
  const wallet = createWalletClient({ chain, transport: http(RPC_URL) });
  const escrow = { address: ESCROW, abi: art("AccordEscrow").abi };
  const registry = { address: REGISTRY, abi: art("AccordPayeeRegistry").abi };
  const token = { address: TUSD8, abi: erc20Abi };

  async function step(label, account, contract, functionName, args) {
    const { request } = await pub.simulateContract({ account, ...contract, functionName, args });
    const txHash = await wallet.writeContract(request);
    const receipt = await pub.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== "success") throw new Error(`${label} failed: ${EXPLORER}/tx/${txHash}`);
    console.log(`✔ ${label.padEnd(34)} ${EXPLORER}/tx/${txHash}`);
    return receipt;
  }
  const tusd = async (who) => formatUnits(await pub.readContract({ ...token, functionName: "balanceOf", args: [who] }), 6);

  console.log(`Client     ${client.address}  (${await tusd(client.address)} tUSD8)`);
  console.log(`Freelancer ${freelancer.address}  (${await tusd(freelancer.address)} tUSD8)\n`);

  // Gas for the freelancer wallet
  if ((await pub.getBalance({ address: freelancer.address })) < parseEther("0.02")) {
    const h = await wallet.sendTransaction({ account: client, to: freelancer.address, value: parseEther("0.05") });
    await pub.waitForTransactionReceipt({ hash: h });
    console.log(`✔ ${"Send 0.05 tQDAY gas to freelancer".padEnd(34)} ${EXPLORER}/tx/${h}`);
  }
  const verified = await pub.readContract({ ...registry, functionName: "verifyPayee", args: [freelancer.address, hash(FREELANCER_NAME)] });
  if (!verified) await step("Freelancer registers verified name", freelancer, registry, "registerPayee", [FREELANCER_NAME]);

  const amounts = [1_000_000n, 1_000_000n]; // 2 × 1 tUSD8
  await step("Client approves 2 tUSD8", client, token, "approve", [ESCROW, 2_000_000n]);
  const now = BigInt(Math.floor(Date.now() / 1000));
  const receipt = await step("Client hires (2 tUSD8 into escrow)", client, escrow, "hire", [
    freelancer.address,
    hash(FREELANCER_NAME),
    hash(`smoke-job-${now}`),
    hash("smoke terms"),
    amounts,
    [now + 86_400n, now + 2n * 86_400n],
    { review: 3600, negotiation: 3600, arbitration: 3600, endNotice: 3600 },
  ]);
  const [hired] = parseEventLogs({ abi: escrow.abi, logs: receipt.logs, eventName: "ContractHired" });
  const id = hired.args.id;
  console.log(`  contract #${id}`);

  await step("Freelancer accepts", freelancer, escrow, "acceptContract", [id]);
  for (const i of [0, 1]) {
    await step(`Freelancer submits milestone ${i + 1}`, freelancer, escrow, "submitWork", [id, i, hash(`work ${i}`)]);
    await step(`Client approves & pays milestone ${i + 1}`, client, escrow, "approve", [id, i]);
    console.log(`  freelancer balance: ${await tusd(freelancer.address)} tUSD8`);
  }

  const job = await pub.readContract({ ...escrow, functionName: "getJob", args: [id] });
  console.log(`\nContract #${id} status: ${["None", "Offered", "Active", "Completed"][job.status] ?? job.status}`);
  console.log(`Escrow: ${EXPLORER}/address/${ESCROW}`);
}

main().catch((err) => {
  console.error(err.shortMessage ?? err.message);
  process.exit(1);
});
