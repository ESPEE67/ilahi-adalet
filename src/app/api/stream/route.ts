import { currentUser } from "@/lib/auth";
import { messagesSince } from "@/lib/chat";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await currentUser(request);
  if (!user) return json({ error: "Giriş gerekli." }, 401);

  const url = new URL(request.url);
  const startAfter = url.searchParams.get("after");
  const startAfterId = url.searchParams.get("afterId") || "";

  const encoder = new TextEncoder();
  let closed = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      let after =
        startAfter && !Number.isNaN(Date.parse(startAfter))
          ? startAfter
          : new Date(Date.now() - 2000).toISOString();
      let afterId = startAfterId;
      send("ready", { ok: true });

      const tick = async () => {
        if (closed) return;
        try {
          const messages = await messagesSince(user.id, after, afterId);
          if (messages.length > 0) {
            const last = messages[messages.length - 1];
            after = last.createdAt;
            afterId = last.id;
            send("messages", { messages });
          } else {
            controller.enqueue(encoder.encode(": ping\n\n"));
          }
        } catch {
          controller.enqueue(encoder.encode(": ping\n\n"));
        }
      };

      void tick();
      timer = setInterval(() => {
        void tick();
      }, 1000);

      const stop = () => {
        if (closed) return;
        closed = true;
        if (timer) clearInterval(timer);
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      request.signal.addEventListener("abort", stop);
    },
    cancel() {
      closed = true;
      if (timer) clearInterval(timer);
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "private, no-store, no-transform",
      connection: "keep-alive",
    },
  });
}
