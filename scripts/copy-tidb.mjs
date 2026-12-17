// Offline cutover. Stop source writes before running. Never drop or overwrite a target.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const mysql = createRequire(
  new URL("../backend/package.json", import.meta.url),
)("mariadb");
const local = process.argv.includes("--local-test");
const verify = process.argv.includes("--verify");
const quote = (name) => "`" + name.replaceAll("`", "``") + "`";
function options(name, source) {
  const u = new URL(process.env[name]);
  assert(u.protocol === "mysql:" && /^\/[\w-]+$/.test(u.pathname));
  const host = u.hostname.toLowerCase();
  assert(
    local
      ? host === "127.0.0.1"
      : host.endsWith(source ? ".aivencloud.com" : ".tidbcloud.com"),
  );
  const ssl = local
    ? false
    : {
        rejectUnauthorized: true,
        servername: host,
        ...(source ? { ca: readFileSync(process.env.AIVEN_CA_FILE) } : {}),
      };
  return {
    host,
    port: Number(u.port || 3306),
    database: u.pathname.slice(1),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    ssl,
    dateStrings: true,
    bigIntAsNumber: false,
    autoJsonMap: false,
    timezone: "+00:00",
    connectTimeout: 20000,
    socketTimeout: 120000,
    multipleStatements: false,
  };
}
const tables = async (c) =>
  (await c.query("SHOW FULL TABLES"))
    .map((row) => {
      const [name, kind] = Object.values(row);
      assert.equal(kind, "BASE TABLE");
      return name;
    })
    .sort();
const hash = (value) => createHash("sha256").update(value).digest("hex");
function canonical(v) {
  if (v === null) return null;
  if (Buffer.isBuffer(v)) return ["blob", hash(v)];
  if (Array.isArray(v)) return v.map(canonical);
  if (typeof v === "object")
    return Object.keys(v)
      .sort()
      .map((k) => [k, canonical(v[k])]);
  return typeof v === "bigint" ? v.toString() : v;
}
async function copyRows(c, name, write) {
  const table = quote(name);
  const cols = await c.query("SHOW COLUMNS FROM " + table);
  const keys = cols.filter((f) => f.Key === "PRI").map((f) => quote(f.Field));
  assert(keys.length, "Missing primary key");
  const names = cols.map((f) => quote(f.Field)).join(",");
  const insert =
    "INSERT INTO " +
    table +
    " (" +
    names +
    ") VALUES (" +
    cols.map(() => "?").join(",") +
    ")";
  const digest = createHash("sha256");
  let count = 0;
  const batch = cols.some((f) => /blob/i.test(f.Type)) ? 1 : 100;
  while (true) {
    const rows = await c.query(
      "SELECT " +
        names +
        " FROM " +
        table +
        " ORDER BY " +
        keys.join(",") +
        " LIMIT " +
        batch +
        " OFFSET " +
        count,
    );
    for (const row of rows) {
      const data = cols.map((f) => row[f.Field]);
      if (write) await write.execute(insert, data);
      const values = data.map((v, i) =>
        v !== null && cols[i].Type === "json" && typeof v === "string"
          ? JSON.parse(v)
          : v,
      );
      digest.update(JSON.stringify(canonical(values)) + "\n");
    }
    count += rows.length;
    if (rows.length < batch) break;
  }
  return { count, digest: digest.digest("hex") };
}
let src,
  dst,
  phase = "connecting";
try {
  src = await mysql.createConnection(options("AIVEN_URL", true));
  dst = await mysql.createConnection(options("TIDB_URL", false));
  phase = "preflight";
  assert.match((await dst.query("SELECT VERSION() AS v"))[0].v, /TiDB/i);
  // Aiven can default to ANSI quoting and suppress MySQL table options.
  // Normalize SHOW CREATE TABLE on this read-only connection only.
  await src.query("SET SESSION sql_mode='STRICT_TRANS_TABLES,NO_ENGINE_SUBSTITUTION'");
  await src.query("START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY");
  const names = await tables(src);
  for (const name of [
    "users",
    "roles",
    "_prisma_migrations",
    "user_roles",
    "client_accounts",
  ])
    assert(names.includes(name));
  assert((await src.query("SELECT 1 FROM users LIMIT 1")).length);
  assert.equal(
    (
      await src.query(
        "SELECT 1 FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL",
      )
    ).length,
    0,
  );
  const targetTables = await tables(dst);
  if (verify) assert.deepEqual(targetTables, names);
  else assert.equal(targetTables.length, 0, "A new empty target is required");
  const constraints = [];
  const copied = new Map();
  for (const name of names) {
    phase = "schema " + name;
    if (!verify) {
      const ddl = (await src.query("SHOW CREATE TABLE " + quote(name)))[0][
        "Create Table"
      ];
      const sql = ddl
        .split("\n")
        .filter((line) => {
          if (!/^\s*CONSTRAINT .*FOREIGN KEY/.test(line)) return true;
          constraints.push(
            "ALTER TABLE " +
              quote(name) +
              " ADD " +
              line.trim().replace(/,$/, ""),
          );
          return false;
        })
        .join("\n")
        .replace(/,\n\)/, "\n)");
      await dst.query(sql);
    }
    phase = "copy " + name;
    copied.set(name, await copyRows(src, name, verify ? null : dst));
  }
  phase = "foreign keys";
  for (const sql of constraints) await dst.query(sql);
  assert.deepEqual(await tables(dst), names);
  for (const name of names) {
    phase = "verify " + name;
    assert.deepEqual(await copyRows(dst, name), copied.get(name));
  }
  const fks = async (c) =>
    (
      await c.query(
        "SELECT TABLE_NAME,CONSTRAINT_NAME,REFERENCED_TABLE_NAME,UPDATE_RULE,DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() ORDER BY TABLE_NAME,CONSTRAINT_NAME",
      )
    ).map((row) => Object.values(row));
  assert.deepEqual(await fks(dst), await fks(src));
  console.log(
    "Verified",
    names.length,
    "tables,",
    [...copied.values()].reduce((n, t) => n + t.count, 0),
    "rows and",
    (await fks(dst)).length,
    "foreign keys",
  );
} catch (e) {
  console.error(
    "Transfer stopped during",
    phase,
    e.code || e.name,
    e.errno || "",
  );
  process.exitCode = 1;
} finally {
  await Promise.allSettled([src?.end(), dst?.end()]);
}
