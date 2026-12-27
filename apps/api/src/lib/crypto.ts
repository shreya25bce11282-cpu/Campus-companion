import crypto from "node:crypto";
import argon2 from "argon2";
import { env } from "../config/env.js";

// OWASP-recommended argon2id parameters: slows down brute-force attackers
// while remaining snappy for legitimate student logins.
const ARGON2_OPTIONS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 19456, // ~19 MiB
  timeCost: 2,
  parallelism: 1
};

export async function hashPassword(plaintext: string): Promise<string> {
  return argon2.hash(plaintext, ARGON2_OPTIONS);
}

export async function verifyPassword(hash: string, plaintext: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plaintext);
  } catch {
    return false;
  }
}

// Fast SHA-256 hash for high-entropy random tokens (never used for passwords)
export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function randomToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

// Compares two strings in constant time so attackers cannot guess tokens letter by letter
export function timingSafeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// ---------------------------------------------------------------------------
// AES-256-GCM Envelope Encryption
// Analogy: each student gets their own private diary padlock (Data Key / DEK).
// That padlock key is locked inside a master safe (ENCRYPTION_MASTER_KEY).
// Every note also uses a fresh random 12-byte IV, so identical notes never
// look the same in PostgreSQL, and GCM detects any tampering automatically.
// ---------------------------------------------------------------------------

export function encryptWithKey(key: Buffer, plaintext: string): string {
  if (key.length !== 32) {
    throw new Error("AES-256-GCM key must be exactly 32 bytes.");
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${authTag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptWithKey(key: Buffer, payload: string): string {
  if (key.length !== 32) {
    throw new Error("AES-256-GCM key must be exactly 32 bytes.");
  }
  const parts = payload.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed encrypted payload.");
  }
  const [ivB64, tagB64, dataB64] = parts;
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error("Malformed encrypted payload.");
  }

  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivB64, "base64url")
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64url")),
    decipher.final()
  ]);
  return decrypted.toString("utf8");
}

export function encryptWithMasterKey(plaintext: string): string {
  return encryptWithKey(env.masterKeyBuffer, plaintext);
}

export function decryptWithMasterKey(payload: string): string {
  return decryptWithKey(env.masterKeyBuffer, payload);
}

export function createWrappedDataKey(): { wrappedDataKey: string; version: string } {
  const dek = crypto.randomBytes(32);
  const wrappedDataKey = encryptWithMasterKey(dek.toString("base64"));
  return {
    wrappedDataKey,
    version: env.ENCRYPTION_KEY_VERSION
  };
}

export function unwrapDataKey(wrappedDataKey: string): Buffer {
  const base64Dek = decryptWithMasterKey(wrappedDataKey);
  return Buffer.from(base64Dek, "base64");
}

export function encryptForUser(wrappedDataKey: string, plaintext: string): string {
  const dek = unwrapDataKey(wrappedDataKey);
  return encryptWithKey(dek, plaintext);
}

export function decryptForUser(wrappedDataKey: string, payload: string): string {
  const dek = unwrapDataKey(wrappedDataKey);
  return decryptWithKey(dek, payload);
}

export function tryDecryptForUser(
  wrappedDataKey: string,
  payload: string | null | undefined
): string | null {
  if (!payload) return null;
  try {
    return decryptForUser(wrappedDataKey, payload);
  } catch {
    return null;
  }
}

// Calm default anonymous handle generator (never derived from email or name)
const HANDLE_ADJECTIVES = [
  "Quiet",
  "Gentle",
  "Calm",
  "Morning",
  "Steady",
  "Warm",
  "Kind",
  "Soft",
  "Misty",
  "Bright"
];

const HANDLE_NOUNS = [
  "Lotus",
  "Banyan",
  "Breeze",
  "River",
  "Sparrow",
  "Pebble",
  "Lantern",
  "Meadow",
  "Cloud",
  "Willow"
];

export function generateAnonHandle(): string {
  const adj = HANDLE_ADJECTIVES[crypto.randomInt(HANDLE_ADJECTIVES.length)] ?? "Calm";
  const noun = HANDLE_NOUNS[crypto.randomInt(HANDLE_NOUNS.length)] ?? "Lotus";
  const digits = crypto.randomInt(100, 999);
  return `${adj}${noun}${digits}`;
}