// Seeds the public job board with a few demo jobs from "Accord Demo Client", paid in sandbox dollars.
// The demo client is a real wallet whose key is kept in .env (DEMO_CLIENT_PRIVATE_KEY, created on first run),
// so its jobs can actually be hired for in a live demo: the script funds it with tQDAY for fees and mints
// sandbox dollars to it. Safe to run again: jobs that already exist (same title) are skipped.
// Usage: npm run db:seed-demo
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { createPublicClient, createWalletClient, defineChain, erc20Abi, http, parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = path.join(rootDir, ".env");
const RPC = process.env.AEVUM_RPC_URL || "https://rpc-test.qday.info";
const TOKEN = process.env.NEXT_PUBLIC_SANDBOX_TOKEN_ADDRESS;
const chain = defineChain({ id: 44005, name: "QDay Aevum Testnet", nativeCurrency: { name: "tQDAY", symbol: "tQDAY", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const MINT_ABI = [{ type: "function", name: "mint", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }], outputs: [] }];
const M = 1_000_000n;

let key = process.env.DEMO_CLIENT_PRIVATE_KEY;
if (!key) {
  key = generatePrivateKey();
  fs.appendFileSync(envFile, `\n# Demo client for seeded jobs (testnet only)\nDEMO_CLIENT_PRIVATE_KEY=${key}\n`);
  console.log("Created DEMO_CLIENT_PRIVATE_KEY in .env");
}
const demo = privateKeyToAccount(key);
const address = demo.address.toLowerCase();
const sql = neon(process.env.DATABASE_URL);

const JOBS = [
  {
    title: "Build a merchant checkout for our stablecoin payments app",
    category: "Freelance Dev",
    skills: ["Next.js", "TypeScript", "viem", "Smart contracts"],
    description:
      "We're a small payments startup adding a checkout page that merchants embed on their site. Customers pay in stablecoins; the merchant sees the order confirmed in their dashboard.\n\nYou'll build the embeddable checkout, the order status page and the webhook that tells the merchant a payment landed. We have designs in Figma and a working API.",
    milestones: [
      ["Checkout flow", "Embeddable checkout works on a test merchant site, wallet connect to payment confirmed", 18000, 10],
      ["Order dashboard", "Merchant dashboard lists orders with live status from the chain", 14000, 10],
      ["Webhooks and docs", "Signed webhooks delivered on payment, with a short integration guide", 8000, 7],
    ],
  },
  {
    title: "Security review of a 400-line escrow contract before mainnet",
    category: "Smart Audits",
    skills: ["Solidity", "Security review", "Foundry"],
    description:
      "We need an independent review of our milestone escrow contract (Solidity 0.8, OpenZeppelin, about 400 lines) before we launch.\n\nDeliver a written report with findings ranked by severity, a proof-of-concept test for anything high or critical, and a re-check after we fix them.",
    milestones: [
      ["Initial report", "Report with every finding ranked by severity, PoC tests for high/critical", 22000, 7],
      ["Fix review", "Re-check of our fixes, final report we can publish", 8000, 5],
    ],
  },
  {
    title: "Brand identity and landing page for a climate fintech",
    category: "UI/UX Design",
    skills: ["Branding", "Logo design", "Figma", "Web design"],
    description:
      "We're launching a carbon-credit marketplace and need a brand that feels trustworthy, not like another crypto project. Logo, color and type system, and a one-page landing design ready for our developer.",
    milestones: [
      ["Brand directions", "Three logo and palette directions with rationale", 6000, 7],
      ["Final brand kit", "Chosen direction refined: logo files, colors, type, usage guide", 9000, 7],
      ["Landing page design", "Desktop and mobile landing page in Figma, ready for handoff", 10000, 10],
    ],
  },
  {
    title: "Data pipeline and dashboard for on-chain treasury reporting",
    category: "AI & Data Ops",
    skills: ["Python", "SQL", "Data analysis"],
    description:
      "Our DAO treasury is spread across several wallets and chains. We want a daily pipeline that pulls balances and transactions into Postgres, and a dashboard showing holdings, inflows and outflows over time.",
    milestones: [
      ["Pipeline", "Daily job loads balances and transactions for all our wallets into Postgres", 12000, 10],
      ["Dashboard", "Dashboard with holdings, monthly flows and CSV export", 9000, 7],
    ],
  },
  {
    title: "Launch video and motion graphics for our product release",
    category: "Creator Studios",
    skills: ["Video editing", "Animation", "Copywriting"],
    description:
      "A 60-second launch video for social media plus three 15-second cut-downs. We provide screen recordings and brand assets; you write the script with us, animate and edit.",
    milestones: [
      ["Script and storyboard", "Approved script and storyboard", 3000, 5],
      ["Launch video", "60-second video in 16:9 and 9:16", 9000, 10],
      ["Cut-downs", "Three 15-second versions with captions", 4000, 5],
    ],
  },
];

async function main() {
  await sql`
    INSERT INTO users (address, role, display_name, headline, bio, company)
    VALUES (${address}, 'client', 'Accord Demo Client', 'Demo account with sample jobs you can apply to',
            'This is a demo client run by the Accord team. Its jobs are real and paid in sandbox dollars: send a proposal and you may be hired in a live demo.',
            'Accord demo')
    ON CONFLICT (address) DO NOTHING`;

  let added = 0;
  for (const j of JOBS) {
    const [exists] = await sql`SELECT 1 FROM jobs WHERE client = ${address} AND title = ${j.title}`;
    if (exists) continue;
    const milestones = j.milestones.map(([title, criteria, amount, dueInDays]) => ({ title, criteria, amount: (BigInt(amount) * M).toString(), dueInDays }));
    const budget = milestones.reduce((s, m) => s + BigInt(m.amount), 0n);
    await sql`
      INSERT INTO jobs (client, title, description, category, skills, milestones, budget, currency)
      VALUES (${address}, ${j.title}, ${j.description}, ${j.category}, ${j.skills}, ${JSON.stringify(milestones)}::jsonb, ${budget.toString()}::numeric, 'sandbox')`;
    added++;
  }
  console.log(`Demo client ${demo.address}: ${added} job(s) added, ${JOBS.length - added} already there.`);

  // Fees and sandbox dollars so the demo client can hire for real.
  const pub = createPublicClient({ chain, transport: http(RPC, { timeout: 60_000, retryCount: 3 }) });
  if (process.env.DEPLOYER_PRIVATE_KEY && (await pub.getBalance({ address: demo.address })) < parseEther("0.05")) {
    const funder = createWalletClient({ account: privateKeyToAccount(process.env.DEPLOYER_PRIVATE_KEY), chain, transport: http(RPC) });
    const h = await funder.sendTransaction({ to: demo.address, value: parseEther("0.2") });
    await pub.waitForTransactionReceipt({ hash: h });
    console.log("Sent 0.2 tQDAY for fees");
  }
  if (TOKEN) {
    const bal = await pub.readContract({ address: TOKEN, abi: erc20Abi, functionName: "balanceOf", args: [demo.address] });
    if (bal < 100_000n * M) {
      const w = createWalletClient({ account: demo, chain, transport: http(RPC) });
      const h = await w.writeContract({ address: TOKEN, abi: MINT_ABI, functionName: "mint", args: [demo.address, 1_000_000n * M] });
      await pub.waitForTransactionReceipt({ hash: h });
      console.log("Minted 1,000,000 sandbox dollars");
    }
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
