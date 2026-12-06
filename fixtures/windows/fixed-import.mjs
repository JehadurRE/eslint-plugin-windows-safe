import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const target = path.join(here, "payload.mjs");
const loaded = await import(pathToFileURL(target).href);
if (loaded.marker !== "payload-ok") {
  process.exit(2);
}
console.log(loaded.marker);
