import { clearSessionCookie, destroySession } from "@/lib/auth";
import { assertSameOrigin, json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = assertSameOrigin(request);
  if (blocked) return blocked;
  await destroySession(request);
  return json({ ok: true }, 200, { "set-cookie": clearSessionCookie(request) });
}
