// Shared test fixture: boots an in-process Hardhat (Shanghai) chain, deploys
// MockTUSD8 + AccordPayeeRegistry + AccordEscrow, and exposes small helpers.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  keccak256,
  stringToHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export const DAY = 86_400;
export const usd = (n) => BigInt(Math.round(n * 1e6)); // tUSD8 has 6 decimals
export const hash = (s) => keccak256(stringToHex(s));
export const DEFAULT_WINDOWS = {
  review: 7 * DAY,
  negotiation: 3 * DAY,
  arbitration: 7 * DAY,
  endNotice: 3 * DAY,
};

// Hardhat's well-known dev keys (pre-funded with test ETH). Never use outside local tests.
const KEYS = [
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
  "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba", // owner (deployer)
  "0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e", // arbiter
];

function loadArtifact(name) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, "out", `${name}.json`), "utf8"));
}

function bootHardhat() {
  process.chdir(rootDir);
  const hhEnvDir = path.join(rootDir, "cache", "hh-env");
  fs.mkdirSync(hhEnvDir, { recursive: true });
  for (const k of ["APPDATA", "LOCALAPPDATA", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME"]) {
    process.env[k] = hhEnvDir;
  }
  process.env.HARDHAT_DISABLE_TELEMETRY_PROMPT = "true";
  return createRequire(import.meta.url)("hardhat").network.provider;
}

/** Deploys everything once and returns helpers. Call `reset()` in beforeEach for isolation. */
export async function setup() {
  const provider = bootHardhat();
  const chain = defineChain({
    id: 31337,
    name: "Hardhat",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
  });
  // Hardhat's in-process provider throws `SolidityError { data }` without a JSON-RPC code.
  // Re-shape it into the standard "execution reverted" error (code 3) so viem decodes custom errors.
  const transport = custom({
    request: async ({ method, params }) => {
      try {
        return await provider.request({ method, params });
      } catch (err) {
        if (typeof err?.data === "string" && err.data.startsWith("0x") && err.code === undefined) {
          throw Object.assign(new Error(err.message), { code: 3, data: err.data });
        }
        throw err;
      }
    },
  });
  const pub = createPublicClient({ chain, transport });
  const wallet = createWalletClient({ chain, transport });
  const [client, freelancer, stranger, client2, freelancer2, owner, arbiter] = KEYS.map((k) => privateKeyToAccount(k));

  const art = {
    token: loadArtifact("MockTUSD8"),
    registry: loadArtifact("AccordPayeeRegistry"),
    escrow: loadArtifact("AccordEscrow"),
  };

  async function deploy(a, args = []) {
    const h = await wallet.deployContract({ account: owner, abi: a.abi, bytecode: a.bytecode, args });
    return (await pub.waitForTransactionReceipt({ hash: h })).contractAddress;
  }
  const addr = { token: await deploy(art.token) };
  addr.registry = await deploy(art.registry);
  addr.escrow = await deploy(art.escrow, [addr.token, addr.registry]);

  /** Simulate (to surface custom errors), then send and wait. Returns the receipt. */
  async function send(account, contract, functionName, args = []) {
    const { request } = await pub.simulateContract({
      account,
      address: addr[contract],
      abi: art[contract].abi,
      functionName,
      args,
    });
    const h = await wallet.writeContract(request);
    const receipt = await pub.waitForTransactionReceipt({ hash: h });
    assert.equal(receipt.status, "success", `${functionName} tx failed`);
    return receipt;
  }

  const read = (contract, functionName, args = []) =>
    pub.readContract({ address: addr[contract], abi: art[contract].abi, functionName, args });

  /** Asserts the call reverts with the given custom error (and optional args). */
  async function expectRevert(promise, errorName, errorArgs) {
    try {
      await promise;
    } catch (err) {
      const revert = err instanceof BaseError ? err.walk((e) => e instanceof ContractFunctionRevertedError) : null;
      assert.ok(revert, `Expected revert ${errorName}, got: ${err.shortMessage ?? err.message}`);
      assert.equal(revert.data?.errorName, errorName);
      if (errorArgs) assert.deepEqual(revert.data.args, errorArgs);
      return;
    }
    assert.fail(`Expected revert ${errorName}, but the call succeeded`);
  }

  const balance = (who) => read("token", "balanceOf", [who.address ?? who]);
  const now = async () => Number((await pub.getBlock()).timestamp);
  async function increaseTime(seconds) {
    await provider.request({ method: "evm_increaseTime", params: [seconds] });
    await provider.request({ method: "evm_mine", params: [] });
  }

  // Baseline state: both clients hold 100k tUSD8 and approved the escrow; both freelancers verified.
  for (const c of [client, client2]) {
    await send(c, "token", "mint", [c.address, usd(100_000)]);
    await send(c, "token", "approve", [addr.escrow, 2n ** 256n - 1n]);
  }
  await send(freelancer, "registry", "registerPayee", ["Studio North"]);
  await send(freelancer2, "registry", "registerPayee", ["Pixel Forge"]);
  await send(owner, "escrow", "setArbitrator", [arbiter.address, true]);

  let snapshot = await provider.request({ method: "evm_snapshot", params: [] });
  async function reset() {
    await provider.request({ method: "evm_revert", params: [snapshot] });
    snapshot = await provider.request({ method: "evm_snapshot", params: [] });
  }

  /** Hire with sensible defaults; returns the new contract id (read from the ContractHired event). */
  async function hire({
    from = client,
    to = freelancer,
    name = "Studio North",
    amounts = [usd(333), usd(333), usd(334)],
    dueDates,
    windows = DEFAULT_WINDOWS,
    jobId = hash("job-1"),
    termsHash = hash("terms-1"),
  } = {}) {
    const t = await now();
    const due = dueDates ?? amounts.map((_, k) => BigInt(t + (k + 1) * 7 * DAY));
    const receipt = await send(from, "escrow", "hire", [to.address, hash(name), jobId, termsHash, amounts, due, windows]);
    const { parseEventLogs } = await import("viem");
    const [event] = parseEventLogs({ abi: art.escrow.abi, logs: receipt.logs, eventName: "ContractHired" });
    return event.args.id;
  }

  /** Conservation: per contract total == paid + refunded + held; escrow balance == sum of held. */
  async function assertConservation(ids) {
    let heldSum = 0n;
    for (const id of ids) {
      const j = await read("escrow", "getJob", [id]);
      const held = await read("escrow", "heldAmount", [id]);
      assert.equal(j.totalAmount, j.paidOut + j.refunded + held, `conservation broken for #${id}`);
      heldSum += held;
    }
    assert.equal(await balance(addr.escrow), heldSum, "escrow balance != sum of held");
  }

  return {
    assertConservation,
    pub, provider, art, addr, send, read, expectRevert, balance, now, increaseTime, reset, hire,
    accounts: { client, freelancer, stranger, client2, freelancer2, owner, arbiter },
  };
}

// Enum indices, mirroring AccordEscrow.sol
export const CS = { None: 0, Offered: 1, Active: 2, Completed: 3, Declined: 4, Withdrawn: 5, Ended: 6 };
export const MS = {
  InProgress: 0, Submitted: 1, ChangesRequested: 2, Paid: 3,
  Disputed: 4, InArbitration: 5, Resolved: 6, Refunded: 7,
};
