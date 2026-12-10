// `npm run dev`: starts Next in development mode even if the shell exports NODE_ENV=production
// (a production NODE_ENV breaks `next dev`: CSS fails to load and pages return 500).
import { spawn } from "node:child_process";

const args = ["next", "dev", "web", ...process.argv.slice(2)];
const child = spawn("npx", args, {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, NODE_ENV: "development" },
});
child.on("exit", (code) => process.exit(code ?? 0));
