"use client";

import Image from "next/image";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

type User = {
  id: string;
  username: string;
  displayName: string;
};

type Conversation = {
  id: string;
  kind: "channel" | "dm";
  title: string;
  peerId: string | null;
  lastBody: string | null;
  lastAt: string | null;
};

type Message = {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderUsername: string;
  body: string;
  createdAt: string;
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || "Bir sorun oluştu.");
  }
  return data;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase("tr-TR") ?? "")
    .join("");
}

const GUNUN_SOZU = `rahatın yarısı
~ başkalarının hâline bakmamaktır…
huzurun sırrı
~ nasibinde olana razı olmaktır…
sabrın güzelliği
~ her gecikmede bir hayır aramaktır…
edebin kemali
~ haddini ve yerini bilmektir…
hikmetin özü
~ susmaktır…`;

const YENI_YIL_DUASI = `Allah’ım;
Yeni yılımıza hayır,
Kalbimize huzur,
Evimize bereket,
Ömrümüze sağlık,
Sevdiklerimize mutluluk ver.

Dertlerimizi dermanla,
Dualarımızı kabul ile,
Günlerimizi güzelliklerle doldur.

Yeni yıl hepimize hayırlı olsun.

Âmin. 🤍✨`;

const YUSUF_HATIRLATMA = `Her imtihanın sonunda bir mükâfat vardır. 🤍
Her şey sabır ve tahammül meselesi… 🌿

🤲 Sabret, Rabbine güven`;

const TOPARLANMA = `Hayatın en dar günlerini yaşadım. Uykusuz geceler, ağır sabahlar, hiçbir şeyin içimi doldurmadığı zamanlar oldu. O günlerde şunu öğrendim: Kalp daraldığında dünya ne verse yetmiyor.

Bugün aynı yükü taşıyan biri varsa ona tek sözüm şu: Namazını bırakma, duanı eksik etme. İnsan gücünün bittiği yerde Allah'a sığınmayı öğrenince yükü hafifliyor, kapılar birer birer açılıyor.

Benim toparlanmam böyle başladı. Belki sana da bir umut olur. 🤍`;

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
}

