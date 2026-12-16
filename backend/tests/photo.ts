import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { compressPhoto } from "../src/photo.js";

test("high detail transparent PNG compresses within 50 KB", async () => {
  const image = await sharp(randomBytes(1024 * 1024 * 4), {
    raw: { width: 1024, height: 1024, channels: 4 },
  })
    .png()
    .toBuffer();
  const result = await compressPhoto(image);
  const meta = await sharp(result).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.hasAlpha, true);
  assert.ok(result.length <= 50000);
  console.log(image.length, "PNG bytes to", result.length, "WebP bytes");
});
test("JPEG orientation corrected and metadata stripped", async () => {
  const image = await sharp({
    create: { width: 240, height: 120, channels: 3, background: "red" },
  })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  const meta = await sharp(await compressPhoto(image)).metadata();
  assert.deepEqual([meta.width, meta.height, meta.exif], [120, 240, undefined]);
});
test("invalid photo rejected", async () => {
  await assert.rejects(compressPhoto(Buffer.from("ffd8ff", "hex")), {
    status: 400,
  });
});
