import { chromium } from "playwright";
import assert from "node:assert/strict";

const password = process.env.SEED_PASSWORD;
assert(password, "Set SEED_PASSWORD for local demo accounts");
const browser = await chromium.launch({ channel: "chrome" });
const base =
  process.env.QA_SAME_ORIGIN === "1"
    ? "http://localhost:3103"
    : "http://localhost:3101";
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(18000);
  page.on("pageerror", (e) => console.error(e.message));
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.locator("#root h1").first().waitFor();
  console.log("Main site loaded");
  const authRequests = [];
  const trackAuth = (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/auth/"))
      authRequests.push(request.url());
  };
  page.on("request", trackAuth);
  const entry = await page.goto(base + "/admin", {
    waitUntil: "domcontentloaded",
  });
  const html = await entry.text();
  await page.getByRole("link", { name: "Client Portal", exact: true }).click();
  page.off("request", trackAuth);
  if (process.env.QA_SAME_ORIGIN === "1") {
    assert.match(html, /class="portal-entry"/);
    assert.deepEqual(authRequests, []);
  }
  await page.getByText("Client Portal Sign In").waitFor();
  assert.equal(new URL(page.url()).pathname, "/client/login");
  await page.getByRole("link", { name: /Team access/ }).click();
  await button("Internal Portal").waitFor();
  console.log("Client Portal entry and return to Team access OK");
  for (const [role, login, path] of [
    ["Admin", "KR-1001", "admin"],
    ["Founder", "founder", "founder"],
    ["Chief", "chief", "chief"],
    ["Team Leader", "leader", "leader"],
    ["Worker", "worker", "workspace"],
  ]) {
    await page.setViewportSize(
      role === "Worker"
        ? { width: 375, height: 812 }
        : { width: 1350, height: 850 },
    );
    await page.goto(base + "/admin", { waitUntil: "domcontentloaded" });
    await button("Internal Portal").click();
    if (role === "Admin") {
      await button("Worker").click();
      await page.locator("[name=login]").fill(login);
      await page.locator("[name=password]").fill(password);
      await button("Sign in").click();
      await page.getByText("Check your role, ID and password.").waitFor();
      assert.equal(
        (await page.context().cookies()).some((c) => c.name === "rd_access"),
        false,
      );
      console.log("Wrong role blocked");
      await button("Change role").click();
    }
    await button(role).click();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.locator("[name=login]").fill(login);
    if (role === "Admin") {
      await page.locator("[name=password]").fill(password + "-invalid");
      await button("Sign in").click();
      await page
        .getByText("Invalid credentials or account unavailable")
        .waitFor();
      assert.equal(
        (await page.context().cookies()).some((c) => c.name === "rd_access"),
        false,
      );
      console.log("Wrong password blocked");
    }
    await page.locator("[name=password]").fill(password);
    await button("Sign in").click();
    await page.locator(".app").waitFor();
    assert.equal(new URL(page.url()).pathname, "/" + path);
    console.log(role, "dashboard OK");
    if (role === "Admin") {
      await button("Clients").click();
      await page.getByText("Client access", { exact: true }).waitFor();
      await button("Add client").click();
      await page.locator("dialog [name=login]").waitFor();
      await button("Close").click();
      console.log("Admin client management OK");
      const privateRequests = [];
      const checkTask = (req) => {
        if (/\/api\/tasks\/\d+$/.test(req.url()))
          privateRequests.push(req.url());
      };
      page.on("request", checkTask);
      await button("Teams").click();
      await page
        .locator("main .card")
        .filter({ hasText: "Applied AI" })
        .first()
        .click();
      await page
        .locator("dialog .tabs")
        .getByText("Performance", { exact: true })
        .click();
      const totals = await page
        .locator("dialog tbody tr")
        .first()
        .locator("td")
        .allTextContents();
      assert.equal(totals[0], "Applied AI");
      assert(Number(totals[1]) + Number(totals[2]) > 0);
      await page
        .locator("dialog .tabs")
        .getByText("Tasks", { exact: true })
        .click();
      await page.locator("dialog .titleLink").first().click();
      await page
        .locator("dialog")
        .getByText("Task summary", { exact: true })
        .waitFor();
      await button("Close").click();
      page.off("request", checkTask);
      assert.deepEqual(privateRequests, []);
      console.log("Admin team totals and task summary OK");
    }
    await page.setViewportSize({ width: 1350, height: 850 });
    await button("Sign out").first().click();
    await button("Sign out").last().click();
    await button("Internal Portal").waitFor();
    assert.equal(
      (await page.context().cookies()).some((c) =>
        ["rd_access", "rd_refresh"].includes(c.name),
      ),
      false,
    );
    await page.goto(base + "/" + path, { waitUntil: "domcontentloaded" });
    await button("Internal Portal").waitFor();
    assert.equal(await page.locator(".app").count(), 0);
    console.log(role, "logout and direct URL protection OK");
  }
} finally {
  await browser.close();
}