export function ChatApp() {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [busy, setBusy] = useState(false);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [people, setPeople] = useState<User[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [chatError, setChatError] = useState("");
  const [live, setLive] = useState(false);
  const [mobileThread, setMobileThread] = useState(false);

  const activeIdRef = useRef<string | null>(null);
  const cursorRef = useRef<{ at: string; id: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  activeIdRef.current = activeId;

  const active = useMemo(
    () => conversations.find((item) => item.id === activeId) ?? null,
    [conversations, activeId],
  );

  useEffect(() => {
    void api<{ user: User | null }>("/api/me")
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!user) return;
    void refreshSidebar();
  }, [user]);

  useEffect(() => {
    if (!user || !activeId) {
      setMessages([]);
      return;
    }
    void api<{ messages: Message[] }>(`/api/conversations/${activeId}/messages`)
      .then((data) => {
        setMessages(data.messages);
        const last = data.messages[data.messages.length - 1];
        if (last) {
          const current = cursorRef.current;
          if (
            !current ||
            last.createdAt > current.at ||
            (last.createdAt === current.at && last.id > current.id)
          ) {
            cursorRef.current = { at: last.createdAt, id: last.id };
          }
        }
      })
      .catch((error: Error) => setChatError(error.message));
  }, [user, activeId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, activeId]);

  useEffect(() => {
    if (!user) return;

    let stopped = false;
    let source: EventSource | null = null;
    let pollTimer: number | undefined;

    const remember = (incoming: Message[]) => {
      for (const message of incoming) {
        const current = cursorRef.current;
        if (
          !current ||
          message.createdAt > current.at ||
          (message.createdAt === current.at && message.id > current.id)
        ) {
          cursorRef.current = { at: message.createdAt, id: message.id };
        }
      }
    };

    const merge = (incoming: Message[]) => {
      if (incoming.length === 0) return;
      remember(incoming);
      setMessages((current) => {
        const known = new Set(current.map((item) => item.id));
        const extra = incoming.filter(
          (item) => item.conversationId === activeIdRef.current && !known.has(item.id),
        );
        return extra.length ? [...current, ...extra] : current;
      });
      void refreshSidebar();
    };

    const latestCursor = () => {
      const last = cursorRef.current;
      return last
        ? `after=${encodeURIComponent(last.at)}&afterId=${encodeURIComponent(last.id)}`
        : "";
    };

    const startPoll = () => {
      if (pollTimer) return;
      setLive(false);
      pollTimer = window.setInterval(() => {
        const query = latestCursor();
        void api<{ messages: Message[] }>(`/api/sync${query ? `?${query}` : ""}`)
          .then((data) => merge(data.messages))
          .catch(() => undefined);
      }, 2000);
    };

    const connect = () => {
      const query = latestCursor();
      source = new EventSource(`/api/stream${query ? `?${query}` : ""}`);
      source.addEventListener("ready", () => setLive(true));
      source.addEventListener("messages", (event) => {
        const payload = JSON.parse((event as MessageEvent).data) as { messages: Message[] };
        merge(payload.messages);
      });
      source.onerror = () => {
        source?.close();
        source = null;
        if (!stopped) startPoll();
      };
    };

    connect();
    const safety = window.setInterval(() => {
      const query = latestCursor();
      void api<{ messages: Message[] }>(`/api/sync${query ? `?${query}` : ""}`)
        .then((data) => merge(data.messages))
        .catch(() => undefined);
    }, 4000);

    return () => {
      stopped = true;
      source?.close();
      if (pollTimer) window.clearInterval(pollTimer);
      window.clearInterval(safety);
    };
  }, [user]);

  async function refreshSidebar() {
    const data = await api<{ conversations: Conversation[]; people: User[] }>("/api/conversations");
    setConversations(data.conversations);
    setPeople(data.people);
    setActiveId((current) => current ?? data.conversations[0]?.id ?? null);
  }

  async function submitAuth(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setAuthError("");
    try {
      const path = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const data = await api<{ user: User }>(path, {
        method: "POST",
        body: JSON.stringify({ username, displayName, password }),
      });
      setUser(data.user);
      setPassword("");
      if (window.matchMedia("(max-width: 800px)").matches) setMobileThread(true);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Giriş yapılamadı.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST", body: "{}" });
    setUser(null);
    setConversations([]);
    setPeople([]);
    setActiveId(null);
    setMessages([]);
    setMobileThread(false);
  }

  async function openConversation(id: string) {
    setActiveId(id);
    setMobileThread(true);
    setChatError("");
  }

  async function openPerson(person: User) {
    try {
      const data = await api<{ conversationId: string }>("/api/conversations/dm", {
        method: "POST",
        body: JSON.stringify({ userId: person.id }),
      });
      await refreshSidebar();
      await openConversation(data.conversationId);
    } catch (error) {
      setChatError(error instanceof Error ? error.message : "Sohbet açılamadı.");
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!activeId || !draft.trim()) return;
    const body = draft;
    setDraft("");
    try {
      const data = await api<{ message: Message }>(`/api/conversations/${activeId}/messages`, {
        method: "POST",
        body: JSON.stringify({ body }),
      });
      setMessages((current) =>
        current.some((item) => item.id === data.message.id) ? current : [...current, data.message],
      );
      void refreshSidebar();
    } catch (error) {
      setDraft(body);
      setChatError(error instanceof Error ? error.message : "Mesaj gönderilemedi.");
    }
  }

  if (!ready) {
    return (
      <main className="auth-page">
        <p>Yükleniyor…</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="auth-page">
        <div className="landing-wrap">
        <a
          className="instagram-link"
          href="https://www.instagram.com/ilahiadalet.tr/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Instagram: @ilahiadalet.tr
        </a>
        <div className="landing">
        <section className="auth-card">
          <div className="auth-hero">
            <Image src="/selam.png" alt="İlahi Adalet" width={549} height={732} priority />
          </div>
          <div className="auth-body">
            <h1 className="brand">İlahi Adalet</h1>
            <p className="lede">Adil ve şeffaf sohbet. Herkes kendi adıyla konuşur, mesajlar kaybolmaz.</p>
            <p className="lede">Bakan göz gördüğü gibi görür</p>
            <div className="tabs">
              <button type="button" className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>
                Giriş
              </button>
              <button
                type="button"
                className={mode === "register" ? "active" : ""}
                onClick={() => setMode("register")}
              >
                Kayıt
              </button>
            </div>
            <form onSubmit={submitAuth}>
              <label className="field">
                <span>Kullanıcı adı</span>
                <input
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                />
              </label>
              {mode === "register" ? (
                <label className="field">
                  <span>Görünen ad</span>
                  <input
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    autoComplete="nickname"
                    required
                  />
                </label>
              ) : null}
              <label className="field">
                <span>Şifre</span>
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  enterKeyHint="go"
                  required
                />
              </label>
              {authError ? <p className="error">{authError}</p> : null}
              <button className="primary" type="submit" disabled={busy}>
                {busy ? "Bekleyin…" : mode === "login" ? "Giriş yap" : "Hesap oluştur"}
              </button>
            </form>
            <p className="hint">
              {mode === "register"
                ? "Yeni üyelik için Kayıt seçili olmalı. Adınızı yazabilirsiniz; boşluk ve Türkçe harfler kullanıcı adına çevrilir. Şifre en az 8 karakterdir."
                : "Hesabınız varsa Giriş yapın. Şifre en az 8 karakterdir."}
            </p>
          </div>
        </section>
        <div className="landing-notes">
          <section className="quote-card" aria-labelledby="gunun-sozu">
            <h2 id="gunun-sozu">Günün Sözü</h2>
            <blockquote>{GUNUN_SOZU}</blockquote>
          </section>
          <section className="quote-card" aria-labelledby="yeni-yil-duasi">
            <h2 id="yeni-yil-duasi">2027 Duası</h2>
            <blockquote>{YENI_YIL_DUASI}</blockquote>
          </section>
          <section className="quote-card" aria-labelledby="yusuf-hatirlatma">
            <h2 id="yusuf-hatirlatma">🌙 Yusuf Suresi’nden bir hatırlatma…</h2>
            <blockquote>{YUSUF_HATIRLATMA}</blockquote>
          </section>
          <section className="quote-card" aria-labelledby="toparlanma">
            <h2 id="toparlanma">Toparlanma</h2>
            <blockquote>{TOPARLANMA}</blockquote>
          </section>
        </div>
        </div>
        </div>
      </main>
    );
  }

  return (
    <div className="chat-shell">
      <header className="topbar">
        <div>
          <h1>İlahi Adalet</h1>
          <p>
            {user.displayName} · @{user.username}
          </p>
        </div>
        <button className="ghost" type="button" onClick={() => void logout()}>
          Çıkış
        </button>
      </header>
      <div className={`chat-body${mobileThread ? " show-thread" : ""}`}>
        <aside className="sidebar">
          <div className="section-label">Kanallar</div>
          <div className="list">
            {conversations
              .filter((item) => item.kind === "channel")
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`row${item.id === activeId ? " active" : ""}`}
                  onClick={() => void openConversation(item.id)}
                >
                  <span className="avatar">#</span>
                  <span>
                    <strong>{item.title}</strong>
                    <span className="preview">{item.lastBody || "Henüz mesaj yok"}</span>
                  </span>
                </button>
              ))}
          </div>
          <div className="section-label">Özel sohbetler</div>
          <div className="list">
            {conversations
              .filter((item) => item.kind === "dm")
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`row${item.id === activeId ? " active" : ""}`}
                  onClick={() => void openConversation(item.id)}
                >
                  <span className="avatar">{initials(item.title)}</span>
                  <span>
                    <strong>{item.title}</strong>
                    <span className="preview">{item.lastBody || "Henüz mesaj yok"}</span>
                  </span>
                </button>
              ))}
          </div>
          <div className="section-label">Kişiler</div>
          <div className="list">
            {people.length === 0 ? <p className="empty">Henüz başka üye yok.</p> : null}
            {people.map((person) => (
              <button key={person.id} type="button" className="row" onClick={() => void openPerson(person)}>
                <span className="avatar">{initials(person.displayName)}</span>
                <span>
                  <strong>{person.displayName}</strong>
                  <span className="preview">@{person.username}</span>
                </span>
              </button>
            ))}
          </div>
        </aside>
        <section className="thread">
          <div className="thread-head">
            <button className="back" type="button" onClick={() => setMobileThread(false)} aria-label="Sohbetlere dön">
              ←
            </button>
            <div className="thread-title">
              <strong>{active?.title || "Sohbet"}</strong>
              <span className="preview">{active?.kind === "dm" ? "Özel mesaj" : "Herkese açık kanal"}</span>
            </div>
          </div>
          <div className="messages">
            {messages.length === 0 ? <p className="empty">İlk mesajı siz yazın.</p> : null}
            {messages.map((message) => (
              <article
                key={message.id}
                className={`bubble ${message.senderId === user.id ? "mine" : "theirs"}`}
              >
                {message.senderId === user.id ? null : <strong>{message.senderName}</strong>}
                <div>{message.body}</div>
                <small>{formatTime(message.createdAt)}</small>
              </article>
            ))}
            <div ref={bottomRef} />
          </div>
          <p className="status">{live ? "Canlı bağlantı açık" : "Yeni mesajlar kısa aralıkla kontrol ediliyor"}</p>
          {chatError ? <p className="error" style={{ padding: "0 14px 8px" }}>{chatError}</p> : null}
          <form className="composer" onSubmit={send}>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Mesaj yazın"
              rows={1}
              maxLength={2000}
            />
            <button className="send" type="submit" disabled={!draft.trim()}>
              Gönder
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
