import { cp, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = resolve(packageRoot, "src");
const destinationRoot = resolve(packageRoot, "dist");

await mkdir(destinationRoot, { recursive: true });
await cp(resolve(sourceRoot, "managed"), resolve(destinationRoot, "managed"), {
  recursive: true,
  force: true,
});

await Promise.all(
  ["credential.compact", "schnorr.compact"].map((filename) =>
    cp(resolve(sourceRoot, filename), resolve(destinationRoot, filename), {
      force: true,
    }),
  ),
);
