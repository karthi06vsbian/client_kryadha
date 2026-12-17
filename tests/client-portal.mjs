import { chromium } from "playwright";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
const url = "http://localhost:3103",
  api =
    process.env.QA_SAME_ORIGIN === "1"
      ? url + "/api"
      : "http://localhost:4103/api";
assert(new URL(process.env.DATABASE_URL).pathname.endsWith("_qa"));
const browser = await chromium.launch({ channel: "chrome" });
const key = "QA" + Date.now(),
  pass = randomBytes(12).toString("hex");
const err = [];
const page = async () => {
  const p = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  p.setDefaultTimeout(23000);
  p.on("pageerror", (e) => {
    err.push(e.message);
    console.error(e.message);
  });
  p.on("response", (r) => {
    if (r.status() >= 400 && !/auth\/(me|refresh)|client\/me/.test(r.url()))
      console.log(r.status(), r.url());
  });
  return p;
};
const btn = (p, name) => p.getByRole("button", { name, exact: true }).first();
const link = (p, name) =>
  p.getByRole("link", { name, exact: true }).first().click();
const click = (p, name) => btn(p, name).click();
const has = (p, text) => p.getByText(text, { exact: true }).first().waitFor();
const fill = (p, name, val) => p.locator("[name=" + name + "]").fill(val);
const write = async (p, name, part) => {
  const wait = p.waitForResponse(
    (r) =>
      r.url().includes(part) &&
      ["POST", "PATCH"].includes(r.request().method()),
  );
  await click(p, name);
  const res = await wait;
  assert(
    res.ok(),
    part + " " + res.status() + " " + (res.ok() ? "" : await res.text()),
  );
  return res.json();
};
const a = await page(),
  c = await page();
