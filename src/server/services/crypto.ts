import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { AppError } from "@/server/contracts/errors";

export function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new AppError(500, "SERVER_MISCONFIGURED", "AUTH_SECRET is not configured on the server.");
  }
  return secret;
}

export function generateRandomToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("hex");
}

export function hashWithAuthSecret(value: string): string {
  return crypto.createHmac("sha256", getAuthSecret()).update(value).digest("hex");
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}
