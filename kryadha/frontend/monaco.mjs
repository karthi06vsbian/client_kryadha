import { cpSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
cpSync(
  join(
    dirname(
      createRequire(import.meta.url).resolve("monaco-editor/package.json"),
    ),
    "min/vs",
  ),
  "public/monaco/vs",
  { recursive: true },
);
