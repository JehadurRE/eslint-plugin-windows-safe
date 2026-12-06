import { spawn } from "node:child_process";

const child = spawn("npm", ["--version"], {
  shell: true,
  stdio: ["ignore", "pipe", "pipe"],
});
let stdout = "";
child.stdout?.on("data", (chunk) => {
  stdout += chunk;
});
child.on("error", (error) => {
  console.error(error);
  process.exit(1);
});
child.on("exit", (code) => {
  if (code !== 0) process.exit(code ?? 1);
  if (!/\d+\.\d+/.test(stdout)) {
    console.error(stdout);
    process.exit(3);
  }
  console.log(stdout.trim());
});
