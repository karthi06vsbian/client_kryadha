import { chromium } from "playwright";
import assert from "node:assert/strict";
const pass = process.env.SEED_PASSWORD;
assert(pass && new URL(process.env.DATABASE_URL).pathname.endsWith("_qa"));
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
const code = "QA" + Date.now();
async function login(role, user) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  p.setDefaultTimeout(18000);
  p.on("dialog", (d) => d.accept());
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("response", (r) => {
    if (r.status() >= 400 && !/auth\/(me|refresh)/.test(r.url())) {
      console.error(r.status(), r.url());
      errors.push(r.url());
    }
  });
  const el = (s) => p.locator(s);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const post = async (name, url) => {
    const response = p.waitForResponse(
      (r) =>
        r.url().endsWith(url) &&
        ["POST", "PATCH", "PUT"].includes(r.request().method()),
    );
    await click(name);
    const r = await response;
    assert(r.ok(), url + " " + r.status());
    return r.json();
  };
  await p.goto("http://localhost:3103/admin", {
    waitUntil: "domcontentloaded",
  });
  await click("Internal Portal");
  await click(role);
  await el("[name=login]").fill(user);
  await el("[name=password]").fill(pass);
  await click("Sign in");
  await el(".app").waitFor();
  return { p, el, click, post };
}
try {
  if (!process.argv.includes("work")) {
    const { p, el, click, post } = await login("Admin", "admin");
    await click("Teams");
    await el("main .card").filter({ hasText: "Applied AI" }).first().click();
    await el("dialog .tabs").getByText("Performance", { exact: true }).click();
    const totals = await el("dialog tbody tr")
      .first()
      .locator("td")
      .allTextContents();
    assert.equal(totals[0], "Applied AI");
    assert(Number(totals[1]) + Number(totals[2]) >= 3);
    await el("dialog .tabs").getByText("Tasks", { exact: true }).click();
    await el("dialog .titleLink").first().click();
    await el("dialog .pad").waitFor();
    console.log("Admin summary", await el("dialog .pad").innerText());
    await click("Close");
    await click("Members");
    await el("main h1").getByText("Members", { exact: true }).waitFor();
    await click("Add member");
    for (const [name, v] of Object.entries({
      name: code,
      username: code,
      employeeId: code,
      email: code + "@example.test",
      designation: "QA engineer",
      password: pass,
    }))
      await el("dialog [name=" + name + "]").fill(v);
    await el("[name=teamId]").selectOption({ label: "Applied Ai" });
    const u = await post("Save changes", "/api/users");
    await el(".filters input").fill(code);
    await el(".who").first().waitFor();
    await el("main tr")
      .filter({ hasText: code })
      .getByText("Edit", { exact: true })
      .click();
    await el("[name=designation]").fill("Test engineer");
    await post("Save changes", "/users/" + u.id);
    await click("Credentials");
    await el("main h1").getByText("Credentials", { exact: true }).waitFor();
    await el(".filters input").fill(code);
    await el("main tr")
      .filter({ hasText: code })
      .getByText("Manage", { exact: true })
      .click();
    await post(
      "Generate temporary password",
      "/users/" + u.id + "/reset-password",
    );
    await el("dialog code").waitFor();
    await click("Close");
    await el("main tr")
      .filter({ hasText: code })
      .getByText("Manage", { exact: true })
      .click();
    await post("Deactivate login", "/users/" + u.id);
    console.log("Member creation, edit, password reset, deactivate OK");
    await click("Members");
    await el("main h1").getByText("Members", { exact: true }).waitFor();
    await el(".filters input").fill("Kavin Anand");
    await el("main tr")
      .filter({ hasText: "Kavin Anand" })
      .getByText("Workspace", { exact: true })
      .click();
    await el("dialog .preview").waitFor();
    await click("Close");
    await click("Certificates");
    await click("Details");
    const op = await el("dialog footer")
      .getByRole("button", { name: /Revoke|Restore/ })
      .innerText();
    await click(op);
    await el("dialog").waitFor({ state: "hidden" });
    console.log("Read-only draft and certificate status OK");
    await click("Roles & permissions");
    const setWork = async (enabled) => {
      await el("main tr")
        .filter({ hasText: "Worker" })
        .getByText("Manage", { exact: true })
        .click();
      await el("dialog [name=perm_work]").setChecked(enabled);
      const res = p.waitForResponse(
        (r) =>
          r.url().includes("/api/roles/") && r.request().method() === "PATCH",
      );
      await click("Save changes");
      assert((await res).ok());
      await el("dialog").waitFor({ state: "hidden" });
      await p.reload();
      await el("main h1").getByText("Roles & permissions").waitFor();
    };
    await setWork(false);
    try {
      const limited = await login("Worker", "worker");
      assert.equal(
        await limited.p
          .getByRole("button", { name: "Workspace", exact: true })
          .count(),
        0,
      );
      await limited.click("My tasks");
      await limited.el("main h1").getByText("My tasks").waitFor();
      await limited
        .el("main tr")
        .filter({ hasText: "Compare inference latency" })
        .getByText("Open", { exact: true })
        .click();
      await limited.el("dialog textarea").waitFor();
      assert.equal(
        await limited.el("dialog").getByText("Open workspace").count(),
        0,
      );
      await limited.p.close();
      console.log(
        "Disabled work permission hides editor and keeps task details available",
      );
    } finally {
      await setWork(true);
    }
    await p.close();
  }
  if (!process.argv.includes("admin")) {
    const w = await login("Worker", "worker");
    await w.click("Profile");
    const upload = async (selector) => {
      const res = w.p.waitForResponse(
        (r) =>
          r.url().endsWith("/api/files") && r.request().method() === "POST",
      );
      await w
        .el(selector)
        .setInputFiles("frontend/main/public/logo-square.jpg");
      assert((await res).ok());
    };
    await upload("main input[type=file]");
    await w.el("main img.avatar").waitFor();
    await w.click("My tasks");
    await w.el("main h1").getByText("My tasks", { exact: true }).waitFor();
    const row = w
      .el("main tr")
      .filter({ hasText: "Compare inference latency" });
    await row.getByText("Open", { exact: true }).click();
    await w.el(".monaco-editor").first().waitFor();
    await w.el("[aria-label=Language]").selectOption("javascript");
    await w.el(".monaco-editor .view-lines").first().click();
    await w.p.keyboard.press("End");
    await w.p.keyboard.type("// " + code);
    await w.post("Save", "/document");
    console.log("Photo upload and code editor OK");
    await w.click("My tasks");
    await w.el("main h1").getByText("My tasks", { exact: true }).waitFor();
    const task = w
      .el("main tr")
      .filter({ hasText: "QA task leader" })
      .filter({ hasText: "Assigned" })
      .locator(".titleLink")
      .last();
    const title = (await task.innerText()).split("\n")[0];
    await task.click();
    await w.el("dialog textarea").fill("QA comment " + code);
    await w.post("Comment", "/comments");
    await w.el("dialog").getByText("Saved", { exact: true }).waitFor();
    await w
      .el("dialog button")
      .filter({ hasText: /Start task|Open workspace/ })
      .click();
    await w.el(".ProseMirror").fill("QA draft " + code);
    await w.post("Save", "/document");
    await upload("main input[type=file]");
    const download = w.p.waitForEvent("download");
    await w.el("a").filter({ hasText: "logo-square.jpg" }).first().click();
    assert.equal((await download).suggestedFilename(), "logo-square.jpg");
    await w.el("main input[type=number]").fill("65");
    await w.post(
      "Update progress",
      new URL(w.p.url()).pathname.replace("/workspace/", "/tasks/"),
    );
    console.log("Comment, task document, file upload/download, progress OK");
    const l = await login("Team Leader", "leader");
    for (const approval of ["Request revision", "Approve"]) {
      await w
        .el('[placeholder="Submission summary"]')
        .fill("Submission " + code);
      await w.post("Submit work", "/submit");
      await w.el("main .titleLink").first().waitFor();
      await l.click("Reviews");
      await l.el("main h1").getByText("Reviews", { exact: true }).waitFor();
      await l.el("main .titleLink").filter({ hasText: title }).click();
      await l.click("View submission");
      await l.el("dialog").getByText("Showing snapshot above").waitFor();
      await l.el("dialog textarea").fill("Feedback " + code);
      await l.post(approval, "/review");
      await l.el("dialog").getByText("Saved", { exact: true }).waitFor();
      await l.click("Close");
      console.log(approval, "OK");
      if (approval === "Request revision") {
        await w
          .el("tr")
          .filter({ hasText: title })
          .getByText("Revision Required", { exact: true })
          .waitFor();
        await w
          .el("tr")
          .filter({ hasText: title })
          .getByText("Open", { exact: true })
          .click();
        await w.el(".ProseMirror").fill("Updated " + code);
      }
    }
    await w
      .el("tr")
      .filter({ hasText: title })
      .getByText("Completed", { exact: true })
      .waitFor();
    console.log("Worker received approved status OK");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
