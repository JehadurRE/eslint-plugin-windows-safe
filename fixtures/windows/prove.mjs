import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const win = process.platform === "win32";

function run(rel) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(here, rel)], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      resolve({ code: 1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on("exit", (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

const badImport = await run("bad-import.mjs");
const fixedImport = await run("fixed-import.mjs");
const badSpawn = await run("bad-spawn.mjs");
const fixedSpawn = await run("fixed-spawn.mjs");

if (fixedImport.code !== 0 || !fixedImport.stdout.includes("payload-ok")) {
  fail(`fixed-import should run.\n${fixedImport.stderr}\n${fixedImport.stdout}`);
} else {
  console.log("fixed-import: ran");
}

if (fixedSpawn.code !== 0) {
  fail(`fixed-spawn should run npm --version.\n${fixedSpawn.stderr}`);
} else {
  console.log("fixed-spawn: ran");
}

if (win) {
  const importText = `${badImport.stderr}\n${badImport.stdout}`;
  if (badImport.code === 0 || !importText.includes("ERR_UNSUPPORTED_ESM_URL_SCHEME")) {
    fail(
      `bad-import should crash on Windows with ERR_UNSUPPORTED_ESM_URL_SCHEME.\ncode=${badImport.code}\n${importText}`,
    );
  } else {
    console.log("bad-import: crashed with ERR_UNSUPPORTED_ESM_URL_SCHEME");
  }

  const spawnText = `${badSpawn.stderr}\n${badSpawn.stdout}`;
  if (badSpawn.code === 0 || !/ENOENT|EINVAL/.test(spawnText)) {
    fail(`bad-spawn should fail on Windows with ENOENT or EINVAL.\ncode=${badSpawn.code}\n${spawnText}`);
  } else {
    console.log("bad-spawn: crashed");
  }
} else {
  if (badImport.code !== 0) {
    fail(`bad-import should run on ${process.platform}.\n${badImport.stderr}`);
  } else {
    console.log("bad-import: ran (this platform accepts the absolute path)");
  }
  if (badSpawn.code !== 0) {
    fail(`bad-spawn should run on ${process.platform}, where npm is not a .cmd shim.\n${badSpawn.stderr}`);
  } else {
    console.log("bad-spawn: ran (npm is executable on this platform)");
  }
}

if (process.exitCode) {
  process.exit(process.exitCode);
}
console.log(win ? "Windows proof passed." : "Non-Windows checks passed.");
