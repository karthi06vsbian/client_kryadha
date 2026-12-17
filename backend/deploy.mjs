import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { X509Certificate } from "node:crypto";

// Railway runs this before deployment. Render Free runs it at startup.
const url = new URL(process.env.DATABASE_URL);
const ca = process.env.MYSQL_CA_PEM?.replace(/\\n/g, "\n");
const tidb = url.hostname.toLowerCase().endsWith(".tidbcloud.com");
if (!tidb && (!ca || !new X509Certificate(ca).ca))
  throw new Error("Set MYSQL_CA_PEM to the Aiven CA certificate.");
if (url.protocol !== "mysql:" || url.pathname.length < 2)
  throw new Error("Set the MySQL service URI including its database.");
const dir = mkdtempSync(join(tmpdir(), "kryadha-"));
try {
  const path = join(dir, "ca.pem");
  if (tidb) {
    url.searchParams.delete("sslcert");
  } else {
    writeFileSync(path, ca, { mode: 0o600 });
    url.searchParams.set("sslcert", path);
  }
  url.searchParams.set("sslaccept", "strict");
  execFileSync("npm", ["run", "migrate", "-w", "api"], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url.href },
  });
  if (!tidb)
    execFileSync(
      process.execPath,
      ["dist/seed.js", "--bootstrap", "--if-empty"],
      {
        cwd: "backend",
        stdio: "inherit",
      },
    );
} finally {
  rmSync(dir, { recursive: true, force: true });
}

if (process.argv.includes("--serve")) {
  await import("./dist/server.js");
}
