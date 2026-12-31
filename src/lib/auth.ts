import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { sql } from "./db";

const scrypt = promisify(scryptCb);
const COOKIE = "ia_session";
const SESSION_DAYS = 30;

export type PublicUser = {
  id: string;
  username: string;
  displayName: string;
};

type UserRow = {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
};

export function publicUser(row: { id: string; username: string; display_name: string }): PublicUser {
  return { id: row.id, username: row.username, displayName: row.display_name };
}

const TURKISH_ASCII: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  ö: "o",
  ş: "s",
  ü: "u",
  â: "a",
  î: "i",
  û: "u",
};

export function normalizeUsername(value: string): string {
  let username = value.trim().replace(/^@+/, "").toLocaleLowerCase("tr-TR");
  username = username.replace(/[çğıöşüâîû]/g, (letter) => TURKISH_ASCII[letter] ?? letter);
  username = username.replace(/[\s.\-]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
  return username;
}

export function validUsername(value: string): boolean {
  return /^[a-z0-9_]{3,24}$/.test(value);
}

export function validDisplayName(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length >= 1 && trimmed.length <= 40 && !/[\u0000-\u001f]/.test(trimmed);
}

export function validPassword(value: string): boolean {
  return value.length >= 8 && value.length <= 72;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt}$${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, hex] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hex) return false;
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  const expected = Buffer.from(hex, "hex");
  if (hash.length !== expected.length) return false;
  return timingSafeEqual(hash, expected);
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function readSessionToken(request: Request): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(`${COOKIE}=`)) continue;
    const value = trimmed.slice(COOKIE.length + 1);
    return value ? decodeURIComponent(value) : null;
  }
  return null;
}

export async function currentUser(request: Request): Promise<PublicUser | null> {
  const token = readSessionToken(request);
  if (!token) return null;
  const rows = await sql<UserRow>(
    `select u.id, u.username, u.display_name, u.password_hash
     from sessions s
     join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()`,
    [hashToken(token)],
  );
  const row = rows[0];
  return row ? publicUser(row) : null;
}

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await sql(
    "insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)",
    [hashToken(token), userId, expires],
  );
  return token;
}

export async function destroySession(request: Request): Promise<void> {
  const token = readSessionToken(request);
  if (!token) return;
  await sql("delete from sessions where token_hash = $1", [hashToken(token)]);
}

export function sessionCookie(token: string, request: Request): string {
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const secure = proto === "https" || new URL(request.url).protocol === "https:";
  const parts = [
    `${COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_DAYS * 24 * 60 * 60}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookie(request: Request): string {
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const secure = proto === "https" || new URL(request.url).protocol === "https:";
  const parts = [`${COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export async function findUserByUsername(username: string): Promise<UserRow | null> {
  const rows = await sql<UserRow>(
    "select id, username, display_name, password_hash from users where username = $1",
    [username],
  );
  return rows[0] ?? null;
}
