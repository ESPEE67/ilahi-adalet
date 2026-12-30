import {
  createSession,
  findUserByUsername,
  normalizeUsername,
  publicUser,
  sessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { ensureGeneralMembership } from "@/lib/chat";
import { asString, assertSameOrigin, clientIp, json, rateLimit, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request) ?? rateLimit(`login:${clientIp(request)}`, 12, 10 * 60 * 1000);
  if (blocked) return blocked;

  const body = await readJson(request);
  if (!body) return json({ error: "Geçersiz istek." }, 400);

  const username = normalizeUsername(asString(body.username));
  const password = asString(body.password);
  const user = await findUserByUsername(username);
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return json({ error: "Kullanıcı adı veya şifre hatalı." }, 401);
  }

  await ensureGeneralMembership(user.id);
  const token = await createSession(user.id);
  return json(
    { user: publicUser(user) },
    200,
    { "set-cookie": sessionCookie(token, request) },
  );
}
