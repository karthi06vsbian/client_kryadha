import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";

test("Drive verifies creation, retries with the reserved ID and rejects corrupt downloads", async (t) => {
  process.env.GOOGLE_CLIENT_ID = "test";
  process.env.GOOGLE_CLIENT_SECRET = "test";
  process.env.DRIVE_TOKEN_KEY = randomBytes(32).toString("hex");

  const { uploadDrive } = await import("../src/google.js");
  const { downloadDrive } = await import("../src/storage.js");
  const bytes = Buffer.from("%PDF-example");
  const md5Checksum = createHash("md5").update(bytes).digest("hex");
  const checksum = createHash("sha256").update(bytes).digest("hex");
  const calls: string[] = [];
  let corrupt = false;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url.includes("oauth2.googleapis.com"))
      return Response.json({ access_token: "test" });
    if (url.includes("alt=media"))
      return new Response(corrupt ? "changed" : bytes);
    calls.push(init.method!);
    if (init.method === "PATCH" && calls.length === 2)
      return new Response(null, { status: 404 });
    if (init.method === "POST") {
      const body = Buffer.from(init.body as Uint8Array);
      assert.ok(body.includes('"parents":["folder"]'));
      assert.ok(body.includes('"id":"reserved"'));
      assert.ok(body.includes(bytes));
    }
    return Response.json({
      id: "reserved",
      size: String(bytes.length),
      md5Checksum: corrupt ? "invalid" : md5Checksum,
    });
  });
  const upload = (retry: boolean) =>
    uploadDrive(
      "test",
      "folder",
      "file.pdf",
      bytes,
      "application/pdf",
      "reserved",
      retry,
    );
  await upload(false);
  await upload(true);
  await upload(true);
  assert.deepEqual(calls, ["POST", "PATCH", "POST", "PATCH"]);
  assert.deepEqual(await downloadDrive("test", "reserved", checksum), bytes);
  corrupt = true;
  await assert.rejects(upload(true), /verify/);
  await assert.rejects(downloadDrive("test", "reserved", checksum), /changed/);
});
