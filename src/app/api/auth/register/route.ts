import { randomUUID } from "node:crypto";
import {
  createSession,
  findUserByUsername,
  hashPassword,
  normalizeUsername,
  publicUser,
  sessionCookie,
  validDisplayName,
  validPassword,
  validUsername,
} from "@/lib/auth";
import { ensureGeneralMembership } from "@/lib/chat";
import { sql } from "@/lib/db";
import { asString, assertSameOrigin, clientIp, json, rateLimit, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request) ?? rateLimit(`register:${clientIp(request)}`, 8, 10 * 60 * 1000);
  if (blocked) return blocked;

  const body = await readJson(request);
  if (!body) return json({ error: "Geçersiz istek." }, 400);

  const username = normalizeUsername(asString(body.username));
  const displayName = asString(body.displayName).trim();
  const password = asString(body.password);

  if (!validUsername(username)) {
    return json({ error: "Kullanıcı adı 3-24 karakter olmalı; harf, rakam ve alt çizgi kullanılabilir." }, 400);
  }
  if (!validDisplayName(displayName)) {
    return json({ error: "Görünen ad 1-40 karakter olmalı." }, 400);
  }
  if (!validPassword(password)) {
    return json({ error: "Şifre en az 8 karakter olmalı." }, 400);
  }
  if (await findUserByUsername(username)) {
    return json({ error: "Bu kullanıcı adı alınmış." }, 409);
  }

  const id = randomUUID();
  try {
    await sql(
      `insert into users (id, username, display_name, password_hash)
       values ($1, $2, $3, $4)`,
      [id, username, displayName, await hashPassword(password)],
    );
  } catch {
    return json({ error: "Bu kullanıcı adı alınmış." }, 409);
  }

  await ensureGeneralMembership(id);
  const token = await createSession(id);
  return json(
    { user: publicUser({ id, username, display_name: displayName }) },
    201,
    { "set-cookie": sessionCookie(token, request) },
  );
}
