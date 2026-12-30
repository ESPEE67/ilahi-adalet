import { currentUser } from "@/lib/auth";
import { listConversations, listPeople } from "@/lib/chat";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await currentUser(request);
  if (!user) return json({ error: "Giriş gerekli." }, 401);
  const [conversations, people] = await Promise.all([
    listConversations(user.id),
    listPeople(user.id),
  ]);
  return json({ conversations, people });
}
