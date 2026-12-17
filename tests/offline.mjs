import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chrome" });
const base = "http://localhost:3101";
const offline = "Connection lost";
const waitForWorker = async (page) => {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const files = await page.evaluate(async () => {
    const keys = (await caches.keys()).filter((k) =>
      k.startsWith("kryadha-connection-"),
    );
    const cache = await caches.open(keys[0]);
    return (await cache.keys()).map((r) => new URL(r.url).pathname);
  });
  assert.deepEqual(files, ["/offline.html"]);
};
const frame = (p) => p.frameLocator('iframe[title="Connection lost"]').first();
const visible = (p) =>
  frame(p).getByRole("heading", { name: offline }).waitFor();
const restored = (p) =>
  p.locator('iframe[title="Connection lost"]').waitFor({ state: "detached" });
const stub = createServer(async (req, res) => {
  if (["/offline.html", "/sw.js", "/connection.js"].includes(req.url)) {
    res.setHeader(
      "Content-Type",
      req.url.endsWith(".js") ? "text/javascript" : "text/html",
    );
    res.end(await readFile("frontend/internal/public" + req.url));
  } else if (req.url === "/outage" && down) {
    res.writeHead(503);
    res.end("Service unavailable");
  } else {
    res.setHeader("Content-Type", "text/html");
    res.end('<script src="/connection.js"></script><h1>Available</h1>');
  }
});
let down = true;
try {
  for (const [route, selector] of [
    ["/", "#root h1"],
    ["/admin", ".portal-entry"],
    ["/client", '[aria-label="Client ID"]'],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(25000);
    page.on("pageerror", (e) => console.error(e.stack?.slice(0, 260)));
    await page.goto(base + route, { waitUntil: "domcontentloaded" });
    await page.locator(selector).first().waitFor();
    await waitForWorker(page);
    if (route === "/")
      await page.locator("footer").first().waitFor({ state: "attached" });
    const start = page.url();
    if (route === "/client") await page.getByLabel("Client ID").fill("unsent");
    await ctx.setOffline(true);
    await visible(page);
    await frame(page)
      .getByRole("button", { name: "Try again", exact: true })
      .click();
    await visible(page);
    if (route === "/admin")
      await page.screenshot({ path: ".local/offline-mobile.png" });
    await ctx.setOffline(false);
    await restored(page);
    if (route === "/client")
      assert.equal(await page.getByLabel("Client ID").inputValue(), "unsent");
    await page.locator(selector).first().waitFor();
    assert.equal(page.url(), start);
    console.log(route, "live offline + reconnect OK");
    await ctx.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("h1").getByText(offline, { exact: true }).waitFor();
    await ctx.setOffline(false);
    await page.locator(selector).first().waitFor();
    assert.equal(page.url(), start);
    console.log(route, "offline navigation + automatic recovery OK");
    await ctx.close();
  }
  for (const [route, api, selector] of [
    ["/admin", "auth/me", ".portal-entry"],
    ["/client/login", "client/me", '[aria-label="Client ID"]'],
  ]) {
    const p = await browser.newPage();
    const end = "http://localhost:4101/api/" + api;
    await p.route(end, (r) =>
      r.fulfill({
        status: 503,
        headers: {
          "Access-Control-Allow-Origin": base,
          "Access-Control-Allow-Credentials": "true",
        },
        json: { error: "Maintenance" },
      }),
    );
    await p.goto(base + route, { waitUntil: "domcontentloaded" });
    await visible(p);
    await p.unroute(end);
    await frame(p)
      .getByRole("button", { name: "Try again", exact: true })
      .click();
    await restored(p);
    await p.locator(selector).first().waitFor();
    console.log(route, "API failure and retry OK");
    await p.close();
  }
  await new Promise((resolve) => stub.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + stub.address().port;
  const p = await browser.newPage();
  await p.goto(origin);
  await waitForWorker(p);
  await p.evaluate(() =>
    setTimeout(() => {
      throw new Error("Simulated app failure");
    }, 0),
  );
  await visible(p);
  await frame(p)
    .getByRole("button", { name: "Try again", exact: true })
    .click();
  await restored(p);
  await p.getByRole("heading", { name: "Available" }).waitFor();
  console.log("Runtime failure + retry OK");
  await p.goto(origin + "/outage#section");
  await p.getByRole("heading", { name: offline }).waitFor();
  down = false;
  await p.getByRole("button", { name: "Try again", exact: true }).click();
  await p.getByRole("heading", { name: "Available" }).waitFor();
  assert.equal(p.url(), origin + "/outage#section");
  console.log("HTTP 503 navigation + retry OK");
} finally {
  stub.close();
  await browser.close();
}
