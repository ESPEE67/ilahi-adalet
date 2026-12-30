create table if not exists users (
  id text primary key,
  username text not null unique,
  display_name text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  token_hash text primary key,
  user_id text not null references users (id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists sessions_user_idx on sessions (user_id);

create table if not exists conversations (
  id text primary key,
  kind text not null check (kind in ('channel', 'dm')),
  title text not null,
  dm_key text unique,
  created_at timestamptz not null default now()
);

create table if not exists conversation_members (
  conversation_id text not null references conversations (id),
  user_id text not null references users (id),
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create index if not exists conversation_members_user_idx
  on conversation_members (user_id);

create table if not exists messages (
  id text primary key,
  conversation_id text not null references conversations (id),
  sender_id text not null references users (id),
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists messages_conversation_created_idx
  on messages (conversation_id, created_at, id);

insert into conversations (id, kind, title)
values ('channel-genel', 'channel', 'Genel')
on conflict (id) do nothing;
