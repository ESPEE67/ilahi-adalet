import { randomUUID } from "node:crypto";
import { publicUser, type PublicUser } from "./auth";
import { iso, sql } from "./db";

export const GENERAL_CHANNEL_ID = "channel-genel";

export type ChatMessage = {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderUsername: string;
  body: string;
  createdAt: string;
};

export type ConversationSummary = {
  id: string;
  kind: "channel" | "dm";
  title: string;
  peerId: string | null;
  lastBody: string | null;
  lastAt: string | null;
};

type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: unknown;
  display_name: string;
  username: string;
};

function mapMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    senderName: row.display_name,
    senderUsername: row.username,
    body: row.body,
    createdAt: iso(row.created_at),
  };
}

export async function ensureGeneralMembership(userId: string): Promise<void> {
  await sql(
    `insert into conversation_members (conversation_id, user_id)
     values ($1, $2)
     on conflict do nothing`,
    [GENERAL_CHANNEL_ID, userId],
  );
}

export async function isMember(conversationId: string, userId: string): Promise<boolean> {
  const rows = await sql<{ ok: number }>(
    `select 1 as ok from conversation_members
     where conversation_id = $1 and user_id = $2`,
    [conversationId, userId],
  );
  return rows.length > 0;
}

export async function listPeople(exceptUserId: string): Promise<PublicUser[]> {
  const rows = await sql<{ id: string; username: string; display_name: string }>(
    `select id, username, display_name
     from users
     where id <> $1
     order by display_name asc, username asc
     limit 200`,
    [exceptUserId],
  );
  return rows.map(publicUser);
}

export async function listConversations(userId: string): Promise<ConversationSummary[]> {
  await ensureGeneralMembership(userId);
  const rows = await sql<{
    id: string;
    kind: "channel" | "dm";
    title: string;
    peer_id: string | null;
    peer_name: string | null;
    last_body: string | null;
    last_at: unknown;
  }>(
    `select
       c.id,
       c.kind,
       c.title,
       peer.id as peer_id,
       peer.display_name as peer_name,
       last_msg.body as last_body,
       last_msg.created_at as last_at
     from conversations c
     join conversation_members me
       on me.conversation_id = c.id and me.user_id = $1
     left join conversation_members other
       on other.conversation_id = c.id and other.user_id <> $1 and c.kind = 'dm'
     left join users peer on peer.id = other.user_id
     left join lateral (
       select body, created_at
       from messages
       where conversation_id = c.id
       order by created_at desc, id desc
       limit 1
     ) last_msg on true
     order by
       case when c.kind = 'channel' then 0 else 1 end,
       coalesce(last_msg.created_at, c.created_at) desc`,
    [userId],
  );

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    title: row.kind === "dm" ? row.peer_name || "Sohbet" : row.title,
    peerId: row.peer_id,
    lastBody: row.last_body,
    lastAt: row.last_at ? iso(row.last_at) : null,
  }));
}

export async function openDirectMessage(userId: string, peerId: string): Promise<string> {
  if (userId === peerId) {
    throw new Error("self");
  }
  const peer = await sql<{ id: string }>("select id from users where id = $1", [peerId]);
  if (!peer[0]) throw new Error("missing");

  const dmKey = [userId, peerId].sort().join(":");
  const existing = await sql<{ id: string }>(
    "select id from conversations where dm_key = $1",
    [dmKey],
  );
  if (existing[0]) return existing[0].id;

  const id = randomUUID();
  try {
    await sql(
      `insert into conversations (id, kind, title, dm_key)
       values ($1, 'dm', 'Özel', $2)`,
      [id, dmKey],
    );
  } catch {
    const again = await sql<{ id: string }>(
      "select id from conversations where dm_key = $1",
      [dmKey],
    );
    if (again[0]) return again[0].id;
    throw new Error("dm");
  }

  await sql(
    `insert into conversation_members (conversation_id, user_id)
     values ($1, $2), ($1, $3)
     on conflict do nothing`,
    [id, userId, peerId],
  );
  return id;
}

export async function listMessages(conversationId: string): Promise<ChatMessage[]> {
  const rows = await sql<MessageRow>(
    `select m.id, m.conversation_id, m.sender_id, m.body, m.created_at,
            u.display_name, u.username
     from messages m
     join users u on u.id = m.sender_id
     where m.conversation_id = $1
     order by m.created_at asc, m.id asc
     limit 300`,
    [conversationId],
  );
  return rows.map(mapMessage);
}

export async function sendMessage(
  conversationId: string,
  senderId: string,
  body: string,
): Promise<ChatMessage> {
  const id = randomUUID();
  await sql(
    `insert into messages (id, conversation_id, sender_id, body)
     values ($1, $2, $3, $4)`,
    [id, conversationId, senderId, body],
  );
  const rows = await sql<MessageRow>(
    `select m.id, m.conversation_id, m.sender_id, m.body, m.created_at,
            u.display_name, u.username
     from messages m
     join users u on u.id = m.sender_id
     where m.id = $1`,
    [id],
  );
  return mapMessage(rows[0]);
}

export async function messagesSince(
  userId: string,
  afterCreatedAt: string,
  afterId: string,
): Promise<ChatMessage[]> {
  const rows = await sql<MessageRow>(
    `select m.id, m.conversation_id, m.sender_id, m.body, m.created_at,
            u.display_name, u.username
     from messages m
     join conversation_members cm
       on cm.conversation_id = m.conversation_id and cm.user_id = $1
     join users u on u.id = m.sender_id
     where (m.created_at > $2::timestamptz)
        or (m.created_at = $2::timestamptz and m.id > $3)
     order by m.created_at asc, m.id asc
     limit 100`,
    [userId, afterCreatedAt, afterId],
  );
  return rows.map(mapMessage);
}

export function cleanMessageBody(value: string): string | null {
  const body = value.replace(/\r\n/g, "\n").trim();
  if (body.length < 1 || body.length > 2000) return null;
  return body;
}
