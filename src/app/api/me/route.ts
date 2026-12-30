import { currentUser } from "@/lib/auth";
import { ensureGeneralMembership } from "@/lib/chat";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await currentUser(request);
  if (!user) return json({ user: null });
  await ensureGeneralMembership(user.id);
  return json({ user });
}
