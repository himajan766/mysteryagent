// The case token: the whole case (killer included) sealed with AES-256-GCM so the page can carry it
// without being able to read or change it. The key is CASE_SECRET: 32 random bytes, base64.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function keyFrom(secret: string): Buffer {
  const key = Buffer.from(secret, "base64");
  if (key.length !== 32) throw new Error("CASE_SECRET must be 32 bytes, base64 (openssl rand -base64 32)");
  return key;
}

export function seal(payload: unknown, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function open<T>(token: string, secret: string): T {
  const raw = Buffer.from(token, "base64url");
  if (raw.length < 29) throw new Error("bad token");
  const decipher = createDecipheriv("aes-256-gcm", keyFrom(secret), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  try {
    const body = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
    return JSON.parse(body.toString("utf8")) as T;
  } catch {
    throw new Error("bad token");
  }
}