try {
  await a.goto(url + "/admin", {
    waitUntil: "domcontentloaded",
    timeout: 120000,
  });
  await click(a, "Internal Portal");
  await click(a, "Admin");
  await fill(a, "login", "admin");
  await fill(a, "password", process.env.SEED_PASSWORD);
  await click(a, "Sign in");
  await click(a, "Clients");
  await has(a, "Client access");
  async function add(login, project) {
    await click(a, "Add client");
    await fill(a, "name", "QA Tester");
    await fill(a, "company", "QA Labs");
    await fill(a, "login", login);
    await fill(a, "password", pass);
    await a
      .locator("dialog label")
      .filter({ hasText: project })
      .locator("input")
      .check();
    const client = await write(a, "Create client", "/api/clients");
    await a.locator("dialog").waitFor({ state: "hidden" });
    await has(a, "QA Tester · " + login);
    return client;
  }
  const other = await add(key + "B", "Lab console");
  const otherAccess = (
    await (
      await a.request.get(api + "/clients/" + other.id + "/projects")
    ).json()
  )[0].accessId;
  const client = await add(key, "Vision benchmark");
  await has(a, "Compare inference latency");
  console.log("Admin created two accounts and assigned different projects");
  await c.goto(url + "/admin", { waitUntil: "domcontentloaded" });
  await link(c, "Client Portal");
  await has(c, "Client Portal Sign In");
  await c.screenshot({ path: ".local/client-login.png" });
  await c.getByLabel("Client ID").fill(key);
  await c.getByLabel("Password").fill(pass);
  await click(c, "Sign In");
  await has(c, "Welcome, QA Tester");
  assert.equal(await c.getByText("Lab console").count(), 0);
  assert.equal((await c.request.get(api + "/clients")).status(), 401);
  assert.equal(
    (
      await c.request.post(api + "/client/access/" + otherAccess + "/posts", {
        headers: { origin: url },
        data: { kind: "MESSAGE", body: "Isolated QA check" },
      })
    ).status(),
    404,
  );
  await link(c, "Projects");
  await has(c, "Vision benchmark");
  await c.getByText("Vision benchmark", { exact: true }).click();
  await has(c, "Compare inference latency");
  await c.reload({ waitUntil: "domcontentloaded" });
  await has(c, "Compare inference latency");
  await link(c, "Team");
  await has(c, "Kavin Anand");
  await has(c, "Applied AI");
  await c.screenshot({ path: ".local/client-team.png" });
  console.log(
    "Client login, project isolation, work status, deep links and team OK",
  );
  await link(c, "Meetings");
  await fill(c, "title", "Review " + key);
  await fill(c, "purpose", "Project handover");
  await fill(c, "start", "2030-12-17T12:00");
  await fill(c, "end", "2030-12-17T12:30");
  await write(c, "Request meeting", "/meetings");
  await has(c, "REQUESTED");
  await a.reload({ waitUntil: "domcontentloaded" });
  await a.locator("select").first().selectOption(String(client.id));
  await a
    .locator(".tabs")
    .getByRole("button", { name: "Meetings", exact: true })
    .click();
  await has(a, "Review " + key);
  await a
    .locator(".cx-box")
    .filter({ hasText: "Review " + key })
    .locator("input[name=link]")
    .fill("https://meet.google.com/abc-defg-hij");
  await write(a, "Confirm meeting", "/meetings/");
  await c.reload({ waitUntil: "domcontentloaded" });
  await has(c, "CONFIRMED");
  assert.equal(
    await c.getByRole("link", { name: /Join meeting/ }).getAttribute("href"),
    "https://meet.google.com/abc-defg-hij",
  );
  console.log("Meeting request, admin confirmation and join link OK");
  await click(a, "Work status");
  await fill(a, "body", "Update " + key);
  await write(a, "Publish update", "/posts");
  await c.reload({ waitUntil: "domcontentloaded" });
  await link(c, "Work status");
  await has(c, "Update " + key);
  await link(c, "Messages");
  await fill(c, "body", "Message " + key);
  await write(c, "Send", "/posts");
  await link(c, "Documents");
  await fill(c, "body", "Sample file");
  await c
    .locator("input[type=file]")
    .setInputFiles("frontend/main/public/logo-square.jpg");
  await write(c, "Share document", "/posts");
  await a.reload({ waitUntil: "domcontentloaded" });
  await a.locator("select").first().selectOption(String(client.id));
  await click(a, "Messages");
  await has(a, "Message " + key);
  await click(a, "Documents");
  await has(a, "Sample file");
  const href = await a
    .getByRole("link", { name: /Download logo/ })
    .getAttribute("href");
  assert(href);
  const doc = new URL(href, url).href;
  assert.equal((await a.request.get(doc)).status(), 200);
  console.log(
    "Project update, messages and authenticated document download OK",
  );
  await c.setViewportSize({ width: 375, height: 812 });
  await click(c, "Menu");
  await link(c, "Meetings");
  await has(c, "CONFIRMED");
  await c.screenshot({ path: ".local/client-mobile.png", fullPage: true });
  assert(
    await c.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await a.screenshot({ path: ".local/client-admin.png" });
  await click(a, "Edit access & password");
  const replacement = randomBytes(12).toString("hex");
  await a.locator("dialog [name=password]").fill(replacement);
  await a
    .locator("dialog label")
    .filter({ hasText: "Lab console" })
    .locator("input")
    .check();
  await a
    .locator("dialog label")
    .filter({ hasText: "Vision benchmark" })
    .locator("input")
    .uncheck();
  await write(a, "Save access", "/api/clients/");
  assert.equal((await c.request.get(api + "/client/projects")).status(), 401);
  await c.reload({ waitUntil: "domcontentloaded" });
  await has(c, "Client Portal Sign In");
  await c.getByLabel("Client ID").fill(key);
  await c.getByLabel("Password").fill(replacement);
  await click(c, "Sign In");
  await has(c, "Lab console");
  const oldFile = doc.replace("/api/clients/", "/api/client/");
  assert.equal((await c.request.get(oldFile)).status(), 404);
  console.log("Password reset, reassignment and old file access revocation OK");
  await click(a, "Edit access & password");
  await a.locator("dialog [name=active]").uncheck();
  await write(a, "Save access", "/api/clients/");
  assert.equal((await c.request.get(api + "/client/projects")).status(), 401);
  await c.reload({ waitUntil: "domcontentloaded" });
  await has(c, "Client Portal Sign In");
  assert.deepEqual(err, []);
  console.log("Mobile layout, account disable and session revocation OK");
} catch (e) {
  for (const [name, p] of [
    ["admin", a],
    ["client", c],
  ]) {
    console.log(
      name,
      p.url(),
      (await p.locator("body").innerText()).slice(-500),
    );
    await p.screenshot({ path: ".local/" + name + "-failure.png" });
  }
  throw e;
} finally {
  await browser.close();
}
