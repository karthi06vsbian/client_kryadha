import { execFileSync } from "node:child_process";

if (!process.env.RAILWAY_API_ORIGIN) {
  throw new Error("Set RAILWAY_API_ORIGIN to the public Railway HTTPS origin.");
}
process.env.VITE_API_BASE_URL = "/api/client";
for (const args of [
  ["run", "site"],
  ["run", "build", "-w", "web"],
]) {
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    stdio: "inherit",
  });
}
