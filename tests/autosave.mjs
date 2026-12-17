import { chromium } from "playwright";
import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const api =
  process.env.QA_SAME_ORIGIN === "1"
    ? "http://localhost:3103"
    : "http://localhost:4103";
const pass = process.env.SEED_PASSWORD;
assert(pass && new URL(process.env.DATABASE_URL).pathname.endsWith("_qa"));
const browser = await chromium.launch({ channel: "chrome" });
const button = (p, name) =>
  p.getByRole("button", { name, exact: true }).first();
async function login(role) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(45000);
  await p.goto("http://localhost:3103/admin", {
    waitUntil: "domcontentloaded",
    timeout: 120000,
  });
  await button(p, "Internal Portal").click();
  await button(p, role).click();
  await p.locator("[name=login]").fill(role.toLowerCase());
  await p.locator("[name=password]").fill(pass);
  await button(p, "Sign in").click();
  await p.locator(".app").waitFor();
  await p.locator(".footnote .dot").waitFor();
  return p;
}
try {
  const admin = await login("Admin");
  await button(admin, "Members").click();
  await admin.locator("main .filters input").fill("KR-1008");
  const open = async () => {
    await admin
      .locator("main tr")
      .filter({ hasText: "KR-1008" })
      .getByText("Workspace", { exact: true })
      .click();
    await admin.getByText("Live · Read only").waitFor();
    assert.equal(
      await admin.locator("dialog [contenteditable=true]").count(),
      0,
    );
  };
  await open();
  console.log("Admin read-only workspace open");
  const worker = await login("Worker");
  await worker
    .locator(".rail nav")
    .getByText("Workspace", { exact: true })
    .click();
  const editor = worker.locator(".manuscript .ProseMirror");
  await editor.waitFor();
  const preview = admin.locator("dialog .rich.preview");
  const marker = "Autosave QA " + Date.now();
  for (const msg of [marker, marker + " updated"]) {
    const saved = worker.waitForResponse(
      (r) =>
        r.url() === api + "/api/drafts/8" && r.request().method() === "PUT",
    );
    const start = Date.now();
    await editor.fill(msg);
    const response = await saved;
    assert.equal(response.status(), 200);
    console.log(
      "Automatic PUT revision",
      (await response.json()).revision,
      "after",
      Date.now() - start,
      "ms",
    );
    await worker
      .locator(".manuscript [role=status]")
      .getByText("Saved", { exact: true })
      .waitFor();
    await preview.getByText(msg, { exact: true }).waitFor();
    console.log(
      "Admin saw update without refresh after",
      Date.now() - start,
      "ms",
    );
  }
  const final = marker + " updated";
  await worker.reload({ waitUntil: "domcontentloaded" });
  await editor.waitFor();
  assert.equal(await editor.innerText(), final);
  await button(admin, "Close").click();
  await open();
  await preview.getByText(final, { exact: true }).waitFor();
  console.log("Worker reload and Admin reopen matched");
  const download = worker.waitForEvent("download");
  await button(worker, "Download Word").click();
  const file = await download;
  assert.equal(file.suggestedFilename(), "Workspace.docx");
  const zip = await JSZip.loadAsync(await readFile(await file.path()));
  const xml = await zip.file("word/document.xml").async("string");
  assert(xml.includes(final));
  console.log("Downloaded Workspace.docx contains latest autosaved text");
} finally {
  await browser.close();
}
