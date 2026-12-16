import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Identify the actual local fixture revision independently of the Git branch.
export function fixtureBuild() {
  const hash = createHash("sha256");
  for (const file of ["../practice.mjs", "../practice-server.mjs"]) {
    hash.update(
      readFileSync(new URL(file, import.meta.url), "utf8").replaceAll(
        "\r\n",
        "\n",
      ),
    );
  }
  return hash.digest("hex");
}
