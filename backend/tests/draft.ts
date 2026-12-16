import "dotenv/config";
import { test } from "node:test";
import assert from "node:assert/strict";
import { io } from "socket.io-client";
import { once } from "node:events";
const origin = process.env.FRONTEND_URL!,
  host = "http://127.0.0.1:" + process.env.PORT;
async function login(login: string) {
  const password = process.env.SEED_PASSWORD;
  assert.ok(password && process.env.NODE_ENV !== "production");
  const r = await fetch(host + "/api/auth/login", {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify({ login, password }),
  });
  assert.equal(r.status, 200);
  const cookie = r.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
  return {
    cookie,
    call: (route: string, body?: object, method = body ? "PUT" : "GET") =>
      fetch(host + "/api" + route, {
        method,
        headers: { origin, cookie, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
  };
}
test("workspace saves, read-only admin updates, isolation, conflicts and Word export", async () => {
  const [admin, worker, other] = await Promise.all(
    ["admin", "worker", "worker2"].map(login),
  );
  const uid = (await (await worker.call("/state")).json()).me.id;
  const path = "/drafts/" + uid;
  const socket = io(host, {
    transports: ["websocket"],
    extraHeaders: { origin, cookie: admin.cookie },
    reconnection: false,
  });
  try {
    await once(socket, "connect", { signal: AbortSignal.timeout(5000) });
    const original = await (await worker.call(path)).json();
    const body = {
      revision: original.revision,
      content:
        "<p><strong>Workspace verification</strong></p><script>bad()</script>",
    };
    const event = once(socket, "draft-changed", {
      signal: AbortSignal.timeout(5000),
    });
    const write = await worker.call(path, body);
    assert.equal(write.status, 200);
    assert.equal((await event)[0], uid);
    const saved = await (await admin.call(path + "?open=1")).json();
    assert.equal(
      saved.content,
      "<p><strong>Workspace verification</strong></p>",
    );
    assert.equal((await write.json()).bytes, Buffer.byteLength(saved.content));
    assert.equal((await admin.call(path, body)).status, 403);
    assert.equal((await other.call(path)).status, 403);
    assert.equal((await worker.call(path, body)).status, 409);
    const word = await worker.call(path + "/word", body, "POST");
    assert.equal(word.status, 200);
    const bytes = Buffer.from(await word.arrayBuffer());
    assert.equal(bytes.subarray(0, 2).toString(), "PK");
    if (process.env.DRAFT_TEST_OUTPUT)
      await (
        await import("node:fs/promises")
      ).writeFile(process.env.DRAFT_TEST_OUTPUT, bytes);
    assert.equal(
      (
        await worker.call(path, {
          revision: saved.revision,
          content: original.content,
        })
      ).status,
      200,
    );
  } finally {
    socket.close();
  }
});
