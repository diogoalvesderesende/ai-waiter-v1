"use client";

import React, { useMemo, useRef, useState } from "react";
import { cosineTopK } from "@/lib/retrieval";
import { extractRecommendations, contentWithoutRecommendations } from "@/lib/parseRecommendations";

type Role = "user" | "assistant" | "system";

type ChatMsg = { id: string; role: Role; content: string };

type MenuPayload = {
  chunks: { id: string; text: string; meta?: Record<string, unknown> }[];
  vectors: number[][];
  dim: number;
};

type RecCard = { id: string; name: string; price?: string; tags?: string[]; description?: string };

type OrderItem = { id: string; name: string; priceNum: number; qty: number };

function uid() {
  return Math.random().toString(16).slice(2) + Date.now().toString(16);
}

function parsePriceToNumber(s?: string) {
  if (!s) return 0;
  const m = s.replace(",", ".").match(/(\d+(\.\d+)?)/);
  if (!m) return 0;
  return Number(m[1]);
}

export default function ChatUI() {
  const [menu, setMenu] = useState<MenuPayload | null>(null);
  const [status, setStatus] = useState<"not_ready" | "processing" | "ready">("not_ready");

  const [messages, setMessages] = useState<ChatMsg[]>([
    { id: uid(), role: "assistant", content: "Hi! Upload your menu (Excel) and tell me what you feel like eating." }
  ]);

  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);

  // Step badges shown in UI (from SSE)
  const [steps, setSteps] = useState<string[]>([]);

  // Recommendations extracted from assistant output
  const [recos, setRecos] = useState<Record<string, RecCard[]>>({}); // by assistant message id

  // Order drawer
  const [orderOpen, setOrderOpen] = useState(true);
  const [order, setOrder] = useState<Record<string, OrderItem>>({});

  const fileRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const total = useMemo(() => {
    return Object.values(order).reduce((acc, it) => acc + it.priceNum * it.qty, 0);
  }, [order]);

  function scrollToBottom() {
    requestAnimationFrame(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }));
  }

  async function onUpload(file: File) {
    setStatus("processing");
    setMenu(null);
    setSteps([]);

    const form = new FormData();
    form.append("file", file);

    const res = await fetch("/api/menu/ingest", { method: "POST", body: form });
    if (!res.ok) {
      setStatus("not_ready");
      const err = (await res.text()).trim() || `HTTP ${res.status}`;
      setMessages((m) => [...m, { id: uid(), role: "assistant", content: `Upload failed: ${err}` }]);
      return;
    }

    const payload = (await res.json()) as MenuPayload;
    setMenu(payload);
    setStatus("ready");

    setMessages((m) => [
      ...m,
      { id: uid(), role: "assistant", content: "Menu loaded. What are you in the mood for?" }
    ]);
    scrollToBottom();
  }

  function addToOrder(card: RecCard) {
    const id = card.id || card.name;
    const priceNum = parsePriceToNumber(card.price);
    setOrder((prev) => {
      const existing = prev[id];
      if (existing) {
        return { ...prev, [id]: { ...existing, qty: existing.qty + 1 } };
      }
      return { ...prev, [id]: { id, name: card.name, priceNum, qty: 1 } };
    });
  }

  function toggleAdd(card: RecCard) {
    const id = card.id || card.name;
    setOrder((prev) => {
      const existing = prev[id];
      if (!existing) {
        const priceNum = parsePriceToNumber(card.price);
        return { ...prev, [id]: { id, name: card.name, priceNum, qty: 1 } };
      }
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  }

  function inc(id: string) {
    setOrder((prev) => ({ ...prev, [id]: { ...prev[id], qty: prev[id].qty + 1 } }));
  }
  function dec(id: string) {
    setOrder((prev) => {
      const it = prev[id];
      if (!it) return prev;
      if (it.qty <= 1) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: { ...it, qty: it.qty - 1 } };
    });
  }

  async function send() {
    if (!input.trim() || streaming) return;

    const userText = input.trim();
    setInput("");
    setSteps([]);
    setStreaming(true);

    const userMsg: ChatMsg = { id: uid(), role: "user", content: userText };

    // Create placeholder assistant message that we will stream into
    const assistantId = uid();
    const assistantMsg: ChatMsg = { id: assistantId, role: "assistant", content: "" };

    const nextMessages = [...messages, userMsg, assistantMsg];
    setMessages(nextMessages);
    scrollToBottom();

    // Must have menu for meaningful retrieval (still allow chatting without it)
    let context: string[] = [];
    if (menu) {
      // Client-side retrieval over stored vectors
      const embRes = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "embed_only",
          query: userText
        })
      });

      if (!embRes.ok) {
        setStreaming(false);
        setMessages((m) =>
          m.map((x) => (x.id === assistantId ? { ...x, content: "Failed to embed query." } : x))
        );
        return;
      }

      const { queryVector } = (await embRes.json()) as { queryVector: number[] };

      const top = cosineTopK(queryVector, menu.vectors, 8);
      context = top.map((idx) => menu.chunks[idx]?.text).filter(Boolean);
    }

    // Stream answer
    const streamRes = await fetch("/api/chat/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "chat",
        messages: nextMessages.map(({ role, content }) => ({ role, content })),
        context
      })
    });

    if (!streamRes.ok || !streamRes.body) {
      const err = await streamRes.text();
      setStreaming(false);
      setMessages((m) =>
        m.map((x) => (x.id === assistantId ? { ...x, content: `Error: ${err}` } : x))
      );
      return;
    }

    const reader = streamRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    function applyTextDelta(delta: string) {
      setMessages((m) =>
        m.map((x) => (x.id === assistantId ? { ...x, content: x.content + delta } : x))
      );
    }

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // SSE parsing (very small, simple)
      const parts = buffer.split("\n\n");
      buffer = parts.pop() ?? "";

      for (const part of parts) {
        const lines = part.split("\n");
        const evLine = lines.find((l) => l.startsWith("event:"));
        const dataLine = lines.find((l) => l.startsWith("data:"));
        const ev = evLine?.slice("event:".length).trim();
        const data = dataLine?.slice("data:".length).trim() ?? "";

        if (ev === "status") {
          setSteps((s) => [...s, data]);
        } else if (ev === "delta") {
          applyTextDelta(data.replace(/\\n/g, "\n"));
          scrollToBottom();
        } else if (ev === "done") {
          // Extract recommendation cards from final assistant content
          setTimeout(() => {
            setMessages((m) => {
              const msg = m.find((x) => x.id === assistantId);
              if (!msg) return m;
              const cards = extractRecommendations(msg.content);
              if (cards.length) {
                setRecos((prev) => ({ ...prev, [assistantId]: cards }));
              }
              return m;
            });
          }, 0);

          setStreaming(false);
        }
      }
    }

    setStreaming(false);
  }

  return (
    <main className="relative min-h-screen overflow-hidden">
      {/* Background */}
      <div className="absolute inset-0">
        <div className="absolute -left-24 top-24 h-[420px] w-[420px] rounded-full bg-indigo-500/15 blur-3xl" />
        <div className="absolute -right-24 top-52 h-[420px] w-[420px] rounded-full bg-cyan-400/10 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_0%,rgba(99,102,241,.18),transparent_42%),radial-gradient(circle_at_80%_10%,rgba(34,211,238,.14),transparent_45%),radial-gradient(circle_at_50%_90%,rgba(59,130,246,.10),transparent_50%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(7,10,18,0.5),rgba(7,10,18,1))]" />
      </div>

      <div className="relative mx-auto flex max-w-6xl flex-col px-4 py-6 md:px-6">
        {/* Top Bar */}
        <div className="flex items-center justify-between rounded-3xl border border-white/10 bg-white/5 px-4 py-3 backdrop-blur">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-white/10 border border-white/10">
              <span className="text-lg">🤖</span>
            </div>
            <div>
              <div className="text-sm font-semibold leading-tight">AI Assistant</div>
              <div className="flex items-center gap-2 text-xs text-white/60">
                <span
                  className={[
                    "inline-block h-2 w-2 rounded-full",
                    status === "ready" ? "bg-emerald-400" : status === "processing" ? "bg-yellow-300" : "bg-white/30"
                  ].join(" ")}
                />
                {status === "ready" ? "System Ready" : status === "processing" ? "Processing menu..." : "Upload menu to begin"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUpload(f);
              }}
            />
            <button
              onClick={() => fileRef.current?.click()}
              className="rounded-2xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/85 backdrop-blur hover:bg-white/10"
            >
              Upload Menu
            </button>

            <button
              onClick={() => setOrderOpen((x) => !x)}
              className="rounded-2xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/85 backdrop-blur hover:bg-white/10"
            >
              Order {Object.keys(order).length ? `(${Object.keys(order).length})` : ""}
            </button>
          </div>
        </div>

        {/* Main */}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-[1fr_360px]">
          {/* Chat Panel */}
          <div className="rounded-[32px] border border-white/10 bg-white/5 backdrop-blur shadow-2xl shadow-black/40">
            <div className="h-[72vh] overflow-y-auto px-4 py-4 md:px-6">
              <div className="space-y-3">
                {messages.map((m) => (
                  <div key={m.id} className="space-y-2">
                    <div className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                      <div
                        className={[
                          "max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed",
                          m.role === "user"
                            ? "bg-indigo-500/30 text-white/90"
                            : "border border-white/10 bg-white/5 text-white/85"
                        ].join(" ")}
                      >
                        {m.role === "assistant" && recos[m.id]?.length
                          ? contentWithoutRecommendations(m.content) || (streaming ? "…" : "")
                          : m.content || (m.role === "assistant" && streaming ? "…" : "")}

                        {/* Step badges shown only for latest assistant placeholder */}
                        {m.role === "assistant" && steps.length > 0 && m.content.length === 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {steps.slice(-3).map((s, i) => (
                              <span
                                key={i}
                                className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-white/70"
                              >
                                {s}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Recommendation cards directly under this assistant message */}
                    {m.role === "assistant" && recos[m.id]?.length ? (
                      <div className="flex justify-start">
                        <div className="w-full max-w-[88%] grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {recos[m.id]!.map((card) => {
                            const added = Boolean(order[card.id || card.name]);
                            return (
                              <div
                                key={card.id || card.name}
                                className={[
                                  "rounded-2xl border bg-white/5 p-4 backdrop-blur transition",
                                  added ? "border-emerald-400/40" : "border-white/10 hover:bg-white/10"
                                ].join(" ")}
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div>
                                    <div className="text-sm font-semibold">{card.name}</div>
                                    {card.description && <div className="mt-1 text-xs text-white/60">{card.description}</div>}
                                  </div>
                                  <div className="text-xs text-white/70 shrink-0">{card.price ?? ""}</div>
                                </div>

                                {card.tags?.length ? (
                                  <div className="mt-3 flex flex-wrap gap-2">
                                    {card.tags.slice(0, 4).map((t) => (
                                      <span key={t} className="rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-white/70">
                                        {t}
                                      </span>
                                    ))}
                                  </div>
                                ) : null}

                                <button
                                  onClick={() => toggleAdd(card)}
                                  className={[
                                    "mt-4 w-full rounded-2xl px-4 py-2 text-sm font-medium",
                                    added
                                      ? "bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/25"
                                      : "bg-indigo-500/80 text-white hover:bg-indigo-500"
                                  ].join(" ")}
                                >
                                  {added ? "Added" : "Add to Order"}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ))}

                <div ref={bottomRef} />
              </div>
            </div>

            {/* Input */}
            <div className="border-t border-white/10 px-4 py-3 md:px-6">
              <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-3 py-2 backdrop-blur">
                <button
                  className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-white/5 text-white/70 hover:bg-white/10"
                  onClick={() => fileRef.current?.click()}
                  title="Upload menu"
                >
                  +
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  placeholder={status === "ready" ? "Type a message…" : "Upload a menu to start…"}
                  className="flex-1 bg-transparent px-2 text-sm outline-none placeholder:text-white/35"
                  disabled={streaming}
                />
                <button
                  onClick={send}
                  disabled={streaming || !input.trim()}
                  className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-500/90 text-white hover:bg-indigo-500 disabled:opacity-40"
                  title="Send"
                >
                  ➤
                </button>
              </div>
              <div className="mt-2 text-xs text-white/45">
                Tip: ask for spicy / vegetarian / cheap / popular. Recommendations appear as cards.
              </div>
            </div>
          </div>

          {/* Order Drawer/Panel */}
          <div className={["rounded-[32px] border border-white/10 bg-white/5 backdrop-blur shadow-2xl shadow-black/40", orderOpen ? "" : "hidden md:block"].join(" ")}>
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div>
                <div className="text-sm font-semibold">Current Order</div>
                <div className="text-xs text-white/60">{Object.keys(order).length ? "Items selected" : "No items yet"}</div>
              </div>
              <button
                onClick={() => setOrder({})}
                className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/75 hover:bg-white/10"
              >
                Clear
              </button>
            </div>

            <div className="max-h-[52vh] overflow-y-auto px-5 py-4">
              <div className="space-y-3">
                {Object.values(order).length === 0 ? (
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-white/70">
                    Add a dish from recommendation cards.
                  </div>
                ) : (
                  Object.values(order).map((it) => (
                    <div key={it.id} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold">{it.name}</div>
                          <div className="mt-1 text-xs text-white/60">
                            {it.priceNum ? `€${it.priceNum.toFixed(2)}` : "Price unknown"}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => dec(it.id)}
                            className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 bg-white/5 hover:bg-white/10"
                          >
                            −
                          </button>
                          <span className="w-6 text-center text-sm">{it.qty}</span>
                          <button
                            onClick={() => inc(it.id)}
                            className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 bg-white/5 hover:bg-white/10"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="border-t border-white/10 px-5 py-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-white/70">Total</span>
                <span className="font-semibold">€{total.toFixed(2)}</span>
              </div>

              <button
                className="mt-4 w-full rounded-2xl bg-indigo-500/90 px-4 py-3 text-sm font-semibold shadow-lg shadow-indigo-500/20 hover:bg-indigo-500 disabled:opacity-40"
                disabled={Object.keys(order).length === 0}
              >
                Checkout · €{total.toFixed(2)}
              </button>

              <div className="mt-2 text-xs text-white/45">
                Demo checkout button (you can wire Stripe later).
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
