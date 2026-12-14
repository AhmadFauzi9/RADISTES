import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");
const args = process.argv.slice(2);
const hasPort = args.some(
  (arg) => arg === "-p" || arg === "--port" || arg.startsWith("--port="),
);
const distDir = `.next-dev-${randomUUID()}`;

console.log(`Direktori kompilasi server ini: ${distDir}`);

const child = spawn(
  process.execPath,
  [nextBin, "dev", ...(hasPort ? [] : ["-p", "3002"]), ...args],
  {
    stdio: "inherit",
    env: { ...process.env, RADISTER_DEV_DIST_DIR: distDir },
  },
);

child.on("error", (error) => {
  console.error("Server frontend tidak dapat dimulai:", error.message);
  process.exitCode = 1;
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exitCode = code ?? 1;
});
