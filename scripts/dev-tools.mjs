import { existsSync, unlinkSync } from "node:fs";
import { execFileSync } from "node:child_process";

// A compact local preview keeps its compiled assets. Reinstall build tools
// only when the user next runs a source-level command from the project root.
if (existsSync(".local/compact")) {
  if (
    !existsSync("node_modules/prisma/package.json") ||
    !existsSync("frontend/main/node_modules/vite/package.json") ||
    !existsSync("frontend/client-portal/node_modules/vite/package.json")
  ) {
    console.log("Restoring development packages from the npm lockfiles…");
    execFileSync(
      process.execPath,
      [
        process.env.npm_execpath,
        "install",
        "--include=dev",
        "--no-save",
        "--prefer-offline",
        "--no-audit",
        "--no-fund",
      ],
      { stdio: "inherit" },
    );
  }
  unlinkSync(".local/compact");
}
