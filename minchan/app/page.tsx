"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Msg = {
  id: string;
  role: "user" | "assistant";
  content: string;
  ts: number;
  error?: boolean; // local-only error notice, never sent to the API
};

const STORAGE_KEY = "minchan-chat-v1";
const AWAY_MS = 3 * 60 * 60 * 1000;

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
}

function formatDay(ts: number) {
  const d = new Date(ts);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "วันนี้";
  if (d.toDateString() === yesterday.toDateString()) return "เมื่อวาน";
  return d.toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short" });
}

function localTimeString() {
  return new Date().toLocaleString("th-TH", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Split a reply into chat bubbles: one per line, long lines split by sentence. */
function splitBubbles(text: string): string[] {
  return text
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?。~])\s+(?=\S)/))
    .map((s) => s.trim())
    .filter(Boolean);
}

/** 0.8–1.5 s depending on bubble length. */
function bubbleDelay(text: string) {
  return Math.min(1500, 800 + text.length * 18);
}

function Avatar({ size = 36 }: { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/minchan.svg"
      alt="มินจัง"
      width={size}
      height={size}
      className="rounded-full shrink-0 ring-2 ring-white shadow-sm"
    />
  );
}

export default function Home() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const greetedRef = useRef(false);
  const messagesRef = useRef<Msg[]>([]);
  messagesRef.current = messages;

  // Load history once on mount.
  useEffect(() => {
    let saved: Msg[] = [];
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    } catch {}
    setMessages(Array.isArray(saved) ? saved : []);
    setLoaded(true);
  }, []);

  // Persist history (error notices are not saved).
  useEffect(() => {
    if (loaded) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.filter((m) => !m.error)));
    }
  }, [messages, loaded]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, typing]);

  const append = (m: Msg) => setMessages((prev) => [...prev, m]);

  /** Ask the API for Min-chan's reply and play it back bubble by bubble. */
  const fetchReply = useCallback(
    async (history: Msg[], opts: { greeting?: boolean; awayHours?: number } = {}) => {
      setBusy(true);
      setTyping(true);
      try {
        const [res] = await Promise.all([
          fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              messages: history.filter((m) => !m.error).map(({ role, content }) => ({ role, content })),
              localTime: localTimeString(),
              ...opts,
            }),
          }),
          sleep(700), // short "reading" pause so typing never flashes
        ]);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.reply) throw new Error(data.error || "ส่งข้อความไม่สำเร็จ");

        const bubbles = splitBubbles(data.reply);
        for (let i = 0; i < bubbles.length; i++) {
          if (i > 0) {
            setTyping(true);
            await sleep(bubbleDelay(bubbles[i]));
          }
          setTyping(false);
          append({ id: uid(), role: "assistant", content: bubbles[i], ts: Date.now() });
        }
      } catch (e) {
        append({
          id: uid(),
          role: "assistant",
          content: `⚠️ ${e instanceof Error ? e.message : "เกิดข้อผิดพลาด"}`,
          ts: Date.now(),
          error: true,
        });
      } finally {
        setTyping(false);
        setBusy(false);
      }
    },
    []
  );

  // First open (empty history): Min-chan greets first.
  useEffect(() => {
    if (loaded && messages.length === 0 && !greetedRef.current) {
      greetedRef.current = true;
      fetchReply([], { greeting: true });
    }
  }, [loaded, messages.length, fetchReply]);

  const send = () => {
    const text = input.trim();
    if (!text || busy) return;
    const now = Date.now();
    const prev = messagesRef.current.filter((m) => !m.error);
    const last = prev[prev.length - 1];
    const gap = last ? now - last.ts : 0;

    const userMsg: Msg = { id: uid(), role: "user", content: text, ts: now };
    const next = [...messagesRef.current, userMsg];
    setMessages(next);
    setInput("");
    fetchReply(next, gap > AWAY_MS ? { awayHours: gap / 3_600_000 } : {});
  };

  const clearChat = () => {
    if (busy) return;
    if (!confirm("ล้างแชททั้งหมดเลยนะ?")) return;
    localStorage.removeItem(STORAGE_KEY);
    greetedRef.current = false; // greet again after clearing
    setMessages([]);
  };

  return (
    <main className="mx-auto flex h-dvh max-w-md flex-col bg-[#fff0f5] shadow-xl">
      {/* Header */}
      <header className="flex items-center gap-3 bg-gradient-to-r from-[#ffb6cf] to-[#ffc9dc] px-3 py-2.5 text-[#5a2a3c] shadow-sm">
        <Avatar size={40} />
        <div className="min-w-0 flex-1">
          <div className="font-semibold leading-tight">มินจัง 💕</div>
          <div className="text-xs opacity-75">{typing ? "กำลังพิมพ์..." : "ออนไลน์"}</div>
        </div>
        <button
          onClick={clearChat}
          disabled={busy}
          className="rounded-full px-3 py-1.5 text-xs font-medium text-[#8a3a5a] bg-white/60 active:bg-white disabled:opacity-40"
          aria-label="ล้างแชท"
        >
          🗑️ ล้างแชท
        </button>
      </header>

      {/* Messages */}
      <div className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const showDay = !prev || new Date(prev.ts).toDateString() !== new Date(m.ts).toDateString();
          const firstOfGroup = !prev || prev.role !== m.role || showDay;
          const nextMsg = messages[i + 1];
          const lastOfGroup = !nextMsg || nextMsg.role !== m.role;

          return (
            <div key={m.id}>
              {showDay && (
                <div className="my-3 flex justify-center">
                  <span className="rounded-full bg-[#f3c6d6]/70 px-3 py-0.5 text-[11px] text-[#7a4a5c]">
                    {formatDay(m.ts)}
                  </span>
                </div>
              )}
              {m.role === "assistant" ? (
                <div className={`flex items-start gap-2 animate-pop ${firstOfGroup ? "mt-2" : ""}`}>
                  <div className="w-9 shrink-0">{firstOfGroup && <Avatar />}</div>
                  <div className="flex min-w-0 flex-col items-start">
                    {firstOfGroup && <span className="mb-0.5 ml-1 text-[11px] text-[#9a6a7c]">มินจัง</span>}
                    <div
                      className={`max-w-[75vw] sm:max-w-[300px] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[15px] leading-snug shadow-sm ${
                        m.error ? "bg-red-50 text-red-600" : "bg-white"
                      } ${firstOfGroup ? "rounded-tl-sm" : ""}`}
                    >
                      {m.content}
                    </div>
                    {lastOfGroup && (
                      <span className="mt-0.5 ml-1 text-[10px] text-[#a07a88]">{formatTime(m.ts)}</span>
                    )}
                  </div>
                </div>
              ) : (
                <div className={`flex flex-col items-end animate-pop ${firstOfGroup ? "mt-2" : ""}`}>
                  <div
                    className={`max-w-[75vw] sm:max-w-[300px] whitespace-pre-wrap break-words rounded-2xl bg-[#ff9ebf] px-3.5 py-2 text-[15px] leading-snug text-white shadow-sm ${
                      firstOfGroup ? "rounded-tr-sm" : ""
                    }`}
                  >
                    {m.content}
                  </div>
                  {lastOfGroup && (
                    <span className="mt-0.5 mr-1 text-[10px] text-[#a07a88]">
                      อ่านแล้ว · {formatTime(m.ts)}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {typing && (
          <div className="mt-2 flex items-end gap-2 animate-pop">
            <Avatar />
            <div className="flex flex-col items-start">
              <div className="flex gap-1 rounded-2xl rounded-tl-sm bg-white px-3.5 py-3 shadow-sm">
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[#ff8fb5]" />
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[#ff8fb5] [animation-delay:.15s]" />
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[#ff8fb5] [animation-delay:.3s]" />
              </div>
              <span className="mt-0.5 ml-1 text-[11px] text-[#9a6a7c]">มินจังกำลังพิมพ์...</span>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="flex items-center gap-2 border-t border-[#f6cfdc] bg-white px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="พิมพ์ข้อความ..."
          maxLength={1000}
          className="min-w-0 flex-1 rounded-full bg-[#fff0f5] px-4 py-2.5 text-[16px] outline-none ring-[#ffb6cf] focus:ring-2"
        />
        <button
          type="submit"
          disabled={!input.trim() || busy}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#ff8fb5] text-white shadow active:scale-95 disabled:opacity-40"
          aria-label="ส่ง"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
            <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z" />
          </svg>
        </button>
      </form>
    </main>
  );
}
