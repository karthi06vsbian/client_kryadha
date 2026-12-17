import { chromium } from "playwright";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
assert(new URL(process.env.DATABASE_URL).pathname.endsWith("_qa"));
const url = "http://localhost:3101",
  qa = "http://localhost:4103",
  password = process.env.SEED_PASSWORD;
const b = await chromium.launch({ channel: "chrome" });
const key = "QA" + Date.now(),
  pass = randomBytes(15).toString("hex");
async function page() {
  const p = await b.newPage({
    serviceWorkers: "block",
    viewport: { width: 1360, height: 860 },
  });
  p.setDefaultTimeout(18000);
  await p.route("http://localhost:4101/**", (r) =>
    r.continue({ url: r.request().url().replace("http://localhost:4101", qa) }),
  );
  p.on("pageerror", (e) => console.log(e.message.slice(0, 95)));
  return p;
}
const click = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();
const fill = (p, n, v) =>
  p
    .locator("[name=" + n + "]")
    .first()
    .fill(v);
async function staff(login, role) {
  const p = await page();
  await p.goto(url + "/admin", { waitUntil: "domcontentloaded" });
  await click(p, "Internal Portal");
  await click(p, role);
  await fill(p, "login", login);
  await fill(p, "password", password);
  await click(p, "Sign in");
  await p.locator("nav").getByText("Meetings", { exact: true }).waitFor();
  return p;
}
try {
  const a = await staff("admin", "Admin");
  await click(a, "Clients");
  await click(a, "Add client");
  for (const [n, v] of Object.entries({
    login: key,
    password: pass,
    company: "QA",
    name: "Test client",
  }))
    await fill(a, n, v);
  await a
    .locator("dialog label")
    .filter({ hasText: "Vision benchmark" })
    .locator("input")
    .check();
  await click(a, "Create client");
  await a.locator("dialog").waitFor({ state: "hidden" });
  await a
    .locator("section")
    .getByRole("button", { name: "Meetings", exact: true })
    .click();
  await fill(a, "title", key);
  await fill(a, "start", "2030-12-17T12:00");
  await fill(a, "end", "2030-12-17T13:00");
  const saved = a.waitForResponse(
    (r) => r.url().endsWith("/meetings") && r.request().method() === "POST",
  );
  await click(a, "Schedule meeting");
  const meeting = await (await saved).json();
  assert.match(meeting.link, /^https:\/\/meet\.jit\.si\/Kryadha[a-f0-9]{40}$/);
  console.log("Admin scheduled a unique room");
  const c = await page();
  await c.goto(url + "/client/login", { waitUntil: "domcontentloaded" });
  await c.getByLabel("Client ID").fill(key);
  await c.getByLabel("Password").fill(pass);
  await click(c, "Sign In");
  await c.getByRole("link", { name: "Meetings", exact: true }).click();
  const w = await staff("worker", "Worker");
  await click(w, "Meetings");
  const outsider = await staff("worker2", "Worker");
  const other = await outsider.request.get(qa + "/api/meetings");
  assert(other.ok());
  assert(!(await other.json()).some((m) => m.id === meeting.id));
  console.log("Other project worker excluded");
  for (const p of [a, c, w]) {
    const box = p.locator(".cx-box").filter({ hasText: key });
    await box.getByRole("button", { name: "Join meeting" }).click();
    const iframe = box.locator("iframe");
    assert.equal(
      (await iframe.getAttribute("src")).split("#")[0],
      meeting.link,
    );
    await iframe.waitFor();
  }
  console.log("Admin, client and worker opened the same embedded room");
  for (const p of [a, c, w]) {
    const f = p.frameLocator('dialog[open] iframe[title="Jitsi Meet"]').first();
    await f.locator("body").waitFor({ timeout: 30000 });
    await f
      .getByText("Join meeting", { exact: true })
      .first()
      .waitFor({ timeout: 45000 });
    const body = await f.locator("body").innerText();
    assert(body.includes("Join meeting"));
    if (p === a) {
      await f.getByRole("textbox").first().fill("QA Host");
      const join = f.getByTestId("prejoin.joinMeeting");
      for (let i = 0; i < 16; i++) {
        const skip = f
          .getByText(/continue without (microphone|camera)/i)
          .first();
        if (await skip.isVisible()) await skip.click({ timeout: 3000 });
        else if ((await join.isVisible()) && (await join.isEnabled()))
          await join.click({ timeout: 1200 }).catch(() => {});
        if (
          await f
            .getByText(/moderator|I am the host|log in|sign in/i)
            .first()
            .isVisible()
        )
          break;
        await p.waitForTimeout(600);
      }
      await p.screenshot({ path: ".local/jitsi-host.png" });
      await f
        .getByText(/moderator|I am the host|log in|sign in/i)
        .first()
        .waitFor({ timeout: 15000 });
      console.log(
        "Host prompt:",
        (await f.locator("body").innerText()).slice(-280),
      );
    }
    await p.screenshot({
      path:
        ".local/meet-" +
        (p === a ? "admin" : p === c ? "client" : "worker") +
        ".png",
    });
    await click(p, "Leave meeting");
  }
  await click(a, "Mark completed");
  await a.getByText("COMPLETED", { exact: true }).waitFor();
  assert(
    !(await (await w.request.get(qa + "/api/meetings")).json()).some(
      (m) => m.id === meeting.id,
    ),
  );
  console.log("Leave and completion verified");
  await fill(c, "title", "Requested " + key);
  await fill(c, "start", "2030-12-18T12:00");
  await fill(c, "end", "2030-12-18T13:00");
  await click(c, "Request meeting");
  await c.getByText("REQUESTED", { exact: true }).waitFor();
  const ap = qa + "/api/clients/access/" + meeting.accessId + "/meetings/";
  const info = await (await c.request.get(qa + "/api/client/projects")).json();
  const m = info[0].meetings.find((item) => item.status === "REQUESTED");
  assert.equal(m.link, "");
  assert(
    !(await (await w.request.get(qa + "/api/meetings")).json()).some(
      (x) => x.id === m.id,
    ),
  );
  const update = async (data) => {
    const r = await a.request.patch(ap + m.id, {
      headers: { Origin: url },
      data,
    });
    assert(r.ok());
    return r.json();
  };
  const approved = await update({ status: "CONFIRMED", link: "" });
  assert(approved.link.startsWith("https://meet.jit.si/Kryadha"));
  assert.notEqual(approved.link, meeting.link);
  const external = "https://meet.google.com/abc-defg-hij";
  assert.equal(
    (await update({ status: "CONFIRMED", link: external })).link,
    external,
  );
  await update({ status: "CANCELLED" });
  assert(
    !(await (await w.request.get(qa + "/api/meetings")).json()).some(
      (x) => x.id === m.id,
    ),
  );
  console.log(
    "Client request, approval, unique room, external link and cancellation verified",
  );
} finally {
  await b.close();
}
