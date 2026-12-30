import { currentUser } from "@/lib/auth";
import { messagesSince } from "@/lib/chat";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await currentUser(request);
  if (!user) return json({ error: "Giriş gerekli." }, 401);

  const url = new URL(request.url);
  const after = url.searchParams.get("after") || "1970-01-01T00:00:00.000Z";
  const afterId = url.searchParams.get("afterId") || "";
  if (Number.isNaN(Date.parse(after))) return json({ error: "Geçersiz imleç." }, 400);

  return json({ messages: await messagesSince(user.id, after, afterId) });
}
