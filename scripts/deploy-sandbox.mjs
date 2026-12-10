// Deploys the sandbox currency: the AccordSandboxUSD token and a second AccordEscrow that pays in it, sharing the
// existing payee registry (so a verified name works in both). Needs PAYEE_REGISTRY_ADDRESS from the main deploy.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const RPC_URL = process.env.AEVUM_RPC_URL || "https://rpc-test.qday.info";
const EXPLORER_URL = process.env.AEVUM_EXPLORER_URL || "https://explorer-test.qday.info";

const chain = defineChain({
  id: 44005,
  name: "QDay Aevum Testnet",
  nativeCurrency: { name: "Test QDAY", symbol: "tQDAY", decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
});

const artifact = (name) => JSON.parse(fs.readFileSync(path.join(rootDir, "out", `${name}.json`), "utf8"));

async function main() {
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  const registry = process.env.PAYEE_REGISTRY_ADDRESS;
  if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) throw new Error("Missing or invalid DEPLOYER_PRIVATE_KEY.");
  if (!registry || !/^0x[0-9a-fA-F]{40}$/.test(registry)) throw new Error("Missing PAYEE_REGISTRY_ADDRESS.");

  const account = privateKeyToAccount(pk);
  const pub = createPublicClient({ chain, transport: http(RPC_URL) });
  const wallet = createWalletClient({ account, chain, transport: http(RPC_URL) });
  if (!(await pub.getCode({ address: registry }))) throw new Error(`No registry at ${registry}.`);

  const deploy = async (name, args) => {
    const a = artifact(name);
    const hash = await wallet.deployContract({ abi: a.abi, bytecode: a.bytecode, args });
    const r = await pub.waitForTransactionReceipt({ hash });
    console.log(`${name}: ${r.contractAddress} (tx: ${EXPLORER_URL}/tx/${hash})`);
    return r;
  };

  const token = await deploy("AccordSandboxUSD", []);
  const escrow = await deploy("AccordEscrow", [token.contractAddress, registry]);

  const escrowAbi = artifact("AccordEscrow").abi;
  const arbitrators = (process.env.ARBITRATOR_ADDRESSES || account.address).split(",").map((a) => a.trim()).filter(Boolean);
  for (const arbitrator of arbitrators) {
    const h = await wallet.writeContract({ address: escrow.contractAddress, abi: escrowAbi, functionName: "setArbitrator", args: [arbitrator, true] });
    await pub.waitForTransactionReceipt({ hash: h });
    console.log(`Arbitrator added: ${arbitrator}`);
  }

  const updates = {
    NEXT_PUBLIC_SANDBOX_TOKEN_ADDRESS: token.contractAddress,
    NEXT_PUBLIC_SANDBOX_ESCROW_ADDRESS: escrow.contractAddress,
  };
  for (const file of [path.join(rootDir, ".env"), path.join(rootDir, "web", ".env.local")]) {
    if (!fs.existsSync(file)) continue;
    let content = fs.readFileSync(file, "utf8");
    for (const [k, v] of Object.entries(updates)) {
      const re = new RegExp(`^${k}=.*$`, "m");
      content = re.test(content) ? content.replace(re, `${k}=${v}`) : `${content.trimEnd()}\n${k}=${v}\n`;
    }
    fs.writeFileSync(file, content, "utf8");
  }
  console.log("\nUpdated .env and web/.env.local:");
  for (const [k, v] of Object.entries(updates)) console.log(`${k}=${v}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
