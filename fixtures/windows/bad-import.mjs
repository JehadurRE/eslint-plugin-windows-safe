import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const target = path.join(here, "payload.mjs");
const loaded = await import(target);
if (loaded.marker !== "payload-ok") {
  process.exit(2);
}
console.log(loaded.marker);
