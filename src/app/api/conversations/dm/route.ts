import { currentUser } from "@/lib/auth";
import { openDirectMessage } from "@/lib/chat";
import { asString, assertSameOrigin, json, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  const user = await currentUser(request);
  if (!user) return json({ error: "Giriş gerekli." }, 401);

  const body = await readJson(request);
  const peerId = asString(body?.userId).trim();
  if (!peerId) return json({ error: "Kişi seçilmedi." }, 400);

  try {
    const conversationId = await openDirectMessage(user.id, peerId);
    return json({ conversationId });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    if (reason === "self") return json({ error: "Kendinize mesaj gönderemezsiniz." }, 400);
    if (reason === "missing") return json({ error: "Kişi bulunamadı." }, 404);
    return json({ error: "Sohbet açılamadı." }, 500);
  }
}
