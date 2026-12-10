import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, erc20Abi, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const RPC_URL = process.env.AEVUM_RPC_URL || "https://rpc-test.qday.info";
const EXPLORER_URL = process.env.AEVUM_EXPLORER_URL || "https://explorer-test.qday.info";
const TUSD8_ADDRESS = process.env.TUSD8_ADDRESS || "0x456569838f1d43009A91ebA4263147Afd7233483";

const qdayAevumTestnet = defineChain({
  id: 44005,
  name: "QDay Aevum Testnet",
  nativeCurrency: { name: "Test QDAY", symbol: "tQDAY", decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
});

function loadArtifact(name) {
  const p = path.join(rootDir, "out", `${name}.json`);
  if (!fs.existsSync(p)) {
    throw new Error(`Missing compiled artifact ${p}. Run npm run contracts:compile first.`);
  }
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

async function main() {
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) {
    throw new Error(
      "Missing or invalid DEPLOYER_PRIVATE_KEY (expected 0x-prefixed 64-hex private key in environment)."
    );
  }

  const account = privateKeyToAccount(pk);
  const publicClient = createPublicClient({ chain: qdayAevumTestnet, transport: http(RPC_URL) });
  const walletClient = createWalletClient({
    account,
    chain: qdayAevumTestnet,
    transport: http(RPC_URL),
  });

  const balance = await publicClient.getBalance({ address: account.address });
  console.log(`Deployer: ${account.address} (tQDAY wei balance: ${balance})`);
  if (balance === 0n) {
    throw new Error("Deployer has 0 tQDAY. Claim gas from https://faucet.qday.info/en first.");
  }

  // Refuse to deploy against anything that isn't the 6-decimal tUSD8 token (e.g. a wallet pasted by mistake).
  const tokenCode = await publicClient.getCode({ address: TUSD8_ADDRESS });
  if (!tokenCode || tokenCode === "0x") {
    throw new Error(`TUSD8_ADDRESS ${TUSD8_ADDRESS} is not a contract. Expected 0x456569838f1d43009A91ebA4263147Afd7233483.`);
  }
  const [symbol, decimals] = await Promise.all([
    publicClient.readContract({ address: TUSD8_ADDRESS, abi: erc20Abi, functionName: "symbol" }),
    publicClient.readContract({ address: TUSD8_ADDRESS, abi: erc20Abi, functionName: "decimals" }),
  ]);
  if (decimals !== 6) throw new Error(`Token ${TUSD8_ADDRESS} (${symbol}) has ${decimals} decimals; expected 6.`);
  console.log(`Payment token: ${symbol} at ${TUSD8_ADDRESS} (${decimals} decimals)`);

  const registryArtifact = loadArtifact("AccordPayeeRegistry");
  const escrowArtifact = loadArtifact("AccordEscrow");

  const registryHash = await walletClient.deployContract({
    abi: registryArtifact.abi,
    bytecode: registryArtifact.bytecode,
    args: [],
  });
  const registryReceipt = await publicClient.waitForTransactionReceipt({ hash: registryHash });
  const registryAddress = registryReceipt.contractAddress;
  console.log(`AccordPayeeRegistry: ${registryAddress} (tx: ${EXPLORER_URL}/tx/${registryHash})`);

  const escrowHash = await walletClient.deployContract({
    abi: escrowArtifact.abi,
    bytecode: escrowArtifact.bytecode,
    args: [TUSD8_ADDRESS, registryAddress],
  });
  const escrowReceipt = await publicClient.waitForTransactionReceipt({ hash: escrowHash });
  const escrowAddress = escrowReceipt.contractAddress;
  console.log(`AccordEscrow: ${escrowAddress} (tx: ${EXPLORER_URL}/tx/${escrowHash})`);

  // The deployer owns the escrow; its only power is managing arbitrators. ARBITRATOR_ADDRESSES is a
  // comma-separated list (defaults to the deployer for the demo).
  const arbitrators = (process.env.ARBITRATOR_ADDRESSES || account.address)
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);
  for (const arbitrator of arbitrators) {
    const h = await walletClient.writeContract({
      address: escrowAddress,
      abi: escrowArtifact.abi,
      functionName: "setArbitrator",
      args: [arbitrator, true],
    });
    await publicClient.waitForTransactionReceipt({ hash: h });
    console.log(`Arbitrator added: ${arbitrator} (tx: ${EXPLORER_URL}/tx/${h})`);
  }

  updateEnvFile(path.join(rootDir, ".env"), {
    PAYEE_REGISTRY_ADDRESS: registryAddress,
    ACCORD_ESCROW_ADDRESS: escrowAddress,
  });
  updateEnvFile(path.join(rootDir, "web", ".env.local"), {
    NEXT_PUBLIC_PAYEE_REGISTRY_ADDRESS: registryAddress,
    NEXT_PUBLIC_ACCORD_ESCROW_ADDRESS: escrowAddress,
    NEXT_PUBLIC_DEPLOY_BLOCK: String(registryReceipt.blockNumber),
  });

  console.log("\nUpdated .env and web/.env.local automatically:");
  console.log(`NEXT_PUBLIC_PAYEE_REGISTRY_ADDRESS=${registryAddress}`);
  console.log(`NEXT_PUBLIC_ACCORD_ESCROW_ADDRESS=${escrowAddress}`);
  console.log(`NEXT_PUBLIC_DEPLOY_BLOCK=${registryReceipt.blockNumber}`);
}

function updateEnvFile(filePath, updates) {
  if (!fs.existsSync(filePath)) return;
  let content = fs.readFileSync(filePath, "utf8");
  for (const [key, value] of Object.entries(updates)) {
    const regex = new RegExp(`^${key}=.*$`, "m");
    if (regex.test(content)) {
      content = content.replace(regex, `${key}=${value}`);
    } else {
      content = `${content.trimEnd()}\n${key}=${value}\n`;
    }
  }
  fs.writeFileSync(filePath, content, "utf8");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
