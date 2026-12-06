import { spawn } from "node:child_process";

const child = spawn("npm", ["--version"], { stdio: ["ignore", "pipe", "pipe"] });
let stderr = "";
child.stderr?.on("data", (chunk) => {
  stderr += chunk;
});
child.on("error", (error) => {
  console.error(error.code);
  process.exit(2);
});
child.on("exit", (code) => {
  if (code === 0) process.exit(0);
  console.error(stderr);
  process.exit(code ?? 1);
});
