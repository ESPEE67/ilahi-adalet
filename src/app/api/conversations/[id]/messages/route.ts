import { currentUser } from "@/lib/auth";
import { cleanMessageBody, isMember, listMessages, sendMessage } from "@/lib/chat";
import { asString, assertSameOrigin, clientIp, json, rateLimit, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const user = await currentUser(request);
  if (!user) return json({ error: "Giriş gerekli." }, 401);
  const { id } = await context.params;
  if (!(await isMember(id, user.id))) return json({ error: "Bu sohbete erişiminiz yok." }, 403);
  return json({ messages: await listMessages(id) });
}

export async function POST(request: Request, context: RouteContext) {
  const blocked =
    assertSameOrigin(request) ?? rateLimit(`message:${clientIp(request)}`, 40, 60 * 1000);
  if (blocked) return blocked;

  const user = await currentUser(request);
  if (!user) return json({ error: "Giriş gerekli." }, 401);
  const { id } = await context.params;
  if (!(await isMember(id, user.id))) return json({ error: "Bu sohbete erişiminiz yok." }, 403);

  const payload = await readJson(request);
  const body = cleanMessageBody(asString(payload?.body));
  if (!body) return json({ error: "Mesaj 1-2000 karakter olmalı." }, 400);

  const message = await sendMessage(id, user.id, body);
  return json({ message }, 201);
}
