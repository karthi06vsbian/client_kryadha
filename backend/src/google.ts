import {
  createHash,
  randomBytes,
  createCipheriv,
  createDecipheriv,
  randomUUID,
} from "node:crypto";
import { z } from "zod";
import { check } from "./db.js";
import { config } from "dotenv";

if (process.env.RENDER === "true")
  config({ path: "/etc/secrets/kryadha-drive.env", quiet: true });

const client_id = process.env.GOOGLE_CLIENT_ID || "",
  client_secret = process.env.GOOGLE_CLIENT_SECRET || "",
  key = Buffer.from(process.env.DRIVE_TOKEN_KEY || "", "hex");
const configured = !!client_id && !!client_secret && key.length === 32;
const redirect_uri = process.env.FRONTEND_URL + "/admin/settings";
const scope = "https://www.googleapis.com/auth/drive.file";

const mime =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
function encrypt(value: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
function decrypt(value: string) {
  const b = Buffer.from(value, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  cipher.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([
    cipher.update(b.subarray(28)),
    cipher.final(),
  ]).toString();
}
async function google(url: string, options: RequestInit) {
  const res = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  }).catch(() => null);
  if (res?.status === 404)
    throw Object.assign(new Error("Drive file unavailable"), {
      status: 424,
      googleStatus: 404,
    });
  check(
    res?.ok,
    "Google Drive unavailable. Check the connection in Admin settings.",
    424,
  );
  return res.json();
}
async function token(values: Record<string, string>) {
  const response = await google("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id, client_secret, ...values }),
  });
  return z
    .object({
      access_token: z.string().min(1),
      refresh_token: z.string().optional(),
    })
    .parse(response);
}

export {
  configured,
  redirect_uri,
  scope,
  mime,
  encrypt,
  google,
  token,
  client_id,
};
export async function accessToken(linked: { encryptedToken: string }) {
  return (
    await token({
      grant_type: "refresh_token",
      refresh_token: decrypt(linked.encryptedToken),
    })
  ).access_token;
}
export async function uploadDrive(
  access_token: string,
  folderId: string,
  name: string,
  bytes: Buffer,
  mime: string,
  id?: string,
  retry = false,
) {
  const boundary = randomUUID();
  const metadata = JSON.stringify({
    name,
    id,
    parents: [folderId],
    mimeType: mime,
  });
  const body = Buffer.concat([
    Buffer.from(
      "--" +
        boundary +
        "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" +
        metadata +
        "\r\n--" +
        boundary +
        "\r\nContent-Type: " +
        mime +
        "\r\n\r\n",
    ),
    bytes,
    Buffer.from("\r\n--" + boundary + "--\r\n"),
  ]);
  const headers = { Authorization: "Bearer " + access_token };
  const fields = "fields=id,md5Checksum,size";
  const base = "https://www.googleapis.com/upload/drive/v3/files";
  const update = async () =>
    google(base + "/" + id + "?uploadType=media&" + fields, {
      method: "PATCH",
      headers: { ...headers, "Content-Type": mime },
      body: new Uint8Array(bytes),
    });
  const create = async () =>
    google(base + "?uploadType=multipart&" + fields, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + access_token,
        "Content-Type": "multipart/related; boundary=" + boundary,
      },
      body: new Uint8Array(body),
    });
  // A timed-out creation may already have succeeded with the reserved ID.
  // Retry with the same ID when the first request never reached Google.
  const uploaded =
    retry && id
      ? await update().catch((e) => {
          if (e.googleStatus !== 404) throw e;
          return create();
        })
      : await create();
  check(
    uploaded.id &&
      (!id || uploaded.id === id) &&
      Number(uploaded.size) === bytes.length &&
      uploaded.md5Checksum === createHash("md5").update(bytes).digest("hex"),
    "Could not verify the Drive copy.",
    424,
  );
  return uploaded;
}
