// Run only with an isolated seeded QA database and QA servers on 3103/4103.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const pass = process.env.SEED_PASSWORD;
assert(pass && new URL(process.env.DATABASE_URL).pathname.endsWith("_qa"));
const browser = await chromium.launch({ channel: "chrome" });
const issues = [];
const runId = Date.now();
const roles = [
  ["Admin", "admin"],
  ["Founder", "founder"],
  ["Chief", "chief"],
  ["Team Leader", "leader"],
  ["Worker", "worker"],
];
for (const [role, user] of roles) {
  if (process.argv.length > 2 && !process.argv.includes(user)) continue;
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.setDefaultTimeout(15000);
  const el = (s) => page.locator(s);
  const btn = (name) => page.getByRole("button", { name, exact: true }).first();
  const click = (name) => btn(name).click();
  const fill = (key, v) => el("dialog [name=" + key + "]").fill(v);
  const select = (key, v) =>
    el("dialog select[name=" + key + "]").selectOption(v);
  const fail = (m) => {
    issues.push([user, m]);
    console.error(user, m);
  };
  page.on("pageerror", (e) => fail(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400 && !/auth\/(me|refresh)/.test(r.url()))
      fail(r.status() + " " + r.url());
  });
  const save = async (name = "Save changes") => {
    const response = page.waitForResponse(
      (r) =>
        r.url().includes("/api/") &&
        ["POST", "PUT", "PATCH"].includes(r.request().method()) &&
        !r.url().includes("/auth/"),
    );
    await click(name);
    const res = await response;
    assert(res.ok(), res.url() + " " + res.status());
    await el("dialog").waitFor({ state: "hidden" });
  };
  const close = async () => {
    await click("Close");
    await el("dialog").waitFor({ state: "hidden" });
  };
  const tabs = async (selector) => {
    for (const t of await el(selector + " .tabs button").all()) await t.click();
  };
  try {
    await page.goto("http://localhost:3103/admin", {
      timeout: 120000,
      waitUntil: "domcontentloaded",
    });
    await btn("Internal Portal").waitFor({ timeout: 60000 });
    await click("Internal Portal");
    await click(role);
    await el("[name=login]").fill(user);
    await el("[name=password]").fill(pass);
    const state = page.waitForResponse(
      (r) =>
        r.url() === "http://localhost:4103/api/state" && r.status() === 200,
      { timeout: 45000 },
    );
    await click("Sign in");
    const data = await (await state).json();
    await el(".app").waitFor();
    const menus = await el(".rail nav button").allTextContents();
    console.log(user, menus.join(", "));
    await el(".search input").fill(data.me.name);
    await el(".results button").first().click();
    await close();
    for (const item of [...menus, "Notifications", "Profile"]) {
      try {
        await click(item);
        await page
          .getByText(item, { exact: true })
          .and(el(".crumb b"))
          .waitFor();
        await el("main h1").first().waitFor();
        if (["Members", "Organization", "Credentials"].includes(item)) {
          const search = el(".filters input");
          await search.fill("NO-RESULT-" + runId);
          await el(".filters small")
            .getByText("0 members", { exact: true })
            .waitFor();
          await search.clear();
          await tabs("main");
          if (item === "Members") {
            await click("Add member");
            await close();
          }
        }
        if (["Teams", "My teams", "Projects"].includes(item)) {
          await el("main .card").first().click();
          await el("dialog .tabs").waitFor();
          await tabs("dialog");
          await close();
          if (item === "Projects" && user === "founder") {
            await click("New project");
            await fill("name", "QA Project " + runId);
            await fill("code", "QA" + runId);
            await select("chiefId", { label: "Meera Rao" });
            await select("leadId", { label: "Nila Das" });
            await el("dialog label")
              .filter({ hasText: "Applied AI" })
              .locator("input")
              .check();
            await fill("deadline", "2031-01-01");
            await save();
            await el("main")
              .getByText("QA Project " + runId)
              .waitFor();
          }
        }
        if (item === "Roles & permissions") {
          await click("Manage");
          await close();
        }
        if (item === "System settings") {
          await click("Edit organization");
          await save();
        }
        if (item === "Tasks" || item === "My tasks") {
          await el("main .titleLink").first().click();
          await el("dialog textarea").first().waitFor();
          await close();
          if (["leader", "chief", "founder"].includes(user)) {
            await click("New task");
            await fill("title", "QA task " + user + " " + runId);
            await select("projectId", { label: "Vision Benchmark" });
            await select("teamId", { label: "Applied Ai" });
            await select("assigneeId", { label: "Kavin Anand" });
            await fill(
              "deadline",
              new Date(Date.now() + 86400000).toISOString().slice(0, 10),
            );
            await save();
          }
        }
        if (item === "Schedule") {
          await save("Save schedule");
        }
        if (item === "Workspace") {
          const editor = el(".manuscript .ProseMirror").first();
          await editor.fill("QA document " + runId);
          await click("Save");
          await el(".manuscript [role=status]")
            .getByText("Saved", { exact: true })
            .waitFor();
          const download = page.waitForEvent("download");
          await click("Download Word");
          assert((await download).suggestedFilename().endsWith(".docx"));
        }
        if (
          ["chief", "founder"].includes(user) &&
          ["Performance", "Certificates"].includes(item)
        ) {
          await click(
            item === "Performance" ? "Give recognition" : "Issue certificate",
          );
          await select("employeeId", { label: "Kavin Anand" });
          await fill("reason", "QA recognition");
          if (item === "Certificates") await fill("award", "QA award");
          await save();
        }
        if (item === "Notifications") await save("Mark all read");
        if (item === "Profile") {
          await click("Preferences");
          await select("theme", "light");
          await save();
          await el("html[data-theme=light]").waitFor();
          await click("Change password");
          await close();
        }
        console.log(user, item, "OK");
      } catch (e) {
        fail(item + " " + e.message.slice(0, 300));
        await page.keyboard.press("Escape");
      }
    }
  } catch (e) {
    fail(e.message.slice(0, 350));
  } finally {
    await page.close();
  }
}
await browser.close();
console.log("Issues", issues.length);
if (issues.length) process.exitCode = 1;
